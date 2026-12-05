import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid4
from urllib.parse import urlsplit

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
        db.execute("create schema auth; create schema storage")
        db.execute("""create table auth.users (
            id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
            create table storage.buckets (id text, name text, public boolean, file_size_limit integer)""")
        db.execute("create role anon; create role authenticated")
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
