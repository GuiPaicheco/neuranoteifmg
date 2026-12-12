from dataclasses import dataclass
from datetime import datetime
from hashlib import sha256
from secrets import token_urlsafe
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, StringConstraints

from backend.middleware.auth import AGENT_TOKEN_PREFIX, Identity
from backend.routes import workspace_notes as notes
from backend.routes.workspace_notes import Db, LinkInput, NoteInput, NoteReplacement, NoteUser, TaskInput, TaskReplacement, User
from backend.services.workspace_notes import NoteService

router = APIRouter(prefix="/agents", tags=["IA pessoal"])
agent_bearer = HTTPBearer(auto_error=False, scheme_name="AgentKey")
CONNECTION_FIELDS = "id, name, access_mode, write_notes, write_tasks, created_at, expires_at"
MANAGED_FIELDS = f"{CONNECTION_FIELDS}, added_by_name"
AccessMode = Literal["view", "edit", "create", "full"]
AgentName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class ConnectionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    access_mode: AccessMode


class NamedConnectionInput(ConnectionInput):
    name: AgentName | None = None


class LegacyConnectionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: AgentName
    write_notes: bool = False
    write_tasks: bool = False


class AgentIdentification(BaseModel):
    name: AgentName


class CheckProof(BaseModel):
    code: Annotated[str, StringConstraints(min_length=32, max_length=32, pattern=r"^[A-Za-z0-9_-]+$")]


class CheckStatus(BaseModel):
    status: Literal["waiting", "verified", "expired"]


class IssuedCheck(BaseModel):
    code: str
    id: str
    expires_at: datetime


class Connection(LegacyConnectionInput):
    id: UUID
    access_mode: AccessMode | None
    created_at: datetime
    expires_at: datetime


class ManagedConnection(Connection):
    added_by_name: str | None


class IssuedConnection(ManagedConnection):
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
    created_by_agent_id: UUID | None


class WriteReceipt(BaseModel):
    note_id: UUID
    task_id: UUID | None = None


@dataclass(frozen=True)
class AgentAccess:
    actor: Identity
    mode: AccessMode | None
    write_notes: bool
    write_tasks: bool

    @property
    def can_view(self):
        return self.mode in (None, "view", "full")

    def require(self, operation, *, legacy_write=False):
        allowed = self.mode in ("full", operation) if self.mode else operation == "view" or legacy_write
        if not allowed:
            raise HTTPException(403, "Esta conexão não tem permissão para esta operação")

    def note_result(self, note):
        return note if self.can_view else {"note_id": note["id"]}

    def task_result(self, repo, note_id, task_id):
        return repo.list(note_id)[0] if self.can_view else {"note_id": note_id, "task_id": task_id}


@router.get("/connections", response_model=list[ManagedConnection])
def list_connections(user: User, db: Db):
    return db.execute(
        f"select {MANAGED_FIELDS} from neuranote.agent_connections where owner_id=%s order by created_at desc",
        (user.id,),
    ).fetchall()


@router.post("/connections", status_code=201, response_model=IssuedConnection)
def create_connection(data: NamedConnectionInput | LegacyConnectionInput, user: NoteUser, db: Db, response: Response):
    profile = db.execute("select name from neuranote.profiles where id=%s for key share", (user.id,)).fetchone()
    if not profile:
        raise HTTPException(404, "Perfil indisponível")
    token = AGENT_TOKEN_PREFIX + token_urlsafe(32)
    legacy = isinstance(data, LegacyConnectionInput)
    connection = db.execute(
        f"""insert into neuranote.agent_connections
            (owner_id, name, token_hash, access_mode, write_notes, write_tasks, added_by_name, name_set_by_owner)
            values (%s, %s, %s, %s, %s, %s, %s, %s) returning {MANAGED_FIELDS}""",
        (user.id, data.name or "IA sem identificação", sha256(token.encode()).hexdigest(),
         None if legacy else data.access_mode, legacy and data.write_notes, legacy and data.write_tasks,
         user.participant_name or profile["name"], bool(data.name) and not legacy),
    ).fetchone()
    response.headers["Cache-Control"] = "no-store"
    return {**connection, "token": token}


