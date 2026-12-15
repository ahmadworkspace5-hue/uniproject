"""Discovery Agent.

Input:  {"keywords": str, "type": str, "country": str|None, "limit": int,
         "keyword_sets": [str]|None, "broad": bool,
         "client": httpx.Client|None (tests only)}
Output: {"agent": "discovery", "status": ..., "data": {"opportunities": [...],
         "sources": [{"source","status","reason","count"}]}}
Aggregates the VERIFIED funding sources (NSF, NIH, Grants.gov) and adds
link-out records for the PARTIAL sources (EURAXESS, DAAD, Erasmus+,
EU Funding & Tenders) — title, source, official URL and the note
"no live feed — visit the source site". Never invents listings.

With ``broad: true`` (or an explicit ``keyword_sets`` list) the agent
runs several keyword sets and aggregates + dedupes the results, capped
at ``limit`` — so one discovery call returns a much fuller list than a
single keyword. The single-keyword path is unchanged.
"""
import copy
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date

from app.agents.base import BaseAgent
from app.clients import (
    search_eu_funding,
    search_grants_gov,
    search_nih,
    search_nsf,
)
from app.dedupe import is_duplicate_opportunity
from app.sources import LINK_OUT_NOTE, PARTIAL_LINK_OUTS

# Default keyword sets used when broad discovery is requested.
DEFAULT_BROAD_KEYWORD_SETS = [
    "artificial intelligence",
    "machine learning",
    "research grants",
    "scholarships",
    "fellowships",
    "postdoctoral",
    "health research",
    "engineering",
]

DEFAULT_LIMIT = 25

# Live sources change slowly; caching each (source, keyword, limit) for
# six hours makes repeat searches near-instant and keeps us polite to
# the public APIs. Only real network calls are cached — an injected
# client (tests) always bypasses the cache.
_CACHE_TTL_SECONDS = 6 * 60 * 60
_cache: dict = {}
_cache_lock = threading.Lock()


def _cached_fetch(fn, keyword, limit, client):
    if client is not None:
        return fn(keyword, limit, client=client)
    key = (fn.__name__, keyword.strip().lower(), limit)
    now = time.monotonic()
    with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < _CACHE_TTL_SECONDS:
            items, status = copy.deepcopy(hit[1]), dict(hit[2])
            status["reason"] = ((status.get("reason") or "") + " (cached)").strip()
            return items, status
    items, status = fn(keyword, limit, client=None)
    if status.get("status") == "ok":
        with _cache_lock:
            _cache[key] = (now, copy.deepcopy(items), dict(status))
    return items, status


class DiscoveryAgent(BaseAgent):
    name = "discovery"

    def run(self, payload: dict) -> dict:
        keywords = payload.get("keywords", "")
        keyword_sets = payload.get("keyword_sets")
        broad = payload.get("broad", False)
        if broad and not keyword_sets:
            keyword_sets = list(DEFAULT_BROAD_KEYWORD_SETS)
        if keyword_sets:
            keyword_list = [str(k).strip() for k in keyword_sets if str(k).strip()]
        else:
            keyword_list = [keywords]
        if not keyword_list:
            keyword_list = [""]

        opp_type = payload.get("type", "funding")
        country = payload.get("country")
        limit = int(payload.get("limit", DEFAULT_LIMIT))
        client = payload.get("client")
        opportunities, statuses = [], []
        degraded = False

        # Split the total limit across keyword sets so one call stays
        # bounded; a single keyword keeps the old behaviour (limit per source).
        per_keyword_limit = min(8, max(1, limit // len(keyword_list))) if len(keyword_list) > 1 else min(limit, 25)

        # Fetch every (keyword, source) pair in parallel: sequentially
        # 6 keyword sets x 3 sources could take minutes when a source is
        # slow, which looked like a hung page. Results are collected in
        # the original order so dedupe and ranking stay deterministic.
        jobs = [(kw, fn) for kw in keyword_list
                for fn in (search_grants_gov, search_eu_funding,
                           search_nsf, search_nih)]

        def _fetch(job):
            kw, fn = job
            try:
                return _cached_fetch(fn, kw, per_keyword_limit, client)
            except Exception as exc:  # noqa: BLE001
                return [], {"source": fn.__name__, "status": "error",
                            "reason": str(exc), "count": 0}

        if len(jobs) > 1:
            with ThreadPoolExecutor(max_workers=min(6, len(jobs))) as pool:
                results = list(pool.map(_fetch, jobs))
        else:
            results = [_fetch(jobs[0])]
        for items, st in results:
            statuses.append(st)
            if st["status"] != "ok":
                degraded = True
            for item in items:
                item["type"] = opp_type
                if country:
                    item["country"] = country
                if not is_duplicate_opportunity(item, opportunities):
                    opportunities.append(item)
        # Merge per-source statuses across keyword sets (sum counts, keep
        # the worst status) so "sources" stays one entry per source.
        merged = {}
        for st in statuses:
            key = st["source"]
            if key not in merged:
                merged[key] = dict(st)
            else:
                prev = merged[key]
                prev["count"] = prev.get("count", 0) + st.get("count", 0)
                if st["status"] != "ok":
                    prev["status"] = st["status"]
                    prev["reason"] = st.get("reason") or prev.get("reason", "")
        statuses = list(merged.values())

        # Link-out records for PARTIAL sources (no live feed).
        for lo in PARTIAL_LINK_OUTS:
            if opp_type in lo["types"]:
                rec = {"source": lo["key"], "external_id": "link-out",
                       "title": lo["title"], "type": opp_type,
                       "description": None, "funder": lo["name"],
                       "country": None, "amount": None, "deadline": None,
                       "source_url": lo["url"], "verified_at": date.today().isoformat(),
                       "is_link_out": True, "note": LINK_OUT_NOTE,
                       "requirements": {}, "raw_payload": {}}
                if not is_duplicate_opportunity(rec, opportunities):
                    opportunities.append(rec)
                statuses.append({"source": lo["key"], "status": "ok",
                                 "reason": LINK_OUT_NOTE, "count": 1,
                                 "checked_at": date.today().isoformat()})
        return {"agent": self.name,
                "status": "degraded" if degraded else "ok",
                "data": {"opportunities": opportunities[:limit + len(PARTIAL_LINK_OUTS)],
                         "sources": statuses}}
