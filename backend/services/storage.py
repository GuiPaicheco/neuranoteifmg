import httpx
from fastapi import HTTPException

from backend.config import settings


def storage(method, object_id, *, payload=None):
    if not settings.supabase_secret_key:
        raise HTTPException(503, "Armazenamento ainda não configurado")
    base = f"{settings.supabase_url}/storage/v1/object"
    headers = {"apikey": settings.supabase_secret_key, "Content-Type": "application/octet-stream"}
    if method == "DELETE":
        endpoint = f"{base}/{settings.storage_bucket}"
        headers["Content-Type"] = "application/json"
        options = {"json": {"prefixes": [str(object_id)]}}
    else:
        namespace = "authenticated/" if method == "GET" else ""
        endpoint = f"{base}/{namespace}{settings.storage_bucket}/{object_id}"
        options = {"content": payload}
    try:
        result = httpx.request(method, endpoint, headers=headers, timeout=20, **options)
    except httpx.RequestError as exc:
        raise HTTPException(502, "Armazenamento temporariamente indisponível") from exc
    if result.status_code == 404 and method == "GET":
        raise HTTPException(404, "Arquivo indisponível")
    if not result.is_success:
        raise HTTPException(502, "Não foi possível acessar o armazenamento")
    return result
