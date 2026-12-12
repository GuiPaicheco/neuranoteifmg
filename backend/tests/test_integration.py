import os
from base64 import b64encode
from datetime import UTC, datetime, timedelta
from pathlib import Path
from struct import pack
from uuid import UUID, uuid4
from urllib.parse import urlsplit
from zlib import compress, crc32

import httpx
import psycopg
import pytest
from fastapi import Header, HTTPException
from fastapi.testclient import TestClient

dsn = os.getenv("NEURANOTE_TEST_DATABASE_URL", "")
if not dsn:
    pytest.skip("Defina NEURANOTE_TEST_DATABASE_URL para executar com PostgreSQL local", allow_module_level=True)
parsed = urlsplit(dsn)
assert parsed.hostname in {"localhost", "127.0.0.1"} and parsed.path == "/neuranote_test", (
    "Use exclusivamente um banco local descartável chamado neuranote_test"
)
os.environ["DATABASE_URL"] = dsn

from backend.config import settings
from backend.main import app
from backend.middleware.auth import Identity, current_user
from backend.routes import accounts, workspace_notes
from backend.services import notifications

BASE = "/api/v1"


@pytest.fixture(scope="module")
def db_admin():
    with psycopg.connect(dsn, autocommit=True) as db:
        db.execute("create schema auth; create schema storage; create schema realtime")
        db.execute("""create table auth.users (
            id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
            create table storage.buckets (id text, name text, public boolean, file_size_limit integer)""")
        db.execute("create role anon; create role authenticated")
        db.execute("""create function auth.uid() returns uuid language sql stable
            as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
            create table realtime.messages (payload jsonb, event text, topic text, private boolean,
                                            extension text default 'broadcast');
            create function realtime.topic() returns text language sql stable
            as $$select current_setting('realtime.topic', true)$$;
            create function realtime.send(jsonb, text, text, boolean) returns void language sql
            as $$insert into realtime.messages (payload, event, topic, private) values ($1, $2, $3, $4)$$;
            alter table realtime.messages enable row level security;
            grant usage on schema realtime to authenticated;
            grant select, insert on realtime.messages to authenticated;""")
        # Apenas os serviços exclusivos da plataforma são substituídos no teste local.
        for path in sorted(Path("supabase/migrations").glob("*.sql")):
            migration = path.read_text(encoding="utf8")
            db.execute(migration.split("create extension if not exists pg_cron")[0])
        yield db


@pytest.fixture(scope="module")
def setup(db_admin):
    identities = {}
    for name in ("ana", "bia", "caio", "dora"):
        identities[name] = Identity(uuid4(), f"{name}@example.com")
        db_admin.execute(
            "insert into auth.users values (%s,%s,now(),jsonb_build_object('name', %s::text))",
            (identities[name].id, identities[name].email, name.capitalize()),
        )

    def actor(x_test_actor: str = Header(default="")):
        if x_test_actor not in identities:
            raise HTTPException(401)
        return identities[x_test_actor]

    app.dependency_overrides[current_user] = actor
    with TestClient(app) as client:
        yield client, identities
    app.dependency_overrides.clear()


def headers(name):
    return {"X-Test-Actor": name}


