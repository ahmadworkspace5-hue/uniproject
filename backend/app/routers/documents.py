"""Document Vault + required-documents discovery.

The vault stores the student's own documents on this machine only
(backend/uploads/<user_id>/), labelled by kind (cnic, transcript, ...)
so an application's checklist can show what is already ready and what
is still missing. Discovery reads the official opportunity page and
turns the documents it asks for into checklist items on the workspace.
"""
import os
import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Application, Opportunity, User, UserDocument
from app.requirements import DOCUMENT_CATALOG, discover_requirements
from app.security import get_current_user

router = APIRouter(prefix="/api", tags=["documents"])

UPLOAD_ROOT = Path(__file__).resolve().parents[2] / "uploads"
MAX_BYTES = 15 * 1024 * 1024
ALLOWED_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".doc", ".docx"}


def _doc_dict(d: UserDocument) -> dict:
    return {
        "id": d.id, "kind": d.kind,
        "kind_label": DOCUMENT_CATALOG.get(d.kind, (d.kind,))[0],
        "label": d.label or DOCUMENT_CATALOG.get(d.kind, (d.kind,))[0],
        "filename": d.filename, "size_bytes": d.size_bytes,
        "uploaded_at": d.created_at.isoformat() if d.created_at else None,
    }


@router.get("/documents/kinds")
def document_kinds():
    return {"kinds": [{"kind": k, "label": v[0]}
                      for k, v in DOCUMENT_CATALOG.items()]}


@router.get("/documents")
def list_documents(db: Session = Depends(get_db),
                   current: User = Depends(get_current_user)):
    rows = (db.query(UserDocument)
            .filter(UserDocument.user_id == current.id)
            .order_by(UserDocument.created_at.desc()).all())
    return {"documents": [_doc_dict(d) for d in rows]}


@router.post("/documents", status_code=201)
async def upload_document(kind: str = Form(...),
                          label: str | None = Form(None),
                          file: UploadFile = File(...),
                          db: Session = Depends(get_db),
                          current: User = Depends(get_current_user)):
    if kind not in DOCUMENT_CATALOG:
        raise HTTPException(status_code=400, detail=f"Unknown document kind '{kind}'.")
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Only PDF, JPG, PNG, DOC or DOCX files are accepted.")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=400, detail="File is larger than 15 MB.")
    user_dir = UPLOAD_ROOT / str(current.id)
    user_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{kind}-{uuid.uuid4().hex[:12]}{ext}"
    (user_dir / stored_name).write_bytes(data)
    doc = UserDocument(user_id=current.id, kind=kind,
                       label=(label or "").strip()[:200] or None,
                       filename=file.filename or stored_name,
                       stored_name=stored_name, size_bytes=len(data))
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return _doc_dict(doc)


def _owned_document(db: Session, document_id: int, current: User) -> UserDocument:
    doc = (db.query(UserDocument)
           .filter(UserDocument.id == document_id,
                   UserDocument.user_id == current.id).first())
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    return doc


@router.get("/documents/{document_id}/download")
def download_document(document_id: int, db: Session = Depends(get_db),
                      current: User = Depends(get_current_user)):
    doc = _owned_document(db, document_id, current)
    path = UPLOAD_ROOT / str(current.id) / doc.stored_name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Stored file is missing.")
    return FileResponse(path, filename=doc.filename)


@router.delete("/documents/{document_id}")
def delete_document(document_id: int, db: Session = Depends(get_db),
                    current: User = Depends(get_current_user)):
    doc = _owned_document(db, document_id, current)
    path = UPLOAD_ROOT / str(current.id) / doc.stored_name
    db.delete(doc)
    db.commit()
    try:
        os.remove(path)
    except OSError:
        pass
    return {"deleted": document_id}


@router.post("/journey/applications/{application_id}/requirements/discover")
def discover_application_requirements(
        application_id: int, db: Session = Depends(get_db),
        current: User = Depends(get_current_user)):
    """Read the official page and build the document checklist.

    Merges into the workspace checklist: existing items keep their
    status, newly found documents are added, and anything already in
    the Document Vault starts ticked as done.
    """
    app = (db.query(Application)
           .filter(Application.id == application_id,
                   Application.user_id == current.id).first())
    if not app:
        raise HTTPException(status_code=404, detail="Application not found.")
    opp = (db.query(Opportunity)
           .filter(Opportunity.id == app.opportunity_id).first()
           if app.opportunity_id else None)
    result = discover_requirements(
        opp.source_url if opp else None,
        opp.type if opp else None,
        opp.description if opp else None)
    vault_kinds = {d.kind for d in db.query(UserDocument)
                   .filter(UserDocument.user_id == current.id).all()}
    checklist = list(app.checklist or [])
    by_key = {item.get("key"): item for item in checklist}
    added = []
    for doc in result["documents"]:
        key = f"doc_{doc['kind']}"
        if key in by_key:
            continue
        item = {
            "key": key,
            "label": doc["label"],
            "status": "done" if doc["kind"] in vault_kinds else "pending",
            "note": ("Already in your Document Vault."
                     if doc["kind"] in vault_kinds else
                     "Upload it to your Document Vault, then tick this off."),
            "kind": doc["kind"],
            "source": doc["source"],
        }
        checklist.append(item)
        added.append(item)
    app.checklist = checklist
    db.commit()
    missing = [d for d in result["documents"] if d["kind"] not in vault_kinds]
    return {
        "checklist": checklist,
        "added": added,
        "source": result["source"],
        "page_url": result["page_url"],
        "note": result["note"],
        "ready_kinds": sorted(vault_kinds),
        "missing": missing,
    }
