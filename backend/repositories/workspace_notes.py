from dataclasses import dataclass
from uuid import UUID

from fastapi import HTTPException

from backend.services.workspace_access import organization_role


@dataclass(frozen=True)
class Workspace:
    id: UUID
    corporate: bool
    role: str

    @property
    def column(self):
        return "organization_id" if self.corporate else "owner_id"


def workspace(db, user_id, organization_id, *, write=False):
    if organization_id:
        role = organization_role(db, organization_id, user_id, write=write)
        if write and role == "viewer":
            raise HTTPException(403, "Você pode consultar as notas deste espaço")
        return Workspace(organization_id, True, role)
    if write:
        db.execute("select id from neuranote.profiles where id=%s for update", (user_id,))
    return Workspace(user_id, False, "admin")


class NoteRepository:
    def __init__(self, db, space):
        self.db = db
        self.space = space

    def get(self, note_id):
        note = self.db.execute(
            f"select * from neuranote.notes where id=%s and {self.space.column}=%s",
            (note_id, self.space.id),
        ).fetchone()
        if not note:
            raise HTTPException(404, "Nota não encontrada neste espaço")
        return note

    def by_title(self, title):
        return self.db.execute(
            f"""select id from neuranote.notes where {self.space.column}=%s
                and lower(title)=lower(%s)""", (self.space.id, title),
        ).fetchone()

    def insert(self, author, title, content, category, keywords, agent_id=None):
        return self.db.execute(
            f"""insert into neuranote.notes
                (author, {self.space.column}, title, content, category, keywords, created_by_agent_id)
                values (%s,%s,%s,%s,%s,%s,%s) returning id""",
            (author, self.space.id, title, content, category, keywords, agent_id),
        ).fetchone()["id"]

    def search_memories(self, query, limit, offset):
        if query is None:
            return self.db.execute(
                f"""select id, title, category, keywords, left(content, 240) as preview, updated_at, 0 as score
                    from neuranote.notes where {self.space.column}=%s
                    order by updated_at desc, id limit %s offset %s""",
                (self.space.id, limit, offset),
            ).fetchall()
        return self.db.execute(
            f"""with documents as (
                    select n.id, title, category, keywords, left(content, 240) as preview, updated_at,
                        setweight(to_tsvector('simple', title), 'A') ||
                        setweight(to_tsvector('simple', array_to_string(keywords, ' ')), 'B') ||
                        setweight(to_tsvector('simple', category), 'C') ||
                        setweight(to_tsvector('simple', content), 'D') ||
                        to_tsvector('simple', coalesce((
                            select string_agg(t.description, ' ') from neuranote.tasks t where t.note_id=n.id
                        ), '')) as document
                    from neuranote.notes n where n.{self.space.column}=%s
                ), search as (select plainto_tsquery('simple', %s) as query)
                select id, title, category, keywords, preview, updated_at, ts_rank(document, query) as score
                from documents cross join search where document @@ query
                order by score desc, updated_at desc, id limit %s offset %s""",
            (self.space.id, query, limit, offset),
        ).fetchall()

    def list(self, note_id=None):
        return self.db.execute(
            f"""select n.id,n.author,n.title,n.content,n.category,n.keywords,n.history,n.created_at,n.updated_at,
                n.created_by_agent_id, agent.name as created_by_agent_name,
                agent.added_by_name as created_by_agent_accountable_name, author_profile.name as author_name,
                array(
                    select target_id from neuranote.links where source_id=n.id
                    union select source_id from neuranote.links where target_id=n.id
                ) as connections,
                coalesce((select jsonb_agg(to_jsonb(t) - 'occurrence' - 'queued' - 'note_id' order by t.created_at)
                    from neuranote.tasks t where t.note_id=n.id),'[]') as tasks,
                coalesce((select jsonb_agg(to_jsonb(a) - 'note_id' order by a.name)
                    from neuranote.attachments a where a.note_id=n.id),'[]') as attachments
                from neuranote.notes n
                left join neuranote.agent_connections agent on agent.id=n.created_by_agent_id and agent.owner_id=n.owner_id
                left join neuranote.profiles author_profile on author_profile.id=n.author
                where n.{self.space.column}=%s
                  and (%s::uuid is null or n.id=%s::uuid)
                order by n.updated_at desc""", (self.space.id, note_id, note_id),
        ).fetchall()
