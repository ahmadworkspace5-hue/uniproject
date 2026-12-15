"""Proposal generation, budget estimation and novelty assessment.

Generation is deterministic template/extractive by default. If Ollama is
reachable (OLLAMA_HOST set), the draft text is refined by the local model;
any Ollama failure falls back to the template — generation always works
with no model installed.
"""
import logging
import re

import httpx

from app.config import OLLAMA_HOST

log = logging.getLogger("research_grant.proposal")

NOVELTY_DISCLAIMER = (
    "This assessment is based on a keyword search of public paper indexes "
    "and does not guarantee originality. A full literature review is still required."
)

_SENTENCE = re.compile(r"[^.!?]+[.!?]")


def _extractive_sentences(abstracts: list[str], limit: int = 5) -> list[str]:
    sentences = []
    for abstract in abstracts:
        if not abstract:
            continue
        for s in _SENTENCE.findall(abstract):
            s = s.strip()
            if len(s) > 40 and s not in sentences:
                sentences.append(s)
            if len(sentences) >= limit:
                return sentences
    return sentences


def _ollama_generate(prompt: str, timeout: float = 60.0) -> str | None:
    if not OLLAMA_HOST:
        return None
    try:
        # trust_env=False: Ollama is local, no proxy is needed, and parsing
        # proxy env vars can crash httpx on machines with bracketed IPv6
        # entries in NO_PROXY.
        with httpx.Client(timeout=timeout, trust_env=False) as client:
            resp = client.post(f"{OLLAMA_HOST.rstrip('/')}/api/generate",
                               json={"model": "llama3.2:1b", "prompt": prompt, "stream": False})
        if resp.status_code == 200:
            return resp.json().get("response")
        log.warning("Ollama returned HTTP %s", resp.status_code)
        return None
    except httpx.HTTPError as exc:
        log.warning("Ollama unreachable, using template generation: %s", exc)
        return None


def _render_draft(sections: dict) -> str:
    """Render the sections dict as plain editable text (what the UI edits)."""
    lines = [sections.get("title", ""), "",
             sections.get("abstract", ""), "",
             "Background", sections.get("background", ""), "",
             "Objectives"]
    lines += [f"- {o}" for o in sections.get("objectives", [])]
    lines += ["", "Methodology", sections.get("methodology", ""), "",
              "Expected outcomes"]
    lines += [f"- {o}" for o in sections.get("expected_outcomes", [])]
    cited = sections.get("literature_cited", [])
    if cited:
        lines += ["", "Literature cited"]
        lines += [f"- {c}" for c in cited]
    return "\n".join(lines).strip()


def generate_proposal(topic: str, profile: dict, literature: list[dict] | None = None) -> dict:
    literature = literature or []
    name = profile.get("full_name") or "the researcher"
    field = profile.get("field_of_study") or "the stated field"
    skills = ", ".join((profile.get("skills") or [])[:6]) or "the listed skills"
    abstracts = [p.get("abstract") or "" for p in literature]
    key_points = _extractive_sentences(abstracts, limit=5)
    citations = [p.get("title") for p in literature[:5] if p.get("title")]

    sections = {
        "title": f"Research Proposal: {topic}",
        "abstract": (
            f"This proposal addresses {topic} in {field}. Led by {name}, the project "
            f"builds on existing literature and applies {skills} to produce new, "
            f"verifiable results with clear deliverables."
        ),
        "background": (
            f"Recent work on {topic} shows an active research area. "
            + ("Key findings from the retrieved literature include: " + " ".join(key_points)
               if key_points else "A focused literature review will be completed in the first phase.")
        ),
        "objectives": [
            f"Survey the current state of {topic} and identify open gaps.",
            f"Design and implement a reproducible solution for {topic}.",
            "Evaluate the solution against established baselines and publish the results.",
        ],
        "methodology": (
            f"The work follows a standard research cycle: literature review, design, "
            f"implementation using {skills}, evaluation, and dissemination. "
            f"All experiments will be documented so results can be reproduced."
        ),
        "expected_outcomes": [
            "A working prototype or validated method for the stated problem.",
            "At least one peer-reviewed publication.",
            "Open documentation and reproducible experiment records.",
        ],
        "literature_cited": citations,
    }
    generated_by = "template"
    if OLLAMA_HOST:
        prompt = (
            "Write a concise research proposal abstract (120 words) for the topic "
            f"'{topic}' in the field '{field}'. Researcher skills: {skills}."
        )
        refined = _ollama_generate(prompt)
        if refined:
            sections["abstract"] = refined.strip()
            generated_by = "ollama"
    return {"topic": topic, "sections": sections,
            "draft": _render_draft(sections),
            "generated_by": generated_by,
            "literature_count": len(literature)}


def estimate_budget(total: float | None = None, duration_months: int = 12,
                    personnel: float | None = None, equipment: float | None = None,
                    travel: float | None = None) -> dict:
    """Budget breakdown. If a total is given, split by standard shares
    (personnel 55%, equipment 20%, travel 10%, overhead 15%); otherwise
    sum the supplied lines and add 15% overhead on the subtotal."""
    if total is not None:
        personnel_amt = round(total * 0.55, 2)
        equipment_amt = round(total * 0.20, 2)
        travel_amt = round(total * 0.10, 2)
        overhead_amt = round(total * 0.15, 2)
    else:
        personnel_amt = float(personnel or 0)
        equipment_amt = float(equipment or 0)
        travel_amt = float(travel or 0)
        overhead_amt = round((personnel_amt + equipment_amt + travel_amt) * 0.15, 2)
        total = round(personnel_amt + equipment_amt + travel_amt + overhead_amt, 2)
    lines = [
        {"category": "personnel", "amount": personnel_amt,
         "note": f"Researcher time over {duration_months} months"},
        {"category": "equipment", "amount": equipment_amt,
         "note": "Computing, software and lab consumables"},
        {"category": "travel", "amount": travel_amt,
         "note": "Conferences and collaboration visits"},
        {"category": "overhead", "amount": overhead_amt,
         "note": "Institutional overhead at 15%"},
    ]
    return {"total": round(total, 2), "currency": "USD",
            "duration_months": duration_months, "lines": lines,
            "note": "Estimate only. Amounts must be confirmed against the funder's rules."}


def assess_novelty(topic: str, similar_papers: list[dict]) -> dict:
    count = len(similar_papers)
    if count == 0:
        assessment = "No closely matching papers were found in the searched indexes. This may mean the topic is underexplored — or that the search terms did not match existing work."
        gaps = ["Verify with broader search terms and synonyms.",
                "Check neighbouring fields for related work."]
    elif count < 5:
        assessment = f"Only {count} closely matching papers were found, suggesting a relatively open area."
        gaps = ["Compare methods used in the found papers with the proposed approach.",
                "Identify what the found papers do not cover."]
    else:
        assessment = f"{count} closely matching papers were found, so the area is active. The proposal should state clearly how it differs from these papers."
        gaps = ["List the specific limitations of the found papers.",
                "State the concrete difference of the proposed method."]
    return {
        "topic": topic,
        "similar_paper_count": count,
        "similar_papers": [{"title": p.get("title"), "doi": p.get("doi"),
                            "year": p.get("year"), "source": p.get("source")}
                           for p in similar_papers[:10]],
        "assessment": assessment,
        "gap_notes": gaps,
        "disclaimer": NOVELTY_DISCLAIMER,
    }
