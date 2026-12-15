"""Profile Agent.

Input:  {"cv_text": str} or {"profile": {...}} or {"filename": str, "content": bytes}
Output: {"agent": "profile", "status": ..., "data": {"profile": {...structured profile...}}}
Parses a CV (PDF/DOCX/TXT) or normalises a supplied profile dict.
"""
from app.agents.base import BaseAgent
from app.cvparse import parse_cv, parse_cv_text


class ProfileAgent(BaseAgent):
    name = "profile"

    def run(self, payload: dict) -> dict:
        if payload.get("content") is not None:
            profile = parse_cv(payload.get("filename", "cv.txt"), payload["content"])
        elif payload.get("cv_text"):
            profile = parse_cv_text(payload["cv_text"])
        elif payload.get("profile"):
            profile = dict(payload["profile"])
        else:
            return {"agent": self.name, "status": "failed",
                    "data": {}, "error": "no CV text, file content or profile supplied"}
        return {"agent": self.name, "status": "ok", "data": {"profile": profile}}
