"""Publications: search + analytics (real records only)."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.agents.publication import PublicationAgent, compute_analytics
from app.clients import search_publications
from app.database import get_db
from app.models import Publication, User
from app.security import get_current_user
from app.serializers import pub_to_dict

router = APIRouter(prefix="/api/publications", tags=["publications"])


@router.get("/search")
def search_publications_endpoint(q: str = Query(..., min_length=1),
                                 limit: int = Query(10, ge=1, le=50),
                                 db: Session = Depends(get_db),
                                 current: User = Depends(get_current_user)):
    items, statuses = search_publications(q, limit)
    stored = []
    for item in items:
        existing = None
        if item.get("doi"):
            existing = db.query(Publication).filter(Publication.doi == item["doi"]).first()
        if existing is None:
            existing = db.query(Publication).filter(Publication.title == item.get("title")).first()
        if existing:
            stored.append(existing)
            continue
        pub = Publication(doi=item.get("doi"), title=item.get("title") or "(untitled)",
                          authors=item.get("authors") or [], year=item.get("year"),
                          venue=item.get("venue"), abstract=item.get("abstract"),
                          citation_count=item.get("citation_count") or 0,
                          source=item.get("source"), url=item.get("url"),
                          raw_payload={})
        db.add(pub)
        db.commit()
        db.refresh(pub)
        stored.append(pub)
    return {"publications": [pub_to_dict(p) for p in stored],
            "sources": statuses,
            "note": "OpenAlex and Semantic Scholar return HTTP 429 on shared IPs; "
                    "their failures are reported in sources, not hidden."}


@router.get("/analytics")
def analytics(q: str = Query("machine learning"), limit: int = Query(20, ge=1, le=50),
              db: Session = Depends(get_db),
              current: User = Depends(get_current_user)):
    items, statuses = search_publications(q, limit)
    return {**compute_analytics(items), "sources": statuses, "query": q}
