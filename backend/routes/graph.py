import httpx
from fastapi import APIRouter, Depends, HTTPException, UploadFile

from backend.config import settings
from backend.middleware.auth import Identity, current_user
from backend.services.notifications import send_graph_email

router = APIRouter(prefix="/graph", tags=["graph"])
MAX_IMAGE_BYTES = 5 * 1024 * 1024
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


@router.post("/email", status_code=204)
def email_graph(image: UploadFile, user: Identity = Depends(current_user)):
    if image.content_type != "image/png":
        raise HTTPException(415, "A imagem do grafo precisa estar em formato PNG.")
    data = image.file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "A imagem do grafo excede o limite de 5 MB.")
    if not data.startswith(PNG_SIGNATURE):
        raise HTTPException(415, "A imagem do grafo precisa estar em formato PNG.")
    if not settings.brevo_api_key or not settings.email_from:
        raise HTTPException(503, "O envio de e-mails está temporariamente indisponível.")
    try:
        send_graph_email(user.email, data)
    except httpx.HTTPError as exc:
        raise HTTPException(502, "Não foi possível enviar o e-mail. Tente novamente.") from exc
