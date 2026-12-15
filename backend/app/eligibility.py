"""Rule-based eligibility checking.

Compares a researcher profile against an opportunity's requirements and
returns a per-criterion pass/fail/unknown result plus a score. The score
is a screening aid only — it never guarantees funding (see the disclaimer
included in every response).
"""
DISCLAIMER = (
    "This eligibility score is a screening aid based on the information provided. "
    "It does not guarantee funding, admission, or selection; the funding body "
    "makes the final decision."
)

_DEGREE_RANK = {"high school": 0, "bs": 1, "bsc": 1, "bachelor": 1, "bachelors": 1,
                "bachelor's": 1, "undergraduate": 1,
                "ms": 2, "msc": 2, "masters": 2, "master": 2, "master's": 2,
                "mphil": 2, "postgraduate": 2,
                "phd": 3, "doctorate": 3, "doctoral": 3, "postdoctoral": 4}


def _degree_rank(level: str | None) -> int | None:
    if not level:
        return None
    return _DEGREE_RANK.get(level.strip().lower())


def _to_float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def assess_eligibility(profile: dict, requirements: dict) -> dict:
    """requirements may contain: degree_level, country, min_cgpa,
    min_experience_years, language (or languages list), skills (list)."""
    criteria = []

    def add(name: str, result: str, detail: str):
        criteria.append({"criterion": name, "result": result,
                         "passed": True if result == "pass" else False if result == "fail" else None,
                         "detail": detail})

    # Degree level
    req_degree = requirements.get("degree_level")
    if req_degree:
        have, need = _degree_rank(profile.get("degree_level")), _degree_rank(req_degree)
        if have is None:
            add("degree_level", "unknown", "Profile has no degree level recorded.")
        elif need is None:
            add("degree_level", "unknown", f"Requirement degree '{req_degree}' is not recognised.")
        elif have >= need:
            add("degree_level", "pass", f"Profile degree ({profile.get('degree_level')}) meets required {req_degree}.")
        else:
            add("degree_level", "fail", f"Profile degree ({profile.get('degree_level')}) is below required {req_degree}.")
    # Country
    req_country = requirements.get("country")
    if req_country:
        have = (profile.get("country") or "").strip().lower()
        if not have:
            add("country", "unknown", "Profile has no country recorded.")
        elif have == req_country.strip().lower():
            add("country", "pass", f"Profile country matches required country ({req_country}).")
        else:
            add("country", "fail", f"Profile country ({profile.get('country')}) does not match required country ({req_country}).")
    # CGPA
    min_cgpa = _to_float(requirements.get("min_cgpa"))
    if min_cgpa is not None:
        have = _to_float(profile.get("cgpa"))
        if have is None:
            add("cgpa", "unknown", "Profile has no CGPA recorded.")
        elif have >= min_cgpa:
            add("cgpa", "pass", f"CGPA {have} meets the minimum {min_cgpa}.")
        else:
            add("cgpa", "fail", f"CGPA {have} is below the minimum {min_cgpa}.")
    # Experience
    min_exp = _to_float(requirements.get("min_experience_years"))
    if min_exp is not None:
        have = _to_float(profile.get("experience_years")) or 0.0
        if have >= min_exp:
            add("experience", "pass", f"{have} years of experience meets the minimum {min_exp}.")
        else:
            add("experience", "fail", f"{have} years of experience is below the minimum {min_exp}.")
    # Language
    req_lang = requirements.get("language")
    if req_lang:
        langs = [str(x).lower() for x in (profile.get("languages") or [])]
        if not langs:
            add("language", "unknown", "Profile lists no languages.")
        elif req_lang.strip().lower() in langs:
            add("language", "pass", f"Profile lists the required language ({req_lang}).")
        else:
            add("language", "fail", f"Profile does not list the required language ({req_lang}).")
    # Skills
    req_skills = requirements.get("skills") or []
    if req_skills:
        have_skills = {s.lower() for s in (profile.get("skills") or [])}
        matched = [s for s in req_skills if str(s).lower() in have_skills]
        if len(matched) == len(req_skills):
            add("skills", "pass", f"All required skills present: {', '.join(matched)}.")
        elif matched:
            add("skills", "fail", f"Only {len(matched)} of {len(req_skills)} required skills present ({', '.join(matched)}).")
        else:
            add("skills", "fail", "None of the required skills are listed in the profile.")

    decided = [c for c in criteria if c["result"] in ("pass", "fail")]
    passed = sum(1 for c in decided if c["result"] == "pass")
    # No decidable criteria (empty requirements, or everything unknown):
    # there is no meaningful score — report null, not 0.0, so the UI
    # shows "not assessed" instead of "failed everything".
    score = round(passed / len(decided), 3) if decided else None
    summary = None
    if not decided:
        summary = ("No requirements were available for this opportunity, so no "
                   "criteria could be checked. Ask the funder for the eligibility "
                   "rules or add them manually.")
    return {
        "criteria": criteria,
        "score": score,
        "summary": summary,
        "passed": passed,
        "total_checked": len(decided),
        "eligible": bool(score is not None and score >= 0.6 and all(
            c["result"] != "fail" for c in criteria
            if c["criterion"] in ("degree_level", "country"))),
        "disclaimer": DISCLAIMER,
    }
