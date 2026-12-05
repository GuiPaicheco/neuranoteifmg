import re
from datetime import UTC, datetime
from uuid import uuid4

from fastapi import HTTPException
from psycopg.types.json import Jsonb

LINK = re.compile(r"\[\[([^\]|]+)(?:\|[^\]]+)?\]\]")


class NoteService:
    def __init__(self, repository, author, agent_name=None):
        self.repo = repository
        self.db = repository.db
        self.author = author
        self.agent_name = agent_name

    def history(self, note_id, action, summary):
        entry = {"id": str(uuid4()), "timestamp": datetime.now(UTC).isoformat(),
                 "action": action, "summary": summary, "modified_by": str(self.author)}
        if self.agent_name:
            entry["agent_name"] = self.agent_name
        self.db.execute(
            """update neuranote.notes set updated_at=now(), history=%s || history where id=%s""",
            (Jsonb([entry]), note_id),
        )

    def wiki_links(self, note_id, content, category):
        # Links manuais ficam separados dos links extraídos do Markdown.
        self.db.execute("delete from neuranote.links where source_id=%s and kind='wiki'", (note_id,))
        titles = dict.fromkeys(title.strip()[:200] for title in LINK.findall(content) if title.strip())
        for title in titles:
            existing = self.repo.by_title(title)
            target = existing["id"] if existing else self.repo.insert(self.author, title, "", category, [])
            if not existing:
                self.history(target, "created", "Nota criada por um link")
            if target != note_id:
                self.db.execute(
                    """insert into neuranote.links (source_id,target_id,kind)
                       values (%s,%s,'wiki') on conflict do nothing""", (note_id, target),
                )

    def save(self, data, note_id=None):
        existing = self.repo.by_title(data.title)
        if existing and existing["id"] != note_id:
            raise HTTPException(409, "Já existe uma nota com esse título neste espaço")
        if note_id:
            self.repo.get(note_id)
            self.db.execute(
                """update neuranote.notes set title=%s,content=%s,category=%s,keywords=%s where id=%s""",
                (data.title, data.content, data.category, data.keywords, note_id),
            )
            self.history(note_id, "edited", "Conteúdo da nota atualizado")
        else:
            note_id = self.repo.insert(self.author, data.title, data.content, data.category, data.keywords)
            self.history(note_id, "created", "Nota criada")
        self.wiki_links(note_id, data.content, data.category)
        return self.repo.list(note_id)[0]

    def link(self, note_id, target):
        self.repo.get(note_id)
        self.repo.get(target)
        if note_id == target:
            raise HTTPException(422, "Selecione outra nota")
        self.db.execute(
            """insert into neuranote.links (source_id,target_id,kind)
               values (%s,%s,'manual') on conflict do nothing""", (note_id, target),
        )
        self.history(note_id, "linked", "Conexão manual adicionada")
        return self.repo.list(note_id)[0]
