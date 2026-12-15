"""Agent contracts.

Every specialist agent is a class with:
- ``name`` — stable identifier used in run logs and reports.
- ``run(payload: dict) -> dict`` — typed input/output contract: the input
  is a plain dict (documented per agent), the output is a dict with at
  least ``{"agent": name, "status": "ok"|"degraded"|"failed", "data": ...}``.
- Error handling: a failing source or agent degrades that section only —
  ``run_safe`` catches exceptions and returns a ``failed`` result instead
  of crashing the whole orchestrator run.
- A run log entry is written to the ``agent_run_logs`` table when a DB
  session is supplied.
"""
import logging
import time
import uuid

log = logging.getLogger("research_grant.agents")


class BaseAgent:
    name = "base"

    def run(self, payload: dict) -> dict:
        raise NotImplementedError

    def run_safe(self, payload: dict, db=None, run_id: str | None = None) -> dict:
        started = time.monotonic()
        run_id = run_id or uuid.uuid4().hex[:12]
        try:
            result = self.run(payload)
            status = result.get("status", "ok")
        except Exception as exc:  # noqa: BLE001 - agent failure must not crash the run
            log.exception("agent %s failed", self.name)
            result = {"agent": self.name, "status": "failed",
                      "data": {}, "error": str(exc)}
            status = "failed"
        duration_ms = int((time.monotonic() - started) * 1000)
        result.setdefault("agent", self.name)
        result["duration_ms"] = duration_ms
        result["run_id"] = run_id
        if db is not None:
            try:
                from app.models import AgentRunLog

                db.add(AgentRunLog(agent_name=self.name, run_id=run_id,
                                   status=status, duration_ms=duration_ms,
                                   detail={"error": result.get("error", "")}))
                db.commit()
            except Exception:  # noqa: BLE001 - logging must never break the run
                db.rollback()
                log.warning("could not write run log for agent %s", self.name)
        return result
