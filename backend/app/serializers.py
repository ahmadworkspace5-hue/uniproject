"""Serializers shared by routers."""
from app.journey import profile_completeness, understanding_summary
from app.models import Opportunity, ResearcherProfile


def profile_to_dict(p: ResearcherProfile) -> dict:
    return {
        "id": p.id, "user_id": p.user_id, "full_name": p.full_name,
        "email": p.email, "degree_level": p.degree_level,
        "field_of_study": p.field_of_study, "cgpa": p.cgpa,
        "country": p.country, "languages": p.languages or [],
        "skills": p.skills or [], "interests": p.interests or [],
        "education": p.education or [], "experience": p.experience or [],
        "experience_years": p.experience_years or 0.0,
        "summary": p.summary,
        "current_institution": p.current_institution,
        "nationality": p.nationality,
        "career_stage": p.career_stage,
        "graduation_year": p.graduation_year,
        "target_degree": p.target_degree,
        "target_countries": p.target_countries or [],
        "funding_type": p.funding_type,
        "language_test": p.language_test,
        "language_score": p.language_score,
        "passport_status": p.passport_status,
        "document_status": p.document_status or {},
        "publication_titles": p.publication_titles or [],
        "orcid": p.orcid,
        "google_scholar_url": p.google_scholar_url,
        "profile_confirmed": bool(p.profile_confirmed),
        "understood_summary": p.understood_summary,
    }


def enriched_profile_to_dict(p: ResearcherProfile) -> dict:
    """Profile dict plus completeness and the understanding summary."""
    data = profile_to_dict(p)
    data["completeness"] = profile_completeness(data)
    data["understanding"] = understanding_summary(data)
    return data


def opp_to_dict(o: Opportunity) -> dict:
    return {
        "id": o.id, "source": o.source, "external_id": o.external_id,
        "title": o.title, "type": o.type, "description": o.description,
        "funder": o.funder, "country": o.country, "amount": o.amount,
        "deadline": o.deadline, "source_url": o.source_url,
        "verified_at": o.verified_at, "is_link_out": o.is_link_out,
        "note": o.note, "requirements": o.requirements or {},
    }


def pub_to_dict(p) -> dict:
    return {"id": p.id, "doi": p.doi, "title": p.title,
            "authors": p.authors or [], "year": p.year, "venue": p.venue,
            "abstract": p.abstract, "citation_count": p.citation_count or 0,
            "source": p.source, "url": p.url}


def app_to_dict(a) -> dict:
    return {"id": a.id, "user_id": a.user_id, "opportunity_id": a.opportunity_id,
            "title": a.title, "status": a.status, "notes": a.notes,
            "deadline": a.deadline, "checklist": a.checklist or [],
            "budget": a.budget or {},
            "confirmation_reference": a.confirmation_reference,
            "outcome_notes": a.outcome_notes}


def comm_to_dict(c) -> dict:
    return {"id": c.id, "user_id": c.user_id, "kind": c.kind,
            "recipient_name": c.recipient_name, "recipient_email": c.recipient_email,
            "subject": c.subject, "body": c.body,
            "related_application_id": c.related_application_id, "sent": c.sent}


def deadline_to_dict(d) -> dict:
    return {"id": d.id, "user_id": d.user_id, "title": d.title,
            "due_date": d.due_date, "related_application_id": d.related_application_id,
            "reminder_sent": d.reminder_sent, "notes": d.notes}


def checkin_to_dict(c) -> dict:
    return {"id": c.id, "user_id": c.user_id, "application_id": c.application_id,
            "checkin_date": c.checkin_date, "status": c.status,
            "note": c.note, "next_step": c.next_step,
            "created_at": c.created_at.isoformat() if c.created_at else None}


def feedback_to_dict(f) -> dict:
    return {"id": f.id, "user_id": f.user_id,
            "opportunity_id": f.opportunity_id, "action": f.action,
            "reason": f.reason,
            "created_at": f.created_at.isoformat() if f.created_at else None}


def proposal_to_dict(p) -> dict:
    return {"id": p.id, "user_id": p.user_id,
            "application_id": p.application_id, "topic": p.topic,
            "content": p.content or {}, "sections": p.content or {},
            "budget": p.budget or {}, "generated_by": p.generated_by,
            "created_at": p.created_at.isoformat() if p.created_at else None}
