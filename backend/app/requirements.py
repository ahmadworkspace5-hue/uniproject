"""Required-documents discovery for an application.

When a student starts an application, this module reads the official
opportunity page (its DOM/text) and works out which documents that
program asks for, so the workspace can show a concrete checklist:
prepare these, tick them off, then move to the next step.

Honesty rules: a document is only reported as "found on the official
page" when the page text actually mentions it. When the page cannot be
read (login wall, JavaScript-only portal, network error) the result
says so and falls back to the standard document set for the program
type, clearly labelled as a standard list to confirm on the portal.
Nothing here logs in, bypasses a CAPTCHA, or submits anything.
"""
import html
import re

import httpx

# kind -> (label, patterns that prove the official page asks for it)
DOCUMENT_CATALOG = {
    "cnic": ("CNIC / National ID card copy",
             [r"\bcnic\b", r"national identity card", r"identity card copy"]),
    "passport": ("Valid passport copy",
                 [r"\bpassport\b"]),
    "photo": ("Recent passport-size photographs",
              [r"passport[- ]size (photo|photograph)", r"\bphotographs?\b"]),
    "degree": ("Degree certificate(s)",
               [r"degree certificate", r"\bdegrees?\b.*\b(certificate|copy|attested)"]),
    "transcript": ("Official transcript(s) / marks sheets",
                   [r"\btranscripts?\b", r"marks? sheets?", r"detailed marks"]),
    "domicile": ("Domicile certificate",
                 [r"\bdomicile\b"]),
    "cv": ("CV / Resume",
           [r"\bcv\b", r"curriculum vitae", r"\bresume\b", r"résumé"]),
    "sop": ("Statement of Purpose / motivation letter",
            [r"statement of purpose", r"motivation letter", r"personal statement",
             r"research statement", r"statement of intent"]),
    "recommendation": ("Recommendation letter(s)",
                       [r"recommendation letters?", r"letters? of recommendation",
                        r"reference letters?"]),
    "language_test": ("English language test result (IELTS/TOEFL/PTE)",
                      [r"\bielts\b", r"\btoefl\b", r"\bpte\b", r"english proficiency",
                       r"language (test|certificate|proficiency)"]),
    "research_proposal": ("Research proposal / synopsis",
                          [r"research proposal", r"\bsynopsis\b"]),
    "experience": ("Experience certificate(s)",
                   [r"experience certificate", r"employment (letter|certificate)"]),
    "bank_statement": ("Bank statement / proof of funds",
                       [r"bank statement", r"proof of funds", r"financial statement"]),
    "birth_certificate": ("Birth certificate",
                          [r"birth certificate", r"\bform[- ]?b\b"]),
    "character_certificate": ("Character certificate",
                              [r"character certificate"]),
    "migration_certificate": ("Migration / NOC certificate",
                              [r"migration certificate", r"\bnoc\b",
                               r"no objection certificate"]),
    "equivalence": ("HEC equivalence certificate",
                    [r"equivalence certificate", r"hec equivalence"]),
    "application_form": ("Completed application form",
                         [r"application form"]),
    "fee_challan": ("Fee challan / payment receipt",
                    [r"\bchallan\b", r"fee receipt", r"payment receipt",
                     r"application fee"]),
    "publications": ("List of publications / published papers",
                     [r"list of publications", r"published papers",
                      r"research publications"]),
}

# Standard sets used only when the official page cannot be read, and
# always labelled as standard, never as read from the page.
STANDARD_SETS = {
    "scholarship": ["cnic", "passport", "photo", "degree", "transcript",
                    "cv", "sop", "recommendation", "language_test"],
    "fellowship": ["cnic", "passport", "photo", "degree", "transcript",
                   "cv", "sop", "recommendation", "research_proposal"],
    "postdoc": ["passport", "degree", "transcript", "cv", "sop",
                "recommendation", "research_proposal", "publications"],
    "job": ["cnic", "photo", "degree", "transcript", "cv", "experience"],
    "funding": ["cv", "research_proposal", "degree", "transcript"],
    "admission": ["cnic", "photo", "degree", "transcript", "domicile",
                  "character_certificate", "migration_certificate",
                  "application_form", "fee_challan"],
}
DEFAULT_STANDARD = ["cnic", "photo", "degree", "transcript", "cv"]


def page_text_from_html(markup: str) -> str:
    """Visible text of a page: drop scripts/styles/tags, unescape."""
    text = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", markup or "")
    text = re.sub(r"(?s)<[^>]+>", " ", text)
    return " ".join(html.unescape(text).split())


def extract_required_documents(text: str) -> list[dict]:
    """Documents the page text actually asks for, in catalog order."""
    lowered = (text or "").lower()
    found = []
    for kind, (label, patterns) in DOCUMENT_CATALOG.items():
        if any(re.search(p, lowered) for p in patterns):
            found.append({"kind": kind, "label": label,
                          "source": "official_page"})
    return found


def fetch_official_page_text(url: str, timeout: float = 12.0):
    """(text, error) — never raises, never logs in or bypasses anything."""
    if not url or not str(url).startswith(("http://", "https://")):
        return None, "No official page link is stored for this opportunity."
    try:
        with httpx.Client(timeout=timeout, follow_redirects=True,
                          headers={"User-Agent": "Mozilla/5.0 "
                                   "(research-grant-platform requirements check)"}) as c:
            resp = c.get(url)
    except httpx.HTTPError as exc:
        return None, f"Could not open the official page ({exc})."
    if resp.status_code != 200:
        return None, f"Official page answered HTTP {resp.status_code}."
    text = page_text_from_html(resp.text)
    if len(text) < 200:
        return None, ("The official page needs JavaScript or a login to show "
                      "its content, so its text could not be read.")
    return text, None


def discover_requirements(url: str | None, opp_type: str | None,
                          description: str | None = None) -> dict:
    """Required documents for one application, with an honest source.

    Order: official page text first, then the stored description, then
    the standard set for the program type (labelled as standard).
    """
    text, error = fetch_official_page_text(url or "")
    if text:
        found = extract_required_documents(text)
        if found:
            return {"documents": found, "source": "official_page",
                    "page_url": url, "note": None}
        error = ("The official page opened but did not list documents in "
                 "readable text.")
    if description:
        found = extract_required_documents(description)
        if found:
            return {"documents": found, "source": "opportunity_description",
                    "page_url": url, "note": error}
    kinds = STANDARD_SETS.get((opp_type or "").lower(), DEFAULT_STANDARD)
    return {
        "documents": [{"kind": k, "label": DOCUMENT_CATALOG[k][0],
                       "source": "standard"} for k in kinds],
        "source": "standard",
        "page_url": url,
        "note": (error or "Official page could not be read.")
                + " Showing the standard document set for this program "
                  "type — confirm the final list on the official portal.",
    }
