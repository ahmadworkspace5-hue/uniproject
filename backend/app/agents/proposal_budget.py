"""Proposal & Budget Agent.

Input:  {"topic": str, "profile": {...}, "literature": [...],
         "total_budget": float|None, "duration_months": int}
Output: {"agent": "proposal_budget", "status": ..., "data": {"proposal": {...},
         "budget": {...}}}
Template/extractive generation by default; Ollama refinement if available.
"""
from app.agents.base import BaseAgent
from app.proposal import estimate_budget, generate_proposal


class ProposalBudgetAgent(BaseAgent):
    name = "proposal_budget"

    def run(self, payload: dict) -> dict:
        topic = payload.get("topic", "")
        profile = payload.get("profile") or {}
        literature = payload.get("literature") or []
        proposal = generate_proposal(topic, profile, literature)
        budget = estimate_budget(
            total=payload.get("total_budget"),
            duration_months=int(payload.get("duration_months", 12)),
            personnel=payload.get("personnel"),
            equipment=payload.get("equipment"),
            travel=payload.get("travel"),
        )
        return {"agent": self.name, "status": "ok",
                "data": {"proposal": proposal, "budget": budget}}
