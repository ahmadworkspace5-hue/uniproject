"""Pydantic request/response schemas.

Note: email fields are plain strings, not EmailStr — the seeded admin
address uses the .local domain (admin@researchhub.local), which
email-validator rejects as a reserved name.
"""
from pydantic import BaseModel, Field


class RegisterIn(BaseModel):
    name: str
    email: str
    password: str = Field(min_length=6)


class LoginIn(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    is_admin: bool

    model_config = {"from_attributes": True}


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class DiscoverIn(BaseModel):
    keywords: str = ""
    type: str = "funding"  # funding|scholarship|fellowship|postdoc|job
    country: str | None = None
    limit: int = 25
    keyword_sets: list[str] | None = None
    broad: bool = False


class ProfileIn(BaseModel):
    full_name: str | None = None
    email: str | None = None
    degree_level: str | None = None
    field_of_study: str | None = None
    cgpa: float | None = None
    country: str | None = None
    languages: list[str] = []
    skills: list[str] = []
    interests: list[str] = []
    education: list[dict] = []
    experience: list[dict] = []
    experience_years: float = 0.0
    summary: str | None = None
    current_institution: str | None = None
    nationality: str | None = None
    career_stage: str | None = None
    graduation_year: int | None = None
    target_degree: str | None = None
    target_countries: list[str] = []
    funding_type: str | None = None
    language_test: str | None = None
    language_score: str | None = None
    passport_status: str | None = None
    document_status: dict = {}
    publication_titles: list[str] = []
    orcid: str | None = None
    google_scholar_url: str | None = None
    profile_confirmed: bool = False
    understood_summary: str | None = None


class MatchIn(BaseModel):
    profile_id: int | None = None
    profile: dict | None = None
    opportunity_ids: list[int] | None = None
    method: str = "auto"


class EligibilityIn(BaseModel):
    profile_id: int | None = None
    profile: dict | None = None
    opportunity_id: int | None = None
    requirements: dict | None = None


class ProposalIn(BaseModel):
    topic: str
    profile_id: int | None = None
    profile: dict | None = None
    query: str | None = None
    limit: int = 5


class BudgetIn(BaseModel):
    total: float | None = None
    duration_months: int = 12
    personnel: float | None = None
    equipment: float | None = None
    travel: float | None = None


class NoveltyIn(BaseModel):
    topic: str
    limit: int = 10


class OutreachIn(BaseModel):
    supervisor: dict
    profile_id: int | None = None
    profile: dict | None = None
    purpose: str = ""


class ApplicationIn(BaseModel):
    opportunity_id: int | None = None
    # Optional: when omitted and opportunity_id is given, the server falls
    # back to the opportunity's title; required when there is no opportunity.
    title: str | None = None
    status: str = "draft"
    notes: str | None = None
    deadline: str | None = None


class CommunicationIn(BaseModel):
    kind: str = "draft"
    recipient_name: str | None = None
    recipient_email: str | None = None
    subject: str | None = None
    body: str | None = None
    related_application_id: int | None = None


class DeadlineIn(BaseModel):
    title: str
    due_date: str
    related_application_id: int | None = None
    notes: str | None = None


class OrchestrateIn(BaseModel):
    goal: str
    profile_id: int | None = None
    keywords: str | None = None
    topic: str | None = None
    type: str = "funding"
    country: str | None = None
    limit: int = 10
    requirements: dict | None = None
    supervisor: dict | None = None
    total_budget: float | None = None
    duration_months: int = 12
