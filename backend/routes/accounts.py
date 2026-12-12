from base64 import b64decode
from struct import unpack
import httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, StringConstraints
from psycopg.types.json import Jsonb
from typing import Annotated, Literal
from uuid import UUID, uuid4

from backend.config import settings
from backend.database import database
from backend.middleware.auth import Identity, current_user

router = APIRouter(prefix="/users", tags=["Cadastro"])
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
PROFILE_FIELDS = "id, name, bio, account_kind, organization_name, participants, account_revision, avatar"
AVATAR_PREFIX = "data:image/png;base64,"


class ProfileUpdate(BaseModel):
    name: Name
    bio: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""
    avatar: Annotated[str, Field(max_length=410000)] | None = None


def validate_avatar(avatar: str | None):
    if avatar is None:
        return
    try:
        image = b64decode(avatar.removeprefix(AVATAR_PREFIX), validate=True) if avatar.startswith(AVATAR_PREFIX) else b""
    except ValueError:
        image = b""
    if (len(image) >= 45 and image[:16] == b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
            and unpack(">II", image[16:24]) == (256, 256) and image.endswith(b"\x00\x00\x00\x00IEND\xaeB`\x82")):
        return
    raise HTTPException(422, "Escolha uma imagem válida para a foto de perfil.")


class ParticipantInput(BaseModel):
    id: UUID | None = None
    name: Name


class AccountConfiguration(BaseModel):
    kind: Literal["personal", "organization"]
    revision: Annotated[int, Field(ge=0)]
    organization_name: Name | None = None
    participants: Annotated[list[ParticipantInput], Field(max_length=50)] = Field(default_factory=list)


@router.get("/me")
def profile(user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    result = db.execute(
        f"select {PROFILE_FIELDS} from neuranote.profiles where id=%s", (user.id,)
    ).fetchone()
    if not result:
        raise HTTPException(404, "Perfil indisponível")
    return {**result, "email": user.email}


@router.patch("/me")
def update_profile(data: ProfileUpdate, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    replace_avatar = "avatar" in data.model_fields_set
    if replace_avatar:
        validate_avatar(data.avatar)
    result = db.execute(
        f"""update neuranote.profiles set name=%s, bio=%s, avatar=case when %s then %s else avatar end
            where id=%s returning {PROFILE_FIELDS}""",
        (data.name, data.bio, replace_avatar, data.avatar, user.id),
    ).fetchone()
    if not result:
        raise HTTPException(404, "Perfil indisponível")
    return {**result, "email": user.email}


@router.put("/me/account")
def configure_account(data: AccountConfiguration, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    current = db.execute(
        "select account_kind, participants, account_revision from neuranote.profiles where id=%s for update", (user.id,),
    ).fetchone()
    if not current:
        raise HTTPException(404, "Perfil indisponível")
    if current["account_kind"] == "organization" and data.kind == "personal":
        raise HTTPException(409, "Esta conta já é uma organização.")
    if current["account_revision"] != data.revision:
        raise HTTPException(409, "A configuração mudou em outra sessão. Atualize a página antes de editar novamente.")
    if data.kind == "organization" and (not data.organization_name or not data.participants):
        raise HTTPException(422, "Informe o nome da organização e pelo menos um participante.")
    if data.kind == "personal" and (data.organization_name or data.participants):
        raise HTTPException(422, "A lista de participantes é reservada às organizações.")

    existing_ids = {item["id"] for item in current["participants"]}
    used_ids = set()
    names = set()
    participants = []
    for participant in data.participants:
        identifier = str(participant.id) if participant.id else str(uuid4())
        name_key = participant.name.casefold()
        if (participant.id and identifier not in existing_ids) or identifier in used_ids:
            raise HTTPException(422, "A lista de participantes precisa ser atualizada. Reabra a conta e tente novamente.")
        if name_key in names:
            raise HTTPException(422, "Use nomes diferentes para identificar cada participante.")
        used_ids.add(identifier)
        names.add(name_key)
        participants.append({"id": identifier, "name": participant.name})

    result = db.execute(
        f"""update neuranote.profiles set account_kind=%s, organization_name=%s, participants=%s,
            account_revision=account_revision+1
            where id=%s returning {PROFILE_FIELDS}""",
        (data.kind, data.organization_name, Jsonb(participants), user.id),
    ).fetchone()
    return {**result, "email": user.email}


@router.delete("/me", status_code=204)
def delete_profile(user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    if db.execute(
        "select 1 from neuranote.organizations where admin_id=%s", (user.id,)
    ).fetchone():
        raise HTTPException(409, "Transfira a administração ou encerre suas organizações antes de excluir a conta.")
    # A exclusão da identidade aciona as chaves estrangeiras em uma transação no Supabase.
    try:
        result = httpx.delete(
            f"{settings.supabase_url}/auth/v1/admin/users/{user.id}",
            headers={"apikey": settings.supabase_secret_key},
            timeout=10,
        )
    except httpx.RequestError as exc:
        raise HTTPException(503, "Não foi possível concluir a exclusão. Tente novamente.") from exc
    if not result.is_success and result.status_code != 404:
        if db.execute(
            "select 1 from neuranote.organizations where admin_id=%s", (user.id,)
        ).fetchone():
            raise HTTPException(409, "A conta administra uma organização.")
        raise HTTPException(502, "Não foi possível excluir a conta agora.")
    return Response(status_code=204)
