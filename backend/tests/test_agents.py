"""Agent tests — each specialist with mocked clients."""
from app.agents.communication import CommunicationMonitoringAgent
from app.agents.discovery import DiscoveryAgent
from app.agents.eligibility import EligibilityAgent
from app.agents.matching import MatchingAgent
from app.agents.orchestrator import MasterOrchestrator
from app.agents.profile import ProfileAgent
from app.agents.proposal_budget import ProposalBudgetAgent
from app.agents.publication import PublicationAgent, compute_analytics
from tests.conftest import make_mock_client
from tests.test_clients import _handler

PROFILE = {"full_name": "Abdul Ahad", "field_of_study": "artificial intelligence",
           "skills": ["python", "machine learning"], "interests": ["nlp"],
           "summary": "AI researcher", "education": [], "experience": []}


def test_discovery_agent_aggregates_verified_and_linkouts(monkeypatch):
    import app.agents.discovery as disc

    client = make_mock_client(_handler)
    monkeypatch.setattr(disc, "search_nsf", lambda kw, lim, client=None: __import__("app.clients", fromlist=["search_nsf"]).search_nsf(kw, lim, client=client))
    # Simpler: run with the real functions but a mocked transport client.
    result = DiscoveryAgent().run_safe(
        {"keywords": "ai", "type": "scholarship", "limit": 5, "client": client})
    assert result["status"] in ("ok", "degraded")
    titles = [o["title"] for o in result["data"]["opportunities"]]
    assert any("DAAD" in t for t in titles)  # link-out record present
    linkouts = [o for o in result["data"]["opportunities"] if o.get("is_link_out")]
    assert linkouts and all(o["note"] == "No live feed — visit the source site" for o in linkouts)
    assert all(o.get("source_url") and o.get("verified_at") for o in result["data"]["opportunities"])


def test_profile_agent_parses_cv_text():
    result = ProfileAgent().run_safe({
        "cv_text": "Abdul Ahad\nabdul@example.com\nEducation\nBS Artificial Intelligence 2023\n"
                   "Skills\nPython, Machine Learning\nExperience\nResearch Assistant 2024\nInterests\nNLP, Computer Vision"})
    assert result["status"] == "ok"
    p = result["data"]["profile"]
    assert p["email"] == "abdul@example.com"
    assert "python" in p["skills"]


def test_publication_agent_analytics_from_real_records_only():
    client = make_mock_client(_handler)
    result = PublicationAgent().run_safe({"query": "learning", "limit": 10, "client": client})
    assert result["status"] in ("ok", "degraded")
    assert result["data"]["analytics"]["total_publications"] == 3
    assert result["data"]["analytics"]["total_citations"] == 47
    assert result["data"]["analytics"]["by_year"] == {"2022": 1, "2023": 1, "2024": 1}


def test_compute_analytics_empty():
    a = compute_analytics([])
    assert a["total_publications"] == 0 and a["total_citations"] == 0


def test_matching_agent_ranks():
    opps = [{"id": 1, "title": "AI grant", "description": "machine learning python",
             "funder": "", "type": "funding", "requirements": {}},
            {"id": 2, "title": "History grant", "description": "medieval manuscripts",
             "funder": "", "type": "funding", "requirements": {}}]
    result = MatchingAgent().run_safe({"profile": PROFILE, "opportunities": opps, "method": "tfidf"})
    assert result["status"] == "ok"
    assert result["data"]["matches"][0]["opportunity_id"] == 1


def test_eligibility_agent_returns_disclaimer():
    result = EligibilityAgent().run_safe(
        {"profile": {"degree_level": "MS", "cgpa": 3.5}, "requirements": {"min_cgpa": 3.0}})
    assert result["status"] == "ok"
    assert "does not guarantee funding" in result["data"]["disclaimer"]


def test_proposal_budget_agent_template_and_budget():
    result = ProposalBudgetAgent().run_safe(
        {"topic": "RAG systems", "profile": PROFILE, "literature": [],
         "total_budget": 10000, "duration_months": 12})
    assert result["status"] == "ok"
    assert result["data"]["proposal"]["generated_by"] == "template"
    assert result["data"]["budget"]["total"] == 10000
    assert sum(l["amount"] for l in result["data"]["budget"]["lines"]) == 10000


def test_communication_agent_draft_only():
    result = CommunicationMonitoringAgent().run_safe(
        {"supervisor": {"name": "Dr. Smith", "affiliation": "Oxford"},
         "profile": PROFILE, "purpose": "PhD position",
         "applications": [{"title": "Grant A", "status": "submitted"}],
         "deadlines": [{"title": "Apply", "due_date": "2099-01-01"}]})
    assert result["status"] == "ok"
    assert "Dr. Smith" in result["data"]["email_draft"]["body"]
    assert "Draft only" in result["data"]["email_draft"]["note"]
    assert len(result["data"]["follow_up_suggestions"]) == 1


def test_orchestrator_degrades_failed_agent_but_completes(monkeypatch):
    import app.agents.publication as pub_mod

    def boom(payload):
        raise RuntimeError("source down")

    monkeypatch.setattr(pub_mod.PublicationAgent, "run", boom)
    client = make_mock_client(_handler)
    result = MasterOrchestrator().run_safe(
        {"goal": "Find AI funding", "profile": PROFILE, "limit": 5, "client": client})
    assert result["status"] == "degraded"
    assert result["sections"]["publication"]["status"] == "failed"
    assert result["sections"]["discovery"]["status"] in ("ok", "degraded")
    assert "Find AI funding" in result["summary"]


def test_base_agent_run_safe_never_raises():
    from app.agents.base import BaseAgent

    class Boom(BaseAgent):
        name = "boom"

        def run(self, payload):
            raise ValueError("kaboom")

    result = Boom().run_safe({})
    assert result["status"] == "failed" and "kaboom" in result["error"]
