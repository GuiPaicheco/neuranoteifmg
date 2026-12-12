from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from psycopg import OperationalError
from psycopg_pool import PoolTimeout

from backend.config import settings
from backend.database import pool
from backend.routes import accounts, agents, graph, workspaces, workspace_notes
from backend.routes.notification_jobs import router as jobs


@asynccontextmanager
async def lifespan(app: FastAPI):
    pool.open()
    try:
        yield
    finally:
        pool.close()


app = FastAPI(title="NeuraNote API", version="2.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=settings.allowed_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-NeuraNote-Participant"],
)

for router in (accounts.router, workspaces.router, workspace_notes.router, agents.router, graph.router, jobs):
    app.include_router(router, prefix="/api/v1")


@app.get("/health")
def health():
    try:
        with pool.connection(timeout=3) as db:
            db.execute("select 1 from neuranote.profiles limit 1")
    except (OperationalError, PoolTimeout) as exc:
        raise HTTPException(503, "Banco indisponível") from exc
    return {"status": "ok"}
