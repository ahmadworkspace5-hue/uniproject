"""Apply-flow + new backend behaviour tests (TestClient, mocked externals).

Covers the user-reported bug: he could not apply to opportunities.
The full flow is exercised end to end: register -> login -> discover
(mocked live sources) -> create application with only opportunity_id +
status "draft" (title falls back to the opportunity's title) -> list
shows it -> status moves through the whole pipeline
draft -> ready -> submitted -> under review -> accepted.
"""
import httpx

from app import clients as clients_mod
from tests.conftest import make_mock_client
from tests.test_clients import _handler


def _discover_one_opportunity(client, auth_headers, monkeypatch):
    """Run mocked discovery and return one stored opportunity (id, title)."""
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
    assert len(r.json()["opportunities"]) >= 3
    opp = r.json()["opportunities"][0]
    return opp["id"], opp["title"]


def test_apply_flow_full_status_pipeline(client, monkeypatch):
    # Register + login as a fresh user.
    r = client.post("/api/auth/register",
                    json={"name": "Apply User", "email": "applyflow@example.com",
                          "password": "secret123"})
    assert r.status_code == 201, r.text
    r = client.post("/api/auth/login",
                    json={"email": "applyflow@example.com", "password": "secret123"})
    assert r.status_code == 200, r.text
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}

    opp_id, opp_title = _discover_one_opportunity(client, headers, monkeypatch)

    # Create with ONLY opportunity_id + status draft: title must fall back
    # to the opportunity's title server-side.
    r = client.post("/api/applications", headers=headers,
                    json={"opportunity_id": opp_id, "status": "draft"})
    assert r.status_code == 201, r.text
    app_id = r.json()["id"]
    assert r.json()["status"] == "draft"
    assert r.json()["opportunity_id"] == opp_id
    assert r.json()["title"] == opp_title

    # List shows it.
    r = client.get("/api/applications", headers=headers)
    assert r.status_code == 200
    assert any(a["id"] == app_id and a["status"] == "draft" for a in r.json())

    # Move through the whole pipeline with status-only updates; the
    # stored title must survive each one.
    for status in ("ready", "submitted", "under review", "accepted"):
        r = client.put(f"/api/applications/{app_id}", headers=headers,
                       json={"status": status})
        assert r.status_code == 200, r.text
        assert r.json()["status"] == status
        assert r.json()["title"] == opp_title

    r = client.get(f"/api/applications/{app_id}", headers=headers)
    assert r.status_code == 200 and r.json()["status"] == "accepted"


def test_apply_requires_title_without_opportunity_and_rejects_bad_status(client, auth_headers):
    r = client.post("/api/applications", headers=auth_headers,
                    json={"status": "draft"})
    assert r.status_code == 400

    r = client.post("/api/applications", headers=auth_headers,
                    json={"opportunity_id": 999999, "status": "draft"})
    assert r.status_code == 404

    r = client.post("/api/applications", headers=auth_headers,
                    json={"title": "Bad", "status": "nope"})
    assert r.status_code == 400


def test_broad_discovery_aggregates_keyword_sets(client, auth_headers, monkeypatch):
    """broad: true runs the default keyword sets and merges per-source
    statuses, so one call returns more than a single keyword."""
    from app.agents.discovery import DEFAULT_BROAD_KEYWORD_SETS

    assert len(DEFAULT_BROAD_KEYWORD_SETS) == 8
    mock = make_mock_client(_handler)
    monkeypatch.setattr("app.agents.discovery.search_nsf",
                        lambda kw, lim, client=None: clients_mod.search_nsf(kw, lim, client=mock))
    monkeypatch.setattr("app.agents.discovery.search_nih",
                        lambda kw, lim, client=None: clients_mod.search_nih(kw, lim, client=mock))
    monkeypatch.setattr("app.agents.discovery.search_grants_gov",
                        lambda kw, lim, client=None: clients_mod.search_grants_gov(kw, lim, client=mock))
    r = client.post("/api/discover/funding", headers=auth_headers,
                    json={"broad": True, "type": "funding", "limit": 25})
    assert r.status_code == 200, r.text
    data = r.json()
    assert len(data["opportunities"]) >= 3
    # One merged status entry per funding source (not one per keyword set).
    funding_sources = {s["source"] for s in data["sources"]}
    assert {"nsf", "nih", "grants_gov"}.issubset(funding_sources)


def test_openalex_retries_429_then_succeeds():
    """429 twice (Retry-After: 0, so no real wait), then 200: the retry
    helper must try again and return the real records."""
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] < 3:
            return httpx.Response(429, headers={"Retry-After": "0"},
                                  json={"error": "Rate limit exceeded"})
        return httpx.Response(200, json={"results": [
            {"doi": "https://doi.org/10.9/test", "title": "Retry Paper",
             "publication_year": 2024, "authorships": [],
             "primary_location": {"source": {"display_name": "J"}},
             "cited_by_count": 3}]})

    c = make_mock_client(handler)
    items, st = clients_mod.search_openalex("ml", client=c)
    assert calls["n"] == 3
    assert st["status"] == "ok" and len(items) == 1
    assert items[0]["title"] == "Retry Paper"


def test_openalex_persistent_429_still_graceful():
    """429 on every attempt: still an empty list with a graceful 429 status,
    never invented data."""
    c = make_mock_client(_handler)
    items, st = clients_mod.search_openalex("ml", client=c)
    assert items == [] and st["status"] == "error" and "429" in st["reason"]


def test_openalex_sends_mailto():
    """The mailto query param (env OPENALEX_MAILTO) must be present."""
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        return httpx.Response(200, json={"results": []})

    c = make_mock_client(handler)
    clients_mod.search_openalex("ml", client=c)
    assert "mailto=" in seen["url"]


def test_seed_opportunities_skipped_under_pytest():
    """The live seed must never run inside the test suite (no network)."""
    from app.database import SessionLocal
    from app.seed import seed_opportunities

    db = SessionLocal()
    try:
        assert seed_opportunities(db) == 0
    finally:
        db.close()
