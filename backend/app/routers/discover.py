"""Discovery + opportunities.

POST /api/discover/funding — aggregates the VERIFIED funding sources
(NSF, NIH, Grants.gov) and adds link-out records for PARTIAL sources.
GET /api/opportunities — public stored opportunities with filters + pagination.
GET /api/opportunities/{id} — one opportunity.
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.agents.discovery import DiscoveryAgent
from app.database import get_db
from app.models import Opportunity, User
from app.schemas import DiscoverIn
from app.security import get_current_user
from app.serializers import opp_to_dict

router = APIRouter(tags=["discovery"])


@router.post("/api/discover/funding")
def discover_funding(payload: DiscoverIn, db: Session = Depends(get_db),
                     current: User = Depends(get_current_user)):
    result = DiscoveryAgent().run_safe(payload.model_dump(), db=db)
    stored = []
    for item in result["data"].get("opportunities", []):
        existing = db.query(Opportunity).filter(
            Opportunity.source == item["source"],
            Opportunity.external_id == item["external_id"]).first()
        if existing:
            stored.append(existing)
            continue
        opp = Opportunity(
            source=item["source"], external_id=item["external_id"],
            title=item.get("title") or "(untitled)",
            type=item.get("type"), description=item.get("description"),
            funder=item.get("funder"), country=item.get("country"),
            amount=str(item.get("amount")) if item.get("amount") else None,
            deadline=item.get("deadline"), source_url=item["source_url"],
            verified_at=item["verified_at"], is_link_out=item.get("is_link_out", False),
            note=item.get("note"), requirements=item.get("requirements") or {},
            raw_payload=item.get("raw_payload") or {},
        )
        db.add(opp)
        db.commit()
        db.refresh(opp)
        stored.append(opp)
    return {"opportunities": [opp_to_dict(o) for o in stored],
            "sources": result["data"].get("sources", []),
            "status": result["status"]}


@router.get("/api/opportunities")
def list_opportunities(q: str | None = None, type: str | None = None,
                       country: str | None = None, source: str | None = None,
                       skip: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=100),
                       db: Session = Depends(get_db)):
    query = db.query(Opportunity)
    if q:
        query = query.filter(Opportunity.title.ilike(f"%{q}%"))
    if type:
        query = query.filter(Opportunity.type == type)
    if country:
        query = query.filter(Opportunity.country.ilike(f"%{country}%"))
    if source:
        query = query.filter(Opportunity.source == source)
    total = query.count()
    items = query.offset(skip).limit(limit).all()
    return {"total": total, "skip": skip, "limit": limit,
            "opportunities": [opp_to_dict(o) for o in items]}


@router.get("/api/opportunities/{opp_id}")
def get_opportunity(opp_id: int, db: Session = Depends(get_db)):
    opp = db.query(Opportunity).filter(Opportunity.id == opp_id).first()
    if not opp:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    return opp_to_dict(opp)
