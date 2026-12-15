"""Student journey logic: profile completeness, understanding summary,
personalized keyword generation, opportunity scoring/grouping, application
checklists, next steps and reminders.

Pure functions over plain dicts so they are unit-testable without a
database or network. Scoring is a composite: profile keyword-phrase hits,
shared-token overlap, TF-IDF similarity, title hits, plus small bonuses
for target country / opportunity type / a future deadline and confirmed
eligibility. TF-IDF scores alone are small, so they are only one part.
Eligibility "unknown" (no requirements published) never by itself pushes
an on-topic opportunity into not_for_profile.
"""
import re
from datetime import date, datetime

from app.eligibility import assess_eligibility
from app.matching import keyword_overlap, match_one

COMPLETENESS_THRESHOLD = 80

REQUIRED_PROFILE_FIELDS = [
    "full_name", "degree_level", "field_of_study", "cgpa", "country",
    "interests", "skills", "target_degree", "target_countries",
    "funding_type", "language_test", "passport_status", "career_stage",
    "current_institution",
]

# Fields whose change invalidates a previously confirmed understanding.
KEY_PROFILE_FIELDS = REQUIRED_PROFILE_FIELDS + [
    "nationality", "graduation_year", "language_score", "document_status",
    "publication_titles",
]

CHECKLIST_STATUSES = {"pending", "in_progress", "done", "not_applicable"}
CHECKIN_STATUSES = {"done", "not_done", "stuck"}

STATUS_TRANSITIONS = {
    "draft": {"ready", "submitted"},
    "ready": {"draft", "submitted"},
    "submitted": {"under review"},
    "under review": {"accepted", "rejected", "waitlisted"},
    "waitlisted": {"accepted", "rejected", "under review"},
    "accepted": set(),
    "rejected": set(),
}

_HARD_CRITERIA = {"degree_level", "country", "cgpa"}
_DOCUMENT_KEYS = {
    "passport", "language_test_result", "transcripts", "cv",
    "statement_of_purpose", "recommendation_letters",
}
_SEVERITY_RANK = {"overdue": 0, "urgent": 1, "warning": 2, "info": 3}

# Search-term synonyms: students write abbreviations, funders write the
# long form (and vice versa). Expanding both ways makes the same profile
# find far more real listings.
_SYNONYMS = {
    "ai": "artificial intelligence",
    "artificial intelligence": "AI",
    "ml": "machine learning",
    "machine learning": "ML",
    "dl": "deep learning",
    "nlp": "natural language processing",
    "natural language processing": "NLP",
    "cv": "computer vision",
    "computer vision": "CV",
    "ds": "data science",
    "iot": "internet of things",
    "hci": "human computer interaction",
    "bioinformatics": "computational biology",
    "computational biology": "bioinformatics",
    "renewable energy": "clean energy",
    "clean energy": "renewable energy",
    "climate change": "climate science",
    "public health": "global health",
    "cybersecurity": "information security",
    "information security": "cybersecurity",
    "robotics": "autonomous systems",
    "quantum computing": "quantum information",
}


def _synonym_for(term: str) -> str | None:
    return _SYNONYMS.get(" ".join(str(term).strip().lower().split()))


def _filled(value) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (list, tuple, dict, set)):
        return len(value) > 0
    return True  # numbers (including 0) count as recorded


def profile_completeness(profile: dict) -> dict:
    profile = profile or {}
    missing = [f for f in REQUIRED_PROFILE_FIELDS if not _filled(profile.get(f))]
    filled = len(REQUIRED_PROFILE_FIELDS) - len(missing)
    percent = round(100 * filled / len(REQUIRED_PROFILE_FIELDS))
    return {
        "percent": percent,
        "missing": missing,
        "ready": percent >= COMPLETENESS_THRESHOLD,
        "threshold": COMPLETENESS_THRESHOLD,
        "filled": filled,
        "total": len(REQUIRED_PROFILE_FIELDS),
    }


