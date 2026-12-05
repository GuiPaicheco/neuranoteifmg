from datetime import datetime
from hashlib import sha256
from secrets import token_urlsafe
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, StringConstraints

from backend.middleware.auth import AGENT_TOKEN_PREFIX, Identity
from backend.routes import workspace_notes as notes
from backend.routes.workspace_notes import Db, LinkInput, NoteInput, NoteReplacement, TaskInput, TaskReplacement, User

router = APIRouter(prefix="/agents", tags=["IA pessoal"])
agent_bearer = HTTPBearer(auto_error=False, scheme_name="AgentKey")
CONNECTION_FIELDS = "id, name, write_notes, write_tasks, created_at, expires_at"


class ConnectionInput(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    write_notes: bool = False
    write_tasks: bool = False


class Connection(ConnectionInput):
    id: UUID
    created_at: datetime
    expires_at: datetime


class IssuedConnection(Connection):
    token: str


class MemoryMatch(BaseModel):
    id: UUID
    title: str
    category: str
    keywords: list[str]
    preview: str
    updated_at: datetime
    score: float


class AgentTask(TaskInput):
    id: UUID


class AgentNote(NoteInput):
    id: UUID
    connections: list[UUID]
    tasks: list[AgentTask]
    updated_at: datetime


@router.get("/connections", response_model=list[Connection])
def list_connections(user: User, db: Db):
    return db.execute(
        f"select {CONNECTION_FIELDS} from neuranote.agent_connections where owner_id=%s order by created_at desc",
        (user.id,),
    ).fetchall()


@router.post("/connections", status_code=201, response_model=IssuedConnection)
def create_connection(data: ConnectionInput, user: User, db: Db, response: Response):
    profile = db.execute("select id from neuranote.profiles where id=%s for key share", (user.id,)).fetchone()
    if not profile:
        raise HTTPException(404, "Perfil indisponível")
    token = AGENT_TOKEN_PREFIX + token_urlsafe(32)
    connection = db.execute(
        f"""insert into neuranote.agent_connections (owner_id, name, token_hash, write_notes, write_tasks)
            values (%s, %s, %s, %s, %s) returning {CONNECTION_FIELDS}""",
        (user.id, data.name, sha256(token.encode()).hexdigest(), data.write_notes, data.write_tasks),
    ).fetchone()
    response.headers["Cache-Control"] = "no-store"
    return {**connection, "token": token}


@router.delete("/connections/{connection_id}", status_code=204)
def revoke_connection(connection_id: UUID, user: User, db: Db):
    removed = db.execute(
        "delete from neuranote.agent_connections where id=%s and owner_id=%s returning id",
        (connection_id, user.id),
    ).fetchone()
    if not removed:
        raise HTTPException(404, "Conexão não encontrada")
    return Response(status_code=204)


def authorize_agent(permission=None):
    def authorize(db: Db, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(agent_bearer)]):
        token = credentials.credentials if credentials else ""
        connection = None
        if token.startswith(AGENT_TOKEN_PREFIX) and len(token) == len(AGENT_TOKEN_PREFIX) + 43:
            connection = db.execute(
                """select owner_id, name, write_notes, write_tasks from neuranote.agent_connections
                   where token_hash=%s and expires_at > now()""",
                (sha256(token.encode()).hexdigest(),),
            ).fetchone()
        if not connection:
            raise HTTPException(401, "Chave da IA inválida ou expirada", headers={"WWW-Authenticate": "Bearer"})
        if permission and not connection[permission]:
            raise HTTPException(403, "Esta conexão não tem permissão para essa alteração")
        return Identity(connection["owner_id"], "", agent_name=connection["name"])
    return authorize


Agent = Annotated[Identity, Depends(authorize_agent())]
NoteWriter = Annotated[Identity, Depends(authorize_agent("write_notes"))]
TaskWriter = Annotated[Identity, Depends(authorize_agent("write_tasks"))]


@router.get("/notes", response_model=list[MemoryMatch])
def find_memories(agent: Agent, db: Db, q: Annotated[str | None, Query(max_length=200)] = None,
                  limit: Annotated[int, Query(ge=1, le=30)] = 10, offset: Annotated[int, Query(ge=0)] = 0):
    """Busca memórias no espaço pessoal. Sem consulta, retorna as notas mais recentes."""
    return notes.notes_in(db, agent, None).search_memories((q or "").strip() or None, limit, offset)


@router.get("/notes/{note_id}", response_model=AgentNote)
def read_note(note_id: UUID, agent: Agent, db: Db):
    return notes.read_note(note_id, agent, db)


@router.post("/notes", status_code=201, response_model=AgentNote)
def create_note(data: NoteInput, agent: NoteWriter, db: Db):
    return notes.create_note(data, agent, db)


@router.put("/notes/{note_id}", response_model=AgentNote)
def replace_note(note_id: UUID, data: NoteReplacement, agent: NoteWriter, db: Db):
    """Substitui título, conteúdo, categoria e palavras-chave. Envie todos os campos."""
    return notes.replace_note(note_id, data, agent, db)


@router.post("/notes/{note_id}/links", response_model=AgentNote)
def connect_notes(note_id: UUID, data: LinkInput, agent: NoteWriter, db: Db):
    return notes.connect(note_id, data, agent, db)


@router.post("/notes/{note_id}/tasks", status_code=201, response_model=AgentNote)
def create_task(note_id: UUID, data: TaskInput, agent: TaskWriter, db: Db):
    return notes.create_task(note_id, data, agent, db)


@router.put("/notes/{note_id}/tasks/{task_id}", response_model=AgentNote)
def replace_task(note_id: UUID, task_id: UUID, data: TaskReplacement, agent: TaskWriter, db: Db):
    """Substitui descrição, prioridade, conclusão e prazo. Envie todos os campos."""
    return notes.replace_task(note_id, task_id, data, agent, db)
