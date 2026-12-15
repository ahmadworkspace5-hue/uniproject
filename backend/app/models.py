"""SQLAlchemy models. JSON columns hold flexible fields (requirements,
budget lines, match reasons) so the schema stays stable as sources vary."""
from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    email = Column(String(200), unique=True, nullable=False, index=True)
    password_hash = Column(String(300), nullable=False)
    is_admin = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    profiles = relationship("ResearcherProfile", back_populates="user", cascade="all, delete-orphan")
    applications = relationship("Application", back_populates="user", cascade="all, delete-orphan")
    communications = relationship("Communication", back_populates="user", cascade="all, delete-orphan")
    deadlines = relationship("Deadline", back_populates="user", cascade="all, delete-orphan")
    proposals = relationship("Proposal", back_populates="user", cascade="all, delete-orphan")


class ResearcherProfile(Base):
    __tablename__ = "researcher_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    full_name = Column(String(200), nullable=True)
    email = Column(String(200), nullable=True)
    degree_level = Column(String(100), nullable=True)  # e.g. BS, MS, PhD
    field_of_study = Column(String(200), nullable=True)
    cgpa = Column(Float, nullable=True)
    country = Column(String(100), nullable=True)
    languages = Column(JSON, nullable=True, default=list)
    skills = Column(JSON, nullable=True, default=list)
    interests = Column(JSON, nullable=True, default=list)
    education = Column(JSON, nullable=True, default=list)
    experience = Column(JSON, nullable=True, default=list)
    experience_years = Column(Float, nullable=True, default=0.0)
    summary = Column(Text, nullable=True)
    cv_text = Column(Text, nullable=True)
    # Detailed student-journey profile fields.
    current_institution = Column(String(300), nullable=True)
    nationality = Column(String(100), nullable=True)
    career_stage = Column(String(100), nullable=True)
    graduation_year = Column(Integer, nullable=True)
    target_degree = Column(String(100), nullable=True)
    target_countries = Column(JSON, nullable=True, default=list)
    funding_type = Column(String(100), nullable=True)
    language_test = Column(String(100), nullable=True)
    language_score = Column(String(50), nullable=True)
    passport_status = Column(String(100), nullable=True)
    document_status = Column(JSON, nullable=True, default=dict)
    publication_titles = Column(JSON, nullable=True, default=list)
    orcid = Column(String(100), nullable=True)
    google_scholar_url = Column(String(500), nullable=True)
    profile_confirmed = Column(Boolean, default=False, nullable=True)
    understood_summary = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="profiles")


class Opportunity(Base):
    __tablename__ = "opportunities"

    id = Column(Integer, primary_key=True, index=True)
    source = Column(String(100), nullable=False, index=True)
    external_id = Column(String(300), nullable=False)
    title = Column(String(500), nullable=False)
    type = Column(String(50), nullable=True)  # funding|scholarship|fellowship|postdoc|job
    description = Column(Text, nullable=True)
    funder = Column(String(300), nullable=True)
    country = Column(String(100), nullable=True)
    amount = Column(String(100), nullable=True)
    deadline = Column(String(50), nullable=True)
    source_url = Column(String(1000), nullable=False)
    verified_at = Column(String(20), nullable=False)
    is_link_out = Column(Boolean, default=False, nullable=False)
    note = Column(Text, nullable=True)
    requirements = Column(JSON, nullable=True, default=dict)
    raw_payload = Column(JSON, nullable=True, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("source", "external_id", name="uq_opportunity_source_external"),)

    applications = relationship("Application", back_populates="opportunity")


