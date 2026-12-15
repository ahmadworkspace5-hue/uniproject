"""HTTP clients for the verified external sources.

Rules (from api-verification.md):
- Never invent data: on error or empty response, return ([], status) with the
  real status/reason — never fabricated records.
- OpenAlex / Semantic Scholar: expect 429 on shared IPs; report gracefully.
- Grants.gov: POST only; oppStatuses as a pipe string or omitted.
- NIH RePORTER: POST only; re-filter fiscal year client-side if needed.
- OpenAIRE: always &format=json and unwrap {"$": value} nesting.
- ORCID search returns iDs only; fetch /record per researcher.
- ROR is slow (~5 s); callers should cache.

All functions accept an optional httpx.Client (used by tests with a
MockTransport so tests never hit live APIs). When None, a short-lived
client with a polite User-Agent is created.
"""
import html
import json
import logging
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone

import httpx

from app.config import OPENALEX_MAILTO

log = logging.getLogger("research_grant.clients")

USER_AGENT = "ResearchGrantPlatform/1.0 (mailto:researchhub@example.org)"
TIMEOUT = 15.0
TODAY = date.today().isoformat()

# Backoff between retry attempts (seconds). OpenAlex / Semantic Scholar
# rate-limit shared IPs, so a short retry with backoff sometimes succeeds
# where a single attempt would not.
RETRY_DELAYS = (1.0, 2.0, 4.0)
MAX_RETRY_DELAY = 10.0


def make_client(transport=None) -> httpx.Client:
    """Build an httpx client.

    The proxy is taken explicitly from the environment (if set) and
    trust_env is False: httpx 0.27 crashes while parsing NO_PROXY entries
    that contain bracketed IPv6 literals (e.g. [::1]) — it raises
    InvalidURL("Invalid port: ':1]'") at Client construction. With an
    explicit transport (tests) no proxy is applied, so the mock transport
    is used. On a normal laptop with no proxy variables, proxy is None
    and requests go direct. verify honours SSL_CERT_FILE explicitly
    (trust_env=False would otherwise ignore it): machines behind a
    TLS-intercepting proxy publish their CA bundle there, and without it
    every request fails certificate verification.
    """
    proxy = None
    verify = os.environ.get("SSL_CERT_FILE") or True
    if transport is None:
        proxy = (
            os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
            or os.environ.get("HTTP_PROXY") or os.environ.get("http_proxy")
            or os.environ.get("ALL_PROXY") or os.environ.get("all_proxy")
        )
    return httpx.Client(
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
        timeout=TIMEOUT,
        transport=transport,
        proxy=proxy,
        trust_env=False,
        verify=verify,
    )


def _status(source: str, ok: bool, reason: str = "", count: int = 0) -> dict:
    return {"source": source, "status": "ok" if ok else "error",
            "reason": reason, "count": count, "checked_at": TODAY}


def _safe_get(client: httpx.Client, url: str, **kw) -> httpx.Response | None:
    try:
        resp = client.get(url, **kw)
        return resp
    except httpx.HTTPError as exc:
        log.warning("GET %s failed: %s", url, exc)
        return None


def _safe_post(client: httpx.Client, url: str, **kw) -> httpx.Response | None:
    try:
        resp = client.post(url, **kw)
        return resp
    except httpx.HTTPError as exc:
        log.warning("POST %s failed: %s", url, exc)
        return None


def _get_with_retry(client: httpx.Client, url: str, attempts: int = 3, **kw) -> httpx.Response | None:
    """GET with retries on 429 and on transient transport errors.

    Up to ``attempts`` tries with exponential backoff (~1s/2s/4s). A 429
    honours the server's ``Retry-After`` header when present (capped at
    10s). The final response is returned even when it is a 429, so callers
    keep their graceful 429 reporting; None is returned only when every
    attempt raised a transport error. Never invents data.
    """
    last_resp: httpx.Response | None = None
    for attempt in range(attempts):
        try:
            resp = client.get(url, **kw)
        except httpx.HTTPError as exc:
            log.warning("GET %s failed (attempt %d/%d): %s", url, attempt + 1, attempts, exc)
            resp = None
        if resp is not None and resp.status_code != 429:
            return resp
        if resp is not None:
            last_resp = resp
        if attempt >= attempts - 1:
            break
        delay = None
        if resp is not None:
            retry_after = resp.headers.get("Retry-After")
            if retry_after:
                try:
                    delay = float(retry_after)
                except ValueError:
                    delay = None
        if delay is None:
            delay = RETRY_DELAYS[attempt] if attempt < len(RETRY_DELAYS) else RETRY_DELAYS[-1]
        time.sleep(min(delay, MAX_RETRY_DELAY))
    return last_resp


