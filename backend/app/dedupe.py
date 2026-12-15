"""Duplicate detection for opportunities and publications."""
import re
from difflib import SequenceMatcher

_WS = re.compile(r"\s+")
_NON_ALNUM = re.compile(r"[^a-z0-9 ]+")


def normalize_title(title) -> str:
    """Lowercase alphanumeric title for comparison. Coerces non-string
    titles first: some sources return a title as a dict (e.g. OpenAIRE
    {"$": "...", "@classid": ...}) — that must never crash dedupe."""
    if isinstance(title, dict):
        title = title.get("$") or title.get("content") or ""
    elif isinstance(title, list):
        title = title[0] if title else ""
        if isinstance(title, dict):
            title = title.get("$") or title.get("content") or ""
    text = str(title or "").lower()
    text = _NON_ALNUM.sub(" ", text)
    return _WS.sub(" ", text).strip()


def normalize_doi(doi) -> str | None:
    if isinstance(doi, dict):
        doi = doi.get("$") or doi.get("content") or ""
    if not doi:
        return None
    doi = str(doi).strip().lower()
    for prefix in ("https://doi.org/", "http://doi.org/", "doi:"):
        if doi.startswith(prefix):
            doi = doi[len(prefix):]
    return doi or None


def titles_similar(a: str, b: str, threshold: float = 0.85) -> bool:
    na, nb = normalize_title(a), normalize_title(b)
    if not na or not nb:
        return False
    if na == nb:
        return True
    return SequenceMatcher(None, na, nb).ratio() >= threshold


def is_duplicate_opportunity(new: dict, existing: list[dict]) -> bool:
    """Duplicate if (source, external_id) matches, or normalized title
    matches and the deadline matches (fuzzy title match)."""
    for old in existing:
        if new.get("source") == old.get("source") and new.get("external_id") == old.get("external_id"):
            return True
        if titles_similar(new.get("title", ""), old.get("title", "")):
            if (new.get("deadline") or "") == (old.get("deadline") or ""):
                return True
    return False


def is_duplicate_publication(new: dict, existing: list[dict]) -> bool:
    """Duplicate by DOI; fallback: normalized title + year."""
    new_doi = normalize_doi(new.get("doi"))
    for old in existing:
        old_doi = normalize_doi(old.get("doi"))
        if new_doi and old_doi and new_doi == old_doi:
            return True
        if titles_similar(new.get("title", ""), old.get("title", "")):
            if new.get("year") and new.get("year") == old.get("year"):
                return True
    return False
