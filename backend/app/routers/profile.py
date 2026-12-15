"""Researcher profile + CV upload.

POST/GET return the enriched profile: all stored fields plus
completeness and the system's understanding summary. The student
confirms that understanding via POST /api/profile/confirm; changing a
key profile field afterwards resets profile_confirmed so the summary
must be confirmed again before personalized search runs.
"""
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agents.profile import ProfileAgent
from app.database import get_db
from app.journey import KEY_PROFILE_FIELDS, profile_completeness, understanding_summary
from app.models import ResearcherProfile, User
from app.schemas import ProfileIn
from app.security import get_current_user
from app.serializers import enriched_profile_to_dict, profile_to_dict

router = APIRouter(prefix="/api/profile", tags=["profile"])


class ConfirmIn(BaseModel):
    confirmed: bool = True


def _latest_profile(db: Session, user: User) -> ResearcherProfile | None:
    return (db.query(ResearcherProfile)
            .filter(ResearcherProfile.user_id == user.id)
            .order_by(ResearcherProfile.id.desc()).first())


@router.post("", response_model=dict)
def create_or_update_profile(payload: ProfileIn, db: Session = Depends(get_db),
                             current: User = Depends(get_current_user)):
    profile = _latest_profile(db, current)
    data = payload.model_dump()
    # Confirmation state is server-managed (see /confirm); a form post
    # must never silently confirm or unconfirm the profile.
    data.pop("profile_confirmed", None)
    data.pop("understood_summary", None)
    if profile is None:
        profile = ResearcherProfile(user_id=current.id, profile_confirmed=False, **data)
        db.add(profile)
    else:
        changed = any(getattr(profile, key, None) != data.get(key)
                      for key in KEY_PROFILE_FIELDS if key in data)
        for key, value in data.items():
            setattr(profile, key, value)
        if changed and profile.profile_confirmed:
            profile.profile_confirmed = False
    db.commit()
    db.refresh(profile)
    return enriched_profile_to_dict(profile)


@router.get("")
def get_profile(db: Session = Depends(get_db),
                current: User = Depends(get_current_user)):
    profile = _latest_profile(db, current)
    if not profile:
        raise HTTPException(status_code=404, detail="No profile yet")
    return enriched_profile_to_dict(profile)


@router.post("/confirm")
def confirm_profile(payload: ConfirmIn, db: Session = Depends(get_db),
                    current: User = Depends(get_current_user)):
    profile = _latest_profile(db, current)
    if not profile:
        raise HTTPException(status_code=404, detail="No profile yet")
    if not payload.confirmed:
        raise HTTPException(status_code=400, detail={
            "message": "Profile was not confirmed. Review the summary and "
                       "confirm it, or edit the profile first.",
            "missing": [], "profile_confirmed": bool(profile.profile_confirmed)})
    completeness = profile_completeness(profile_to_dict(profile))
    if not completeness["ready"]:
        raise HTTPException(status_code=400, detail={
            "message": "Profile is not complete enough to confirm yet. "
                       "Fill the missing fields first.",
            "missing": completeness["missing"],
            "completeness_percent": completeness["percent"],
            "completeness": completeness,
            "profile_confirmed": False})
    understanding = understanding_summary(profile_to_dict(profile))
    profile.profile_confirmed = True
    profile.understood_summary = understanding["summary"]
    db.commit()
    db.refresh(profile)
    return enriched_profile_to_dict(profile)


@router.post("/cv")
async def upload_cv(file: UploadFile = File(...), db: Session = Depends(get_db),
                    current: User = Depends(get_current_user)):
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File is larger than 10 MB")
    try:
        result = ProfileAgent().run_safe(
            {"filename": file.filename, "content": content}, db=db)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=str(exc))
    if result["status"] == "failed":
        raise HTTPException(status_code=400, detail=result.get("error", "CV parsing failed"))
    parsed = result["data"]["profile"]
    profile = _latest_profile(db, current)
    fields = {k: parsed.get(k) for k in
              ("full_name", "email", "degree_level", "skills", "interests",
               "education", "experience", "experience_years", "summary")}
    if profile is None:
        profile = ResearcherProfile(user_id=current.id, cv_text=parsed.get("cv_text"),
                                    profile_confirmed=False, **fields)
        db.add(profile)
    else:
        changed = False
        for key, value in fields.items():
            if value not in (None, [], 0.0):
                if key in KEY_PROFILE_FIELDS and getattr(profile, key, None) != value:
                    changed = True
                setattr(profile, key, value)
        if changed and profile.profile_confirmed:
            profile.profile_confirmed = False
        profile.cv_text = parsed.get("cv_text")
    db.commit()
    db.refresh(profile)
    return enriched_profile_to_dict(profile)