def test_note_broadcasts_stay_in_the_authorized_workspace(setup, db_admin):
    client, identities = setup
    human = headers("ana")
    personal = "neuranote:personal:" + str(identities["ana"].id)
    notes = BASE + "/notes"
    personal_before = db_admin.execute(
        "select count(*) from realtime.messages where topic=%s", (personal,),
    ).fetchone()[0]
    connection = client.post(BASE + "/agents/connections", json={"access_mode": "full"}, headers=human).json()
    agent = {"Authorization": "Bearer " + connection["token"]}
    created = client.post(BASE + "/agents/notes", json={"title": "Atualização automática"}, headers=agent)
    assert created.status_code == 201, created.text
    note_id = created.json()["id"]
    assert client.put(f"{notes}/{note_id}", json={"title": "Atualizada pelo site"}, headers=human).status_code == 200
    assert client.delete(f"{notes}/{note_id}", headers=human).status_code == 204

    org = client.post(BASE + "/organizations", json={"name": "Espaço em tempo real"}, headers=human).json()
    organization = "neuranote:organization:" + org["id"]
    scoped = {"organization_id": org["id"]}
    shared = client.post(notes, params=scoped, json={"title": "Nota compartilhada"}, headers=human)
    assert shared.status_code == 201, shared.text
    db_admin.execute("insert into neuranote.members values (%s, %s, 'viewer')", (org["id"], identities["bia"].id))

    def visible_count(actor, topic):
        with db_admin.transaction():
            db_admin.execute("set local role authenticated")
            db_admin.execute("select set_config('request.jwt.claim.sub', %s, true)", (str(identities[actor].id),))
            db_admin.execute("select set_config('realtime.topic', %s, true)", (topic,))
            return db_admin.execute("select count(*) from realtime.messages").fetchone()[0]

    assert visible_count("ana", personal) > personal_before
    assert visible_count("bia", personal) == 0
    assert visible_count("ana", organization) > 0
    assert visible_count("bia", organization) > 0
    assert visible_count("caio", organization) == 0
    assert visible_count("ana", "neuranote:organization:invalid") == 0
    assert db_admin.execute(
        """select bool_and(payload='{}' and private and event='notes_changed')
           from realtime.messages where topic in (%s,%s)""", (personal, organization),
    ).fetchone()[0]

    def track_presence(actor, topic):
        with db_admin.transaction():
            db_admin.execute("set local role authenticated")
            db_admin.execute("select set_config('request.jwt.claim.sub', %s, true)", (str(identities[actor].id),))
            db_admin.execute("select set_config('realtime.topic', %s, true)", (topic,))
            db_admin.execute(
                "insert into realtime.messages (payload, topic, extension, private) values ('{}', %s, 'presence', true)",
                (topic,),
            )

    before_presence = visible_count("bia", organization)
    track_presence("bia", organization)
    assert visible_count("bia", organization) == before_presence + 1
    assert visible_count("caio", organization) == 0
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        track_presence("caio", organization)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        track_presence("ana", personal)


def test_personal_agent_memory_and_permissions(setup, db_admin):
    client, identities = setup
    connections = BASE + "/agents/connections"
    memories = BASE + "/agents/notes"
    human_notes = BASE + "/notes"
    ana = headers("ana")
    payload = {"title": "Memória Quasar", "category": "Preferências", "content": "Enviar um resumo.", "keywords": []}
    body_match = client.post(human_notes, json={"title": "Projeto anterior", "content": "quasar"}, headers=ana).json()
    private = client.post(human_notes, json={"title": "Quasar de Bia"}, headers=headers("bia")).json()
    organization = client.post(BASE + "/organizations", json={"name": "Quasar corporativo"}, headers=ana).json()
    shared = client.post(human_notes, params={"organization_id": organization["id"]},
                         json={"title": "Quasar compartilhado"}, headers=ana).json()

    def issue(name, **permissions):
        result = client.post(connections, json={"name": name, **permissions}, headers=ana)
        assert result.status_code == 201, result.text
        assert result.headers["cache-control"] == "no-store"
        connection = result.json()
        return connection, {"Authorization": "Bearer " + connection["token"]}

    read_only, reader = issue("Consulta")
    _, note_writer = issue("Organizador", write_notes=True)
    _, task_writer = issue("Agenda", write_tasks=True)
    assert "token" not in client.get(connections, headers=ana).json()[0]
    assert client.get(connections, headers=reader).status_code == 401
    assert client.delete(f"{connections}/{read_only['id']}", headers=headers("bia")).status_code == 404
    assert client.get(memories).status_code == 401
    assert client.post(memories, json=payload, headers=reader).status_code == 403
    assert client.post(memories, json=payload, headers=task_writer).status_code == 403

    created = client.post(memories, json=payload, headers=note_writer)
    assert created.status_code == 201, created.text
    note_id = created.json()["id"]
    note_url = f"{memories}/{note_id}"
    assert client.put(note_url, json={"title": "Parcial"}, headers=note_writer).status_code == 422
    replaced = client.put(note_url, json={**payload, "content": "Enviar um resumo em tópicos."}, headers=note_writer)
    assert replaced.status_code == 200, replaced.text
    assert client.post(note_url + "/links", json={"target_id": body_match["id"]}, headers=note_writer).status_code == 200
    assert client.post(note_url + "/tasks", json={"description": "Planejar sprint"}, headers=note_writer).status_code == 403
    task = client.post(note_url + "/tasks", json={"description": "Planejar sprint"}, headers=task_writer)
    assert task.status_code == 201, task.text
    task_url = f"{note_url}/tasks/{task.json()['tasks'][0]['id']}"
    result = client.put(task_url, json={
        "description": "Planejar sprint", "priority": "medium", "completed": True, "due_date": None,
    }, headers=task_writer)
    assert result.status_code == 200 and result.json()["tasks"][0]["completed"]

    result = client.get(memories, params={"q": "Quasar"}, headers=reader)
    assert result.status_code == 200, result.text
    assert [match["id"] for match in result.json()] == [note_id, body_match["id"]]
    assert len(client.get(memories, params={"limit": 1, "offset": 1}, headers=reader).json()) == 1
    assert client.get(memories, params={"q": "sprint"}, headers=reader).json()[0]["id"] == note_id
    for inaccessible in (private, shared):
        assert client.get(f"{memories}/{inaccessible['id']}", headers=reader).status_code == 404
    assert client.get(note_url, headers=reader).json()["connections"] == [body_match["id"]]
    history = client.get(f"{human_notes}/{note_id}", headers=ana).json()["history"]
    assert {entry["agent_name"] for entry in history} == {"Organizador", "Agenda"}

    assert client.delete(f"{connections}/{read_only['id']}", headers=ana).status_code == 204
    assert client.get(memories, headers=reader).status_code == 401
    db_admin.execute("update neuranote.agent_connections set expires_at=now() where owner_id=%s",
                     (identities["ana"].id,))
    assert client.get(memories, headers=note_writer).status_code == 401


