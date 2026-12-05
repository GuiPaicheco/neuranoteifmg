from fastapi import HTTPException


def organization_role(db, organization_id, user_id, *, write=False):
    # Consulte o papel depois do bloqueio para enxergar mudanças concorrentes já confirmadas.
    if write:
        db.execute("select id from neuranote.organizations where id=%s for update", (organization_id,))
    row = db.execute(
        """select case when o.admin_id=%s then 'admin' else m.role end as role
           from neuranote.organizations o
           left join neuranote.members m on m.organization_id=o.id and m.user_id=%s
           where o.id=%s""",
        (user_id, user_id, organization_id),
    ).fetchone()
    if not row or not row["role"]:
        raise HTTPException(404, "Organização indisponível")
    return row["role"]


def manageable(role):
    if role == "admin":
        return {"manager", "developer", "viewer"}
    if role == "manager":
        return {"developer", "viewer"}
    return set()