@router.patch("/connections/{connection_id}", response_model=ManagedConnection)
def update_connection_access(connection_id: UUID, data: ConnectionInput, user: User, db: Db):
    connection = db.execute(
        f"""update neuranote.agent_connections
            set access_mode=%s, write_notes=false, write_tasks=false
            where id=%s and owner_id=%s and expires_at > now()
            returning {MANAGED_FIELDS}""",
        (data.access_mode, connection_id, user.id),
    ).fetchone()
    if not connection:
        raise HTTPException(404, "Conexão ativa não encontrada")
    return connection


@router.patch("/connections/{connection_id}/name", response_model=ManagedConnection)
def rename_connection(connection_id: UUID, data: AgentIdentification, user: NoteUser, db: Db):
    connection = db.execute(
        f"""update neuranote.agent_connections set name=%s, name_set_by_owner=true,
                added_by_name=coalesce(%s, (select name from neuranote.profiles where id=%s))
            where id=%s and owner_id=%s returning {MANAGED_FIELDS}""",
        (data.name, user.participant_name, user.id, connection_id, user.id),
    ).fetchone()
    if not connection:
        raise HTTPException(404, "Conexão não encontrada")
    return connection


@router.delete("/connections/{connection_id}", status_code=204)
def revoke_connection(connection_id: UUID, user: User, db: Db):
    removed = db.execute(
        "delete from neuranote.agent_connections where id=%s and owner_id=%s returning id",
        (connection_id, user.id),
    ).fetchone()
    if not removed:
        raise HTTPException(404, "Conexão não encontrada")
    return Response(status_code=204)


def authorize_agent(db: Db, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(agent_bearer)]):
    token = credentials.credentials if credentials else ""
    connection = None
    if token.startswith(AGENT_TOKEN_PREFIX) and len(token) == len(AGENT_TOKEN_PREFIX) + 43:
        connection = db.execute(
            """select id, owner_id, name, access_mode, write_notes, write_tasks from neuranote.agent_connections
               where token_hash=%s and expires_at > now()""",
            (sha256(token.encode()).hexdigest(),),
        ).fetchone()
    if not connection:
        raise HTTPException(401, "Chave da IA inválida ou expirada", headers={"WWW-Authenticate": "Bearer"})
    actor = Identity(connection["owner_id"], "", agent_name=connection["name"], agent_id=connection["id"])
    return AgentAccess(actor, connection["access_mode"], connection["write_notes"], connection["write_tasks"])


Agent = Annotated[AgentAccess, Depends(authorize_agent)]


