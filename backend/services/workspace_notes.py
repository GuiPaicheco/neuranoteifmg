import re
from datetime import UTC, datetime
from uuid import uuid4

from fastapi import HTTPException
from psycopg.types.json import Jsonb

LINK = re.compile(r"\[\[([^\]|]+)(?:\|[^\]]+)?\]\]")


class NoteService:
    def __init__(self, repository, actor):
        self.repo = repository
        self.db = repository.db
        self.actor = actor

    def history(self, note_id, action, summary):
        entry = {"id": str(uuid4()), "timestamp": datetime.now(UTC).isoformat(),
                 "action": action, "summary": summary, "modified_by": str(self.actor.id)}
        if self.actor.agent_id:
            entry.update(agent_id=str(self.actor.agent_id), agent_name=self.actor.agent_name)
        if self.actor.participant_id:
            entry.update(participant_id=str(self.actor.participant_id), participant_name=self.actor.participant_name)
        self.db.execute(
            """update neuranote.notes set updated_at=now(), history=%s || history where id=%s""",
            (Jsonb([entry]), note_id),
        )

    def wiki_links(self, note_id, content, category, *, can_create):
        # Links manuais ficam separados dos links extraídos do Markdown.
        self.db.execute("delete from neuranote.links where source_id=%s and kind='wiki'", (note_id,))
        titles = dict.fromkeys(title.strip()[:200] for title in LINK.findall(content) if title.strip())
        for title in titles:
            existing = self.repo.by_title(title)
            if existing:
                target = existing["id"]
            elif can_create:
                target = self.repo.insert(self.actor.id, title, "", category, [], self.actor.agent_id)
                self.history(target, "created", "Nota criada por um link")
            else:
                continue
            if target != note_id:
                self.db.execute(
                    """insert into neuranote.links (source_id,target_id,kind)
                       values (%s,%s,'wiki') on conflict do nothing""", (note_id, target),
                )

    def save(self, data, note_id=None, *, can_create=True):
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
            note_id = self.repo.insert(
                self.actor.id, data.title, data.content, data.category, data.keywords, self.actor.agent_id,
            )
            self.history(note_id, "created", "Nota criada")
        self.wiki_links(note_id, data.content, data.category, can_create=can_create)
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