@pytest.mark.parametrize(("mode", "can_view", "can_edit", "can_create"), [
    ("view", True, False, False),
    ("edit", False, True, False),
    ("create", False, False, True),
    ("full", True, True, True),
])
def test_agent_prompt_modes_and_identity(setup, mode, can_view, can_edit, can_create):
    client, _ = setup
    human = headers("caio")
    agent_api = BASE + "/agents"
    connections = agent_api + "/connections"
    personal_notes = BASE + "/notes"
    payload = {"title": f"Nota {mode}", "content": "Visível no espaço pessoal", "category": "Projetos", "keywords": []}
    note = client.post(personal_notes, json=payload, headers=human).json()
    note_url = f"{agent_api}/notes/{note['id']}"
    task = client.post(f"{personal_notes}/{note['id']}/tasks", json={"description": "Tarefa original"}, headers=human)
    task_id = task.json()["tasks"][0]["id"]

    issued = client.post(connections, json={"access_mode": mode}, headers=human)
    assert issued.status_code == 201, issued.text
    connection = issued.json()
    agent = {"Authorization": "Bearer " + connection["token"]}
    identified = client.put(agent_api + "/identity", json={"name": f"IA {mode}"}, headers=agent)
    assert identified.status_code == 200, identified.text
    assert identified.json()["id"] == connection["id"]
    assert identified.json()["access_mode"] == mode
    assert "token" not in identified.json()

    assert client.get(agent_api + "/notes", headers=agent).status_code == (200 if can_view else 403)
    assert client.get(note_url, headers=agent).status_code == (200 if can_view else 403)

    missing_link = f"Destino {mode}"
    edited = client.put(note_url, json={**payload, "content": f"[[{missing_link}]]"}, headers=agent)
    assert edited.status_code == (200 if can_edit else 403), edited.text
    if mode == "edit":
        assert edited.json() == {"note_id": note["id"]}
        assert missing_link not in {item["title"] for item in client.get(personal_notes, headers=human).json()}
    edited_task = client.put(f"{note_url}/tasks/{task_id}", json={
        "description": "Tarefa editada", "priority": "high", "completed": True, "due_date": None,
    }, headers=agent)
    assert edited_task.status_code == (200 if can_edit else 403), edited_task.text
    if mode == "edit":
        assert edited_task.json() == {"note_id": note["id"], "task_id": task_id}

    created = client.post(agent_api + "/notes", json={"title": f"Criada por {mode}"}, headers=agent)
    assert created.status_code == (201 if can_create else 403), created.text
    created_task = client.post(note_url + "/tasks", json={"description": "Tarefa adicionada"}, headers=agent)
    assert created_task.status_code == (201 if can_create else 403), created_task.text
    if mode == "create":
        assert set(created.json()) == {"note_id"}
        assert set(created_task.json()) == {"note_id", "task_id"}

    connection_url = f"{connections}/{connection['id']}"
    assert client.patch(connection_url, json={"access_mode": "view"}, headers=headers("bia")).status_code == 404
    assert client.patch(connection_url, json={"access_mode": "view"}, headers=agent).status_code == 401
    updated = client.patch(connection_url, json={"access_mode": "view"}, headers=human)
    assert updated.status_code == 200 and updated.json()["access_mode"] == "view"
    assert client.get(note_url, headers=agent).status_code == 200
    assert client.put(note_url, json=payload, headers=agent).status_code == 403
    assert client.delete(connection_url, headers=human).status_code == 204
    assert client.put(agent_api + "/identity", json={"name": "Revogada"}, headers=agent).status_code == 401
    if can_create:
        created_id = created.json().get("note_id", created.json().get("id"))
        persisted = client.get(f"{personal_notes}/{created_id}", headers=human).json()
        assert persisted["created_by_agent_id"] == connection["id"]
        assert persisted["history"][0]["agent_id"] == connection["id"]
        assert persisted["history"][0]["agent_name"] == f"IA {mode}"


