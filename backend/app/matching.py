"""Profile-vs-opportunity matching.

Two similarity paths:
1. Embeddings (sentence-transformers all-MiniLM-L6-v2, L2-normalized, the
   proven pattern from rag-lab) — OPTIONAL and lazy-imported.
2. TF-IDF (scikit-learn) — the default fallback. The app starts and all
   matching works with no model installed.

Final score = 0.6 * semantic + 0.4 * keyword overlap (each 0..1).
"""
import logging
import re

log = logging.getLogger("research_grant.matching")

_STOPWORDS = set("""a an the and or of to in for on with by is are was were be been at as
from that this it its into about over under between through after before
we you they he she i our your their his her not no do does did can could
should would will shall may might must have has had""".split())

_TOKEN = re.compile(r"[a-z0-9]+")


def _s(value) -> str:
    """Coerce any stored value to text. Requirement values can be ints
    (e.g. NIH fiscal_year) or None — joining them raw raises TypeError."""
    if value is None:
        return ""
    return value if isinstance(value, str) else str(value)


def profile_text(profile: dict) -> str:
    parts = [
        _s(profile.get("field_of_study")),
        _s(profile.get("summary")),
        " ".join(_s(s) for s in (profile.get("skills") or [])),
        " ".join(_s(s) for s in (profile.get("interests") or [])),
        " ".join(_s(e.get("degree")) + " " + _s(e.get("field")) for e in (profile.get("education") or [])),
        " ".join(_s(e.get("role")) + " " + _s(e.get("description")) for e in (profile.get("experience") or [])),
    ]
    return " ".join(p for p in parts if p)


def opportunity_text(opp: dict) -> str:
    req = opp.get("requirements")
    req_text = " ".join(_s(v) for v in req.values()) if isinstance(req, dict) else _s(req)
    return " ".join([
        _s(opp.get("title")), _s(opp.get("description")),
        _s(opp.get("funder")), _s(opp.get("type")),
        req_text,
    ])


def _tokens(text: str) -> set[str]:
    return {t for t in _TOKEN.findall(text.lower()) if t not in _STOPWORDS and len(t) > 1}


def keyword_overlap(profile: dict, opp: dict) -> tuple[float, list[str]]:
    p_tokens = _tokens(profile_text(profile))
    o_tokens = _tokens(opportunity_text(opp))
    if not p_tokens or not o_tokens:
        return 0.0, []
    shared = p_tokens & o_tokens
    score = len(shared) / max(1, len(p_tokens))
    return round(min(score, 1.0), 3), sorted(shared)[:10]


def tfidf_similarity(text_a: str, text_b: str) -> float:
    """TF-IDF cosine similarity. Returns 0.0 when there is nothing to compare."""
    if not text_a.strip() or not text_b.strip():
        return 0.0
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity

    vectorizer = TfidfVectorizer(stop_words="english")
    try:
        matrix = vectorizer.fit_transform([text_a, text_b])
    except ValueError:
        return 0.0
    return round(float(cosine_similarity(matrix[0], matrix[1])[0][0]), 3)


_embedding_model = None
_embedding_failed = False


def embedding_similarity(text_a: str, text_b: str) -> float | None:
    """Optional sentence-transformers path. Returns None when the model is
    unavailable so the caller falls back to TF-IDF."""
    global _embedding_model, _embedding_failed
    if _embedding_failed or not text_a.strip() or not text_b.strip():
        return None
    try:
        if _embedding_model is None:
            from sentence_transformers import SentenceTransformer

            _embedding_model = SentenceTransformer("all-MiniLM-L6-v2")
        vectors = _embedding_model.encode(
            [text_a, text_b], normalize_embeddings=True,
            show_progress_bar=False, convert_to_numpy=True,
        )
        return round(float(vectors[0] @ vectors[1]), 3)  # cosine = dot product (L2-normalized)
    except Exception as exc:  # noqa: BLE001 - any model failure falls back
        _embedding_failed = True
        log.warning("embedding model unavailable, using TF-IDF fallback: %s", exc)
        return None


def match_one(profile: dict, opp: dict, method: str = "auto") -> dict:
    """Score one profile/opportunity pair. method: auto|tfidf|embedding."""
    p_text, o_text = profile_text(profile), opportunity_text(opp)
    semantic, used = None, "tfidf"
    if method in ("auto", "embedding"):
        semantic = embedding_similarity(p_text, o_text)
        if semantic is not None:
            used = "embedding"
    if semantic is None:
        semantic = tfidf_similarity(p_text, o_text)
    keyword_score, shared = keyword_overlap(profile, opp)
    score = round(0.6 * semantic + 0.4 * keyword_score, 3)
    reasons = []
    if shared:
        reasons.append(f"Shared keywords: {', '.join(shared[:8])}")
    if semantic >= 0.3:
        reasons.append(f"Semantic similarity ({used}) is {semantic:.2f}")
    if keyword_score >= 0.3:
        reasons.append(f"Keyword overlap is {keyword_score:.2f}")
    if not reasons:
        reasons.append("Low textual overlap between profile and opportunity")
    return {
        "opportunity_id": opp.get("id"),
        "title": opp.get("title"),
        "source": opp.get("source"),
        "score": score,
        "semantic_score": semantic,
        "keyword_score": keyword_score,
        "method": used,
        "reasons": reasons,
    }


def rank_opportunities(profile: dict, opportunities: list[dict], method: str = "auto") -> list[dict]:
    ranked = [match_one(profile, o, method=method) for o in opportunities]
    ranked.sort(key=lambda r: r["score"], reverse=True)
    return ranked
