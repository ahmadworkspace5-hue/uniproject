"""Research Grant Platform — FastAPI backend.

Run:  pip install -r requirements.txt
      uvicorn app.main:app --reload --port 8000
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.database import Base, SessionLocal, engine
from app.migrations import ensure_columns
from app.routers import auth, discover, documents, institutions, journey, management, matching, orchestrate, profile, proposal, publications, sources
from app.scheduler import start_scheduler, stop_scheduler
from app.seed import seed_all


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_columns(engine)
    db = SessionLocal()
    try:
        seed_all(db)
    finally:
        db.close()
    start_scheduler()
    yield
    stop_scheduler()


app = FastAPI(
    title="Research Grant Platform",
    description="Autonomous AI Research Opportunity & Grant Acquisition Platform. "
                "Free and open-source only; no paid APIs, no API keys required.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(sources.router)
app.include_router(discover.router)
app.include_router(profile.router)
app.include_router(publications.router)
app.include_router(institutions.router)
app.include_router(matching.router)
app.include_router(proposal.router)
app.include_router(management.router)
app.include_router(orchestrate.router)
app.include_router(journey.router)
app.include_router(documents.router)


@app.get("/")
def root():
    return {"status": "ok", "service": "research-grant-platform"}
