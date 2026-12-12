from base64 import b64encode
from datetime import UTC, datetime, timedelta
from html import escape

import httpx

from backend.config import settings

RETRY_WINDOW = timedelta(minutes=25)


def post_transactional_email(payload):
    return httpx.post(
        "https://api.brevo.com/v3/smtp/email",
        headers={"api-key": settings.brevo_api_key}, json=payload, timeout=5,
    )


def send_graph_email(recipient: str, image: bytes):
    response = post_transactional_email({
        "sender": {"name": "NeuraNote", "email": settings.email_from},
        "to": [{"email": recipient}],
        "subject": "Seu grafo de conhecimento do NeuraNote",
        "textContent": "Segue em anexo o grafo de conhecimento que você exportou no NeuraNote.",
        "attachment": [{"name": "neuranote-grafo.png", "content": b64encode(image).decode("ascii")}],
    })
    response.raise_for_status()


def enqueue_reminders(db):
    # Congela a lista de destinatários quando o prazo é processado.
    due = db.execute(
        """select id, occurrence, note_id from neuranote.tasks
           where not completed and not queued and due_date <= now()
           order by due_date limit 20 for update skip locked"""
    ).fetchall()
    for task in due:
        db.execute(
            """insert into neuranote.deliveries(kind,occurrence,recipient_id,task_id)
               select 'reminder', %s, p.id, %s
               from neuranote.notes n
               left join neuranote.organizations o on o.id=n.organization_id
               join neuranote.profiles p on p.id in (n.owner_id,o.admin_id)
                 or p.id in (select user_id from neuranote.members where organization_id=o.id)
               where n.id=%s
               on conflict (kind,occurrence,recipient_id) do update set status='pending', next_attempt=now()
               where neuranote.deliveries.status='cancelled' and neuranote.deliveries.first_attempt is null""",
            (task["occurrence"], task["id"], task["note_id"]),
        )
        db.execute("update neuranote.tasks set queued=true where id=%s", (task["id"],))


def task_for_recipient(db, delivery):
    # O bloqueio da tarefa impede envio simultâneo à gravação de um prazo diferente.
    return db.execute(
        """select t.description, n.title
           from neuranote.tasks t join neuranote.notes n on n.id=t.note_id
           left join neuranote.organizations o on o.id=n.organization_id
           where t.id=%s and t.occurrence=%s and not t.completed and t.due_date <= now()
             and (%s in (n.owner_id, o.admin_id) or exists (
                select 1 from neuranote.members where organization_id=o.id and user_id=%s))
           for update of t""",
        (delivery["task_id"], delivery["occurrence"], delivery["recipient_id"], delivery["recipient_id"]),
    ).fetchone()


def send_email(delivery, task):
    link = escape(settings.app_url, quote=True)
    if task:
        subject = "Uma tarefa do NeuraNote venceu"
        body = f"<p>{escape(task['description'])}</p><p>Nota: {escape(task['title'])}</p>"
    else:
        subject = "Boas-vindas ao NeuraNote"
        body = "<p>Sua conta está pronta. Crie sua primeira nota para começar.</p>"
    payload = {
        "sender": {"name": "NeuraNote", "email": settings.email_from},
        "subject": subject,
        "htmlContent": f'{body}<p><a href="{link}">Abrir NeuraNote</a></p>',
        "headers": {"idempotencyKey": str(delivery["id"])},
        "messageVersions": [{"to": [{"email": delivery["email"]}]}],
    }
    try:
        response = post_transactional_email(payload)
    except httpx.RequestError:
        return "retry", None
    if response.is_success:
        data = response.json()
        return "sent", (data.get("messageIds") or [data.get("messageId")])[0]
    if response.status_code == 400 and response.json().get("code") == "duplicate_parameter":
        return "sent", None
    if response.status_code in {408, 425, 429} or response.status_code >= 500:
        return "retry", None
    return "failed", None


def process_delivery(db, delivery_id):
    # Salva o início da janela de idempotência antes de chamar o provedor.
    with db.transaction():
        delivery = db.execute(
            """update neuranote.deliveries d set attempts=attempts+1, first_attempt=coalesce(first_attempt,now())
               from neuranote.profiles p where d.id=%s and d.status='pending' and p.id=d.recipient_id
               returning d.*, p.email""", (delivery_id,),
        ).fetchone()
    if not delivery:
        return "skipped"
    with db.transaction():
        task = task_for_recipient(db, delivery) if delivery["task_id"] else None
        current = db.execute(
            "select status from neuranote.deliveries where id=%s for update", (delivery_id,),
        ).fetchone()
        if not current or current["status"] != "pending":
            return "skipped"
        if delivery["kind"] == "reminder" and not task:
            status, provider_id = "cancelled", None
        elif datetime.now(UTC) - delivery["first_attempt"] >= RETRY_WINDOW:
            status, provider_id = "failed", None
        else:
            status, provider_id = send_email(delivery, task)
        delay = min(2 ** min(delivery["attempts"], 3), 8)
        db.execute(
            """update neuranote.deliveries set status=%s, provider_id=%s,
               next_attempt=now() + make_interval(mins => %s) where id=%s""",
            ("pending" if status == "retry" else status, provider_id, delay, delivery_id),
        )
    return status
