"""Student journey endpoints.

Flow: detailed profile -> confirmed understanding -> personalized search
grouped Best Match / Partial Match / Not for Your Profile (the last
group stays hidden until the student asks to explore beyond the
profile) -> Start Application workspace (checklist, proposal, budget,
email draft, supervisors) -> daily check-ins -> reminders -> mark
Submitted with the confirmation reference from the official portal ->
tracking to accepted / rejected / waitlisted.

Submission itself always happens on the official portal; this platform
never submits and never sends email. Discovery and supervisor lookup
use the existing free sources and report their statuses honestly.
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agents.communication import build_outreach_draft
from app.agents.discovery import DiscoveryAgent
from app.clients import search_crossref_authors, search_orcid, search_publications
from app.database import get_db
from app.journey import (
    CHECKIN_STATUSES,
    CHECKLIST_STATUSES,
    STATUS_TRANSITIONS,
    _checklist_progress,
    build_reminders,
    default_checklist,
    generate_keywords,
    next_step,
    profile_completeness,
    score_opportunity,
    understanding_summary,
)
from app.models import (
    Application,
    CheckIn,
    Communication,
    Opportunity,
    OpportunityFeedback,
    Proposal,
    ResearcherProfile,
    User,
)
from app.proposal import estimate_budget, generate_proposal
from app.security import get_current_user
from app.serializers import (
    app_to_dict,
    checkin_to_dict,
    comm_to_dict,
    feedback_to_dict,
    opp_to_dict,
    profile_to_dict,
    proposal_to_dict,
)

router = APIRouter(prefix="/api/journey", tags=["journey"])


# --------------------------------------------------------------- payloads
class SearchIn(BaseModel):
    include_beyond_profile: bool = False
    limit: int = Field(default=30, ge=1, le=100)


class FeedbackIn(BaseModel):
    opportunity_id: int
    action: str  # saved|rejected
    reason: str | None = None


class StartApplicationIn(BaseModel):
    opportunity_id: int


class ChecklistItemIn(BaseModel):
    key: str
    label: str
    status: str = "pending"
    note: str | None = None
    kind: str | None = None
    source: str | None = None


class ChecklistIn(BaseModel):
    checklist: list[ChecklistItemIn]


class CheckInIn(BaseModel):
    status: str  # done|not_done|stuck
    note: str | None = None
    date: str | None = None
    checkin_date: str | None = None


class ProposalIn(BaseModel):
    topic: str | None = None


class BudgetIn(BaseModel):
    total: float | None = None
    duration_months: int = 12
    personnel: float | None = None
    equipment: float | None = None
    travel: float | None = None


class EmailDraftIn(BaseModel):
    supervisor_name: str
    supervisor_email: str | None = None
    purpose: str | None = None


class SupervisorsIn(BaseModel):
    query: str | None = None


class StatusIn(BaseModel):
    status: str
    confirmation_reference: str | None = None
    notes: str | None = None


# ---------------------------------------------------------------- helpers
def _latest_profile(db: Session, user: User) -> ResearcherProfile | None:
    return (db.query(ResearcherProfile)
            .filter(ResearcherProfile.user_id == user.id)
            .order_by(ResearcherProfile.id.desc()).first())


def _owned_application(db: Session, application_id: int, user: User) -> Application:
    app = db.query(Application).filter(
        Application.id == application_id,
        Application.user_id == user.id).first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    return app


def _checkins(db: Session, application_id: int) -> list[CheckIn]:
    return (db.query(CheckIn)
            .filter(CheckIn.application_id == application_id)
            .order_by(CheckIn.checkin_date, CheckIn.id).all())


def _latest_proposal(db: Session, application_id: int) -> Proposal | None:
    return (db.query(Proposal)
            .filter(Proposal.application_id == application_id)
            .order_by(Proposal.id.desc()).first())


def _latest_communication(db: Session, application_id: int) -> Communication | None:
    return (db.query(Communication)
            .filter(Communication.related_application_id == application_id)
            .order_by(Communication.id.desc()).first())


def _reminder_input(db: Session, app: Application) -> dict:
    data = app_to_dict(app)
    data["opportunity"] = opp_to_dict(app.opportunity) if app.opportunity else None
    data["checkins"] = [checkin_to_dict(c) for c in _checkins(db, app.id)]
    data["has_proposal"] = _latest_proposal(db, app.id) is not None
    data["has_email_draft"] = _latest_communication(db, app.id) is not None
    return data


def _workspace(db: Session, app: Application, user: User) -> dict:
    profile = _latest_profile(db, user)
    profile_dict = profile_to_dict(profile) if profile else {}
    checkins = [checkin_to_dict(c) for c in _checkins(db, app.id)]
    checklist = app.checklist or []
    proposal = _latest_proposal(db, app.id)
    communication = _latest_communication(db, app.id)
    keywords = generate_keywords(profile_dict)
    return {
        "id": app.id,
        "application": app_to_dict(app),
        "opportunity": opp_to_dict(app.opportunity) if app.opportunity else None,
        "checklist": checklist,
        "checkins": checkins,
        "reminders": build_reminders([_reminder_input(db, app)]),
        "next_step": next_step(app_to_dict(app), checklist, checkins),
        "progress_percent": _checklist_progress(checklist),
        "proposal": proposal_to_dict(proposal) if proposal else None,
        "email_draft": comm_to_dict(communication) if communication else None,
        "supervisor_query": keywords[0] if keywords else (app.title or ""),
    }


def run_discovery(keyword_sets: list[str], opp_type: str, limit: int, db: Session):
    """Run live discovery. Module-level so tests can monkeypatch it and
    never touch the network. Returns (opportunity dicts, source statuses)."""
    result = DiscoveryAgent().run_safe(
        {"keywords": keyword_sets[0] if keyword_sets else "",
         "keyword_sets": keyword_sets, "type": opp_type, "limit": limit},
        db=db)
    data = result.get("data") or {}
    return data.get("opportunities", []), data.get("sources", [])


def _store_opportunities(db: Session, items: list[dict]) -> list[Opportunity]:
    """Same dedupe/store pattern as routers/discover.py."""
    stored = []
    for item in items:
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
    return stored


def _upsert_feedback(db: Session, user: User, opportunity_id: int,
                     action: str, reason: str | None) -> OpportunityFeedback:
    row = db.query(OpportunityFeedback).filter(
        OpportunityFeedback.user_id == user.id,
        OpportunityFeedback.opportunity_id == opportunity_id,
        OpportunityFeedback.action == action).first()
    if row:
        if reason is not None:
            row.reason = reason
    else:
        row = OpportunityFeedback(user_id=user.id, opportunity_id=opportunity_id,
                                  action=action, reason=reason)
        db.add(row)
    db.commit()
    db.refresh(row)
    return row


# ----------------------------------------------------------------- status
@router.get("/status")
def journey_status(db: Session = Depends(get_db),
                   current: User = Depends(get_current_user)):
    profile = _latest_profile(db, current)
    applications = db.query(Application).filter(
        Application.user_id == current.id).all()
    reminders = build_reminders([_reminder_input(db, a) for a in applications])
    if profile is None:
        completeness = profile_completeness({})
        return {"has_profile": False, "completeness": completeness,
                "profile_confirmed": False, "understanding": None,
                "next_action": "complete_profile",
                "applications_count": len(applications),
                "reminders_count": len(reminders)}
    profile_dict = profile_to_dict(profile)
    completeness = profile_completeness(profile_dict)
    confirmed = bool(profile.profile_confirmed)
    if not completeness["ready"]:
        next_action = "complete_profile"
    elif not confirmed:
        next_action = "confirm_profile"
    elif not applications:
        next_action = "search_opportunities"
    else:
        next_action = "continue_applications"
    return {"has_profile": True, "completeness": completeness,
            "profile_confirmed": confirmed,
            "understanding": understanding_summary(profile_dict),
            "next_action": next_action,
            "applications_count": len(applications),
            "reminders_count": len(reminders)}


# ----------------------------------------------------------------- search
@router.post("/search")
def journey_search(payload: SearchIn, db: Session = Depends(get_db),
                   current: User = Depends(get_current_user)):
    profile = _latest_profile(db, current)
    if profile is None:
        completeness = profile_completeness({})
        raise HTTPException(status_code=400, detail={
            "message": "Complete your detailed profile first; personalized "
                       "search runs only from a confirmed profile.",
            "missing": completeness["missing"],
            "completeness_percent": completeness["percent"],
            "completeness": completeness,
            "profile_confirmed": False})
    profile_dict = profile_to_dict(profile)
    completeness = profile_completeness(profile_dict)
    if not completeness["ready"] or not profile.profile_confirmed:
        if not completeness["ready"]:
            message = ("Your profile is not complete enough for personalized "
                       "search. Fill the missing fields, then confirm the summary.")
        else:
            message = ("Confirm the 'what I understood' summary first; "
                       "personalized search runs only from a confirmed profile.")
        raise HTTPException(status_code=400, detail={
            "message": message,
            "missing": completeness["missing"],
            "completeness_percent": completeness["percent"],
            "completeness": completeness,
            "profile_confirmed": bool(profile.profile_confirmed)})

    keywords = generate_keywords(profile_dict)
    funding = str(profile_dict.get("funding_type") or "").lower()
    target = str(profile_dict.get("target_degree") or "").lower()
    if "postdoc" in target:
        opp_type = "postdoc"
    elif "job" in target:
        opp_type = "job"
    elif target in ("ms", "phd", "mphil") or "scholarship" in funding:
        # A student targeting a funded degree needs scholarship portals
        # (e.g. DAAD for Germany), not only research-award databases.
        opp_type = "scholarship"
    else:
        opp_type = next((t for t in ("fellowship", "postdoc", "job")
                         if t in funding), "funding")
    # More keyword sets (interests + synonyms + goal combinations) and a
    # deeper fetch, so scoring has a real pool to rank instead of the
    # first handful of hits from four searches.
    found, sources = run_discovery(keywords[:6], opp_type,
                                   max(payload.limit, 60), db)
    _store_opportunities(db, found)

    rejected_ids = {row.opportunity_id for row in db.query(OpportunityFeedback).filter(
        OpportunityFeedback.user_id == current.id,
        OpportunityFeedback.action == "rejected").all()}
    pool = db.query(Opportunity).all()
    groups: dict[str, list[dict]] = {"best_match": [], "partial_match": [],
                                     "not_for_profile": []}
    for opp in pool:
        if opp.id in rejected_ids:
            continue
        opp_dict = opp_to_dict(opp)
        match = score_opportunity(profile_dict, opp_dict)
        groups[match["group"]].append({**opp_dict, "match": match})
    for items in groups.values():
        # Best score first; ties broken by the soonest real deadline so
        # urgent, equally-good matches surface before open-ended ones.
        items.sort(key=lambda i: (
            -i["match"]["score"],
            i.get("deadline") or "9999-12-31",
        ))
    counts = {name: len(items) for name, items in groups.items()}

    # Cap the total at limit, best and partial matches first.
    remaining = payload.limit
    capped: dict[str, list[dict]] = {}
    for name in ("best_match", "partial_match", "not_for_profile"):
        take = groups[name][:remaining] if remaining > 0 else []
        capped[name] = take
        remaining -= len(take)
    if not payload.include_beyond_profile:
        capped["not_for_profile"] = []

    return {
        "keywords": keywords,
        "understanding": understanding_summary(profile_dict),
        "groups": capped,
        "counts": counts,
        "beyond_profile_included": payload.include_beyond_profile,
        "sources": sources,
        "note": ("Results are scored only against your confirmed profile. "
                 "Opportunities you rejected are excluded. Eligibility "
                 "'unknown' means the source published no requirements; "
                 "always confirm on the official page. Submission happens "
                 "on the official portal."),
    }


# --------------------------------------------------------------- feedback
@router.post("/feedback")
def journey_feedback(payload: FeedbackIn, db: Session = Depends(get_db),
                     current: User = Depends(get_current_user)):
    if payload.action not in ("saved", "rejected"):
        raise HTTPException(status_code=400,
                            detail="action must be 'saved' or 'rejected'")
    opp = db.query(Opportunity).filter(Opportunity.id == payload.opportunity_id).first()
    if not opp:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    # Saving undoes a rejection and vice versa, so the latest choice wins.
    opposite = "rejected" if payload.action == "saved" else "saved"
    db.query(OpportunityFeedback).filter(
        OpportunityFeedback.user_id == current.id,
        OpportunityFeedback.opportunity_id == payload.opportunity_id,
        OpportunityFeedback.action == opposite).delete()
    db.commit()
    row = _upsert_feedback(db, current, payload.opportunity_id,
                           payload.action, payload.reason)
    return feedback_to_dict(row)


# ------------------------------------------------------------ applications
@router.post("/applications", status_code=201)
def start_application(payload: StartApplicationIn, db: Session = Depends(get_db),
                      current: User = Depends(get_current_user)):
    """Start Application: creates the workspace for one opportunity.
    Idempotent — starting the same opportunity again returns the
    existing workspace instead of duplicating it. Submission itself
    happens later on the official portal."""
    opp = db.query(Opportunity).filter(Opportunity.id == payload.opportunity_id).first()
    if not opp:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    app = db.query(Application).filter(
        Application.user_id == current.id,
        Application.opportunity_id == opp.id).first()
    if app is None:
        profile = _latest_profile(db, current)
        profile_dict = profile_to_dict(profile) if profile else {}
        app = Application(
            user_id=current.id, opportunity_id=opp.id, title=opp.title,
            status="draft", deadline=opp.deadline,
            checklist=default_checklist(profile_dict, opp_to_dict(opp)),
            budget={})
        db.add(app)
        db.commit()
        db.refresh(app)
    _upsert_feedback(db, current, opp.id, "selected", None)
    return _workspace(db, app, current)


@router.get("/applications/{application_id}")
def get_workspace(application_id: int, db: Session = Depends(get_db),
                  current: User = Depends(get_current_user)):
    app = _owned_application(db, application_id, current)
    return _workspace(db, app, current)


@router.put("/applications/{application_id}/checklist")
def update_checklist(application_id: int, payload: ChecklistIn,
                     db: Session = Depends(get_db),
                     current: User = Depends(get_current_user)):
    app = _owned_application(db, application_id, current)
    for item in payload.checklist:
        if item.status not in CHECKLIST_STATUSES:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid checklist status '{item.status}'. Use one of: "
                       f"{sorted(CHECKLIST_STATUSES)}")
    app.checklist = [item.model_dump() for item in payload.checklist]
    db.commit()
    db.refresh(app)
    return _workspace(db, app, current)


@router.post("/applications/{application_id}/checkin", status_code=201)
def create_checkin(application_id: int, payload: CheckInIn,
                   db: Session = Depends(get_db),
                   current: User = Depends(get_current_user)):
    app = _owned_application(db, application_id, current)
    if payload.status not in CHECKIN_STATUSES:
        raise HTTPException(status_code=400,
                            detail="status must be done, not_done, or stuck")
    checkin_date = payload.date or payload.checkin_date or date.today().isoformat()
    try:
        date.fromisoformat(str(checkin_date)[:10])
    except ValueError:
        raise HTTPException(status_code=400,
                            detail="date must be an ISO date (YYYY-MM-DD)")
    checkin_date = str(checkin_date)[:10]
    existing = [checkin_to_dict(c) for c in _checkins(db, app.id)]
    entry = {"checkin_date": checkin_date, "status": payload.status,
             "note": payload.note}
    step = next_step(app_to_dict(app), app.checklist or [], existing + [entry])
    row = CheckIn(user_id=current.id, application_id=app.id,
                  checkin_date=checkin_date, status=payload.status,
                  note=payload.note, next_step=step)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"checkin": checkin_to_dict(row), "next_step": step,
            "reminders": build_reminders([_reminder_input(db, app)])}


@router.get("/applications/{application_id}/checkin")
def list_checkins(application_id: int, db: Session = Depends(get_db),
                  current: User = Depends(get_current_user)):
    app = _owned_application(db, application_id, current)
    return [checkin_to_dict(c) for c in _checkins(db, app.id)]


@router.get("/reminders")
def journey_reminders(db: Session = Depends(get_db),
                      current: User = Depends(get_current_user)):
    applications = db.query(Application).filter(
        Application.user_id == current.id).all()
    return build_reminders([_reminder_input(db, a) for a in applications])


@router.post("/applications/{application_id}/proposal")
def create_proposal(application_id: int, payload: ProposalIn,
                    db: Session = Depends(get_db),
                    current: User = Depends(get_current_user)):
    app = _owned_application(db, application_id, current)
    profile = _latest_profile(db, current)
    profile_dict = profile_to_dict(profile) if profile else {}
    topic = payload.topic or app.title
    try:
        literature, sources = search_publications(topic, 5)
    except Exception as exc:  # noqa: BLE001 - degrade honestly, never fabricate
        literature, sources = [], [{"source": "publications", "status": "error",
                                    "reason": str(exc), "count": 0}]
    generated = generate_proposal(topic, profile_dict, literature)
    record = Proposal(user_id=current.id, application_id=app.id, topic=topic,
                      content=generated.get("sections", {}),
                      budget=app.budget or {},
                      generated_by=generated.get("generated_by", "template"))
    db.add(record)
    db.commit()
    db.refresh(record)
    note = ("Draft generated from your profile"
            + (f" and {len(literature)} retrieved paper(s)." if literature
               else "; literature sources returned nothing, so no papers "
                    "were cited. Edit the draft before use."))
    return {"proposal": proposal_to_dict(record), "proposal_id": record.id,
            "topic": topic, "sections": generated.get("sections", {}),
            "draft": generated.get("draft"), "generated_by": record.generated_by,
            "literature_count": len(literature), "sources": sources,
            "note": note}


@router.post("/applications/{application_id}/budget")
def create_budget(application_id: int, payload: BudgetIn,
                  db: Session = Depends(get_db),
                  current: User = Depends(get_current_user)):
    app = _owned_application(db, application_id, current)
    budget = estimate_budget(total=payload.total,
                             duration_months=payload.duration_months,
                             personnel=payload.personnel,
                             equipment=payload.equipment,
                             travel=payload.travel)
    app.budget = budget
    db.commit()
    db.refresh(app)
    return {**budget, "application_id": app.id}


@router.post("/applications/{application_id}/email-draft")
def create_email_draft(application_id: int, payload: EmailDraftIn,
                       db: Session = Depends(get_db),
                       current: User = Depends(get_current_user)):
    app = _owned_application(db, application_id, current)
    profile = _latest_profile(db, current)
    profile_dict = profile_to_dict(profile) if profile else {}
    supervisor = {"name": payload.supervisor_name,
                  "email": payload.supervisor_email}
    draft = build_outreach_draft(supervisor, profile_dict, payload.purpose or "")
    record = Communication(
        user_id=current.id, kind="draft",
        recipient_name=draft.get("recipient_name"),
        recipient_email=draft.get("recipient_email"),
        subject=draft.get("subject"), body=draft.get("body"),
        related_application_id=app.id, sent=False)
    db.add(record)
    db.commit()
    db.refresh(record)
    return {"draft": draft, "communication": comm_to_dict(record),
            "sent": False,
            "note": "Draft only — no email has been sent. Review it and "
                    "send it yourself from your own email account."}


@router.post("/applications/{application_id}/supervisors")
def find_supervisors(application_id: int, payload: SupervisorsIn,
                     db: Session = Depends(get_db),
                     current: User = Depends(get_current_user)):
    app = _owned_application(db, application_id, current)
    profile = _latest_profile(db, current)
    profile_dict = profile_to_dict(profile) if profile else {}
    keywords = generate_keywords(profile_dict)
    query = payload.query or (keywords[0] if keywords else app.title)
    items, sources = [], []
    for fn in (search_orcid, search_crossref_authors):
        try:
            found, status = fn(query)
        except Exception as exc:  # noqa: BLE001
            found, status = [], {"source": fn.__name__, "status": "error",
                                 "reason": str(exc), "count": 0}
        sources.append(status)
        items.extend(found)
    seen, supervisors = set(), []
    for item in items:
        key = (item.get("orcid") or item.get("name") or "").lower()
        if key and key in seen:
            continue
        seen.add(key)
        supervisors.append(item)
    return {"supervisors": supervisors, "sources": sources, "query": query,
            "note": "Live suggestions from ORCID and Crossref author records. "
                    "Verify each person's current affiliation and open "
                    "positions on their official page before writing."}


@router.put("/applications/{application_id}/status")
def update_status(application_id: int, payload: StatusIn,
                  db: Session = Depends(get_db),
                  current: User = Depends(get_current_user)):
    app = _owned_application(db, application_id, current)
    if payload.status not in STATUS_TRANSITIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status. Use one of: {sorted(STATUS_TRANSITIONS)}")
    # Re-saving the same status is allowed so the confirmation reference
    # or outcome notes can be updated without a state change.
    if payload.status != app.status and \
            payload.status not in STATUS_TRANSITIONS.get(app.status, set()):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot move from '{app.status}' to '{payload.status}'. "
                   f"Allowed next: {sorted(STATUS_TRANSITIONS.get(app.status, set())) or 'none'}")
    app.status = payload.status
    if payload.confirmation_reference is not None:
        app.confirmation_reference = payload.confirmation_reference
    if payload.notes is not None:
        app.outcome_notes = payload.notes
        app.notes = payload.notes
    db.commit()
    db.refresh(app)
    return _workspace(db, app, current)
