"""Master Orchestrator endpoint."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.agents.orchestrator import MasterOrchestrator
from app.database import get_db
from app.models import Application, Deadline, ResearcherProfile, User
from app.schemas import OrchestrateIn
from app.security import get_current_user
from app.serializers import app_to_dict, deadline_to_dict, profile_to_dict

router = APIRouter(tags=["orchestrator"])


@router.post("/api/orchestrate")
def orchestrate(payload: OrchestrateIn, db: Session = Depends(get_db),
                current: User = Depends(get_current_user)):
    profile = {}
    if payload.profile_id:
        p = db.query(ResearcherProfile).filter(
            ResearcherProfile.id == payload.profile_id,
            ResearcherProfile.user_id == current.id).first()
        if p:
            profile = profile_to_dict(p)
    else:
        p = (db.query(ResearcherProfile)
             .filter(ResearcherProfile.user_id == current.id)
             .order_by(ResearcherProfile.id.desc()).first())
        if p:
            profile = profile_to_dict(p)
    applications = [app_to_dict(a) for a in db.query(Application).filter(
        Application.user_id == current.id).all()]
    deadlines = [deadline_to_dict(d) for d in db.query(Deadline).filter(
        Deadline.user_id == current.id).all()]
    result = MasterOrchestrator().run_safe({
        "goal": payload.goal, "profile": profile,
        "keywords": payload.keywords, "topic": payload.topic,
        "type": payload.type, "country": payload.country,
        "limit": payload.limit, "requirements": payload.requirements or {},
        "supervisor": payload.supervisor or {},
        "total_budget": payload.total_budget,
        "duration_months": payload.duration_months,
        "applications": applications, "deadlines": deadlines, "db": db,
    }, db=db)
    return {"goal": payload.goal, "run_id": result.get("run_id"),
            "status": result["status"], "summary": result.get("summary"),
            "sections": result["data"]["sections"],
            "sources": result.get("sources", [])}