class Publication(Base):
    __tablename__ = "publications"

    id = Column(Integer, primary_key=True, index=True)
    doi = Column(String(300), nullable=True, index=True)
    title = Column(String(1000), nullable=False)
    authors = Column(JSON, nullable=True, default=list)
    year = Column(Integer, nullable=True)
    venue = Column(String(500), nullable=True)
    abstract = Column(Text, nullable=True)
    citation_count = Column(Integer, nullable=True, default=0)
    source = Column(String(100), nullable=True)
    url = Column(String(1000), nullable=True)
    raw_payload = Column(JSON, nullable=True, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Institution(Base):
    __tablename__ = "institutions"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(500), nullable=False)
    ror_id = Column(String(200), nullable=True)
    wikidata_id = Column(String(50), nullable=True)
    country = Column(String(100), nullable=True)
    website = Column(String(500), nullable=True)
    types = Column(JSON, nullable=True, default=list)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Application(Base):
    __tablename__ = "applications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    opportunity_id = Column(Integer, ForeignKey("opportunities.id"), nullable=True)
    title = Column(String(500), nullable=False)
    status = Column(String(50), nullable=False, default="draft")  # draft|ready|submitted|under review|accepted|rejected|waitlisted
    notes = Column(Text, nullable=True)
    deadline = Column(String(50), nullable=True)
    checklist = Column(JSON, nullable=True, default=list)
    budget = Column(JSON, nullable=True, default=dict)
    confirmation_reference = Column(String(300), nullable=True)
    outcome_notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="applications")
    opportunity = relationship("Opportunity", back_populates="applications")


class Communication(Base):
    __tablename__ = "communications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    kind = Column(String(50), nullable=False, default="draft")  # draft|follow-up|sent|received
    recipient_name = Column(String(300), nullable=True)
    recipient_email = Column(String(300), nullable=True)
    subject = Column(String(500), nullable=True)
    body = Column(Text, nullable=True)
    related_application_id = Column(Integer, ForeignKey("applications.id"), nullable=True)
    sent = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="communications")


class Proposal(Base):
    __tablename__ = "proposals"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    application_id = Column(Integer, ForeignKey("applications.id"), nullable=True)
    topic = Column(String(500), nullable=False)
    content = Column(JSON, nullable=True, default=dict)
    budget = Column(JSON, nullable=True, default=dict)
    generated_by = Column(String(50), nullable=True, default="template")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="proposals")


class Deadline(Base):
    __tablename__ = "deadlines"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    title = Column(String(500), nullable=False)
    due_date = Column(String(50), nullable=False)
    related_application_id = Column(Integer, ForeignKey("applications.id"), nullable=True)
    reminder_sent = Column(Boolean, default=False, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="deadlines")


class AgentRunLog(Base):
    __tablename__ = "agent_run_logs"

    id = Column(Integer, primary_key=True, index=True)
    agent_name = Column(String(100), nullable=False)
    run_id = Column(String(100), nullable=True, index=True)
    status = Column(String(50), nullable=False)  # ok|degraded|failed
    duration_ms = Column(Integer, nullable=True)
    detail = Column(JSON, nullable=True, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class CheckIn(Base):
    """One dated daily progress record for an application."""
    __tablename__ = "check_ins"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    application_id = Column(Integer, ForeignKey("applications.id"), nullable=False)
    checkin_date = Column(String(20), nullable=False)  # ISO date YYYY-MM-DD
    status = Column(String(20), nullable=False)  # done|not_done|stuck
    note = Column(Text, nullable=True)
    next_step = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class OpportunityFeedback(Base):
    """Student feedback on an opportunity: saved|rejected|selected."""
    __tablename__ = "opportunity_feedback"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    opportunity_id = Column(Integer, ForeignKey("opportunities.id"), nullable=False)
    action = Column(String(20), nullable=False)  # saved|rejected|selected
    reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint(
        "user_id", "opportunity_id", "action",
        name="uq_feedback_user_opp_action"),)


class UserDocument(Base):
    """One file in the student's Document Vault (stored on this machine)."""
    __tablename__ = "user_documents"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    kind = Column(String(60), nullable=False)  # cnic|transcript|degree|...
    label = Column(String(200), nullable=True)  # user's own label, e.g. "BS degree - PU"
    filename = Column(String(300), nullable=False)
    stored_name = Column(String(300), nullable=False)
    size_bytes = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