def generate_keywords(profile: dict) -> list[str]:
    """Profile-specific search keywords, most specific first.

    Interests, field and skills come first, each followed by its synonym
    expansion (AI <-> artificial intelligence) so abbreviation-style
    profiles still match funder wording. Then come goal combinations
    (degree + field, field + scholarship/fellowship, country + field)
    which are how scholarship portals are actually indexed.
    """
    profile = profile or {}
    candidates: list[str] = []

    def add(term) -> None:
        text = " ".join(str(term or "").strip().split())
        if not text:
            return
        candidates.append(text)
        synonym = _synonym_for(text)
        if synonym:
            candidates.append(synonym)

    for interest in profile.get("interests") or []:
        add(interest)
    field = profile.get("field_of_study")
    if field:
        add(field)
    for skill in profile.get("skills") or []:
        add(skill)
    target = profile.get("target_degree")
    if target and field:
        candidates.append(f"{target} {field}")
    if profile.get("funding_type") and field:
        candidates.append(f"{profile['funding_type']} {field}")
    if field:
        candidates.append(f"{field} scholarship")
        candidates.append(f"{field} fellowship")
        for country in (profile.get("target_countries") or [])[:2]:
            candidates.append(f"{field} scholarship {country}")
    for title in (profile.get("publication_titles") or [])[:2]:
        candidates.append(str(title))

    seen, out = set(), []
    for cand in candidates:
        cleaned = " ".join(cand.strip().split())
        key = cleaned.lower()
        if cleaned and key not in seen:
            seen.add(key)
            out.append(cleaned)
    return out[:12]


def understanding_summary(profile: dict) -> dict:
    """The system's 'what I understood' summary for student confirmation."""
    p = profile or {}
    keywords = generate_keywords(p)
    name = p.get("full_name") or "The student"
    parts = []
    background = f"{name} holds a {p['degree_level']}" if p.get("degree_level") else name
    if p.get("field_of_study"):
        background += f" in {p['field_of_study']}"
    if p.get("current_institution"):
        background += f" from {p['current_institution']}"
    if p.get("graduation_year"):
        background += f" (graduated {p['graduation_year']})"
    if p.get("cgpa") is not None:
        background += f", with a CGPA of {p['cgpa']}"
    parts.append(background + ".")
    if p.get("career_stage"):
        parts.append(f"Current career stage: {p['career_stage']}.")
    if p.get("country") or p.get("nationality"):
        origin = p.get("nationality") or p.get("country")
        parts.append(f"Based in {p['country']}" if p.get("country")
                     else f"Nationality: {origin}")
        if p.get("country") and p.get("nationality"):
            parts[-1] += f" (nationality: {p['nationality']})"
        parts[-1] += "."
    if p.get("interests"):
        parts.append("Research interests: " + ", ".join(map(str, p["interests"])) + ".")
    if p.get("skills"):
        parts.append("Skills: " + ", ".join(map(str, p["skills"])) + ".")
    looking = []
    if p.get("target_degree"):
        article = "an" if str(p['target_degree']).strip().lower() in ("ms", "mphil") or str(p['target_degree'])[:1].lower() in "aeiou" else "a"
        looking.append(f"{article} {p['target_degree']}")
    if p.get("target_countries"):
        looking.append("in " + ", ".join(map(str, p["target_countries"])))
    if p.get("funding_type"):
        funding_text = str(p['funding_type'])
        looking.append(f"with {funding_text} support" if "fund" in funding_text.lower()
            and "funding" not in funding_text.lower()
            else f"with {funding_text}" if any(
            w in funding_text.lower() for w in ("funding", "scholarship", "fellowship"))
            else f"with {funding_text} funding")
    if looking:
        parts.append("Looking for " + " ".join(looking) + ".")
    if p.get("language_test"):
        lang = f"Language test: {p['language_test']}"
        if p.get("language_score") not in (None, ""):
            lang += f" (score {p['language_score']})"
        parts.append(lang + ".")
    if p.get("passport_status"):
        parts.append(f"Passport status: {p['passport_status']}.")
    if p.get("publication_titles"):
        parts.append(f"{len(p['publication_titles'])} publication(s) listed.")
    summary = " ".join(parts)
    return {
        "summary": summary,
        "keywords": keywords,
        "background": parts[0] if parts else "",
        "looking_for": " ".join(looking) if looking else "",
        "target_degree": p.get("target_degree"),
        "target_countries": p.get("target_countries") or [],
        "funding_type": p.get("funding_type"),
        "interests": p.get("interests") or [],
        "skills": p.get("skills") or [],
    }