@router.post("/connections/{connection_id}/check", status_code=201, response_model=IssuedCheck)
def start_check(connection_id: UUID, user: User, db: Db, response: Response):
    code = token_urlsafe(24)
    check_id = sha256(code.encode()).hexdigest()
    row = db.execute(
        """update neuranote.agent_connections
            set check_code_hash=%s, check_expires_at=least(now() + interval '5 minutes', expires_at),
                check_verified_at=null
            where id=%s and owner_id=%s and expires_at > now()
            returning check_expires_at as expires_at""",
        (check_id, connection_id, user.id),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Conexão ativa não encontrada")
    response.headers["Cache-Control"] = "no-store"
    return {**row, "code": code, "id": check_id}


@router.get("/connections/{connection_id}/check", response_model=CheckStatus)
def check_status(connection_id: UUID, check_id: Annotated[str, Query(pattern=r"^[a-f0-9]{64}$")],
                 user: User, db: Db, response: Response):
    row = db.execute(
        """select case when check_code_hash is distinct from %s then 'expired'
                       when check_verified_at is not null then 'verified'
                       when check_expires_at > now() and expires_at > now() then 'waiting'
                       else 'expired' end as status
            from neuranote.agent_connections where id=%s and owner_id=%s""",
        (check_id, connection_id, user.id),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Conexão não encontrada")
    response.headers["Cache-Control"] = "no-store"
    return row


@router.post("/check", status_code=204)
def confirm_check(data: CheckProof, agent: Agent, db: Db):
    """Confirma uma chamada HTTP da IA sem consultar ou modificar notas."""
    row = db.execute(
        """update neuranote.agent_connections
            set check_verified_at=coalesce(check_verified_at, now())
            where id=%s and check_code_hash=%s and check_expires_at > now() and expires_at > now()
            returning id""",
        (agent.actor.agent_id, sha256(data.code.encode()).hexdigest()),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Código de teste inválido, substituído ou expirado")
    return Response(status_code=204)


@router.put("/identity", response_model=Connection)
def identify_agent(data: AgentIdentification, agent: Agent, db: Db):
    """Registra o nome da IA na conexão autenticada e devolve seu identificador estável."""
    connection = db.execute(
        f"""update neuranote.agent_connections set name=case when name_set_by_owner then name else %s end
            where id=%s returning {CONNECTION_FIELDS}""",
        (data.name, agent.actor.agent_id),
    ).fetchone()
    if not connection:
        raise HTTPException(401, "Chave da IA inválida ou expirada", headers={"WWW-Authenticate": "Bearer"})
    return connection


@router.get("/notes", response_model=list[MemoryMatch])
def find_memories(agent: Agent, db: Db, q: Annotated[str | None, Query(max_length=200)] = None,
                  limit: Annotated[int, Query(ge=1, le=30)] = 10, offset: Annotated[int, Query(ge=0)] = 0):
    """Busca memórias no espaço pessoal. Sem consulta, retorna as notas mais recentes."""
    agent.require("view")
    return notes.notes_in(db, agent.actor, None).search_memories((q or "").strip() or None, limit, offset)


@router.get("/notes/{note_id}", response_model=AgentNote)
def read_note(note_id: UUID, agent: Agent, db: Db):
    agent.require("view")
    return notes.read_note(note_id, agent.actor, db)


@router.post("/notes", status_code=201, response_model=AgentNote | WriteReceipt, response_model_exclude_none=True)
def create_note(data: NoteInput, agent: Agent, db: Db):
    agent.require("create", legacy_write=agent.write_notes)
    return agent.note_result(notes.create_note(data, agent.actor, db))


@router.put("/notes/{note_id}", response_model=AgentNote | WriteReceipt, response_model_exclude_none=True)
def replace_note(note_id: UUID, data: NoteReplacement, agent: Agent, db: Db):
    """Substitui título, conteúdo, categoria e palavras-chave. Envie todos os campos."""
    agent.require("edit", legacy_write=agent.write_notes)
    repo = notes.notes_in(db, agent.actor, None, write=True)
    saved = NoteService(repo, agent.actor).save(data, note_id, can_create=agent.mode != "edit")
    return agent.note_result(saved)


@router.post("/notes/{note_id}/links", response_model=AgentNote | WriteReceipt, response_model_exclude_none=True)
def connect_notes(note_id: UUID, data: LinkInput, agent: Agent, db: Db):
    agent.require("edit", legacy_write=agent.write_notes)
    return agent.note_result(notes.connect(note_id, data, agent.actor, db))


@router.post("/notes/{note_id}/tasks", status_code=201, response_model=AgentNote | WriteReceipt, response_model_exclude_none=True)
def create_task(note_id: UUID, data: TaskInput, agent: Agent, db: Db):
    agent.require("create", legacy_write=agent.write_tasks)
    repo = notes.notes_in(db, agent.actor, None, write=True)
    task_id = notes.add_task(repo, note_id, data, agent.actor)
    return agent.task_result(repo, note_id, task_id)


@router.put("/notes/{note_id}/tasks/{task_id}", response_model=AgentNote | WriteReceipt, response_model_exclude_none=True)
def replace_task(note_id: UUID, task_id: UUID, data: TaskReplacement, agent: Agent, db: Db):
    """Substitui descrição, prioridade, conclusão e prazo. Envie todos os campos."""
    agent.require("edit", legacy_write=agent.write_tasks)
    repo = notes.notes_in(db, agent.actor, None, write=True)
    notes.change_task(repo, note_id, task_id, data, agent.actor)
    return agent.task_result(repo, note_id, task_id)