def test_account_modes_preserve_notes_and_record_participants(setup):
    client, _ = setup
    profile = BASE + "/users/me"
    account = profile + "/account"
    notes = BASE + "/notes"
    ana = headers("ana")
    bia = headers("bia")
    assert client.get(profile, headers=ana).json()["account_kind"] is None
    assert client.put(account, json={"kind": "personal", "revision": 0}, headers=ana).json()["account_kind"] == "personal"
    original = client.post(notes, json={"title": "Nota anterior à conversão"}, headers=ana).json()

    configure = {"kind": "organization", "revision": 1, "organization_name": "Laboratório",
                 "participants": [{"name": "Ana"}, {"name": "Bruna"}]}
    assert client.put(account, json={**configure, "participants": []}, headers=ana).status_code == 422
    configured = client.put(account, json=configure, headers=ana)
    assert configured.status_code == 200, configured.text
    result = configured.json()
    assert result["account_kind"] == "organization"
    assert result["organization_name"] == "Laboratório"
    assert client.get(f"{notes}/{original['id']}", headers=ana).status_code == 200
    assert client.get(f"{notes}/{original['id']}", headers=bia).status_code == 404

    ana_profile, bruna_profile = result["participants"]
    as_bruna = {**ana, "X-NeuraNote-Participant": bruna_profile["id"]}
    agents = BASE + "/agents"
    created_agent = client.post(agents + "/connections", json={"access_mode": "full", "name": "Codex"}, headers=as_bruna)
    assert created_agent.status_code == 201, created_agent.text
    connection = created_agent.json()
    assert connection["name"] == "Codex" and connection["added_by_name"] == "Bruna"
    agent = {"Authorization": "Bearer " + connection["token"]}
    name_url = f"{agents}/connections/{connection['id']}/name"
    assert client.patch(name_url, json={"name": "Outro"}, headers=bia).status_code == 404
    note_from_agent = client.post(agents + "/notes", json={"title": "Nota para testar nome da IA"}, headers=agent).json()
    assert client.get(f"{notes}/{note_from_agent['id']}", headers=ana).json()["created_by_agent_accountable_name"] == "Bruna"
    as_ana = {**ana, "X-NeuraNote-Participant": ana_profile["id"]}
    renamed = client.patch(name_url, json={"name": "Assistente do laboratório"}, headers=as_ana)
    assert renamed.status_code == 200 and renamed.json()["added_by_name"] == "Ana"
    identified = client.put(agents + "/identity", json={"name": "Codex"}, headers=agent)
    assert identified.json()["name"] == "Assistente do laboratório" and "added_by_name" not in identified.json()
    renamed_origin = client.get(f"{notes}/{note_from_agent['id']}", headers=ana).json()
    assert renamed_origin["created_by_agent_name"] == "Assistente do laboratório"
    assert renamed_origin["created_by_agent_accountable_name"] == "Ana"
    assert renamed_origin["history"][0]["agent_name"] == "Codex"
    assert client.put(f"{notes}/{original['id']}", json={"title": original["title"]},
                      headers={**bia, "X-NeuraNote-Participant": bruna_profile["id"]}).status_code == 409
    edited = client.put(f"{notes}/{original['id']}", json={"title": original["title"], "content": "Compartilhada"}, headers=as_bruna)
    assert edited.status_code == 200, edited.text
    assert edited.json()["history"][0]["participant_name"] == "Bruna"

    assert client.put(account, json=configure, headers=ana).status_code == 409
    replacement = {**configure, "revision": result["account_revision"], "participants": [ana_profile]}
    assert client.put(account, json=replacement, headers=ana).json()["participants"] == [ana_profile]
    assert client.post(notes, json={"title": "Perfil removido"}, headers=as_bruna).status_code == 409
    assert client.put(account, json={"kind": "personal", "revision": 3}, headers=ana).status_code == 409

    other = client.put(account, json={**configure, "revision": 0}, headers=bia)
    assert other.status_code == 200
    assert other.json()["participants"][0]["id"] != ana_profile["id"]


