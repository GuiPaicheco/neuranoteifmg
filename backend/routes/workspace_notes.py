from dataclasses import replace
from pathlib import PurePath
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Response, UploadFile
from pydantic import AwareDatetime, BaseModel, Field, StringConstraints

from backend.database import database
from backend.middleware.auth import Identity, current_user
from backend.repositories.workspace_notes import NoteRepository, workspace
from backend.services.storage import storage
from backend.services.workspace_notes import NoteService

router = APIRouter(prefix="/notes", tags=["Notas"])
Priority = Literal["low", "medium", "high"]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Content = Annotated[str, Field(max_length=100_000)]
Keywords = Annotated[list[Annotated[str, Field(max_length=80)]], Field(max_length=30)]
Db = Annotated[object, Depends(database, scope="function")]
def note_actor(
    db: Db,
    user: Annotated[Identity, Depends(current_user)],
    participant_id: Annotated[UUID | None, Header(alias="X-NeuraNote-Participant")] = None,
):
    if participant_id is None:
        return user
    row = db.execute(
        """select participant->>'name' as name
           from neuranote.profiles p cross join lateral jsonb_array_elements(p.participants) participant
           where p.id=%s and p.account_kind='organization' and participant->>'id'=%s""",
        (user.id, str(participant_id)),
    ).fetchone()
    if not row:
        raise HTTPException(409, "Escolha novamente quem está usando esta conta.")
    return replace(user, participant_id=participant_id, participant_name=row["name"])


User = Annotated[Identity, Depends(current_user)]
NoteUser = Annotated[Identity, Depends(note_actor)]
MAX_FILE_BYTES = 10 * 1024 * 1024
FILE_TYPES = {
    ".pdf": "pdf", ".png": "image", ".jpg": "image", ".jpeg": "image", ".gif": "image", ".webp": "image",
    ".mp3": "audio", ".ogg": "audio", ".wav": "audio", ".m4a": "audio",
    ".doc": "doc", ".docx": "doc", ".txt": "doc", ".zip": "doc",
}


class NoteReplacement(BaseModel):
    title: Title
    content: Content
    category: Title
    keywords: Keywords


class NoteInput(NoteReplacement):
    content: Content = ""
    category: Title = "Ideias"
    keywords: Keywords = Field(default_factory=list)


class LinkInput(BaseModel):
    target_id: UUID


class TaskReplacement(BaseModel):
    description: Title
    priority: Priority
    completed: bool
    due_date: AwareDatetime | None


class TaskInput(TaskReplacement):
    priority: Priority = "medium"
    completed: bool = False
    due_date: AwareDatetime | None = None


class CategoryChange(BaseModel):
    category: Title
    source: Title | None = None
    note_ids: Annotated[list[UUID], Field(min_length=1, max_length=500)] | None = None


def notes_in(db, user, org, *, write=False):
    return NoteRepository(db, workspace(db, user.id, org, write=write))


@router.get("")
def list_notes(user: User, db: Db, organization_id: UUID | None = None):
    return notes_in(db, user, organization_id).list()


@router.patch("/categories")
def change_category(data: CategoryChange, user: NoteUser, db: Db, organization_id: UUID | None = None):
    if (data.source is None) == (data.note_ids is None):
        raise HTTPException(422, "Informe uma categoria de origem ou selecione as notas.")
    repo = notes_in(db, user, organization_id, write=True)
    scope = repo.space
    if data.source is not None:
        condition, selection = "category=%s", data.source
    else:
        condition, selection = "id=any(%s)", list(dict.fromkeys(data.note_ids))
    rows = db.execute(
        f"select id, category from neuranote.notes where {scope.column}=%s and {condition} order by id for update",
        (scope.id, selection),
    ).fetchall()
    if not rows or (data.note_ids is not None and len(rows) != len(selection)):
        raise HTTPException(404, "Uma ou mais notas já não estão disponíveis neste espaço.")
    ids = [row["id"] for row in rows if row["category"] != data.category]
    if ids:
        db.execute("update neuranote.notes set category=%s where id=any(%s)", (data.category, ids))
        service = NoteService(repo, user)
        for note_id in ids:
            service.history(note_id, "edited", f"Categoria alterada para {data.category}")
    return {"updated": len(ids)}


@router.get("/{note_id}")
def read_note(note_id: UUID, user: User, db: Db, organization_id: UUID | None = None):
    repo = notes_in(db, user, organization_id)
    repo.get(note_id)
    return repo.list(note_id)[0]


@router.post("", status_code=201)
def create_note(data: NoteInput, user: NoteUser, db: Db, organization_id: UUID | None = None):
    return NoteService(notes_in(db, user, organization_id, write=True), user).save(data)


@router.put("/{note_id}")
def update_note(note_id: UUID, data: NoteInput, user: NoteUser, db: Db, organization_id: UUID | None = None):
    return replace_note(note_id, data, user, db, organization_id)


def replace_note(note_id: UUID, data: NoteReplacement, user: Identity, db, organization_id: UUID | None = None):
    return NoteService(notes_in(db, user, organization_id, write=True), user).save(data, note_id)


@router.delete("/{note_id}", status_code=204)
def delete_note(note_id: UUID, user: NoteUser, db: Db, organization_id: UUID | None = None):
    repo = notes_in(db, user, organization_id, write=True)
    note = repo.get(note_id)
    if note["author"] != user.id and repo.space.role != "admin":
        raise HTTPException(403, "Somente o autor ou administrador pode excluir a nota")
    db.execute("delete from neuranote.notes where id=%s", (note_id,))
    return Response(status_code=204)


