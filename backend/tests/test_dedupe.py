"""Dedupe tests for opportunities and publications."""
from app.dedupe import (is_duplicate_opportunity, is_duplicate_publication,
                        normalize_title, titles_similar)


def test_normalize_title():
    assert normalize_title("  AI-Driven Research! ") == "ai driven research"


def test_same_source_external_id_is_duplicate():
    new = {"source": "nsf", "external_id": "1", "title": "A", "deadline": None}
    old = [{"source": "nsf", "external_id": "1", "title": "Different", "deadline": None}]
    assert is_duplicate_opportunity(new, old)


def test_fuzzy_title_plus_deadline_is_duplicate():
    new = {"source": "nsf", "external_id": "2", "title": "AI Research Grant 2026", "deadline": "2026-12-31"}
    old = [{"source": "nih", "external_id": "9", "title": "AI research grant 2026!", "deadline": "2026-12-31"}]
    assert is_duplicate_opportunity(new, old)


def test_same_title_different_deadline_is_not_duplicate():
    new = {"source": "nsf", "external_id": "2", "title": "AI Research Grant", "deadline": "2026-12-31"}
    old = [{"source": "nih", "external_id": "9", "title": "AI Research Grant", "deadline": "2025-12-31"}]
    assert not is_duplicate_opportunity(new, old)


def test_doi_dedupe_and_title_year_fallback():
    new = {"doi": "https://doi.org/10.1/ABC", "title": "Paper", "year": 2023}
    old = [{"doi": "10.1/abc", "title": "Other", "year": 2020}]
    assert is_duplicate_publication(new, old)
    new2 = {"doi": None, "title": "Deep Learning Basics", "year": 2023}
    old2 = [{"doi": None, "title": "deep learning basics!", "year": 2023}]
    assert is_duplicate_publication(new2, old2)
    new3 = {"doi": None, "title": "Deep Learning Basics", "year": 2022}
    assert not is_duplicate_publication(new3, old2)
