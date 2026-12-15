"""Eligibility scoring tests."""
from app.eligibility import DISCLAIMER, assess_eligibility

PROFILE = {"degree_level": "MS", "country": "Pakistan", "cgpa": 3.5,
           "experience_years": 2, "languages": ["English", "Urdu"],
           "skills": ["python", "machine learning"]}


def test_all_pass_scores_one():
    result = assess_eligibility(PROFILE, {"degree_level": "BS", "country": "Pakistan",
                                          "min_cgpa": 3.0, "min_experience_years": 1,
                                          "language": "English", "skills": ["python"]})
    assert result["score"] == 1.0
    assert all(c["result"] == "pass" for c in result["criteria"])
    assert result["disclaimer"] == DISCLAIMER


def test_failing_criteria_lower_score():
    result = assess_eligibility(PROFILE, {"degree_level": "PhD", "min_cgpa": 3.9})
    assert result["score"] == 0.0
    assert {c["criterion"]: c["result"] for c in result["criteria"]} == {
        "degree_level": "fail", "cgpa": "fail"}


def test_missing_profile_fields_are_unknown_not_fail():
    result = assess_eligibility({}, {"degree_level": "BS", "min_cgpa": 3.0})
    assert all(c["result"] == "unknown" for c in result["criteria"])
    # Nothing decidable: no score (null), not 0.0 — 0.0 would read as "failed".
    assert result["score"] is None and result["total_checked"] == 0
    assert result["summary"] is not None


def test_criteria_carry_a_passed_flag_and_empty_requirements_have_no_score():
    result = assess_eligibility(PROFILE, {"degree_level": "BS", "country": "Pakistan"})
    assert all(c["passed"] is True for c in result["criteria"])
    empty = assess_eligibility(PROFILE, {})
    assert empty["criteria"] == [] and empty["score"] is None
    assert empty["eligible"] is False


def test_disclaimer_always_present():
    result = assess_eligibility(PROFILE, {})
    assert "does not guarantee funding" in result["disclaimer"]
