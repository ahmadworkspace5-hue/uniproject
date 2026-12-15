"""Matching Agent.

Input:  {"profile": {...}, "opportunities": [...], "method": "auto"|"tfidf"|"embedding"}
Output: {"agent": "matching", "status": ..., "data": {"matches": [...ranked...]}}
Uses embeddings when available, TF-IDF otherwise (see app/matching.py).
"""
from app.agents.base import BaseAgent
from app.matching import rank_opportunities


class MatchingAgent(BaseAgent):
    name = "matching"

    def run(self, payload: dict) -> dict:
        profile = payload.get("profile") or {}
        opportunities = payload.get("opportunities") or []
        method = payload.get("method", "auto")
        matches = rank_opportunities(profile, opportunities, method=method)
        return {"agent": self.name, "status": "ok", "data": {"matches": matches}}
