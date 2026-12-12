from base64 import b64decode
from uuid import uuid4

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.config import settings
from backend.middleware.auth import Identity, current_user
from backend.routes import graph
from backend.services import notifications

PNG = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=")


def test_graph_email_uses_confirmed_account_address(monkeypatch):
    app = FastAPI()
    app.include_router(graph.router)
    client = TestClient(app)
    image = {"image": ("graph.png", PNG, "image/png")}
    messages = []

    def provider(payload):
        messages.append(payload)
        return httpx.Response(201, request=httpx.Request("POST", "https://api.brevo.com/v3/smtp/email"))

    monkeypatch.setattr(settings, "brevo_api_key", "test")
    monkeypatch.setattr(settings, "email_from", "sender@example.com")
    monkeypatch.setattr(notifications, "post_transactional_email", provider)

    assert client.post("/graph/email", files=image).status_code == 401
    app.dependency_overrides[current_user] = lambda: Identity(uuid4(), "account@example.com")
    assert client.post("/graph/email", files={"image": ("graph.png", b"invalid", "image/png")}).status_code == 415
    assert not messages

    response = client.post("/graph/email", files=image, data={"email": "other@example.com"})
    assert response.status_code == 204
    message, = messages
    assert message["to"] == [{"email": "account@example.com"}]
    attachment, = message["attachment"]
    assert attachment["name"] == "neuranote-grafo.png"
    assert b64decode(attachment["content"]) == PNG
