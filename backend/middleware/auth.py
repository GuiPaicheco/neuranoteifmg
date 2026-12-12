from dataclasses import dataclass
from uuid import UUID

import httpx
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from backend.config import settings

bearer = HTTPBearer(auto_error=False)
AGENT_TOKEN_PREFIX = "nn_agent_"


@dataclass(frozen=True)
class Identity:
    id: UUID
    email: str
    agent_name: str | None = None
    agent_id: UUID | None = None
    participant_id: UUID | None = None
    participant_name: str | None = None


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not credentials or credentials.credentials.startswith(AGENT_TOKEN_PREFIX):
        raise HTTPException(401, "Entre para continuar")
    try:
        response = httpx.get(
            f"{settings.supabase_url}/auth/v1/user",
            headers={
                "apikey": settings.supabase_publishable_key,
                "Authorization": f"Bearer {credentials.credentials}",
            },
            timeout=8,
        )
    except httpx.RequestError as exc:
        raise HTTPException(503, "Autenticação temporariamente indisponível") from exc
    if response.status_code >= 500:
        raise HTTPException(503, "Autenticação temporariamente indisponível")
    if not response.is_success:
        raise HTTPException(401, "Sessão inválida ou expirada")
    user = response.json()
    if not user.get("email_confirmed_at") or not user.get("email"):
        raise HTTPException(403, "Confirme seu e-mail para continuar")
    return Identity(UUID(user["id"]), user["email"].lower())
