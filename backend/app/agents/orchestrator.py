"""Master Orchestrator.

Input:  {"goal": str, "profile": {...}, "keywords": str, "topic": str,
         "opportunities": [...], "requirements": {...}, "supervisor": {...},
         "applications": [...], "deadlines": [...], "limit": int,
         "client": httpx.Client|None (tests only), "db": Session|None}
Output: {"goal": ..., "run_id": ..., "status": ..., "sections": {agent: result},
         "summary": ..., "sources": [...]}
Runs the 7 specialists in sequence. Each agent runs via run_safe, so a
failing agent degrades its own section and never crashes the whole run.
"""
import uuid

from app.agents.base import BaseAgent
from app.agents.communication import CommunicationMonitoringAgent
from app.agents.discovery import DiscoveryAgent
from app.agents.eligibility import EligibilityAgent
from app.agents.matching import MatchingAgent
from app.agents.profile import ProfileAgent
from app.agents.proposal_budget import ProposalBudgetAgent
from app.agents.publication import PublicationAgent


class MasterOrchestrator(BaseAgent):
    name = "orchestrator"

    AGENTS = [DiscoveryAgent, ProfileAgent, PublicationAgent, MatchingAgent,
              EligibilityAgent, ProposalBudgetAgent, CommunicationMonitoringAgent]

    def run(self, payload: dict) -> dict:
        run_id = uuid.uuid4().hex[:12]
        db = payload.get("db")
        goal = payload.get("goal", "")
        keywords = payload.get("keywords") or goal
        topic = payload.get("topic") or goal
        profile = payload.get("profile") or {}
        client = payload.get("client")

        discovery = DiscoveryAgent().run_safe(
            {"keywords": keywords, "type": payload.get("type", "funding"),
             "country": payload.get("country"), "limit": int(payload.get("limit", 10)),
             "client": client}, db=db, run_id=run_id)
        opportunities = discovery["data"].get("opportunities", [])

        profile_res = ProfileAgent().run_safe({"profile": profile}, db=db, run_id=run_id)
        profile = profile_res["data"].get("profile", profile) or profile

        publication = PublicationAgent().run_safe(
            {"query": keywords, "limit": int(payload.get("limit", 10)), "client": client},
            db=db, run_id=run_id)
        literature = publication["data"].get("publications", [])

        matching = MatchingAgent().run_safe(
            {"profile": profile, "opportunities": opportunities}, db=db, run_id=run_id)

        eligibility = EligibilityAgent().run_safe(
            {"profile": profile, "requirements": payload.get("requirements") or {}},
            db=db, run_id=run_id)

        proposal = ProposalBudgetAgent().run_safe(
            {"topic": topic, "profile": profile, "literature": literature,
             "total_budget": payload.get("total_budget"),
             "duration_months": int(payload.get("duration_months", 12))},
            db=db, run_id=run_id)

        communication = CommunicationMonitoringAgent().run_safe(
            {"supervisor": payload.get("supervisor") or {},
             "profile": profile, "purpose": goal,
             "applications": payload.get("applications") or [],
             "deadlines": payload.get("deadlines") or []},
            db=db, run_id=run_id)

        sections = {"discovery": discovery, "profile": profile_res,
                    "publication": publication, "matching": matching,
                    "eligibility": eligibility, "proposal_budget": proposal,
                    "communication_monitoring": communication}
        failed = [k for k, v in sections.items() if v["status"] == "failed"]
        degraded = [k for k, v in sections.items() if v["status"] == "degraded"]
        status = "failed" if len(failed) == len(sections) else ("degraded" if failed or degraded else "ok")
        sources = discovery["data"].get("sources", []) + publication["data"].get("sources", [])
        summary = (
            f"Goal: {goal}. Found {len(opportunities)} opportunities and "
            f"{len(literature)} publications. Best match score: "
            f"{matching['data']['matches'][0]['score'] if matching['data'].get('matches') else 'none'}."
        )
        if failed:
            summary += f" Sections that failed (degraded, not fatal): {', '.join(failed)}."
        return {"agent": self.name, "status": status, "run_id": run_id,
                "goal": goal, "sections": sections, "summary": summary,
                "sources": sources,
                "data": {"sections": sections, "summary": summary, "sources": sources}}
