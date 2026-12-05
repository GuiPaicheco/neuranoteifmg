from hashlib import sha256
from secrets import token_urlsafe
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, EmailStr, Field

from backend.database import database
from backend.middleware.auth import Identity, current_user
from backend.routes.accounts import Name
from backend.services.workspace_access import manageable, organization_role

router = APIRouter(prefix="/organizations", tags=["Organizações"])
Role = Literal["viewer", "developer", "manager"]


class OrganizationInput(BaseModel):
    name: Name


class RoleInput(BaseModel):
    role: Role


class InviteInput(RoleInput):
    email: EmailStr


class AcceptInput(BaseModel):
    token: str = Field(min_length=32, max_length=128)


def token_hash(token):
    return sha256(token.encode()).hexdigest()


@router.get("")
def list_organizations(user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    return db.execute(
        """select o.id, o.name, case when o.admin_id=%s then 'admin' else m.role end as role
           from neuranote.organizations o
           left join neuranote.members m on m.organization_id=o.id and m.user_id=%s
           where o.admin_id=%s or m.user_id is not null order by o.name""",
        (user.id, user.id, user.id),
    ).fetchall()


@router.post("", status_code=201)
def create_organization(data: OrganizationInput, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    return db.execute(
        "insert into neuranote.organizations(name, admin_id) values (%s,%s) returning id, name, 'admin' as role",
        (data.name, user.id),
    ).fetchone()


@router.post("/invites/accept")
def accept_invite(data: AcceptInput, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    digest = token_hash(data.token)
    invite = db.execute(
        "select organization_id from neuranote.invites where token_hash=%s and email=%s and expires_at > now()",
        (digest, user.email),
    ).fetchone()
    if not invite:
        raise HTTPException(404, "Convite inválido para este e-mail ou expirado")
    org = invite["organization_id"]
    organization = db.execute(
        "select admin_id from neuranote.organizations where id=%s for update", (org,)
    ).fetchone()
    if not organization:
        raise HTTPException(404, "Organização indisponível")
    invite = db.execute(
        """delete from neuranote.invites where token_hash=%s and email=%s and expires_at > now()
           returning role""", (digest, user.email),
    ).fetchone()
    if not invite:
        raise HTTPException(404, "Convite já utilizado ou expirado")
    if organization["admin_id"] != user.id:
        db.execute(
            """insert into neuranote.members (organization_id, user_id, role)
               values (%s,%s,%s) on conflict do nothing""", (org, user.id, invite["role"]),
        )
    return {"id": org}


@router.get("/{org}/members")
def list_members(org: UUID, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    organization_role(db, org, user.id)
    return db.execute(
        """select p.id, p.name, 'admin' as role from neuranote.organizations o
             join neuranote.profiles p on p.id=o.admin_id where o.id=%s
           union all
           select p.id, p.name, m.role from neuranote.members m
             join neuranote.profiles p on p.id=m.user_id where m.organization_id=%s
           order by name""", (org, org),
    ).fetchall()


@router.post("/{org}/invites", status_code=201)
def invite_member(org: UUID, data: InviteInput, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    allowed = manageable(organization_role(db, org, user.id, write=True))
    if data.role not in allowed:
        raise HTTPException(403, "Você não pode convidar membros para esse papel")
    token = token_urlsafe(32)
    db.execute(
        "insert into neuranote.invites(token_hash, organization_id, email, role) values (%s,%s,%s,%s)",
        (token_hash(token), org, data.email.lower(), data.role),
    )
    return {"token": token}


def member_to_manage(db, org, actor, member):
    allowed = manageable(organization_role(db, org, actor, write=True))
    row = db.execute(
        "select role from neuranote.members where organization_id=%s and user_id=%s", (org, member),
    ).fetchone()
    if not row or row["role"] not in allowed or actor == member:
        raise HTTPException(403, "Você não pode alterar esse membro")
    return allowed


@router.patch("/{org}/members/{member}", status_code=204)
def change_member(org: UUID, member: UUID, data: RoleInput, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    if data.role not in member_to_manage(db, org, user.id, member):
        raise HTTPException(403, "Você não pode atribuir esse papel")
    db.execute(
        "update neuranote.members set role=%s where organization_id=%s and user_id=%s",
        (data.role, org, member),
    )
    return Response(status_code=204)


@router.delete("/{org}/members/{member}", status_code=204)
def remove_member(org: UUID, member: UUID, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    member_to_manage(db, org, user.id, member)
    db.execute("delete from neuranote.members where organization_id=%s and user_id=%s", (org, member))
    return Response(status_code=204)


@router.post("/{org}/transfer/{member}", status_code=204)
def transfer(org: UUID, member: UUID, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    if organization_role(db, org, user.id, write=True) != "admin":
        raise HTTPException(403, "Somente o administrador pode transferir a organização")
    if not db.execute(
        "delete from neuranote.members where organization_id=%s and user_id=%s returning user_id",
        (org, member),
    ).fetchone():
        raise HTTPException(404, "Membro não encontrado")
    db.execute("update neuranote.organizations set admin_id=%s where id=%s", (member, org))
    db.execute(
        "insert into neuranote.members (organization_id,user_id,role) values (%s,%s,'manager')",
        (org, user.id),
    )
    return Response(status_code=204)


@router.delete("/{org}", status_code=204)
def close_organization(org: UUID, user: Identity = Depends(current_user), db=Depends(database, scope="function")):
    if organization_role(db, org, user.id, write=True) != "admin":
        raise HTTPException(403, "Somente o administrador pode encerrar a organização")
    db.execute("delete from neuranote.organizations where id=%s", (org,))
    return Response(status_code=204)
