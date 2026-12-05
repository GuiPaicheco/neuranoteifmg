import httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, StringConstraints
from typing import Annotated

from backend.config import settings
from backend.database import database
from backend.middleware.auth import Identity, current_user

router = APIRouter(prefix="/users", tags=["Cadastro"])
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class ProfileUpdate(BaseModel):
    name: Name
    bio: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


@router.get("/me")
def profile(user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    result = db.execute(
        "select id, name, bio from neuranote.profiles where id=%s", (user.id,)
    ).fetchone()
    if not result:
        raise HTTPException(404, "Perfil indisponível")
    return {**result, "email": user.email}


@router.patch("/me")
def update_profile(data: ProfileUpdate, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    result = db.execute(
        "update neuranote.profiles set name=%s, bio=%s where id=%s returning id, name, bio",
        (data.name, data.bio, user.id),
    ).fetchone()
    if not result:
        raise HTTPException(404, "Perfil indisponível")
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
