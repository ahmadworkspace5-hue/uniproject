"""Publication Agent.

Input:  {"query": str, "limit": int, "client": httpx.Client|None (tests only)}
Output: {"agent": "publication", "status": ..., "data": {"publications": [...],
         "sources": [...], "analytics": {...}}}
Searches Crossref, Europe PMC and OpenAIRE (verified) plus OpenAlex and
Semantic Scholar (graceful 429). Analytics are computed from the real
returned records only — never from invented data.
"""
from collections import Counter

from app.agents.base import BaseAgent
from app.clients import search_publications


class PublicationAgent(BaseAgent):
    name = "publication"

    def run(self, payload: dict) -> dict:
        query = payload.get("query", "")
        limit = int(payload.get("limit", 10))
        items, statuses = search_publications(query, limit, client=payload.get("client"))
        analytics = compute_analytics(items)
        status = "ok" if all(s["status"] == "ok" for s in statuses) else "degraded"
        return {"agent": self.name, "status": status,
                "data": {"publications": items, "sources": statuses, "analytics": analytics}}


def compute_analytics(items: list[dict]) -> dict:
    """Citation counts, trends by year, top venues — from real records only."""
    total_citations = sum(int(p.get("citation_count") or 0) for p in items)
    by_year = Counter(str(p.get("year")) for p in items if p.get("year"))
    venues = Counter(p.get("venue") for p in items if p.get("venue"))
    return {
        "total_publications": len(items),
        "total_citations": total_citations,
        "average_citations": round(total_citations / len(items), 2) if items else 0,
        "by_year": dict(sorted(by_year.items())),
        "top_venues": [{"venue": v, "count": c} for v, c in venues.most_common(5)],
        "note": "Computed from the returned records only.",
    }
