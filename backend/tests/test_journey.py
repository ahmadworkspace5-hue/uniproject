"""Student journey tests. No network: discovery, literature and
supervisor lookups are monkeypatched; opportunities are inserted
directly into the test database."""
import uuid
from datetime import date, timedelta

from sqlalchemy import create_engine, inspect, text

from app.database import SessionLocal
from app.journey import (
    build_reminders,
    default_checklist,
    generate_keywords,
    profile_completeness,
    score_opportunity,
    understanding_summary,
)
from app.migrations import ensure_columns
from app.models import Opportunity


def _headers(client):
    email = f"student-{uuid.uuid4().hex[:10]}@example.com"
    r = client.post("/api/auth/register",
                    json={"name": "Test Student", "email": email,
                          "password": "test-pass-123"})
    assert r.status_code == 201, r.text
    r = client.post("/api/auth/login",
                    json={"email": email, "password": "test-pass-123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _ai_profile(**overrides):
    profile = {
        "full_name": "Test Student", "email": "student@example.com",
        "degree_level": "BS", "field_of_study": "Artificial Intelligence",
        "cgpa": 3.6, "country": "Pakistan", "languages": ["English"],
        "skills": ["python", "deep learning"],
        "interests": ["machine learning", "computer vision"],
        "current_institution": "The Islamia University of Bahawalpur",
        "nationality": "Pakistani", "career_stage": "final year student",
        "graduation_year": 2026, "target_degree": "MS",
        "target_countries": ["Germany"],
        "funding_type": "fully funded scholarship",
        "language_test": "IELTS", "language_score": "7.0",
        "passport_status": "valid", "document_status": {},
        "publication_titles": [], "orcid": None, "google_scholar_url": None,
    }
    profile.update(overrides)
    return profile


def _marine_profile():
    return _ai_profile(
        field_of_study="Marine Biology",
        skills=["scuba diving", "field survey"],
        interests=["coral reef ecology", "ocean conservation"],
        target_countries=["Australia"], funding_type="research grant")


def _confirmed_user(client, profile=None):
    headers = _headers(client)
    r = client.post("/api/profile", headers=headers, json=profile or _ai_profile())
    assert r.status_code == 200, r.text
    r = client.post("/api/profile/confirm", headers=headers, json={"confirmed": True})
    assert r.status_code == 200, r.text
    return headers


def _insert_opp(title, description, **overrides):
    db = SessionLocal()
    try:
        opp = Opportunity(
            source="test", external_id=uuid.uuid4().hex, title=title,
            type=overrides.get("type", "scholarship"),
            description=description,
            funder=overrides.get("funder", "Test Funder"),
            country=overrides.get("country", "Germany"),
            amount=None,
            deadline=overrides.get(
                "deadline", (date.today() + timedelta(days=90)).isoformat()),
            source_url="https://example.org/opportunity",
            verified_at=date.today().isoformat(),
            is_link_out=False, note=None,
            requirements=overrides.get("requirements", {}),
            raw_payload={})
        db.add(opp)
        db.commit()
        db.refresh(opp)
        return opp.id
    finally:
        db.close()


def _ai_opp():
    return _insert_opp(
        "Machine Learning and Computer Vision Scholarship",
        "Fully funded scholarship for machine learning, computer vision and "
        "deep learning research with python in artificial intelligence.")


def _marine_opp():
    return _insert_opp(
        "Coral Reef Ecology Research Grant",
        "Ocean conservation and coral reef ecology field survey grant for "
        "marine biology researchers with scuba diving experience.",
        type="funding", country="Australia")


def _no_discovery(monkeypatch):
    monkeypatch.setattr(
        "app.routers.journey.run_discovery",
        lambda keyword_sets, opp_type, limit, db: (
            [], [{"source": "test", "status": "ok", "reason": "", "count": 0}]))


def _group_of(data, opp_id):
    for name, items in data["groups"].items():
        if any(item["id"] == opp_id for item in items):
            return name
    return None


# ------------------------------------------------------------- pure logic
def test_completeness_threshold_and_missing():
    result = profile_completeness(_ai_profile())
    assert result["percent"] == 100 and result["ready"] is True
    assert result["missing"] == [] and result["threshold"] == 80
    sparse = profile_completeness({"full_name": "Test Student"})
    assert sparse["ready"] is False
    assert "target_degree" in sparse["missing"]
    assert "passport_status" in sparse["missing"]


def test_understanding_summary_and_keywords_are_profile_specific():
    ai = understanding_summary(_ai_profile())
    assert "machine learning" in ai["summary"]
    assert "Germany" in ai["summary"] and "MS" in ai["summary"]
    assert "IELTS" in ai["summary"]
    marine_keywords = generate_keywords(_marine_profile())
    assert ai["keywords"] != marine_keywords
    assert "machine learning" in ai["keywords"]
    assert "coral reef ecology" in marine_keywords


def test_scoring_groups_and_eligibility_unknown_not_dumped():
    profile = _ai_profile()
    on_topic = score_opportunity(profile, {
        "title": "Machine Learning and Computer Vision Scholarship",
        "description": "machine learning computer vision deep learning python "
                       "artificial intelligence scholarship",
        "type": "scholarship", "country": "Germany",
        "deadline": "2999-01-01", "requirements": {}})
    assert on_topic["group"] == "best_match"
    assert on_topic["eligibility"]["result"] == "unknown"
    assert on_topic["score"] >= 55 and on_topic["reasons"]

    off_topic = score_opportunity(profile, {
        "title": "Coral Reef Ecology Grant",
        "description": "ocean conservation coral reef scuba diving survey",
        "type": "funding", "country": "Australia",
        "deadline": "2999-01-01", "requirements": {}})
    assert off_topic["group"] == "not_for_profile"

    hard_fail = score_opportunity(profile, {
        "title": "Machine Learning Scholarship",
        "description": "machine learning computer vision python",
        "type": "scholarship", "country": "Germany",
        "deadline": "2999-01-01", "requirements": {"degree_level": "PhD"}})
    assert hard_fail["eligibility"]["result"] == "not_eligible"
    assert hard_fail["group"] == "not_for_profile"


def test_default_checklist_uses_profile_documents():
    checklist = default_checklist(_ai_profile(), {"title": "X"})
    by_key = {item["key"]: item for item in checklist}
    assert by_key["passport"]["status"] == "done"
    assert by_key["language_test_result"]["status"] == "done"
    assert by_key["submit_official_portal"]["status"] == "pending"
    assert by_key["save_confirmation"]["status"] == "pending"


def test_build_reminders_urgency_and_terminal_skip():
    today = date(2026, 12, 12)
    app = {"id": 1, "title": "Soon", "status": "draft",
           "deadline": "2026-12-17",
           "checklist": default_checklist(_ai_profile(), {}), "checkins": [],
           "has_proposal": False, "has_email_draft": False}
    reminders = build_reminders([app], today=today)
    kinds = {r["kind"]: r for r in reminders}
    assert kinds["deadline"]["severity"] == "urgent"
    assert kinds["deadline"]["days_left"] == 5
    assert "documents" in kinds and "checkin" in kinds
    assert "proposal" in kinds and "email_draft" in kinds
    done_app = dict(app, status="accepted")
    assert build_reminders([done_app], today=today) == []
    far = dict(app, deadline="2027-06-01")
    far_kinds = {r["kind"]: r for r in build_reminders([far], today=today)}
    assert far_kinds["deadline"]["severity"] == "info"


# ------------------------------------------------------------------- API
def test_search_blocked_without_profile_and_when_incomplete(client, monkeypatch):
    _no_discovery(monkeypatch)
    headers = _headers(client)
    r = client.post("/api/journey/search", headers=headers, json={})
    assert r.status_code == 400
    detail = r.json()["detail"]
    assert detail["profile_confirmed"] is False
    assert "full_name" in detail["missing"]

    client.post("/api/profile", headers=headers,
                json={"full_name": "Test Student", "degree_level": "BS"})
    r = client.post("/api/journey/search", headers=headers, json={})
    assert r.status_code == 400
    detail = r.json()["detail"]
    assert detail["completeness_percent"] < 80
    assert "target_countries" in detail["missing"]


def test_confirm_flow_and_unconfirmed_search_blocked(client, monkeypatch):
    _no_discovery(monkeypatch)
    headers = _headers(client)
    client.post("/api/profile", headers=headers, json={"full_name": "Test Student"})
    r = client.post("/api/profile/confirm", headers=headers, json={"confirmed": True})
    assert r.status_code == 400
    assert "target_degree" in r.json()["detail"]["missing"]

    r = client.post("/api/profile", headers=headers, json=_ai_profile())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["completeness"]["ready"] is True
    assert "machine learning" in body["understanding"]["summary"]
    assert body["profile_confirmed"] is False
    assert body["target_countries"] == ["Germany"]

    r = client.post("/api/journey/search", headers=headers, json={})
    assert r.status_code == 400
    assert r.json()["detail"]["profile_confirmed"] is False

    r = client.post("/api/profile/confirm", headers=headers, json={"confirmed": True})
    assert r.status_code == 200, r.text
    assert r.json()["profile_confirmed"] is True
    assert "machine learning" in r.json()["understood_summary"]

    # Changing a key field resets confirmation.
    r = client.post("/api/profile", headers=headers,
                    json=_ai_profile(interests=["natural language processing"]))
    assert r.json()["profile_confirmed"] is False


def test_personalized_search_grouping_and_beyond_profile(client, monkeypatch):
    _no_discovery(monkeypatch)
    ai_id, marine_id = _ai_opp(), _marine_opp()

    ai_headers = _confirmed_user(client, _ai_profile())
    r = client.post("/api/journey/search", headers=ai_headers,
                    json={"include_beyond_profile": False, "limit": 100})
    assert r.status_code == 200, r.text
    data = r.json()
    assert "machine learning" in data["keywords"]
    assert _group_of(data, ai_id) == "best_match"
    # Not-for-profile items are hidden, but their count is reported.
    assert _group_of(data, marine_id) is None
    assert data["groups"]["not_for_profile"] == []
    assert data["counts"]["not_for_profile"] >= 1
    assert data["beyond_profile_included"] is False
    best = next(i for i in data["groups"]["best_match"] if i["id"] == ai_id)
    assert best["match"]["group"] == "best_match"
    assert best["match"]["eligibility"]["result"] == "unknown"

    r = client.post("/api/journey/search", headers=ai_headers,
                    json={"include_beyond_profile": True, "limit": 100})
    assert _group_of(r.json(), marine_id) == "not_for_profile"

    # The same pool ranks differently for a contrasting profile.
    marine_headers = _confirmed_user(client, _marine_profile())
    r = client.post("/api/journey/search", headers=marine_headers,
                    json={"include_beyond_profile": True, "limit": 100})
    assert r.status_code == 200, r.text
    data = r.json()
    assert "coral reef ecology" in data["keywords"]
    assert _group_of(data, marine_id) == "best_match"
    assert _group_of(data, ai_id) == "not_for_profile"


def test_rejected_feedback_excluded_from_search(client, monkeypatch):
    _no_discovery(monkeypatch)
    opp_id = _ai_opp()
    headers = _confirmed_user(client)
    r = client.post("/api/journey/feedback", headers=headers,
                    json={"opportunity_id": opp_id, "action": "saved"})
    assert r.status_code == 200 and r.json()["action"] == "saved"
    r = client.post("/api/journey/feedback", headers=headers,
                    json={"opportunity_id": opp_id, "action": "rejected",
                          "reason": "Not a fit"})
    assert r.status_code == 200 and r.json()["action"] == "rejected"
    r = client.post("/api/journey/search", headers=headers,
                    json={"include_beyond_profile": True, "limit": 100})
    assert _group_of(r.json(), opp_id) is None


def test_start_application_idempotent_workspace_and_ownership(client):
    opp_id = _ai_opp()
    headers = _confirmed_user(client)
    r = client.post("/api/journey/applications", headers=headers,
                    json={"opportunity_id": opp_id})
    assert r.status_code in (200, 201), r.text
    workspace = r.json()
    app_id = workspace["application"]["id"]
    assert workspace["application"]["status"] == "draft"
    assert workspace["opportunity"]["id"] == opp_id
    keys = {item["key"] for item in workspace["checklist"]}
    assert {"verify_eligibility", "research_proposal",
            "submit_official_portal", "save_confirmation"} <= keys
    assert workspace["next_step"]
    assert workspace["proposal"] is None and workspace["email_draft"] is None

    r = client.post("/api/journey/applications", headers=headers,
                    json={"opportunity_id": opp_id})
    assert r.json()["application"]["id"] == app_id

    other = _headers(client)
    r = client.get(f"/api/journey/applications/{app_id}", headers=other)
    assert r.status_code == 404


def test_checklist_checkin_and_reminders(client):
    deadline = (date.today() + timedelta(days=5)).isoformat()
    opp_id = _insert_opp(
        "Machine Learning Scholarship With Near Deadline",
        "machine learning computer vision python scholarship",
        deadline=deadline)
    headers = _confirmed_user(client)
    workspace = client.post("/api/journey/applications", headers=headers,
                            json={"opportunity_id": opp_id}).json()
    app_id = workspace["application"]["id"]

    checklist = workspace["checklist"]
    checklist[0]["status"] = "bogus"
    r = client.put(f"/api/journey/applications/{app_id}/checklist",
                   headers=headers, json={"checklist": checklist})
    assert r.status_code == 400
    checklist[0]["status"] = "done"
    r = client.put(f"/api/journey/applications/{app_id}/checklist",
                   headers=headers, json={"checklist": checklist})
    assert r.status_code == 200, r.text
    assert r.json()["progress_percent"] > 0

    r = client.get("/api/journey/reminders", headers=headers)
    assert r.status_code == 200
    mine = [x for x in r.json() if x["application_id"] == app_id]
    kinds = {x["kind"]: x for x in mine}
    assert kinds["deadline"]["severity"] == "urgent"
    assert kinds["deadline"]["days_left"] == 5
    assert "documents" in kinds and "checkin" in kinds

    r = client.post(f"/api/journey/applications/{app_id}/checkin",
                    headers=headers,
                    json={"status": "stuck", "note": "Waiting for transcript"})
    assert r.status_code in (200, 201), r.text
    assert r.json()["checkin"]["status"] == "stuck"
    assert r.json()["checkin"]["checkin_date"] == date.today().isoformat()
    assert "stuck" in r.json()["next_step"].lower()

    r = client.get(f"/api/journey/applications/{app_id}/checkin", headers=headers)
    assert len(r.json()) == 1 and r.json()[0]["note"] == "Waiting for transcript"


def test_workspace_tools_proposal_budget_email_supervisors(client, monkeypatch):
    monkeypatch.setattr(
        "app.routers.journey.search_publications",
        lambda topic, limit: ([{"title": "A Paper", "abstract": "Machine "
                                 "learning results are strong and repeatable "
                                 "across several public benchmark datasets."}],
                              [{"source": "crossref", "status": "ok",
                                "reason": "", "count": 1}]))
    monkeypatch.setattr(
        "app.routers.journey.search_orcid",
        lambda q: ([{"orcid": "0000-0001", "name": "Dr Example",
                     "affiliation": "Example University", "source": "orcid"}],
                   {"source": "orcid", "status": "ok", "reason": "", "count": 1}))
    monkeypatch.setattr(
        "app.routers.journey.search_crossref_authors",
        lambda q: ([], {"source": "crossref", "status": "ok",
                        "reason": "", "count": 0}))
    opp_id = _ai_opp()
    headers = _confirmed_user(client)
    app_id = client.post("/api/journey/applications", headers=headers,
                         json={"opportunity_id": opp_id}).json()["application"]["id"]

    r = client.post(f"/api/journey/applications/{app_id}/proposal",
                    headers=headers, json={"topic": "machine learning"})
    assert r.status_code == 200, r.text
    assert r.json()["proposal"]["application_id"] == app_id
    assert r.json()["literature_count"] == 1

    r = client.post(f"/api/journey/applications/{app_id}/budget",
                    headers=headers, json={"total": 10000, "duration_months": 12})
    assert r.status_code == 200 and r.json()["total"] == 10000

    r = client.post(f"/api/journey/applications/{app_id}/email-draft",
                    headers=headers,
                    json={"supervisor_name": "Dr Example",
                          "supervisor_email": "dr@example.org"})
    assert r.status_code == 200, r.text
    assert r.json()["sent"] is False
    assert "Dr Example" in r.json()["draft"]["body"]

    r = client.post(f"/api/journey/applications/{app_id}/supervisors",
                    headers=headers, json={})
    assert r.status_code == 200, r.text
    assert r.json()["supervisors"][0]["name"] == "Dr Example"
    assert r.json()["query"] == "machine learning"

    workspace = client.get(f"/api/journey/applications/{app_id}",
                           headers=headers).json()
    assert workspace["proposal"]["application_id"] == app_id
    assert workspace["email_draft"]["sent"] is False
    assert workspace["application"]["budget"]["total"] == 10000


def test_status_transitions_and_confirmation_reference(client):
    opp_id = _ai_opp()
    headers = _confirmed_user(client)
    app_id = client.post("/api/journey/applications", headers=headers,
                         json={"opportunity_id": opp_id}).json()["application"]["id"]

    r = client.put(f"/api/journey/applications/{app_id}/status",
                   headers=headers, json={"status": "accepted"})
    assert r.status_code == 400

    r = client.put(f"/api/journey/applications/{app_id}/status",
                   headers=headers,
                   json={"status": "submitted",
                         "confirmation_reference": "CONF-2026-001"})
    assert r.status_code == 200, r.text
    assert r.json()["application"]["confirmation_reference"] == "CONF-2026-001"

    for status in ("under review", "waitlisted", "accepted"):
        r = client.put(f"/api/journey/applications/{app_id}/status",
                       headers=headers, json={"status": status})
        assert r.status_code == 200, (status, r.text)
    assert r.json()["application"]["status"] == "accepted"

    r = client.get("/api/journey/reminders", headers=headers)
    assert [x for x in r.json() if x["application_id"] == app_id] == []

    status = client.get("/api/journey/status", headers=headers).json()
    assert status["has_profile"] is True
    assert status["profile_confirmed"] is True
    assert status["applications_count"] >= 1


def test_ensure_columns_migrates_old_schema(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path}/old.db")
    with engine.begin() as conn:
        conn.execute(text(
            "CREATE TABLE researcher_profiles "
            "(id INTEGER PRIMARY KEY, user_id INTEGER, full_name VARCHAR(200))"))
        conn.execute(text(
            "CREATE TABLE applications "
            "(id INTEGER PRIMARY KEY, user_id INTEGER, title VARCHAR(500), "
            "status VARCHAR(50))"))
        conn.execute(text(
            "CREATE TABLE proposals "
            "(id INTEGER PRIMARY KEY, user_id INTEGER, topic VARCHAR(500))"))
        conn.execute(text(
            "INSERT INTO researcher_profiles (id, user_id, full_name) "
            "VALUES (1, 1, 'Existing Student')"))
    added = ensure_columns(engine)
    assert "researcher_profiles.target_degree" in added
    assert "researcher_profiles.profile_confirmed" in added
    assert "applications.checklist" in added
    assert "applications.confirmation_reference" in added
    assert "proposals.application_id" in added
    columns = {c["name"] for c in inspect(engine).get_columns("researcher_profiles")}
    assert {"target_countries", "document_status", "understood_summary"} <= columns
    with engine.connect() as conn:
        row = conn.execute(text(
            "SELECT full_name, profile_confirmed FROM researcher_profiles "
            "WHERE id = 1")).first()
    assert row[0] == "Existing Student"
    assert ensure_columns(engine) == []


def test_link_out_portal_matching_target_is_partial_match():
    from app.journey import score_opportunity
    profile = {"interests": ["machine learning"], "field_of_study": "Artificial Intelligence",
               "skills": ["Python"], "target_degree": "MS",
               "target_countries": ["Germany"], "funding_type": "fully-funded"}
    opp = {"title": "DAAD Scholarship Database — scholarships for study in Germany",
           "description": None, "funder": "DAAD Scholarship Database",
           "type": "scholarship", "country": None, "deadline": None,
           "is_link_out": True, "requirements": {}}
    result = score_opportunity(profile, opp)
    assert result["group"] == "partial_match"
    assert any("Official portal" in r for r in result["reasons"])
