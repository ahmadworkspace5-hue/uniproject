"""Management CRUD: applications, communications, deadlines."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Application, Communication, Deadline, Opportunity, User
from app.schemas import ApplicationIn, CommunicationIn, DeadlineIn
from app.security import get_current_user
from app.serializers import app_to_dict, comm_to_dict, deadline_to_dict

router = APIRouter(tags=["management"])

APPLICATION_STATUSES = {"draft", "ready", "submitted", "under review", "accepted", "rejected", "waitlisted"}


def _owned(db: Session, model, item_id: int, user: User):
    item = db.query(model).filter(model.id == item_id, model.user_id == user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Not found")
    return item


# ------------------------------------------------------------ applications
@router.get("/api/applications")
def list_applications(db: Session = Depends(get_db), current: User = Depends(get_current_user)):
    return [app_to_dict(a) for a in db.query(Application).filter(
        Application.user_id == current.id).order_by(Application.id.desc()).all()]


@router.post("/api/applications", status_code=201)
def create_application(payload: ApplicationIn, db: Session = Depends(get_db),
                       current: User = Depends(get_current_user)):
    if payload.status not in APPLICATION_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status. Use one of: {sorted(APPLICATION_STATUSES)}")
    # Title falls back to the linked opportunity's title, so applying to an
    # opportunity only needs opportunity_id + status.
    title = payload.title
    if payload.opportunity_id is not None:
        opp = db.query(Opportunity).filter(Opportunity.id == payload.opportunity_id).first()
        if not opp:
            raise HTTPException(status_code=404, detail="Opportunity not found")
        if not title:
            title = opp.title
    if not title:
        raise HTTPException(status_code=400, detail="title is required when no opportunity_id is given")
    app = Application(user_id=current.id, opportunity_id=payload.opportunity_id,
                      title=title, status=payload.status,
                      notes=payload.notes, deadline=payload.deadline)
    db.add(app)
    db.commit()
    db.refresh(app)
    return app_to_dict(app)


@router.get("/api/applications/{item_id}")
def get_application(item_id: int, db: Session = Depends(get_db), current: User = Depends(get_current_user)):
    return app_to_dict(_owned(db, Application, item_id, current))


@router.put("/api/applications/{item_id}")
def update_application(item_id: int, payload: ApplicationIn, db: Session = Depends(get_db),
                       current: User = Depends(get_current_user)):
    app = _owned(db, Application, item_id, current)
    if payload.status not in APPLICATION_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid status")
    # Only fields actually sent are updated, so a status-only update never
    # wipes the stored title (title is optional in the payload).
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(app, key, value)
    db.commit()
    db.refresh(app)
    return app_to_dict(app)


@router.delete("/api/applications/{item_id}")
def delete_application(item_id: int, db: Session = Depends(get_db), current: User = Depends(get_current_user)):
    app = _owned(db, Application, item_id, current)
    db.delete(app)
    db.commit()
    return {"deleted": True, "id": item_id}


# ---------------------------------------------------------- communications
@router.get("/api/communications")
def list_communications(db: Session = Depends(get_db), current: User = Depends(get_current_user)):
    return [comm_to_dict(c) for c in db.query(Communication).filter(
        Communication.user_id == current.id).order_by(Communication.id.desc()).all()]


@router.post("/api/communications", status_code=201)
def create_communication(payload: CommunicationIn, db: Session = Depends(get_db),
                         current: User = Depends(get_current_user)):
    comm = Communication(user_id=current.id, **payload.model_dump(), sent=False)
    db.add(comm)
    db.commit()
    db.refresh(comm)
    return comm_to_dict(comm)


@router.get("/api/communications/{item_id}")
def get_communication(item_id: int, db: Session = Depends(get_db), current: User = Depends(get_current_user)):
    return comm_to_dict(_owned(db, Communication, item_id, current))


@router.put("/api/communications/{item_id}")
def update_communication(item_id: int, payload: CommunicationIn, db: Session = Depends(get_db),
                         current: User = Depends(get_current_user)):
    comm = _owned(db, Communication, item_id, current)
    for key, value in payload.model_dump().items():
        setattr(comm, key, value)
    db.commit()
    db.refresh(comm)
    return comm_to_dict(comm)


@router.delete("/api/communications/{item_id}")
def delete_communication(item_id: int, db: Session = Depends(get_db), current: User = Depends(get_current_user)):
    comm = _owned(db, Communication, item_id, current)
    db.delete(comm)
    db.commit()
    return {"deleted": True, "id": item_id}


# --------------------------------------------------------------- deadlines
@router.get("/api/deadlines")
def list_deadlines(db: Session = Depends(get_db), current: User = Depends(get_current_user)):
    return [deadline_to_dict(d) for d in db.query(Deadline).filter(
        Deadline.user_id == current.id).order_by(Deadline.due_date).all()]


@router.post("/api/deadlines", status_code=201)
def create_deadline(payload: DeadlineIn, db: Session = Depends(get_db),
                    current: User = Depends(get_current_user)):
    d = Deadline(user_id=current.id, **payload.model_dump())
    db.add(d)
    db.commit()
    db.refresh(d)
    return deadline_to_dict(d)


@router.get("/api/deadlines/{item_id}")
def get_deadline(item_id: int, db: Session = Depends(get_db), current: User = Depends(get_current_user)):
    return deadline_to_dict(_owned(db, Deadline, item_id, current))


@router.put("/api/deadlines/{item_id}")
def update_deadline(item_id: int, payload: DeadlineIn, db: Session = Depends(get_db),
                    current: User = Depends(get_current_user)):
    d = _owned(db, Deadline, item_id, current)
    for key, value in payload.model_dump().items():
        setattr(d, key, value)
    db.commit()
    db.refresh(d)
    return deadline_to_dict(d)


@router.delete("/api/deadlines/{item_id}")
def delete_deadline(item_id: int, db: Session = Depends(get_db), current: User = Depends(get_current_user)):
    d = _owned(db, Deadline, item_id, current)
    db.delete(d)
    db.commit()
    return {"deleted": True, "id": item_id}
