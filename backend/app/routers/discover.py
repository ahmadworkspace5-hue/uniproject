"""Discovery + opportunities.

POST /api/discover/funding — aggregates the VERIFIED funding sources
(NSF, NIH, Grants.gov) and adds link-out records for PARTIAL sources.
GET /api/opportunities — public stored opportunities with filters + pagination.
GET /api/opportunities/{id} — one opportunity.
"""
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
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


def _deadline_date(value):
    if not value:
        return None
    text = str(value).strip()[:10]
    for fmt in ("%Y-%m-%d", "%m/%d/%Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def _is_past_award(opp) -> bool:
    req = opp.requirements or {}
    return req.get("kind") == "past_award" or (opp.source or "").lower() in ("nsf", "nih")


@router.get("/api/opportunities")
def list_opportunities(q: str | None = None, type: str | None = None,
                       country: str | None = None, source: str | None = None,
                       open_only: bool = False,
                       exclude_past_awards: bool = False,
                       deadline_within_days: int | None = Query(None, ge=1, le=3650),
                       sort: str = Query("relevance",
                                         pattern="^(relevance|deadline|newest|title)$"),
                       skip: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=100),
                       db: Session = Depends(get_db)):
    """Stored opportunities with real filters.

    q searches title, description and funder (not title only).
    open_only drops listings whose deadline has passed.
    exclude_past_awards drops NSF/NIH already-funded award records.
    deadline_within_days keeps only deadlines inside that window.
    sort: relevance (default order), deadline (soonest first, no
    deadline last), newest (latest verified first), title (A-Z).
    """
    query = db.query(Opportunity)
    if q:
        like = f"%{q}%"
        query = query.filter(or_(
            Opportunity.title.ilike(like),
            Opportunity.description.ilike(like),
            Opportunity.funder.ilike(like),
        ))
    if type:
        query = query.filter(Opportunity.type == type)
    if country:
        query = query.filter(Opportunity.country.ilike(f"%{country}%"))
    if source:
        query = query.filter(Opportunity.source == source)
    items = query.all()
    today = date.today()
    if exclude_past_awards:
        items = [o for o in items if not _is_past_award(o)]
    if open_only:
        items = [o for o in items
                 if (_deadline_date(o.deadline) is None
                     or _deadline_date(o.deadline) >= today)]
    if deadline_within_days:
        items = [o for o in items
                 if _deadline_date(o.deadline) is not None
                 and today <= _deadline_date(o.deadline)
                 and (_deadline_date(o.deadline) - today).days <= deadline_within_days]
    if sort == "deadline":
        items.sort(key=lambda o: (_deadline_date(o.deadline) is None,
                                  _deadline_date(o.deadline) or date.max))
    elif sort == "newest":
        items.sort(key=lambda o: (o.verified_at or "", o.id or 0), reverse=True)
    elif sort == "title":
        items.sort(key=lambda o: (o.title or "").lower())
    total = len(items)
    page = items[skip:skip + limit]
    return {"total": total, "skip": skip, "limit": limit,
            "opportunities": [opp_to_dict(o) for o in page]}


@router.get("/api/opportunities/{opp_id}")
def get_opportunity(opp_id: int, db: Session = Depends(get_db)):
    opp = db.query(Opportunity).filter(Opportunity.id == opp_id).first()
    if not opp:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    return opp_to_dict(opp)
