"""Institutions (ROR + Wikidata) and supervisors (ORCID + Crossref authors)."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.clients import search_crossref_authors, search_orcid, search_ror, search_wikidata
from app.database import get_db
from app.models import Institution, User
from app.security import get_current_user

router = APIRouter(tags=["directory"])


@router.get("/api/institutions")
def list_institutions(q: str = Query(..., min_length=1),
                      db: Session = Depends(get_db),
                      current: User = Depends(get_current_user)):
    items, statuses = [], []
    for fn in (search_ror, search_wikidata):
        try:
            found, st = fn(q)
        except Exception as exc:  # noqa: BLE001
            found, st = [], {"source": fn.__name__, "status": "error", "reason": str(exc), "count": 0}
        statuses.append(st)
        items.extend(found)
    seen, out = set(), []
    for item in items:
        key = (item.get("ror_id") or item.get("wikidata_id") or item.get("name") or "").lower()
        if key and key in seen:
            continue
        seen.add(key)
        out.append(item)
        inst = Institution(name=item.get("name") or "(unknown)",
                           ror_id=item.get("ror_id"), wikidata_id=item.get("wikidata_id"),
                           country=item.get("country"), website=item.get("website"),
                           types=item.get("types") or [])
        db.add(inst)
    db.commit()
    return {"institutions": out, "sources": statuses}


@router.get("/api/supervisors")
def list_supervisors(q: str = Query(..., min_length=1),
                     current: User = Depends(get_current_user)):
    items, statuses = [], []
    for fn in (search_orcid, search_crossref_authors):
        try:
            found, st = fn(q)
        except Exception as exc:  # noqa: BLE001
            found, st = [], {"source": fn.__name__, "status": "error", "reason": str(exc), "count": 0}
        statuses.append(st)
        items.extend(found)
    seen, out = set(), []
    for item in items:
        key = (item.get("orcid") or item.get("name") or "").lower()
        if key and key in seen:
            continue
        seen.add(key)
        out.append(item)
    return {"supervisors": out, "sources": statuses,
            "note": "ORCID search returns iDs only; names/affiliations come from a "
                    "second /record call per researcher."}