# ---------------------------------------------------------------- publications
def search_crossref(query: str, rows: int = 10, client: httpx.Client | None = None):
    own = client is None
    client = client or make_client()
    try:
        resp = _safe_get(client, "https://api.crossref.org/works",
                         params={"query": query, "rows": rows,
                                 "select": "DOI,title,author,published,container-title,URL,is-referenced-by-count"})
        if resp is None:
            return [], _status("crossref", False, "request failed")
        if resp.status_code != 200:
            return [], _status("crossref", False, f"HTTP {resp.status_code}")
        items = []
        for w in resp.json().get("message", {}).get("items", []):
            title = (w.get("title") or [""])[0]
            year = None
            pub = w.get("published") or {}
            parts = pub.get("date-parts") or [[]]
            if parts and parts[0]:
                year = parts[0][0]
            items.append({
                "doi": w.get("DOI"), "title": title,
                "authors": [f"{a.get('given', '')} {a.get('family', '')}".strip()
                            for a in w.get("author", [])],
                "year": year, "venue": (w.get("container-title") or [""])[0] or None,
                "abstract": None, "citation_count": w.get("is-referenced-by-count") or 0,
                "source": "crossref", "url": w.get("URL"),
            })
        return items, _status("crossref", True, count=len(items))
    finally:
        if own:
            client.close()


def search_europe_pmc(query: str, page_size: int = 10, client: httpx.Client | None = None):
    own = client is None
    client = client or make_client()
    try:
        resp = _safe_get(client, "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
                         params={"query": query, "format": "json", "pageSize": page_size,
                                 "resultType": "core"})
        if resp is None:
            return [], _status("europe_pmc", False, "request failed")
        if resp.status_code != 200:
            return [], _status("europe_pmc", False, f"HTTP {resp.status_code}")
        items = []
        for r in resp.json().get("resultList", {}).get("result", []):
            year = None
            try:
                year = int(r.get("pubYear")) if r.get("pubYear") else None
            except ValueError:
                year = None
            items.append({
                "doi": r.get("doi"), "title": r.get("title"),
                "authors": [a.strip() for a in (r.get("authorString") or "").split(",") if a.strip()],
                "year": year, "venue": r.get("journalTitle"),
                "abstract": r.get("abstractText"),
                "citation_count": r.get("citedByCount") or 0,
                "source": "europe_pmc",
                "url": f"https://doi.org/{r['doi']}" if r.get("doi") else None,
            })
        return items, _status("europe_pmc", True, count=len(items))
    finally:
        if own:
            client.close()


