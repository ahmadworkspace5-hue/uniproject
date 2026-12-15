"""Eligibility Agent.

Input:  {"profile": {...}, "requirements": {...}}
Output: {"agent": "eligibility", "status": ..., "data": {criteria, score, ...}}
Rule-based checks only. The response always carries the disclaimer that
the score does not guarantee funding.
"""
from app.agents.base import BaseAgent
from app.eligibility import assess_eligibility


class EligibilityAgent(BaseAgent):
    name = "eligibility"

    def run(self, payload: dict) -> dict:
        result = assess_eligibility(payload.get("profile") or {},
                                    payload.get("requirements") or {})
        return {"agent": self.name, "status": "ok", "data": result}
