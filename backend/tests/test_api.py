"""Auth + API integration tests (TestClient, mocked external calls)."""
import io

import pytest

from app import clients as clients_mod


def test_register_login_me_and_wrong_password(client):
    r = client.post("/api/auth/register",
                    json={"name": "Test User", "email": "test@example.com", "password": "secret123"})
    assert r.status_code == 201, r.text
    assert r.json()["email"] == "test@example.com"

    bad = client.post("/api/auth/login",
                      json={"email": "test@example.com", "password": "wrongpass"})
    assert bad.status_code == 401

    ok = client.post("/api/auth/login",
                     json={"email": "test@example.com", "password": "secret123"})
    assert ok.status_code == 200
    token = ok.json()["access_token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200 and me.json()["email"] == "test@example.com"

    anon = client.get("/api/auth/me")
    assert anon.status_code == 401


def test_opportunities_are_public(client):
    """Regression: public funding listings must not require login.

    The dashboard loads opportunities right after login; when this
    endpoint required auth but the frontend did not send a token, the
    401 wiped the fresh login and bounced the user back to /login.
    """
    r = client.get("/api/opportunities")
    assert r.status_code == 200, r.text
    assert "opportunities" in r.json()


def test_health_endpoint(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_sources_registry(client):
    r = client.get("/api/sources")
    assert r.status_code == 200
    keys = {s["key"] for s in r.json()["sources"]}
    assert {"crossref", "nsf", "nih", "grants_gov", "euraxess", "openalex"}.issubset(keys)
    statuses = {s["key"]: s["status"] for s in r.json()["sources"]}
    assert statuses["crossref"] == "verified"
    assert statuses["euraxess"] == "partial"
    assert statuses["openalex"] == "unavailable"


def test_profile_crud_and_cv_upload(client, auth_headers):
    r = client.post("/api/profile", headers=auth_headers, json={
        "full_name": "Abdul Ahad", "degree_level": "BS",
        "field_of_study": "artificial intelligence", "cgpa": 3.6,
        "country": "Pakistan", "skills": ["python", "machine learning"],
        "interests": ["nlp"], "languages": ["English"]})
    assert r.status_code == 200, r.text
    assert r.json()["full_name"] == "Abdul Ahad"

    r = client.get("/api/profile", headers=auth_headers)
    assert r.status_code == 200 and r.json()["skills"] == ["python", "machine learning"]

    cv = ("Abdul Ahad\nabdul@example.com\nEducation\nBS Artificial Intelligence 2023\n"
          "Skills\nPython, Machine Learning\nExperience\nResearch Assistant 2024\n")
    r = client.post("/api/profile/cv", headers=auth_headers,
                    files={"file": ("cv.txt", io.BytesIO(cv.encode()), "text/plain")})
    assert r.status_code == 200, r.text
    assert r.json()["email"] == "abdul@example.com"


def test_discover_funding_mocked(client, auth_headers, monkeypatch):
    from tests.conftest import make_mock_client
    from tests.test_clients import _handler

    mock = make_mock_client(_handler)
    monkeypatch.setattr("app.agents.discovery.search_nsf",
                        lambda kw, lim, client=None: clients_mod.search_nsf(kw, lim, client=mock))
    monkeypatch.setattr("app.agents.discovery.search_nih",
                        lambda kw, lim, client=None: clients_mod.search_nih(kw, lim, client=mock))
    monkeypatch.setattr("app.agents.discovery.search_grants_gov",
                        lambda kw, lim, client=None: clients_mod.search_grants_gov(kw, lim, client=mock))
    r = client.post("/api/discover/funding", headers=auth_headers,
                    json={"keywords": "artificial intelligence", "type": "funding", "limit": 5})
    assert r.status_code == 200, r.text
    data = r.json()
    assert len(data["opportunities"]) >= 3  # nsf + nih + grants.gov
    assert all(o["source_url"] and o["verified_at"] for o in data["opportunities"])
    assert data["sources"]

    r = client.get("/api/opportunities", headers=auth_headers, params={"limit": 5})
    assert r.status_code == 200 and r.json()["total"] >= 3
    opp_id = r.json()["opportunities"][0]["id"]
    r = client.get(f"/api/opportunities/{opp_id}", headers=auth_headers)
    assert r.status_code == 200


def test_match_and_eligibility(client, auth_headers):
    r = client.post("/api/match", headers=auth_headers,
                    json={"profile": {"field_of_study": "artificial intelligence",
                                      "skills": ["python", "machine learning"],
                                      "interests": ["nlp"], "summary": "AI researcher",
                                      "education": [], "experience": []}})
    assert r.status_code == 200, r.text
    assert isinstance(r.json()["matches"], list)

    r = client.post("/api/eligibility", headers=auth_headers,
                    json={"profile": {"degree_level": "MS", "country": "Pakistan", "cgpa": 3.5},
                          "requirements": {"degree_level": "BS", "min_cgpa": 3.0}})
    assert r.status_code == 200 and r.json()["score"] == 1.0
    assert "does not guarantee funding" in r.json()["disclaimer"]


def test_proposal_budget_novelty_outreach_mocked(client, auth_headers, monkeypatch):
    monkeypatch.setattr("app.routers.proposal.search_publications",
                        lambda q, lim: ([{"title": "RAG paper", "doi": "10.1/x", "year": 2024,
                                          "source": "crossref", "abstract": "This paper studies retrieval. It shows strong results."}], []))
    r = client.post("/api/proposal/generate", headers=auth_headers,
                    json={"topic": "RAG systems",
                          "profile": {"full_name": "Abdul", "field_of_study": "AI",
                                      "skills": ["python"], "interests": [], "education": [], "experience": []}})
    assert r.status_code == 200, r.text
    assert r.json()["generated_by"] == "template"
    assert r.json()["sections"]["title"].startswith("Research Proposal")

    r = client.post("/api/proposal/budget", headers=auth_headers, json={"total": 10000})
    assert r.status_code == 200
    assert r.json()["total"] == 10000
    assert len(r.json()["lines"]) == 4

    r = client.post("/api/novelty/assess", headers=auth_headers, json={"topic": "RAG systems"})
    assert r.status_code == 200
    assert "does not guarantee originality" in r.json()["disclaimer"]

    r = client.post("/api/outreach/draft", headers=auth_headers,
                    json={"supervisor": {"name": "Dr. Smith", "affiliation": "Oxford"},
                          "profile": {"full_name": "Abdul", "field_of_study": "AI",
                                      "skills": ["python"]}, "purpose": "PhD position"})
    assert r.status_code == 200
    assert r.json()["sent"] is False
    assert "Dr. Smith" in r.json()["draft"]["body"]


def test_applications_communications_deadlines_crud(client, auth_headers):
    # Applications
    r = client.post("/api/applications", headers=auth_headers,
                    json={"title": "NSF Grant", "status": "draft"})
    assert r.status_code == 201, r.text
    app_id = r.json()["id"]
    r = client.put(f"/api/applications/{app_id}", headers=auth_headers,
                   json={"title": "NSF Grant", "status": "submitted"})
    assert r.status_code == 200 and r.json()["status"] == "submitted"
    r = client.post("/api/applications", headers=auth_headers,
                    json={"title": "Bad", "status": "nope"})
    assert r.status_code == 400
    r = client.get("/api/applications", headers=auth_headers)
    assert any(a["id"] == app_id for a in r.json())

    # Communications
    r = client.post("/api/communications", headers=auth_headers,
                    json={"kind": "draft", "recipient_name": "Dr. Smith",
                          "subject": "Hello", "body": "Draft body"})
    assert r.status_code == 201, r.text
    comm_id = r.json()["id"]
    r = client.get(f"/api/communications/{comm_id}", headers=auth_headers)
    assert r.status_code == 200
    r = client.delete(f"/api/communications/{comm_id}", headers=auth_headers)
    assert r.status_code == 200

    # Deadlines
    r = client.post("/api/deadlines", headers=auth_headers,
                    json={"title": "Submit grant", "due_date": "2026-12-31"})
    assert r.status_code == 201, r.text
    dl_id = r.json()["id"]
    r = client.get("/api/deadlines", headers=auth_headers)
    assert any(d["id"] == dl_id for d in r.json())
    r = client.delete(f"/api/applications/{app_id}", headers=auth_headers)
    assert r.status_code == 200


def test_orchestrate_mocked(client, auth_headers, monkeypatch):
    from tests.conftest import make_mock_client
    from tests.test_clients import _handler

    mock = make_mock_client(_handler)
    for mod, fn in (("app.agents.discovery", "search_nsf"),
                    ("app.agents.discovery", "search_nih"),
                    ("app.agents.discovery", "search_grants_gov")):
        monkeypatch.setattr(f"{mod}.{fn}",
                            lambda kw, lim, client=None, _f=getattr(clients_mod, fn):
                            _f(kw, lim, client=mock))
    monkeypatch.setattr("app.agents.publication.search_publications",
                        lambda q, lim, client=None: clients_mod.search_publications(q, lim, client=mock))
    r = client.post("/api/orchestrate", headers=auth_headers,
                    json={"goal": "Find AI research funding", "limit": 5})
    assert r.status_code == 200, r.text
    data = r.json()
    assert set(data["sections"].keys()) == {"discovery", "profile", "publication",
                                            "matching", "eligibility", "proposal_budget",
                                            "communication_monitoring"}
    assert data["summary"]
