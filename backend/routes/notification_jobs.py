import logging
from secrets import compare_digest

from fastapi import APIRouter, Header, HTTPException

from backend.config import settings
from backend.database import pool
from backend.services.notifications import enqueue_reminders, process_delivery
from backend.services.storage import storage

router = APIRouter(prefix="/internal", tags=["Agendamento"])
logger = logging.getLogger(__name__)
JOB_LOCK = 40235451


@router.post("/notifications")
def dispatch(authorization: str = Header(default="")):
    expected = f"Bearer {settings.cron_secret}"
    if not settings.cron_secret or not compare_digest(authorization.encode(), expected.encode()):
        raise HTTPException(401, "Chamada não autorizada")
    with pool.connection() as db:
        # O pool usa conexão de sessão. Um job ativo evita duas chamadas simultâneas ao Brevo.
        with db.transaction():
            acquired = db.execute("select pg_try_advisory_lock(%s) as acquired", (JOB_LOCK,)).fetchone()
        if not acquired["acquired"]:
            return {"status": "busy"}
        try:
            with db.transaction():
                enqueue_reminders(db)
                deliveries = db.execute(
                    """select id from neuranote.deliveries where status='pending' and next_attempt <= now()
                       order by next_attempt limit 8"""
                ).fetchall()
                files = db.execute("select id from neuranote.storage_cleanup limit 2").fetchall()
            statuses = []
            if settings.brevo_api_key and settings.email_from:
                statuses = [process_delivery(db, row["id"]) for row in deliveries]
            for row in files:
                try:
                    storage("DELETE", row["id"])
                except HTTPException:
                    logger.warning("Limpeza de anexo pendente")
                    continue
                with db.transaction():
                    db.execute("delete from neuranote.storage_cleanup where id=%s", (row["id"],))
            logger.info("Processamento de notificações: %s", statuses)
            return {"processed": len(statuses), "failed": statuses.count("failed")}
        finally:
            with db.transaction():
                db.execute("select pg_advisory_unlock(%s)", (JOB_LOCK,))