def _unwrap(value):
    """OpenAIRE JSON nests every value as {"$": "..."} — unwrap recursively."""
    if isinstance(value, dict):
        if set(value.keys()) == {"$"}:
            return value["$"]
        return {k: _unwrap(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_unwrap(v) for v in value]
    return value


def _text(value) -> str:
    """Plain text from an OpenAIRE-style value: a {"$": "..."} dict (which
    may carry extra "@..." attributes), a list of them, or a plain string.
    Never raises; returns "" when there is no text."""
    if isinstance(value, list):
        value = value[0] if value else None
    if isinstance(value, dict):
        return value.get("$") or value.get("content") or ""
    if value is None:
        return ""
    return value if isinstance(value, str) else str(value)


def search_openaire(query: str, rows: int = 10, client: httpx.Client | None = None):
    own = client is None
    client = client or make_client()
    try:
        resp = _safe_get(client, "https://api.openaire.eu/search/researchProducts",
                         params={"title": query, "format": "json", "size": rows})
        if resp is None:
            return [], _status("openaire", False, "request failed")
        if resp.status_code != 200:
            return [], _status("openaire", False, f"HTTP {resp.status_code}")
        data = _unwrap(resp.json())
        results = ((data.get("response") or {}).get("results") or {}).get("result") or []
        if isinstance(results, dict):
            results = [results]
        items = []
        for r in results:
            if not isinstance(r, dict):
                continue
            meta = ((r.get("metadata") or {}).get("oaf:entity") or {}).get("oaf:result") or {}
            title = _text(meta.get("title")) or None
            if not title:
                continue  # a record without a title is not usable
            pids = meta.get("pid") or []
            if isinstance(pids, dict):
                pids = [pids]
            # Real API uses "@classid" (not "classid") on pid entries.
            doi = next((_text(p) for p in pids
                        if isinstance(p, dict) and p.get("@classid") == "doi"), None)
            creators = meta.get("creator") or []
            if isinstance(creators, dict):
                creators = [creators]
            authors = [a for a in (_text(c) for c in creators) if a]
            date_val = _text(meta.get("dateofacceptance"))
            year = None
            try:
                year = int(str(date_val)[:4]) if str(date_val)[:4].isdigit() else None
            except ValueError:
                year = None
            items.append({"doi": doi or None, "title": title, "authors": authors,
                          "year": year, "venue": None, "abstract": None,
                          "citation_count": 0, "source": "openaire",
                          "url": f"https://doi.org/{doi}" if doi else None})
        return items, _status("openaire", True, count=len(items))
    finally:
        if own:
            client.close()


def search_openalex(query: str, per_page: int = 10, client: httpx.Client | None = None):
    """Attempted, but 429 on shared IPs (verified 2026-11-28). Graceful.

    Sends a ``mailto`` (env OPENALEX_MAILTO) so OpenAlex can put the
    request in the polite pool, and retries 429s with backoff.
    """
    own = client is None
    client = client or make_client()
    try:
        resp = _get_with_retry(client, "https://api.openalex.org/works",
                               params={"search": query, "per-page": per_page,
                                       "mailto": OPENALEX_MAILTO})
        if resp is None:
            return [], _status("openalex", False, "request failed")
        if resp.status_code == 429:
            return [], _status("openalex", False,
                               "HTTP 429: shared-IP free daily budget exhausted; "
                               "a free API key gives its own budget")
        if resp.status_code != 200:
            return [], _status("openalex", False, f"HTTP {resp.status_code}")
        items = []
        for w in resp.json().get("results", []):
            items.append({"doi": (w.get("doi") or "").replace("https://doi.org/", "") or None,
                          "title": w.get("title"), "year": w.get("publication_year"),
                          "authors": [a.get("author", {}).get("display_name", "")
                                      for a in w.get("authorships", [])],
                          "venue": (w.get("primary_location") or {}).get("source", {}).get("display_name"),
                          "abstract": None,
                          "citation_count": w.get("cited_by_count") or 0,
                          "source": "openalex", "url": w.get("doi")})
        return items, _status("openalex", True, count=len(items))
    finally:
        if own:
            client.close()


def search_semantic_scholar(query: str, limit: int = 10, client: httpx.Client | None = None):
    """Attempted, but 429 on shared IPs (verified 2026-11-28). Graceful.

    Retries 429s with backoff (the unauthenticated tier is 100 req / 5 min
    per IP, so a short wait can succeed).
    """
    own = client is None
    client = client or make_client()
    try:
        resp = _get_with_retry(client, "https://api.semanticscholar.org/graph/v1/paper/search",
                               params={"query": query, "limit": limit,
                                       "fields": "title,authors,year,abstract,externalIds,citationCount"})
        if resp is None:
            return [], _status("semantic_scholar", False, "request failed")
        if resp.status_code == 429:
            return [], _status("semantic_scholar", False,
                               "HTTP 429: unauthenticated tier (100 req / 5 min) exceeded on shared IP")
        if resp.status_code != 200:
            return [], _status("semantic_scholar", False, f"HTTP {resp.status_code}")
        items = []
        for p in resp.json().get("data", []):
            ext = p.get("externalIds") or {}
            items.append({"doi": ext.get("DOI"), "title": p.get("title"),
                          "authors": [a.get("name", "") for a in p.get("authors", [])],
                          "year": p.get("year"), "venue": None,
                          "abstract": p.get("abstract"),
                          "citation_count": p.get("citationCount") or 0,
                          "source": "semantic_scholar",
                          "url": f"https://doi.org/{ext['DOI']}" if ext.get("DOI") else None})
        return items, _status("semantic_scholar", True, count=len(items))
    finally:
        if own:
            client.close()


def search_publications(query: str, limit: int = 10, client: httpx.Client | None = None):
    """Aggregate paper search. Returns (deduped_items, [per-source statuses]).
    OpenAlex / Semantic Scholar failures degrade to empty results with a
    status — they never fabricate papers."""
    from app.dedupe import is_duplicate_publication

    per = max(1, limit // 3 + 1)
    all_items, statuses = [], []
    for fn in (search_crossref, search_europe_pmc, search_openaire,
               search_openalex, search_semantic_scholar):
        try:
            items, st = fn(query, per, client=client)
        except Exception as exc:  # noqa: BLE001 - one source must not crash search
            log.warning("%s failed: %s", fn.__name__, exc)
            items, st = [], _status(fn.__name__, False, str(exc))
        statuses.append(st)
        for item in items:
            if item.get("title") and not is_duplicate_publication(item, all_items):
                all_items.append(item)
    return all_items[:limit], statuses


# ---------------------------------------------------------------- funding
PAST_AWARD_NOTE = (
    "Past award record — already funded, not an open application. "
    "Use it to find active labs and supervisors in this field."
)


def _iso_date(value) -> str | None:
    """Normalise a source date to ISO YYYY-MM-DD (Grants.gov sends
    MM/DD/YYYY, which deadline parsing and sorting cannot compare)."""
    if not value:
        return None
    text = str(value).strip()[:10]
    for fmt in ("%Y-%m-%d", "%m/%d/%Y"):
        try:
            from datetime import datetime
            return datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            continue
    return text or None


def search_nsf(keyword: str, limit: int = 10, client: httpx.Client | None = None):
    own = client is None
    client = client or make_client()
    try:
        resp = _safe_get(client, "https://api.nsf.gov/services/v1/awards.json",
                         params={"keyword": keyword, "rpp": min(limit, 25), "offset": 0,
                                 "printFields": "id,title,abstractText,awardeeName,awardeeCity,date,expDate,awardeeStateCode,fundsObligatedAmt"})
        if resp is None:
            return [], _status("nsf", False, "request failed")
        if resp.status_code != 200:
            return [], _status("nsf", False, f"HTTP {resp.status_code}")
        items = []
        for a in resp.json().get("response", {}).get("award", []):
            amt = a.get("fundsObligatedAmt")
            items.append({
                "source": "nsf", "external_id": str(a.get("id")),
                "title": a.get("title"), "type": "funding",
                "description": (a.get("abstractText") or "")[:1000] or None,
                "funder": "National Science Foundation",
                "country": "United States",
                "amount": amt,
                "deadline": None,
                "source_url": f"https://www.nsf.gov/awardsearch/showAward?AWD_ID={a.get('id')}",
                "verified_at": TODAY, "is_link_out": False,
                "note": PAST_AWARD_NOTE,
                "requirements": {"kind": "past_award",
                                 "awardee": a.get("awardeeName"),
                                 "city": a.get("awardeeCity"),
                                 "award_date": _iso_date(a.get("date")),
                                 "end_date": _iso_date(a.get("expDate"))},
                "raw_payload": a,
            })
        return items, _status("nsf", True, count=len(items))
    finally:
        if own:
            client.close()


def search_nih(keyword: str, limit: int = 10, client: httpx.Client | None = None):
    own = client is None
    client = client or make_client()
    try:
        resp = _safe_post(client, "https://api.reporter.nih.gov/v2/projects/search",
                          json={"criteria": {"terms": [keyword]}, "offset": 0, "limit": limit})
        if resp is None:
            return [], _status("nih", False, "request failed")
        if resp.status_code != 200:
            return [], _status("nih", False, f"HTTP {resp.status_code}")
        items = []
        for p in resp.json().get("results", []):
            org = p.get("organization") or {}
            items.append({
                "source": "nih", "external_id": str(p.get("appl_id")),
                "title": p.get("project_title"), "type": "funding",
                "description": (p.get("abstract_text") or "")[:1000] or None,
                "funder": "National Institutes of Health",
                "country": "United States",
                "amount": str(p.get("award_amount")) if p.get("award_amount") else None,
                "deadline": None,
                "source_url": f"https://reporter.nih.gov/project-details/{p.get('appl_id')}",
                "verified_at": TODAY, "is_link_out": False,
                "note": PAST_AWARD_NOTE,
                "requirements": {"kind": "past_award",
                                 "fiscal_year": p.get("fiscal_year"),
                                 "organization": org.get("org_name")},
                "raw_payload": p,
            })
        return items, _status("nih", True, count=len(items))
    finally:
        if own:
            client.close()


def search_grants_gov(keyword: str, limit: int = 10, client: httpx.Client | None = None):
    own = client is None
    client = client or make_client()
    try:
        # POST only; oppStatuses as a pipe string (an array returns 0 hits).
        resp = _safe_post(client, "https://api.grants.gov/v1/api/search2",
                          json={"keyword": keyword, "rows": limit,
                                "oppStatuses": "forecasted|posted"})
        if resp is None:
            return [], _status("grants_gov", False, "request failed")
        if resp.status_code != 200:
            return [], _status("grants_gov", False, f"HTTP {resp.status_code}")
        items = []
        for o in resp.json().get("oppHits", []):
            items.append({
                "source": "grants_gov", "external_id": str(o.get("id")),
                "title": o.get("title"), "type": "funding",
                "description": o.get("synopsis") or None,
                "funder": o.get("agency"),
                "country": "United States",
                "amount": None,
                "deadline": _iso_date(o.get("closeDate")),
                "source_url": f"https://www.grants.gov/search-results-detail/{o.get('id')}",
                "verified_at": TODAY, "is_link_out": False,
                "requirements": {"kind": "open",
                                 "opportunity_number": o.get("number"),
                                 "status": o.get("oppStatus"),
                                 "open_date": _iso_date(o.get("openDate"))},
                "raw_payload": o,
            })
        _enrich_grants_gov(items, client)
        return items, _status("grants_gov", True, count=len(items))
    finally:
        if own:
            client.close()


def _strip_html(text) -> str | None:
    if not text:
        return None
    cleaned = re.sub(r"<[^>]+>", " ", str(text))
    cleaned = html.unescape(cleaned)
    cleaned = " ".join(cleaned.split())
    return cleaned or None


def _enrich_grants_gov(items: list[dict], client: httpx.Client) -> None:
    """Fill amount/description/eligibility from fetchOpportunity.

    The search list is thin (no amount, no description); the detail call
    is the difference between a title and a usable listing. Best-effort:
    any failure leaves the search row untouched. Contact fields from the
    detail record are deliberately never stored.
    """
    def fetch(item):
        try:
            resp = _safe_post(
                client, "https://api.grants.gov/v1/api/fetchOpportunity",
                json={"opportunityId": int(item["external_id"])})
            if resp is None or resp.status_code != 200:
                return
            data = resp.json().get("data") or {}
            syn = data.get("synopsis") or data.get("forecast") or {}
            if not syn:
                return
            desc = _strip_html(syn.get("synopsisDesc") or syn.get("forecastDesc"))
            if desc:
                item["description"] = desc[:2000]
            ceiling = syn.get("awardCeiling")
            if ceiling:
                item["amount"] = str(ceiling)
            if not item.get("deadline"):
                item["deadline"] = _iso_date(
                    syn.get("responseDate") or syn.get("estimatedSynopsisCloseDate"))
            req = item.setdefault("requirements", {})
            eligibility = _strip_html(syn.get("applicantEligibilityDesc"))
            if eligibility:
                req["eligibility_text"] = eligibility[:1000]
            if syn.get("awardFloor"):
                req["award_floor"] = str(syn["awardFloor"])
            if syn.get("estimatedFunding"):
                req["estimated_total_funding"] = str(syn["estimatedFunding"])
            if syn.get("numberOfAwards"):
                req["expected_awards"] = syn["numberOfAwards"]
        except Exception:  # noqa: BLE001 - enrichment must never break search
            return

    top = items[:8]
    if top:
        with ThreadPoolExecutor(max_workers=min(5, len(top))) as pool:
            list(pool.map(fetch, top))


def _eu_first(value):
    if isinstance(value, list):
        return value[0] if value else None
    return value or None


def _eu_deadline(value) -> str | None:
    """SEDIA deadlines arrive as ISO strings or epoch milliseconds."""
    raw = _eu_first(value)
    if raw is None:
        return None
    if isinstance(raw, (int, float)) or str(raw).isdigit():
        try:
            return datetime.fromtimestamp(
                int(raw) / 1000, tz=timezone.utc).date().isoformat()
        except (ValueError, OverflowError, OSError):
            return None
    return _iso_date(str(raw)[:10])


def search_eu_funding(keyword: str, limit: int = 10,
                      client: httpx.Client | None = None):
    """EU Funding & Tenders (SEDIA) open/forthcoming calls.

    The portal's public search API needs no account; the fixed public
    apiKey the portal frontend itself uses is "SEDIA". The filter query
    must travel as a multipart JSON part or the API ignores it. Every
    call is indexed once per EU language, so results are de-duplicated
    by call identifier, preferring the English row.
    """
    own = client is None
    client = client or make_client()
    try:
        query = {"bool": {"must": [
            {"terms": {"type": ["1", "2", "8"]}},
            # 31094501 open, 31094502 forthcoming; closed is excluded.
            {"terms": {"status": ["31094501", "31094502"]}},
        ]}}
        resp = None
        try:
            resp = client.post(
                "https://api.tech.ec.europa.eu/search-api/prod/rest/search",
                params={"apiKey": "SEDIA", "text": keyword or "***",
                        "pageSize": str(min(max(limit * 15, 50), 150)), "pageNumber": "1"},
                files={"query": ("blob", json.dumps(query), "application/json")},
            )
        except httpx.HTTPError:
            resp = None
        if resp is None:
            return [], _status("eu_funding", False, "request failed")
        if resp.status_code != 200:
            return [], _status("eu_funding", False, f"HTTP {resp.status_code}")
        rows = resp.json().get("results", [])
        # English rows first so de-duplication keeps the readable copy.
        def is_english(row):
            meta = row.get("metadata") or {}
            lang = str(_eu_first(meta.get("language")) or "").lower()
            return 0 if lang.startswith("en") else 1
        rows.sort(key=is_english)
        items, seen = [], set()
        for row in rows:
            if len(items) >= limit:
                break
            meta = row.get("metadata") or {}
            call_id = (_eu_first(meta.get("callIdentifier"))
                       or _eu_first(meta.get("identifier"))
                       or _eu_first(row.get("reference")))
            if call_id and call_id in seen:
                continue
            if call_id:
                seen.add(call_id)
            title = _eu_first(meta.get("title"))
            if not title:
                continue
            items.append({
                "source": "eu_funding",
                "external_id": str(call_id or title),
                "title": title,
                "type": "funding",
                "description": _strip_html(
                    _eu_first(meta.get("description") or meta.get("objective"))),
                "funder": "European Commission",
                "country": "European Union",
                "amount": (str(_eu_first(meta.get("budgetOverviewEuFundingForCallEur")))
                           if _eu_first(meta.get("budgetOverviewEuFundingForCallEur"))
                           else None),
                "deadline": _eu_deadline(
                    meta.get("deadlineDate") or meta.get("closingDate")),
                "source_url": (row.get("url") or _eu_first(meta.get("url"))
                               or "https://ec.europa.eu/info/funding-tenders/opportunities/portal/"),
                "verified_at": TODAY, "is_link_out": False,
                "note": None,
                "requirements": {
                    "kind": "open",
                    "programme": _eu_first(meta.get("frameworkProgramme")),
                    "call_identifier": call_id,
                },
                "raw_payload": {"reference": row.get("reference")},
            })
        return items, _status("eu_funding", True, count=len(items))
    finally:
        if own:
            client.close()


# ------------------------------------------------------- institutions / people
def search_ror(query: str, client: httpx.Client | None = None):
    own = client is None
    client = client or make_client()
    try:
        resp = _safe_get(client, "https://api.ror.org/organizations",
                         params={"query": query})
        if resp is None:
            return [], _status("ror", False, "request failed")
        if resp.status_code != 200:
            return [], _status("ror", False, f"HTTP {resp.status_code}")
        items = []
        for o in resp.json().get("items", []):
            names = o.get("names", [])
            display = next((n.get("value") for n in names if "ror_display" in (n.get("types") or [])), None)
            locs = o.get("locations", [])
            country = None
            if locs:
                details = locs[0].get("geonames_details") or {}
                country = details.get("country_name")
            links = [l.get("value") for l in o.get("links", []) if l.get("type") == "website"]
            items.append({"name": display or (names[0].get("value") if names else o.get("id")),
                          "ror_id": o.get("id"), "wikidata_id": None,
                          "country": country, "website": links[0] if links else None,
                          "types": o.get("types") or [], "source": "ror"})
        return items, _status("ror", True, count=len(items))
    finally:
        if own:
            client.close()


def search_wikidata(query: str, client: httpx.Client | None = None):
    own = client is None
    client = client or make_client()
    try:
        resp = _safe_get(client, "https://www.wikidata.org/w/api.php",
                         params={"action": "wbsearchentities", "search": query,
                                 "language": "en", "format": "json", "limit": 10})
        if resp is None:
            return [], _status("wikidata", False, "request failed")
        if resp.status_code != 200:
            return [], _status("wikidata", False, f"HTTP {resp.status_code}")
        items = []
        for e in resp.json().get("search", []):
            items.append({"name": e.get("label"), "ror_id": None,
                          "wikidata_id": e.get("id"), "country": None,
                          "website": None, "types": [],
                          "description": e.get("description"), "source": "wikidata"})
        return items, _status("wikidata", True, count=len(items))
    finally:
        if own:
            client.close()


def search_orcid(query: str, client: httpx.Client | None = None):
    """ORCID search returns iDs only; fetch /record for up to 3 profiles."""
    own = client is None
    client = client or make_client()
    try:
        resp = _safe_get(client, "https://pub.orcid.org/v3.0/search/",
                         params={"q": query},
                         headers={"Accept": "application/json"})
        if resp is None:
            return [], _status("orcid", False, "request failed")
        if resp.status_code != 200:
            return [], _status("orcid", False, f"HTTP {resp.status_code}")
        results = resp.json().get("result", [])[:3]
        items = []
        for r in results:
            orcid_id = (r.get("orcid-identifier") or {}).get("path")
            if not orcid_id:
                continue
            name, affiliation = None, None
            rec = _safe_get(client, f"https://pub.orcid.org/v3.0/{orcid_id}/record",
                            headers={"Accept": "application/json"})
            if rec is not None and rec.status_code == 200:
                person = rec.json().get("person", {})
                name_parts = (person.get("name") or {})
                given = (name_parts.get("given-names") or {}).get("value", "")
                family = (name_parts.get("family-name") or {}).get("value", "")
                name = f"{given} {family}".strip() or None
                employments = rec.json().get("activities-summary", {}).get("employments", {}).get("employment-summary", [])
                if employments:
                    org = (employments[0].get("organization") or {})
                    affiliation = org.get("name")
            items.append({"orcid": orcid_id, "name": name, "affiliation": affiliation,
                          "url": f"https://orcid.org/{orcid_id}", "source": "orcid"})
        return items, _status("orcid", True, count=len(items))
    finally:
        if own:
            client.close()


def search_crossref_authors(query: str, rows: int = 5, client: httpx.Client | None = None):
    own = client is None
    client = client or make_client()
    try:
        resp = _safe_get(client, "https://api.crossref.org/works",
                         params={"query.author": query, "rows": rows,
                                 "select": "DOI,title,author"})
        if resp is None:
            return [], _status("crossref", False, "request failed")
        if resp.status_code != 200:
            return [], _status("crossref", False, f"HTTP {resp.status_code}")
        seen, items = set(), []
        for w in resp.json().get("message", {}).get("items", []):
            for a in w.get("author", []):
                name = f"{a.get('given', '')} {a.get('family', '')}".strip()
                if name and name.lower() not in seen:
                    seen.add(name.lower())
                    orcid = (a.get("ORCID") or "").replace("http://orcid.org/", "").replace("https://orcid.org/", "")
                    items.append({"orcid": orcid or None, "name": name,
                                  "affiliation": (a.get("affiliation") or [{}])[0].get("name") if a.get("affiliation") else None,
                                  "url": f"https://orcid.org/{orcid}" if orcid else None,
                                  "source": "crossref"})
        return items, _status("crossref", True, count=len(items))
    finally:
        if own:
            client.close()


# ---------------------------------------------------------------- live probe
def probe_source(key: str, timeout: float = 5.0) -> dict:
    """One lightweight live check. Returns status dict; never raises."""
    probes = {
        "crossref": ("GET", "https://api.crossref.org/works?query=test&rows=1"),
        "europe_pmc": ("GET", "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=test&format=json&pageSize=1"),
        "openaire": ("GET", "https://api.openaire.eu/search/researchProducts?title=test&format=json&size=1"),
        "openalex": ("GET", "https://api.openalex.org/works?search=test&per-page=1"),
        "semantic_scholar": ("GET", "https://api.semanticscholar.org/graph/v1/paper/search?query=test&limit=1"),
        "orcid": ("GET", "https://pub.orcid.org/v3.0/search/?q=given-names:Albert"),
        "ror": ("GET", "https://api.ror.org/organizations?query=Oxford"),
        "wikidata": ("GET", "https://www.wikidata.org/w/api.php?action=wbsearchentities&search=Oxford&language=en&format=json"),
        "nsf": ("GET", "https://api.nsf.gov/services/v1/awards.json?keyword=test&rpp=1"),
        "nih": ("POST", "https://api.reporter.nih.gov/v2/projects/search"),
        "grants_gov": ("POST", "https://api.grants.gov/v1/api/search2"),
        "euraxess": ("GET", "https://euraxess.ec.europa.eu/jobs/search"),
        "daad": ("GET", "https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/"),
        "erasmus": ("GET", "https://erasmus-plus.ec.europa.eu/opportunities"),
        "eu_funding": ("GET", "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-search"),
    }
    method, url = probes[key]
    try:
        with make_client() as c:
            c.timeout = timeout
            if method == "GET":
                resp = c.get(url)
            elif key == "nih":
                resp = c.post(url, json={"criteria": {}, "offset": 0, "limit": 1})
            else:
                resp = c.post(url, json={"keyword": "test", "rows": 1})
        if resp.status_code == 200:
            return {"key": key, "live": "verified" if key not in ("openalex", "semantic_scholar") else "verified",
                    "status_code": 200, "reason": "live check returned HTTP 200"}
        if resp.status_code == 429:
            return {"key": key, "live": "unavailable", "status_code": 429,
                    "reason": "HTTP 429 rate limit — shared-IP budget/quota exhausted"}
        return {"key": key, "live": "unavailable", "status_code": resp.status_code,
                "reason": f"HTTP {resp.status_code}"}
    except httpx.HTTPError as exc:
        return {"key": key, "live": "unavailable", "status_code": None,
                "reason": f"request failed: {exc}"}
    except Exception as exc:  # noqa: BLE001 - a probe must never raise
        return {"key": key, "live": "unavailable", "status_code": None,
                "reason": f"probe failed: {exc}"}