def test_bulk_categories_preserve_notes_and_enforce_workspace(setup):
    client, _ = setup
    notes = BASE + "/notes"
    categories = notes + "/categories"
    owner = headers("ana")
    notes_data = {"category": "Categoria livre", "content": "Texto preservado"}
    first = client.post(notes, json={**notes_data, "title": "Primeira do lote"}, headers=owner).json()
    second = client.post(notes, json={**notes_data, "title": "Segunda do lote"}, headers=owner).json()
    foreign = client.post(notes, json={**notes_data, "title": "Nota de outro espaço"}, headers=headers("bia")).json()

    invalid = client.patch(categories, json={"category": "Movidas", "note_ids": [first["id"], foreign["id"]]}, headers=owner)
    assert invalid.status_code == 404
    assert client.get(f"{notes}/{first['id']}", headers=owner).json()["category"] == "Categoria livre"
    renamed = client.patch(categories, json={"source": "Categoria livre", "category": "Renomeada"}, headers=owner)
    assert renamed.status_code == 200 and renamed.json() == {"updated": 2}
    removed = client.patch(categories, json={"note_ids": [second["id"]], "category": "Sem categoria"}, headers=owner)
    assert removed.status_code == 200 and removed.json() == {"updated": 1}
    after = client.get(f"{notes}/{second['id']}", headers=owner).json()
    assert after["category"] == "Sem categoria" and after["content"] == "Texto preservado"
    assert client.get(f"{notes}/{foreign['id']}", headers=headers("bia")).json()["category"] == "Categoria livre"


def test_account_profile_and_welcome(setup, db_admin, monkeypatch):
    client, identities = setup
    assert client.get(BASE + "/users/me").status_code == 401
    assert client.get(BASE + "/users/me", headers=headers("ana")).json()["name"] == "Ana"
    updated = client.patch(BASE + "/users/me", json={"name": "Ana Maria", "bio": "IFMG"}, headers=headers("ana"))
    assert updated.status_code == 200
    assert updated.json()["bio"] == "IFMG"
    db_admin.execute("update auth.users set email_confirmed_at=now() where id=%s", (identities["ana"].id,))
    assert db_admin.execute(
        "select count(*) from neuranote.deliveries where kind='welcome' and recipient_id=%s",
        (identities["ana"].id,),
    ).fetchone()[0] == 1

    def delete_identity(url, **kwargs):
        db_admin.execute("delete from auth.users where id=%s", (UUID(url.rsplit("/", 1)[-1]),))
        return httpx.Response(204)

    monkeypatch.setattr(accounts.httpx, "delete", delete_identity)
    assert client.delete(BASE + "/users/me", headers=headers("dora")).status_code == 204
    assert client.get(BASE + "/users/me", headers=headers("dora")).status_code == 404


