"""Communication & Monitoring Agent.

Input:  {"supervisor": {...}, "profile": {...}, "purpose": str,
         "applications": [...], "deadlines": [...]}
Output: {"agent": "communication_monitoring", "status": ..., "data": {
         "email_draft": {...}, "upcoming_deadlines": [...], "follow_up_suggestions": [...]}}
DRAFT-ONLY: this agent only writes drafts. No email is ever sent by it.
"""
from datetime import date

from app.agents.base import BaseAgent


def build_outreach_draft(supervisor: dict, profile: dict, purpose: str = "") -> dict:
    name = (supervisor.get("name") or "Professor").strip()
    affiliation = supervisor.get("affiliation") or ""
    applicant = profile.get("full_name") or "a researcher"
    field = profile.get("field_of_study") or "my field"
    skills = ", ".join((profile.get("skills") or [])[:5])
    interests = ", ".join((profile.get("interests") or [])[:5])
    subject = f"Prospective PhD researcher — {field}" if not purpose else f"Research inquiry — {purpose}"
    body_lines = [
        f"Dear {name},",
        "",
        f"My name is {applicant}, and I am writing to express my interest in your research group"
        + (f" at {affiliation}" if affiliation else "") + ".",
        "",
        f"My background is in {field}" + (f", with experience in {skills}" if skills else "") + ".",
    ]
    if interests:
        body_lines.append(f"My research interests include {interests}.")
    if purpose:
        body_lines.append(f"I am writing regarding: {purpose}.")
    body_lines += [
        "",
        "I have attached my CV and would be grateful for any guidance on open positions "
        "or upcoming opportunities in your group.",
        "",
        "Thank you for your time and consideration.",
        "",
        f"Kind regards,\n{applicant}",
    ]
    return {"subject": subject, "body": "\n".join(body_lines),
            "recipient_name": name, "recipient_email": supervisor.get("email"),
            "note": "Draft only — no email has been sent."}


class CommunicationMonitoringAgent(BaseAgent):
    name = "communication_monitoring"

    def run(self, payload: dict) -> dict:
        supervisor = payload.get("supervisor") or {}
        profile = payload.get("profile") or {}
        draft = build_outreach_draft(supervisor, profile, payload.get("purpose", ""))
        today = date.today().isoformat()
        upcoming = [d for d in (payload.get("deadlines") or [])
                    if d.get("due_date") and d["due_date"] >= today]
        upcoming.sort(key=lambda d: d["due_date"])
        suggestions = []
        for app in (payload.get("applications") or []):
            if app.get("status") in ("submitted", "under review"):
                suggestions.append(
                    f"Follow up on '{app.get('title')}' (status: {app.get('status')}) "
                    "if no reply has arrived within 3 weeks.")
        return {"agent": self.name, "status": "ok",
                "data": {"email_draft": draft,
                         "upcoming_deadlines": upcoming[:5],
                         "follow_up_suggestions": suggestions}}
