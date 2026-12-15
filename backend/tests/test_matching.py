"""Matching tests: TF-IDF path, keyword overlap, embedding fallback."""
from app import matching


PROFILE = {
    "field_of_study": "artificial intelligence",
    "skills": ["python", "machine learning", "deep learning"],
    "interests": ["natural language processing", "computer vision"],
    "summary": "Researcher in artificial intelligence and machine learning.",
    "education": [], "experience": [],
}

OPP_GOOD = {"id": 1, "title": "AI Research Grant for Machine Learning",
            "description": "Funding for deep learning and natural language processing research using Python.",
            "funder": "National Science Foundation", "type": "funding", "requirements": {}}
OPP_BAD = {"id": 2, "title": "Medieval History Fellowship",
           "description": "Study of 14th century manuscripts and archival history.",
           "funder": "History Society", "type": "fellowship", "requirements": {}}


def test_tfidf_similarity_orders_relevant_first():
    good = matching.tfidf_similarity(matching.profile_text(PROFILE),
                                      matching.opportunity_text(OPP_GOOD))
    bad = matching.tfidf_similarity(matching.profile_text(PROFILE),
                                    matching.opportunity_text(OPP_BAD))
    assert good > bad
    assert good > 0.2


def test_keyword_overlap_finds_shared_terms():
    score, shared = matching.keyword_overlap(PROFILE, OPP_GOOD)
    assert score > 0
    assert "python" in shared or "learning" in shared


def test_ranking_puts_best_match_first():
    ranked = matching.rank_opportunities(PROFILE, [OPP_BAD, OPP_GOOD], method="tfidf")
    assert ranked[0]["opportunity_id"] == 1
    assert ranked[0]["score"] > ranked[1]["score"]
    assert ranked[0]["reasons"]
    assert ranked[0]["method"] == "tfidf"


def test_embedding_unavailable_falls_back_to_tfidf(monkeypatch):
    # Simulate sentence-transformers not installed.
    import builtins

    real_import = builtins.__import__

    def fake_import(name, *args, **kwargs):
        if name.startswith("sentence_transformers"):
            raise ImportError("No module named 'sentence_transformers'")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", fake_import)
    matching._embedding_model = None
    matching._embedding_failed = False
    assert matching.embedding_similarity("hello world", "hello there") is None
    result = matching.match_one(PROFILE, OPP_GOOD, method="auto")
    assert result["method"] == "tfidf" and result["score"] > 0


def test_empty_texts_score_zero():
    assert matching.tfidf_similarity("", "something") == 0.0
    assert matching.match_one({}, {}, method="tfidf")["score"] == 0.0


def test_non_string_requirement_values_do_not_crash_matching():
    """Regression: NIH opportunities carry requirements like
    {"fiscal_year": 2024} (int) and profile fields can be None. Joining
    those raw raised TypeError and the agent degraded to zero matches."""
    opp = {"id": 9, "title": "AI Research Grant",
           "description": "Machine learning research funding.",
           "funder": "National Institutes of Health", "type": "funding",
           "requirements": {"fiscal_year": 2024, "organization": None}}
    profile = dict(PROFILE, summary=None,
                   education=[{"degree": None, "field": "AI"}])
    ranked = matching.rank_opportunities(profile, [opp], method="tfidf")
    assert len(ranked) == 1 and ranked[0]["score"] > 0