def test_profile_avatar(setup):
    client, _ = setup
    profile = BASE + "/users/me"
    owner = headers("ana")

    def chunk(kind, data):
        return pack(">I", len(data)) + kind + data + pack(">I", crc32(kind + data))

    image = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", pack(">IIBBBBB", 256, 256, 8, 2, 0, 0, 0))
    image += chunk(b"IDAT", compress((b"\x00" + b"\x99\x55\xcc" * 256) * 256)) + chunk(b"IEND", b"")
    avatar = "data:image/png;base64," + b64encode(image).decode()
    assert client.patch(profile, headers=owner, json={"name": "Ana", "avatar": avatar}).json()["avatar"] == avatar
    assert client.patch(profile, headers=owner, json={"name": "Ana Maria"}).json()["avatar"] == avatar
    assert client.patch(profile, headers=owner, json={"name": "Ana", "avatar": "data:image/png;base64,é"}).status_code == 422
    assert client.get(profile, headers=owner).json()["avatar"] == avatar
    assert client.get(profile, headers=headers("bia")).json()["avatar"] is None
    assert client.patch(profile, headers=owner, json={"name": "Ana", "avatar": None}).json()["avatar"] is None


def test_agent_connection_check(setup, db_admin):
    client, _ = setup
    agents = BASE + "/agents"
    owner = headers("ana")
    connection = client.post(agents + "/connections", json={"access_mode": "create"}, headers=owner).json()
    other = client.post(agents + "/connections", json={"access_mode": "view"}, headers=owner).json()
    agent = {"Authorization": "Bearer " + connection["token"]}
    other_agent = {"Authorization": "Bearer " + other["token"]}
    path = f"{agents}/connections/{connection['id']}/check"

    assert client.post(path, headers=headers("bia")).status_code == 404
    issued = client.post(path, headers=owner)
    assert issued.status_code == 201 and issued.headers["Cache-Control"] == "no-store"
    first = issued.json()
    current = client.post(path, headers=owner).json()
    status = lambda check, user: client.get(path, params={"check_id": check["id"]}, headers=user)
    assert status(first, owner).json()["status"] == "expired"
    assert status(current, owner).json()["status"] == "waiting"
    assert status(current, headers("bia")).status_code == 404
    assert client.post(agents + "/check", json={"code": current["code"]}).status_code == 401
    assert client.post(agents + "/check", json={"code": first["code"]}, headers=agent).status_code == 404
    assert client.post(agents + "/check", json={"code": current["code"]}, headers=other_agent).status_code == 404
    assert client.post(agents + "/check", json={"code": current["code"]}, headers=agent).status_code == 204
    assert status(current, owner).json()["status"] == "verified"
    expiring = client.post(path, headers=owner).json()
    db_admin.execute("update neuranote.agent_connections set check_expires_at=now() where id=%s", (connection["id"],))
    assert client.post(agents + "/check", json={"code": expiring["code"]}, headers=agent).status_code == 404
    assert status(expiring, owner).json()["status"] == "expired"


