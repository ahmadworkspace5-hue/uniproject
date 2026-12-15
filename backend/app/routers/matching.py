"""Matching and eligibility endpoints."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.agents.eligibility import EligibilityAgent
from app.agents.matching import MatchingAgent
from app.database import get_db
from app.models import Opportunity, ResearcherProfile, User
from app.schemas import EligibilityIn, MatchIn
from app.security import get_current_user
from app.serializers import opp_to_dict, profile_to_dict

router = APIRouter(tags=["matching"])


def _resolve_profile(db: Session, user: User, payload) -> dict:
    if payload.profile:
        return dict(payload.profile)
    profile_id = getattr(payload, "profile_id", None)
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
        raise HTTPException(status_code=404, detail="No researcher profile found")
    return profile_to_dict(profile)


@router.post("/api/match")
def match(payload: MatchIn, db: Session = Depends(get_db),
          current: User = Depends(get_current_user)):
    profile = _resolve_profile(db, current, payload)
    query = db.query(Opportunity)
    if payload.opportunity_ids:
        query = query.filter(Opportunity.id.in_(payload.opportunity_ids))
    opportunities = [opp_to_dict(o) for o in query.limit(200).all()]
    result = MatchingAgent().run_safe(
        {"profile": profile, "opportunities": opportunities, "method": payload.method},
        db=db)
    return {"matches": result["data"].get("matches", []),
            "method_note": "Embeddings are used when sentence-transformers is installed; "
                           "otherwise TF-IDF similarity is used."}


@router.post("/api/eligibility")
def eligibility(payload: EligibilityIn, db: Session = Depends(get_db),
                current: User = Depends(get_current_user)):
    profile = _resolve_profile(db, current, payload)
    requirements = dict(payload.requirements or {})
    if payload.opportunity_id:
        opp = db.query(Opportunity).filter(Opportunity.id == payload.opportunity_id).first()
        if not opp:
            raise HTTPException(status_code=404, detail="Opportunity not found")
        requirements = {**(opp.requirements or {}), **requirements}
    result = EligibilityAgent().run_safe(
        {"profile": profile, "requirements": requirements}, db=db)
    return result["data"]
