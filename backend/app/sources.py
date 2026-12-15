"""Source registry — the single authority on source status.

Statuses come from the live verification run on 2026-11-28 (see
api-verification.md in the project root). VERIFIED sources returned real
data; PARTIAL sources load as HTML pages with no machine-readable feed, so
they are link-out records only; UNAVAILABLE sources returned HTTP 429 on
the shared IP and must be attempted only with graceful degradation.
Never claim a source works when it errored — /api/sources reports the
live probe result, not the registry alone.
"""
from app.config import VERIFIED_ON

# category: funding | publications | institutions | people
SOURCES = [
    {"key": "crossref", "name": "Crossref", "status": "verified",
     "category": "publications", "url": "https://api.crossref.org/works",
     "note": "No key required. Polite mailto in User-Agent recommended."},
    {"key": "europe_pmc", "name": "Europe PMC", "status": "verified",
     "category": "publications", "url": "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
     "note": "Best keyless biomedical paper source. Use resultType=core for abstracts."},
    {"key": "openaire", "name": "OpenAIRE", "status": "verified",
     "category": "publications", "url": "https://api.openaire.eu/search/researchProducts",
     "note": "Append &format=json (default is XML); unwrap {'$': value} nesting."},
    {"key": "openalex", "name": "OpenAlex", "status": "unavailable",
     "category": "publications", "url": "https://api.openalex.org/works",
     "note": "HTTP 429 on 2026-11-28: shared-IP free daily budget exhausted. "
             "Needs a free API key for its own budget; Crossref + Europe PMC are the fallback."},
    {"key": "semantic_scholar", "name": "Semantic Scholar", "status": "unavailable",
     "category": "publications", "url": "https://api.semanticscholar.org/graph/v1/paper/search",
     "note": "HTTP 429 on 2026-11-28: unauthenticated tier (100 req / 5 min) exceeded on shared IP."},
    {"key": "orcid", "name": "ORCID", "status": "verified",
     "category": "people", "url": "https://pub.orcid.org/v3.0/search/",
     "note": "Search returns ORCID iDs only; fetch /record per researcher for name/affiliation."},
    {"key": "ror", "name": "ROR", "status": "verified",
     "category": "institutions", "url": "https://api.ror.org/organizations",
     "note": "Slow (~5 s); cache results."},
    {"key": "wikidata", "name": "Wikidata", "status": "verified",
     "category": "institutions", "url": "https://www.wikidata.org/w/api.php",
     "note": "Entity search returns label/description only."},
    {"key": "nsf", "name": "NSF Awards", "status": "verified",
     "category": "funding", "url": "https://api.nsf.gov/services/v1/awards.json",
     "note": "fundsObligatedAmt is a string; returns extra unrequested fields."},
    {"key": "nih", "name": "NIH RePORTER", "status": "verified",
     "category": "funding", "url": "https://api.reporter.nih.gov/v2/projects/search",
     "note": "POST only. Server-side fiscal-year filter was not honoured in verification; re-filter client-side."},
    {"key": "grants_gov", "name": "Grants.gov", "status": "verified",
     "category": "funding", "url": "https://api.grants.gov/v1/api/search2",
     "note": "POST only, never GET (GET returns 403). oppStatuses must be a pipe-delimited "
             "string or omitted — an array silently returns zero hits."},
    {"key": "euraxess", "name": "EURAXESS", "status": "partial",
     "category": "funding", "url": "https://euraxess.ec.europa.eu/jobs/search",
     "note": "No live feed — visit the source site. HTML jobs page only; no API/RSS found."},
    {"key": "daad", "name": "DAAD Scholarship Database", "status": "partial",
     "category": "funding", "url": "https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/",
     "note": "No live feed — visit the source site. Interactive form; no structured scholarship data."},
    {"key": "erasmus", "name": "Erasmus+", "status": "partial",
     "category": "funding", "url": "https://erasmus-plus.ec.europa.eu/opportunities",
     "note": "No live feed — visit the source site. Calls live on the EU Funding & Tenders portal."},
    {"key": "eu_funding", "name": "EU Funding & Tenders", "status": "partial",
     "category": "funding", "url": "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-search",
     "note": "No live feed — visit the source site. Angular SPA shell; no public JSON feed found."},
]

PARTIAL_LINK_OUTS = [
    {"key": "euraxess", "name": "EURAXESS", "types": ["postdoc", "job", "fellowship"],
     "url": "https://euraxess.ec.europa.eu/jobs/search",
     "title": "EURAXESS Jobs — researcher positions in Europe"},
    {"key": "daad", "name": "DAAD Scholarship Database", "types": ["scholarship", "fellowship"],
     "url": "https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/",
     "title": "DAAD Scholarship Database — scholarships for study in Germany"},
    {"key": "erasmus", "name": "Erasmus+", "types": ["scholarship", "funding", "fellowship"],
     "url": "https://erasmus-plus.ec.europa.eu/opportunities",
     "title": "Erasmus+ Opportunities — EU education, training and youth funding"},
    {"key": "eu_funding", "name": "EU Funding & Tenders", "types": ["funding", "fellowship"],
     "url": "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-search",
     "title": "EU Funding & Tenders Portal — calls and topics"},
]

LINK_OUT_NOTE = "No live feed — visit the source site"


def registry() -> list[dict]:
    """Registry entries with the verification date attached."""
    return [{**s, "verified_at": VERIFIED_ON} for s in SOURCES]


def get_source(key: str) -> dict | None:
    for s in SOURCES:
        if s["key"] == key:
            return s
    return None
