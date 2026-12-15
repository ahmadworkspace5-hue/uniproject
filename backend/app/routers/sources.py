"""Sources status + health.

GET /api/sources — per-source availability. ?live=true probes each source
live (short timeout, concurrent); ?live=false returns the registry from
the 2026-11-28 verification run. A source is only reported "verified"
when a live probe returns HTTP 200; any error is reported as unavailable
with the reason — never claimed working when it errored.
GET /api/health — service health.
"""
import asyncio
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Query

from app import clients
from app.sources import registry

router = APIRouter(tags=["meta"])
_executor = ThreadPoolExecutor(max_workers=8)


@router.get("/api/health")
def health():
    return {"status": "ok", "service": "research-grant-platform"}


@router.get("/api/sources")
async def list_sources(live: bool = Query(False, description="Probe sources live")):
    entries = registry()
    if not live:
        return {"sources": entries, "live_probe": False,
                "note": "Registry status from the verification run on 2026-11-28. "
                        "Add ?live=true to probe each source live."}
    loop = asyncio.get_running_loop()
    probes = await asyncio.gather(*[
        loop.run_in_executor(_executor, clients.probe_source, s["key"]) for s in entries
    ], return_exceptions=True)
    by_key = {}
    for p in probes:
        if isinstance(p, dict) and p.get("key"):
            by_key[p["key"]] = p
    out = []
    for s in entries:
        p = by_key.get(s["key"], {})
        live_status = p.get("live")
        if live_status == "verified" and s["status"] == "partial":
            # Partial sources have no feed; a 200 only proves the page loads.
            live_status = "partial"
        out.append({**s, "live_status": live_status or "unavailable",
                    "live_reason": p.get("reason", "probe failed"),
                    "live_status_code": p.get("status_code")})
    return {"sources": out, "live_probe": True,
            "note": "Live probe: a source is 'verified' only when it returned HTTP 200 with data."}