def _parse_date(value) -> date | None:
    if not value:
        return None
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    text = str(value).strip()[:10]
    # ISO first; MM/DD/YYYY second for rows stored before Grants.gov
    # deadlines were normalised at ingest.
    for fmt in ("%Y-%m-%d", "%m/%d/%Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def _eligibility_view(profile: dict, opp: dict) -> dict:
    requirements = opp.get("requirements") or {}
    assessed = assess_eligibility(profile, requirements)
    criteria = assessed["criteria"]
    hard_fail = any(c["result"] == "fail" and c["criterion"] in _HARD_CRITERIA
                    for c in criteria)
    if hard_fail:
        result = "not_eligible"
        failed = [c["detail"] for c in criteria if c["result"] == "fail"]
        summary = "Does not meet: " + " ".join(failed)
    elif assessed["eligible"]:
        result = "eligible"
        summary = "Meets the published eligibility criteria that could be checked."
    elif assessed["total_checked"]:
        result = "unknown"
        summary = ("Some published criteria could not be confirmed from the "
                   "profile; check the official page before applying.")
    else:
        result = "unknown"
        summary = ("No eligibility requirements were published for this "
                   "opportunity, so eligibility could not be checked. "
                   "Confirm the rules on the official page.")
    return {"result": result, "criteria": criteria, "summary": summary,
            "score": assessed["score"], "disclaimer": assessed["disclaimer"]}


def score_opportunity(profile: dict, opp: dict, today: date | None = None) -> dict:
    profile = profile or {}
    opp = opp or {}
    today = today or date.today()
    reasons: list[str] = []

    opp_text = " ".join(str(opp.get(k) or "") for k in
                        ("title", "description", "funder", "type")).lower()
    # Score only genuine research keywords (interests, field, skills).
    # Generated search combinations such as "MS Artificial Intelligence"
    # would double-count the field phrase and inflate weak matches.
    keywords = []
    for value in [*(profile.get("interests") or []),
                  profile.get("field_of_study"),
                  *(profile.get("skills") or [])]:
        text = str(value or "").strip()
        if text and text.lower() not in [k.lower() for k in keywords]:
            keywords.append(text)
    hits = []
    for kw in keywords:
        tokens = [t for t in re.findall(r"[a-z0-9]+", kw.lower()) if len(t) > 2]
        if tokens and all(t in opp_text for t in tokens):
            hits.append(kw)
    phrase_points = min(len(hits), 4) / 4 * 45
    if hits:
        reasons.append("Matches your profile keywords: " + ", ".join(hits[:5]))

    _kw_score, shared = keyword_overlap(profile, opp)
    shared_points = min(len(shared), 6) / 6 * 25
    if shared:
        reasons.append("Shared terms with your profile: " + ", ".join(shared[:8]))

    semantic = match_one(profile, opp, method="tfidf")["semantic_score"]
    title = str(opp.get("title") or "").lower()
    _stop = {"and", "the", "for", "with", "using", "data"}
    title_tokens = {t for kw in keywords
                    for t in re.findall(r"[a-z0-9]+", kw.lower())
                    if len(t) > 2 and t not in _stop}
    title_hits = [t for t in title_tokens if t in title]
    title_points = min(len(title_hits), 4) / 4 * 10
    if title_hits:
        reasons.append("Title mentions: " + ", ".join(sorted(title_hits)[:4]))

    relevance = phrase_points + shared_points + semantic * 25 + title_points

    bonus = 0.0
    targets = [str(c).strip().lower() for c in (profile.get("target_countries") or [])]
    opp_country = str(opp.get("country") or "").strip().lower()
    if opp_country and targets and any(t in opp_country or opp_country in t
                                       for t in targets):
        bonus += 8
        reasons.append(f"In one of your target countries ({opp.get('country')})")
    funding = str(profile.get("funding_type") or "").lower()
    opp_type = str(opp.get("type") or "").lower()
    type_words = {"scholarship", "fellowship", "postdoc", "job", "funding", "grant"}
    if opp_type and (opp_type in funding or
                     any(w in funding and w in opp_type for w in type_words)):
        bonus += 6
        reasons.append(f"Opportunity type ({opp.get('type')}) fits your funding goal")
    deadline = _parse_date(opp.get("deadline"))
    if not deadline:
        reasons.append("No deadline was published by the source; "
                       "confirm the closing date on the official page")
    if deadline:
        if deadline >= today:
            bonus += 4
            reasons.append(f"Deadline {deadline.isoformat()} is still open")
        else:
            bonus -= 15
            reasons.append(f"Deadline {deadline.isoformat()} has passed")

    # NSF/NIH records are PAST awards: already funded, not open to apply.
    # They are useful for finding active labs/supervisors, so they stay
    # visible but can never be a Best Match.
    requirements = opp.get("requirements") or {}
    past_award = (requirements.get("kind") == "past_award"
                  or str(opp.get("source") or "").lower() in ("nsf", "nih"))
    expired = bool(deadline and deadline < today)
    if past_award:
        reasons.append(
            "Past award record — already funded, so it is not open to "
            "apply; use it to find active labs and supervisors in your field")

    eligibility = _eligibility_view(profile, opp)
    if eligibility["result"] == "eligible":
        bonus += 8
        reasons.append("You meet the published eligibility criteria")
    elif eligibility["result"] == "not_eligible":
        reasons.append("Eligibility: " + eligibility["summary"])
    else:
        reasons.append("Eligibility could not be confirmed from published "
                       "requirements; check the official page")

    score = relevance + bonus
    if eligibility["result"] == "not_eligible":
        score = min(score, 25)
    score = int(round(max(0.0, min(100.0, score))))

    if (eligibility["result"] == "not_eligible" or expired
            or relevance < 10 or score < 28):
        group = "not_for_profile"
    elif score >= 55:
        group = "best_match"
    else:
        group = "partial_match"
    if past_award and group == "best_match":
        group = "partial_match"
        score = min(score, 54)
    if relevance < 10 and eligibility["result"] != "not_eligible":
        reasons.append("Very little overlap with your confirmed profile")
    # Official link-out portals (DAAD, EURAXESS, Erasmus+) publish no live
    # feed, so keyword scoring cannot judge them. When the portal matches
    # the target country or target type, surface it as a Partial Match
    # with the honest link-out reason instead of hiding it.
    if opp.get("is_link_out") and eligibility["result"] != "not_eligible":
        portal_text = (str(opp.get("title") or "") + " " +
                       str(opp.get("funder") or "")).lower()
        country_hit = any(t and t in portal_text for t in targets)
        target_degree = str(profile.get("target_degree") or "").lower()
        type_hit = bool(opp_type) and (
            opp_type in funding or
            (opp_type == "scholarship" and target_degree in ("ms", "phd", "mphil")) or
            (opp_type == "postdoc" and "postdoc" in target_degree) or
            (opp_type == "job" and "job" in target_degree))
        if country_hit or type_hit:
            score = max(score, 40)
            if group == "not_for_profile":
                group = "partial_match"
            reasons.insert(0, "Official portal matching your goal; it has no "
                              "live feed, so search it directly on the source site")
    return {"score": score, "reasons": reasons, "eligibility": eligibility,
            "group": group, "past_award": past_award, "expired": expired}


def default_checklist(profile: dict, opp: dict) -> list[dict]:
    p = profile or {}
    docs = p.get("document_status") or {}

    def doc_status(key, fallback="pending"):
        value = str(docs.get(key) or "").strip().lower()
        if value in ("done", "ready", "complete", "completed", "available", "yes"):
            return "done"
        if value in ("in_progress", "in progress", "started"):
            return "in_progress"
        if value in ("not_applicable", "not applicable", "n/a"):
            return "not_applicable"
        return fallback

    passport = str(p.get("passport_status") or "").strip().lower()
    passport_status = "done" if passport in (
        "valid", "ready", "have", "yes", "available", "obtained") else doc_status("passport")
    language_status = "done" if p.get("language_score") not in (None, "") \
        else doc_status("language_test")
    target = str(p.get("target_degree") or "").lower()
    supervisor_status = "pending" if target in ("ms", "mphil", "phd", "doctorate") \
        else "not_applicable"

    items = [
        ("verify_eligibility", "Verify eligibility on the official page", "pending",
         "Confirm degree, country, CGPA and language rules before investing time."),
        ("read_official_page", "Read the official opportunity page in full", "pending",
         "Submission happens on the official portal, not in this platform."),
        ("passport", "Passport ready", passport_status,
         f"Profile passport status: {p.get('passport_status') or 'not recorded'}."),
        ("language_test_result", "Language test result ready", language_status,
         (f"{p.get('language_test')} score {p.get('language_score')}."
          if p.get("language_test") else "No language test recorded in the profile.")),
        ("transcripts", "Transcripts and degree documents ready",
         doc_status("transcripts"), "Attested copies if the funder requires them."),
        ("cv", "CV updated for this opportunity", doc_status("cv"),
         "Tailor the CV to this opportunity's field and requirements."),
        ("statement_of_purpose", "Statement of purpose / motivation letter drafted",
         doc_status("statement_of_purpose"), "Explain fit with the opportunity."),
        ("research_proposal", "Research proposal drafted", "pending",
         "Use the proposal tool in this workspace, then edit it yourself."),
        ("recommendation_letters", "Recommendation letters requested",
         doc_status("recommendation_letters"), "Ask referees early; give them the deadline."),
        ("supervisor_contact", "Supervisor contacted (email draft prepared)",
         supervisor_status, "Draft only in this platform; you send it yourself."),
        ("budget", "Budget estimated", "pending",
         "Use the budget tool in this workspace and check funder limits."),
        ("online_form", "Official online application form completed", "pending",
         "Fill the form on the official portal."),
        ("submit_official_portal", "Submitted on the official portal", "pending",
         "This platform does not submit for you."),
        ("save_confirmation", "Confirmation reference saved", "pending",
         "Record the confirmation reference after submitting."),
    ]
    return [{"key": k, "label": label, "status": status, "note": note}
            for k, label, status, note in items]


def _checklist_progress(checklist) -> int:
    items = [i for i in (checklist or []) if i.get("status") != "not_applicable"]
    if not items:
        return 0
    done = sum(1 for i in items if i.get("status") == "done")
    return round(100 * done / len(items))


def next_step(application: dict, checklist=None, checkins=None) -> str:
    app = application or {}
    checklist = checklist if checklist is not None else app.get("checklist") or []
    checkins = checkins or []
    status = app.get("status") or "draft"
    if status == "accepted":
        return "Accepted. Follow the funder's instructions for acceptance and enrolment."
    if status == "rejected":
        return "Rejected. Review the outcome notes and look for the next matching opportunity."
    if status == "waitlisted":
        return "Waitlisted. Check in regularly and watch for an update from the funder."
    if status == "under review":
        return "Under review. Wait for the funder's decision and keep checking in."
    if status == "submitted":
        if not app.get("confirmation_reference"):
            return "Record the confirmation reference from the official portal."
        return "Submitted. Mark it under review when the funder acknowledges it."
    latest = checkins[-1] if checkins else None
    if latest and latest.get("status") == "stuck":
        note = latest.get("note") or "the blocker you recorded"
        return f"You reported being stuck: {note}. Resolve that first, then check in again."
    for item in checklist:
        if item.get("status") == "in_progress":
            return f"Finish: {item.get('label')}"
    for item in checklist:
        if item.get("status") == "pending":
            return f"Next: {item.get('label')}"
    return ("Checklist complete. Submit on the official portal, then mark this "
            "application submitted with the confirmation reference.")


def build_reminders(applications: list[dict], today: date | None = None) -> list[dict]:
    """Reminders across applications. Each application dict may carry
    opportunity, checklist, checkins, has_proposal, has_email_draft."""
    today = today or date.today()
    reminders: list[dict] = []

    def add(app, kind, severity, message, due=None, days_left=None):
        reminders.append({
            "application_id": app.get("id"),
            "application_title": app.get("title"),
            "kind": kind,
            "severity": severity,
            "message": message,
            "due_date": due.isoformat() if isinstance(due, date) else due,
            "days_left": days_left,
        })

    for app in applications or []:
        status = app.get("status") or "draft"
        if status in ("accepted", "rejected"):
            continue
        opp = app.get("opportunity") or {}
        checklist = app.get("checklist") or []
        checkins = app.get("checkins") or []
        deadline = _parse_date(app.get("deadline") or opp.get("deadline"))
        days_left = (deadline - today).days if deadline else None
        active = status in ("draft", "ready")

        if active and deadline:
            if days_left < 0:
                severity = "overdue"
                message = (f"Deadline {deadline.isoformat()} has passed "
                           f"({abs(days_left)} day(s) ago).")
            elif days_left <= 7:
                severity = "urgent"
                message = f"Deadline is in {days_left} day(s) ({deadline.isoformat()})."
            elif days_left <= 30:
                severity = "warning"
                message = f"Deadline is in {days_left} day(s) ({deadline.isoformat()})."
            else:
                severity = "info"
                message = f"Deadline is in {days_left} day(s) ({deadline.isoformat()})."
            add(app, "deadline", severity, message, deadline, days_left)

        if active:
            missing_docs = [i for i in checklist
                            if i.get("key") in _DOCUMENT_KEYS
                            and i.get("status") in ("pending", "in_progress")]
            if missing_docs:
                severity = "info"
                if days_left is not None:
                    if days_left < 0:
                        severity = "overdue"
                    elif days_left <= 7:
                        severity = "urgent"
                    elif days_left <= 30:
                        severity = "warning"
                labels = ", ".join(i.get("label", i.get("key", "")) for i in missing_docs)
                add(app, "documents", severity,
                    f"Documents still incomplete: {labels}.", deadline, days_left)

            proposal_item = next((i for i in checklist
                                  if i.get("key") == "research_proposal"), None)
            has_proposal = app.get("has_proposal")
            if has_proposal is False or (has_proposal is None and proposal_item
                                         and proposal_item.get("status") != "done"):
                add(app, "proposal", "warning" if days_left is not None and days_left <= 30 else "info",
                    "No research proposal drafted yet for this application.",
                    deadline, days_left)
            email_item = next((i for i in checklist
                               if i.get("key") == "supervisor_contact"), None)
            has_email = app.get("has_email_draft")
            email_needed = email_item is None or email_item.get("status") != "not_applicable"
            if email_needed and (has_email is False or
                                 (has_email is None and email_item
                                  and email_item.get("status") not in ("done", "not_applicable"))):
                add(app, "email_draft", "info",
                    "No supervisor email draft prepared yet (draft only; you send it yourself).",
                    deadline, days_left)

        # Daily check-in reminder for every non-terminal application.
        dates = [d for d in (_parse_date(c.get("checkin_date")) for c in checkins) if d]
        latest = max(dates) if dates else None
        latest_entry = None
        if checkins:
            latest_entry = max(checkins,
                               key=lambda c: str(c.get("checkin_date") or ""))
        if latest_entry and latest_entry.get("status") == "stuck" and latest == today:
            add(app, "checkin", "warning",
                "You reported being stuck today. Note the blocker and the next small step.",
                deadline, days_left)
        elif latest is None:
            add(app, "checkin", "warning",
                "No check-in recorded yet. Record today's progress (done, not done, or stuck).",
                deadline, days_left)
        elif latest < today:
            stale = (today - latest).days
            severity = "warning" if stale >= 3 or (days_left is not None and days_left <= 7) else "info"
            add(app, "checkin", severity,
                f"No check-in today; last check-in was {stale} day(s) ago. "
                "Record today's progress (done, not done, or stuck).",
                deadline, days_left)

    reminders.sort(key=lambda r: (_SEVERITY_RANK.get(r["severity"], 9),
                                  r["days_left"] if r["days_left"] is not None else 10**9))
    return reminders