def test_workspaces_notes_storage_and_reminders(setup, db_admin, monkeypatch):
    client, identities = setup
    files = {}

    def fake_storage(method, key, *, payload=None):
        if method == "POST":
            files[key] = payload
        if method == "DELETE":
            files.pop(key, None)
        return httpx.Response(200, content=files.get(key, b""))

    monkeypatch.setattr(workspace_notes, "storage", fake_storage)
    monkeypatch.setattr("backend.routes.notification_jobs.storage", fake_storage)
    monkeypatch.setattr(settings, "cron_secret", "test-only")
    monkeypatch.setattr(settings, "brevo_api_key", "test-only")
    monkeypatch.setattr(settings, "email_from", "neuranote@example.com")

    first = client.post(BASE + "/organizations", json={"name": "Equipe A"}, headers=headers("ana")).json()
    other = client.post(BASE + "/organizations", json={"name": "Equipe B"}, headers=headers("caio")).json()
    org = f"{BASE}/organizations/{first['id']}"
    scoped = {"organization_id": first["id"]}
    assert client.delete(BASE + "/users/me", headers=headers("ana")).status_code == 409

    invitation = client.post(org + "/invites", json={"email": "bia@example.com", "role": "viewer"}, headers=headers("ana"))
    assert invitation.status_code == 201, invitation.text
    token = invitation.json()["token"]
    accept = BASE + "/organizations/invites/accept"
    assert client.post(accept, json={"token": token}, headers=headers("caio")).status_code == 404
    assert client.post(accept, json={"token": token}, headers=headers("bia")).status_code == 200
    assert client.post(accept, json={"token": token}, headers=headers("bia")).status_code == 404
    notes = BASE + "/notes"
    assert client.post(notes, params=scoped, json={"title": "Proibida"}, headers=headers("bia")).status_code == 403

    result = client.post(notes, params=scoped, json={"title": "Pesquisa", "content": "Veja [[Referências]]"}, headers=headers("ana"))
    assert result.status_code == 201, result.text
    note = result.json()
    assert len(note["connections"]) == 1
    note_url = notes + "/" + note["id"]
    assert client.get(notes, params=scoped, headers=headers("bia")).status_code == 200
    assert client.get(note_url, params=scoped, headers=headers("caio")).status_code == 404
    assert client.get(note_url, params={"organization_id": other["id"]}, headers=headers("caio")).status_code == 404
    personal = client.post(notes, json={"title": "Privada"}, headers=headers("ana")).json()
    private_url = notes + "/" + personal["id"]
    assert client.get(private_url, headers=headers("bia")).status_code == 404
    assert client.post(note_url + "/links", params=scoped, json={"target_id": personal["id"]}, headers=headers("ana")).status_code == 404

    role = org + "/members/" + str(identities["bia"].id)
    assert client.patch(role, json={"role": "developer"}, headers=headers("ana")).status_code == 204
    assert client.delete(note_url, params=scoped, headers=headers("bia")).status_code == 403
    uploaded = client.post(note_url + "/files", params=scoped, files={"file": ("amostra.txt", b"IFMG")}, headers=headers("bia"))
    assert uploaded.status_code == 201, uploaded.text
    file_url = note_url + "/files/" + uploaded.json()["attachments"][0]["id"]
    assert client.get(file_url, params=scoped, headers=headers("bia")).content == b"IFMG"
    assert client.get(file_url, params=scoped, headers=headers("caio")).status_code == 404

    before = (datetime.now(UTC) - timedelta(minutes=3)).isoformat()
    task_data = {"description": "Apresentar", "due_date": before}
    saved = client.post(note_url + "/tasks", params=scoped, json=task_data, headers=headers("bia"))
    assert saved.status_code == 201, saved.text
    task = saved.json()["tasks"][0]
    task_url = note_url + "/tasks/" + task["id"]
    provider_calls = []

    def fake_brevo(delivery, current_task):
        provider_calls.append((delivery["kind"], delivery["email"], delivery["id"]))
        if current_task and delivery["email"] == "bia@example.com" and delivery["attempts"] == 1:
            return "retry", None
        return "sent", "provider-test"

    monkeypatch.setattr(notifications, "send_email", fake_brevo)
    job = BASE + "/internal/notifications"
    cron = {"Authorization": "Bearer test-only"}
    assert client.post(job).status_code == 401
    first_send = client.post(job, headers=cron)
    assert first_send.status_code == 200, first_send.text
    assert {email for kind, email, _ in provider_calls if kind == "reminder"} == {"ana@example.com", "bia@example.com"}
    db_admin.execute("update neuranote.deliveries set next_attempt=now() where status='pending'")
    assert client.post(job, headers=cron).status_code == 200
    assert client.post(job, headers=cron).status_code == 200
    retries = [key for kind, email, key in provider_calls if kind == "reminder" and email == "bia@example.com"]
    assert len(retries) == 2 and len(set(retries)) == 1

    later = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    assert client.put(task_url, params=scoped, json={**task_data, "due_date": later}, headers=headers("bia")).status_code == 200
    assert client.put(task_url, params=scoped, json={**task_data, "completed": True}, headers=headers("bia")).status_code == 200
    assert client.post(job, headers=cron).status_code == 200
    assert len([item for item in provider_calls if item[0] == "reminder"]) == 3
    assert client.delete(task_url, params=scoped, headers=headers("bia")).status_code == 200
    assert db_admin.execute(
        "select count(*) from neuranote.deliveries where kind='reminder' and task_id is null and status='sent'"
    ).fetchone()[0] == 2
    assert client.delete(file_url, params=scoped, headers=headers("ana")).status_code == 200
    assert client.post(job, headers=cron).status_code == 200
    assert not files
    member = identities["bia"].id
    assert client.post(org + "/transfer/" + str(member), headers=headers("ana")).status_code == 204
    assert client.delete(org, headers=headers("ana")).status_code == 403
    assert client.delete(org, headers=headers("bia")).status_code == 204