@router.post("/{note_id}/links")
def connect(note_id: UUID, data: LinkInput, user: NoteUser, db: Db, organization_id: UUID | None = None):
    repo = notes_in(db, user, organization_id, write=True)
    return NoteService(repo, user).link(note_id, data.target_id)


@router.post("/{note_id}/tasks", status_code=201)
def create_task(note_id: UUID, data: TaskInput, user: NoteUser, db: Db, organization_id: UUID | None = None):
    repo = notes_in(db, user, organization_id, write=True)
    add_task(repo, note_id, data, user)
    return repo.list(note_id)[0]


def add_task(repo, note_id: UUID, data: TaskInput, user: Identity):
    repo.get(note_id)
    task = repo.db.execute(
        """insert into neuranote.tasks(note_id,description,priority,completed,due_date)
           values (%s,%s,%s,%s,%s) returning id""", (note_id, data.description, data.priority, data.completed, data.due_date),
    ).fetchone()
    NoteService(repo, user).history(note_id, "edited", "Tarefa adicionada")
    return task["id"]


@router.put("/{note_id}/tasks/{task_id}")
def update_task(note_id: UUID, task_id: UUID, data: TaskInput, user: NoteUser, db: Db, organization_id: UUID | None = None):
    repo = notes_in(db, user, organization_id, write=True)
    change_task(repo, note_id, task_id, data, user)
    return repo.list(note_id)[0]


def change_task(repo, note_id: UUID, task_id: UUID, data: TaskReplacement, user: Identity):
    db = repo.db
    repo.get(note_id)
    # Somente um prazo novo cria outra ocorrência. Reabrir uma tarefa reaproveita a anterior.
    result = db.execute(
        """update neuranote.tasks set description=%s,priority=%s,completed=%s,
             queued=case when due_date is distinct from %s or (completed and not %s) then false else queued end,
             occurrence=case when due_date is distinct from %s then gen_random_uuid() else occurrence end,
             due_date=%s where id=%s and note_id=%s returning occurrence""",
        (data.description, data.priority, data.completed, data.due_date, data.completed,
         data.due_date, data.due_date, task_id, note_id),
    ).fetchone()
    if not result:
        raise HTTPException(404, "Tarefa não encontrada")
    if data.completed or not data.due_date:
        db.execute("update neuranote.deliveries set status='cancelled' where task_id=%s and status='pending'", (task_id,))
    else:
        db.execute(
            """update neuranote.deliveries set status='cancelled'
               where task_id=%s and occurrence<>%s and status='pending'""", (task_id, result["occurrence"]),
        )
    NoteService(repo, user).history(note_id, "edited", "Tarefa atualizada")


@router.delete("/{note_id}/tasks/{task_id}")
def delete_task(note_id: UUID, task_id: UUID, user: NoteUser, db: Db, organization_id: UUID | None = None):
    repo = notes_in(db, user, organization_id, write=True)
    repo.get(note_id)
    if not db.execute("delete from neuranote.tasks where id=%s and note_id=%s returning id", (task_id, note_id)).fetchone():
        raise HTTPException(404, "Tarefa não encontrada")
    NoteService(repo, user).history(note_id, "edited", "Tarefa excluída")
    return repo.list(note_id)[0]


@router.post("/{note_id}/files", status_code=201)
def upload(note_id: UUID, file: UploadFile, user: NoteUser, db: Db, organization_id: UUID | None = None):
    repo = notes_in(db, user, organization_id, write=True)
    repo.get(note_id)
    name = PurePath((file.filename or "").replace(chr(92), "/")).name[:200]
    file_type = FILE_TYPES.get(PurePath(name).suffix.lower())
    if not file_type:
        raise HTTPException(415, "Tipo de arquivo não aceito")
    content = file.file.read(MAX_FILE_BYTES + 1)
    if not content or len(content) > MAX_FILE_BYTES:
        raise HTTPException(413, "Escolha um arquivo entre 1 byte e 10 MB")
    record = db.execute(
        """insert into neuranote.attachments(note_id,name,file_type,size)
           values (%s,%s,%s,%s) returning id""", (note_id, name, file_type, len(content)),
    ).fetchone()
    NoteService(repo, user).history(note_id, "edited", "Anexo enviado")
    storage("POST", record["id"], payload=content)
    return repo.list(note_id)[0]


@router.get("/{note_id}/files/{file_id}")
def download(note_id: UUID, file_id: UUID, user: User, db: Db, organization_id: UUID | None = None):
    notes_in(db, user, organization_id).get(note_id)
    file = db.execute(
        "select name from neuranote.attachments where id=%s and note_id=%s", (file_id, note_id),
    ).fetchone()
    if not file:
        raise HTTPException(404, "Anexo não encontrado")
    data = storage("GET", file_id)
    return Response(data.content, media_type="application/octet-stream", headers={
        "Content-Disposition": "attachment; filename*=UTF-8''" + quote(file["name"], safe=""),
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    })


@router.delete("/{note_id}/files/{file_id}")
def delete_file(note_id: UUID, file_id: UUID, user: NoteUser, db: Db, organization_id: UUID | None = None):
    repo = notes_in(db, user, organization_id, write=True)
    repo.get(note_id)
    if not db.execute(
        "delete from neuranote.attachments where id=%s and note_id=%s returning id", (file_id, note_id),
    ).fetchone():
        raise HTTPException(404, "Anexo não encontrado")
    NoteService(repo, user).history(note_id, "edited", "Anexo removido")
    return repo.list(note_id)[0]
