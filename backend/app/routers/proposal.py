"""Proposal generation, budget, novelty, outreach drafts.

Outreach is DRAFT-ONLY: there is no endpoint that sends email. Email is
only ever sent if SMTP is configured AND the user explicitly approves —
and no such send endpoint exists in this build.
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.agents.communication import build_outreach_draft
from app.agents.proposal_budget import ProposalBudgetAgent
from app.clients import search_publications
from app.database import get_db
from app.models import Proposal, ResearcherProfile, User
from app.proposal import assess_novelty, estimate_budget
from app.schemas import BudgetIn, NoveltyIn, OutreachIn, ProposalIn
from app.security import get_current_user
from app.serializers import profile_to_dict

router = APIRouter(tags=["proposal"])


def _resolve_profile(db: Session, user: User, profile_id, inline) -> dict:
    if inline:
        return dict(inline)
    profile = None
    if profile_id:
        profile = db.query(ResearcherProfile).filter(
            ResearcherProfile.id == profile_id,
            ResearcherProfile.user_id == user.id).first()
    else:
        profile = (db.query(ResearcherProfile)
                   .filter(ResearcherProfile.user_id == user.id)
                   .order_by(ResearcherProfile.id.desc()).first())
    if not profile:
        return {}
    return profile_to_dict(profile)


@router.post("/api/proposal/generate")
def generate_proposal_endpoint(payload: ProposalIn, db: Session = Depends(get_db),
                               current: User = Depends(get_current_user)):
    profile = _resolve_profile(db, current, payload.profile_id, payload.profile)
    literature, _statuses = search_publications(payload.query or payload.topic,
                                                payload.limit)
    result = ProposalBudgetAgent().run_safe(
        {"topic": payload.topic, "profile": profile, "literature": literature},
        db=db)
    proposal = result["data"]["proposal"]
    record = Proposal(user_id=current.id, topic=payload.topic,
                      content=proposal.get("sections", {}),
                      budget={}, generated_by=proposal.get("generated_by", "template"))
    db.add(record)
    db.commit()
    db.refresh(record)
    return {"proposal_id": record.id, **proposal}


@router.post("/api/proposal/budget")
def budget_endpoint(payload: BudgetIn, current: User = Depends(get_current_user)):
    return estimate_budget(total=payload.total, duration_months=payload.duration_months,
                           personnel=payload.personnel, equipment=payload.equipment,
                           travel=payload.travel)


@router.post("/api/novelty/assess")
def novelty_endpoint(payload: NoveltyIn, current: User = Depends(get_current_user)):
    similar, statuses = search_publications(payload.topic, payload.limit)
    result = assess_novelty(payload.topic, similar)
    result["sources"] = statuses
    return result


@router.post("/api/outreach/draft")
def outreach_draft(payload: OutreachIn, db: Session = Depends(get_db),
                   current: User = Depends(get_current_user)):
    profile = _resolve_profile(db, current, payload.profile_id, payload.profile)
    draft = build_outreach_draft(payload.supervisor, profile, payload.purpose)
    return {"draft": draft, "sent": False,
            "note": "Draft only — no email has been sent. There is no endpoint "
                    "that sends email without explicit user approval and SMTP configuration."}
