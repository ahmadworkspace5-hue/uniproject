# API Verification — Research Grant Platform data sources

**Verified live from this Linux VM on 2026-11-28, 07:39 PST (15:39 UTC).**
Method: real HTTP requests (`curl`, 20 s timeout, polite `User-Agent: Mozilla/5.0 (X11; Linux x86_64) Muse-Verification/1.0`). No API keys, no sign-in, no paid services used. A source is only called VERIFIED if a real 200 response with real data was seen in this run.

## Summary

| # | Source | Verdict | Working endpoint |
|---|---|---|---|
| 1 | OpenAlex | **UNAVAILABLE** (429, shared-IP budget exhausted) | — (see §1) |
| 2 | Crossref | **VERIFIED** | `https://api.crossref.org/works?query=deep%20learning&rows=3` |
| 3 | Semantic Scholar | **UNAVAILABLE** (429) | — (see §3) |
| 4 | ORCID | **VERIFIED** | `https://pub.orcid.org/v3.0/search/?q=given-names:Albert` |
| 5 | Europe PMC | **VERIFIED** | `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=cancer%20immunotherapy&format=json&pageSize=3` |
| 6 | ROR | **VERIFIED** | `https://api.ror.org/organizations?query=Oxford` |
| 7 | Wikidata | **VERIFIED** | `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=University%20of%20Oxford&language=en&format=json` |
| 8 | OpenAIRE | **VERIFIED** | `https://api.openaire.eu/search/researchProducts?title=machine%20learning&format=json` |
| 9 | NSF Awards | **VERIFIED** | `https://api.nsf.gov/services/v1/awards.json?keyword=artificial%20intelligence&printFields=id,title,awardeeName,awardeeCity,date,awardeeStateCode,fundsObligatedAmt` |
| 10 | NIH RePORTER | **VERIFIED** | `POST https://api.reporter.nih.gov/v2/projects/search` |
| 11 | Grants.gov | **VERIFIED** (POST only, corrected body — see §11) | `POST https://api.grants.gov/v1/api/search2` |
| 12 | EURAXESS | **PARTIAL** (page loads, no machine-readable API found) | `https://euraxess.ec.europa.eu/jobs/search` (HTML only) |
| 13 | DAAD scholarship DB | **PARTIAL** (page loads, no structured scholarship data found) | `https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/` (HTML only) |
| 14 | Erasmus+ | **PARTIAL** (page loads, no structured data found) | `https://erasmus-plus.ec.europa.eu/opportunities` (HTML only) |
| 15 | EU Funding & Tenders | **PARTIAL** (page loads, reachability only) | `https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-search` (HTML SPA shell) |

**Totals: 9 VERIFIED, 4 PARTIAL, 2 UNAVAILABLE.**

---

## 1. OpenAlex — UNAVAILABLE

- **URL hit:** `GET https://api.openalex.org/works?search=machine%20learning&per-page=3`
- **HTTP status:** 429 (retried twice, same result; also tried the funders endpoint below)
- **Response:** `{"error":"Rate limit exceeded","message":"Insufficient budget. This request has no API key, so it counts against the free daily budget shared by everyone on your network's IP address, and that budget is used up ($0 remaining; resets at midnight UTC). ...","reason":"daily_budget","retryAfter":30144,...}` (826 bytes)
- **Usable data:** None in this run — no works returned.
- **Auth/key:** No key is required in principle (public API); the failure is the shared-IP free daily budget being exhausted, not a login wall. A free API key would give the caller its own budget, but that was out of scope for this keyless check.
- **Rate limit:** Shared-IP daily budget $0 remaining; `retryAfter` 30144 s (~8 h 22 m); resets midnight UTC.
- **Funder check (extra question):** NOT verified. `GET https://api.openalex.org/funders?search=National%20Science%20Foundation&per-page=3` returned the identical 429, so neither a `funder` field on works nor the funders list endpoint could be confirmed from this VM today.
- **Developer note:** Do not wire OpenAlex in as keyless from a shared/hosted IP — budget can already be spent before your users arrive; plan for a free API key or a fallback (Crossref + Europe PMC cover much of the same paper data).

## 2. Crossref — VERIFIED

- **URL hit:** `GET https://api.crossref.org/works?query=deep%20learning&rows=3`
- **HTTP status:** 200 (4,142 bytes)
- **Usable data:** Yes, JSON. `message.total-results`: 3,251,533.
- **Sample record key fields:** `DOI: 10.4135/9781506368603.n2`, `title: ["What’s Deep About Deep Learning?"]`, `type: "book-chapter"`, `publisher: "Corwin"`, `issued/published: 2018`, `container-title: ["Deep Learning"]`, `URL: https://doi.org/10.4135/9781506368603.n2`, `score: 17.07`, `is-referenced-by-count: 0`.
- **Auth/key:** None required.
- **Rate limit:** None observed; Crossref asks for a polite `mailto` in the User-Agent for the polite pool — add one in production.
- **Developer note:** Drop-in paper search; use `select=DOI,title,author,published,container-title,URL` to slim the payload.

## 3. Semantic Scholar — UNAVAILABLE

- **URL hit:** `GET https://api.semanticscholar.org/graph/v1/paper/search?query=transformer%20models&fields=title,authors,year,abstract,externalIds&limit=3`
- **HTTP status:** 429 (retried after ~5 s, same result)
- **Response:** `{"message": "Too Many Requests. Please wait and try again or apply for a key for higher rate limits. https://www.semanticscholar.org/product/api#api-key-form", "code": "429"}` (174 bytes)
- **Usable data:** None in this run.
- **Auth/key:** No key required in principle; the unauthenticated tier is 100 req / 5 min and this shared IP is over it. A free key raises the limit.
- **Rate limit:** 429 with no `Retry-After` value in the body; wait and retry, or use a key.
- **Developer note:** Treat as flaky from shared IPs — retry with backoff, and prefer Crossref/Europe PMC as the keyless fallback for paper search.

## 4. ORCID — VERIFIED

- **URL hit:** `GET https://pub.orcid.org/v3.0/search/?q=given-names:Albert` with header `Accept: application/json`
- **HTTP status:** 200 (117,029 bytes)
- **Usable data:** Yes, JSON. `num-found`: 8,700.
- **Sample record key fields:** `orcid-identifier: {uri: "https://orcid.org/0000-0001-8227-6294", path: "0000-0001-8227-6294", host: "orcid.org"}` (first of many).
- **Auth/key:** None required for the public search API.
- **Rate limit:** None observed.
- **Surprising shape:** The search response returns **only the ORCID iD per hit — no names, affiliations or other person fields**. A second call per profile (`GET https://pub.orcid.org/v3.0/{orcid}/record`, same `Accept` header) is needed to get a name/affiliation.
- **Developer note:** Use search only to resolve iDs, then fetch `/record` (or `/person`) per researcher; budget one extra request per profile.

## 5. Europe PMC — VERIFIED

- **URL hit:** `GET https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=cancer%20immunotherapy&format=json&pageSize=3`
- **HTTP status:** 200 (2,515 bytes)
- **Usable data:** Yes, JSON. `hitCount`: 408,451; response includes `nextCursorMark` / `nextPageUrl` for paging.
- **Sample record key fields:** `title: "Engineered nanobiotechnology for cancer immunotherapy."`, `pmid: "42971806"`, `doi: "10.1016/j.scib.2026.10.062"`, `journalTitle: "Sci Bull (Beijing)"`, `pubYear: "2026"`, `authorString: "Mao C, Liu Y, Wang J."`, `pubType: "review; journal article"`, `isOpenAccess: "N"`, `citedByCount: 0`.
- **Auth/key:** None required.
- **Rate limit:** None observed.
- **Developer note:** Best keyless biomedical paper source here; use `resultType=core` for abstracts and `cursorMark` paging instead of `page` for large result sets.

## 6. ROR — VERIFIED

- **URL hit:** `GET https://api.ror.org/organizations?query=Oxford`
- **HTTP status:** 200 (23,975 bytes; ~5 s response time — slowest of the verified APIs)
- **Usable data:** Yes, JSON. `number_of_results`: 80.
- **Sample record key fields:** `id: "https://ror.org/056x7d368"`, `names: [{value: "Stockholm Environment Institute", types: ["ror_display","label"]}, {value: "SEI Oxford", types: ["alias"]}]`, `types: ["nonprofit"]`, `status: "active"`, `established: 1989`, `locations: [{geonames_id: 2640729, geonames_details: {country_name: "United Kingdom", name: "Oxford", lat: 51.75222, lng: -1.25596}}]`, `external_ids: [{type: "grid", preferred: "grid.425957.8"}, {type: "wikidata", all: ["Q50378590"]}]`, `links: [{type: "website", value: "https://www.sei.org/centres/oxford/"}]`.
- **Auth/key:** None required.
- **Rate limit:** None observed (note the slow ~5 s response; cache results).
- **Developer note:** Use to normalise/verify institution names and link them to Wikidata/GRID ids; expect multi-second latency, so cache aggressively.

## 7. Wikidata — VERIFIED

- **URL hit:** `GET https://www.wikidata.org/w/api.php?action=wbsearchentities&search=University%20of%20Oxford&language=en&format=json`
- **HTTP status:** 200 (3,954 bytes)
- **Usable data:** Yes, JSON.
- **Sample record key fields:** `id: "Q34433"`, `label: "University of Oxford"`, `description: "collegiate research university in Oxford, England"`, `concepturi: "http://www.wikidata.org/entity/Q34433"`, `url: "//www.wikidata.org/wiki/Q34433"`, `match: {type: "label", language: "en", text: "University of Oxford"}`.
- **Auth/key:** None required.
- **Rate limit:** None observed; Wikimedia asks for a descriptive User-Agent — the one used here is fine.
- **Developer note:** Entity search only returns label/description; fetch full claims via `wbgetentities&ids=Q34433&props=claims` for founded/location/website data.

## 8. OpenAIRE — VERIFIED

- **URL hit (first try):** `GET https://api.openaire.eu/search/researchProducts?title=machine%20learning` → 200, but **XML** (`application/xml`, 250,507 bytes), `total`: 564,567.
- **URL hit (working JSON):** `GET https://api.openaire.eu/search/researchProducts?title=machine%20learning&format=json` → 200, JSON (157,753 bytes), same `total`: 564,567.
- **Usable data:** Yes — use the `&format=json` variant. Without it you get XML in the OpenAIRE `oaf` schema.
- **Sample record key fields:** `title: "Machine Learned Learning Machines"`, `pid (doi): "10.48550/arxiv.1705.10201"`, `pid (arXiv): "arXiv.1705.10201"`, `objIdentifier: "doi_dedup___::9a41da451e49c9ebdd35bea7ad91e93a"`, `collectedfrom: ["Datacite", "DBLP", "arXiv.org e-Print Archive"]`, `dateOfCollection: "2026-10-23T08:59:09"`.
- **Auth/key:** None required.
- **Rate limit:** None observed.
- **Surprising shape:** Default response is XML, not JSON — the JSON form nests every value as `{"$": "..."}` (e.g. `header.total.$`), so the parser must unwrap `$` keys.
- **Developer note:** Always append `&format=json` and unwrap `$` values; also useful for the `search/projects` and `search/funders` endpoints, which share the same API shape.

## 9. NSF Awards API — VERIFIED

- **URL hit:** `GET https://api.nsf.gov/services/v1/awards.json?keyword=artificial%20intelligence&printFields=id,title,awardeeName,awardeeCity,date,awardeeStateCode,fundsObligatedAmt`
- **HTTP status:** 200 (114,353 bytes)
- **Usable data:** Yes, JSON. 25 awards returned on the page (default page size) even though only 7 fields were requested — the response includes many extra fields (`abstractText`, `awardeeAddress`, `cfdaNumber`, etc.).
- **Sample record key fields:** `id: "2535322"`, `title: "EPSCoR Graduate Fellowship Program (EGFP): AI-Driven Multifunctional Polymer Research"`, `awardeeName: "Louisiana State University"`, `awardeeCity: "BATON ROUGE"`, `awardeeStateCode: "LA"`, `date: "09/01/2026"`, `fundsObligatedAmt: "1749000"` (string, not number).
- **Auth/key:** None required.
- **Rate limit:** None observed.
- **Developer note:** `fundsObligatedAmt` is a string — parse to int; add `&rpp=25&offset=0` explicitly for paging and expect unrequested fields to come back anyway.

## 10. NIH RePORTER — VERIFIED

- **URL hit:** `POST https://api.reporter.nih.gov/v2/projects/search` with JSON body `{"criteria":{"fiscalYears":[2024],"awardTypes":["Grant"]},"offset":0,"limit":3}`
- **HTTP status:** 200 (33,013 bytes)
- **Usable data:** Yes, JSON. `meta.total`: 2,984,340; `meta.search_id` returned with a shareable URL (`https://reporter.nih.gov/search/<search_id>/projects`).
- **Sample record key fields:** `appl_id: 9795459`, `project_num: "261201500036I-0-26100009-2"`, `fiscal_year: 2018`, `award_amount: 930464`, `organization.org_name: "UNIVERSITY OF ALABAMA AT BIRMINGHAM"`, `organization.org_city: "BIRMINGHAM"`, `organization.org_state: "AL"`, `contact_pi_name: " GRUBBS, CLINTON "`, `agency_ic_admin: {code: "CA", abbreviation: "NCI", name: "National Cancer Institute"}`, `agency_ic_fundings: [{fy: 2018, total_cost: 930464.0}]`.
- **Auth/key:** None required.
- **Rate limit:** None observed.
- **Surprising shape:** Despite `criteria.fiscalYears: [2024]`, the 3 returned records have `fiscal_year` 2018, 2025 and 2020 — the fiscal-year filter did **not** appear to be honoured on this call (results look relevance/unsorted, `sort_field: null`). Verify filtering behaviour before relying on it; filter client-side by `fiscal_year` as a safety net.
- **Developer note:** Richest funding record here (amount, PI, institute, org); do not trust server-side fiscal-year filtering — re-filter locally and use `offset`/`limit` paging.

## 11. Grants.gov — VERIFIED (POST only, corrected body)

- **URL hit (as specified):** `POST https://api.grants.gov/v1/api/search2` with body `{"keyword":"research","oppStatuses":["posted"],"rows":3}` → **200 but `hitCount: 0`, `oppHits: []`** — the endpoint accepted the call and returned `{"errorcode":0,"msg":"Webservice Succeeds"}` with zero hits.
- **URL hit (working):** `POST https://api.grants.gov/v1/api/search2` with body `{"keyword":"research","rows":3}` → 200 (14,796 bytes), **`hitCount: 1010`**.
- **Alternative tried:** `GET https://api.grants.gov/v1/api/search2?rows=3` → **403 `{"message":"Missing Authentication Token"}`** — GET is not supported.
- **Usable data:** Yes, JSON (via the corrected POST body).
- **Sample record key fields:** `id: "332894"`, `number: "W911NF21S0009"`, `title: "LPS Qubit Collaboratory (LQC)"`, `agency: "Dept of the Army -- Materiel Command"`, `agencyCode: "DOD-AMC"`, `openDate: "04/16/2021"`, `closeDate: "04/30/2027"`, `oppStatus: "posted"`, `docType: "synopsis"`, `cfdaList: ["12.431"]`. Response also returns a JWT `token` (ignore it — no key needed) and echoes `searchParams.oppStatuses: "forecasted|posted"` by default.
- **Auth/key:** None required for POST.
- **Rate limit:** None observed.
- **Surprising shape:** `oppStatuses` as a JSON array silently yields **zero results** instead of an error; the API expects a pipe-delimited string (`"posted"` / `"forecasted|posted"`) or omission (default is `forecasted|posted`).
- **Developer note:** POST only, never GET; send `oppStatuses` as a pipe string or omit it entirely — do not send it as an array.

## 12. EURAXESS — PARTIAL

- **URL hit:** `GET https://euraxess.ec.europa.eu/jobs/search`
- **HTTP status:** 200 (177,937 bytes, `text/html; charset=UTF-8`)
- **Usable data:** No machine-readable data found. The page is a Drupal HTML jobs-search page; grepping the full HTML found no `/api/` endpoints, no RSS/feed links and no JSON payload. A guessed `GET https://euraxess.ec.europa.eu/jobs/rss` returned **404** (HTML error page).
- **Auth/key:** None required to load the page.
- **Rate limit:** None observed.
- **Developer note:** Treat as a link-out destination only — no API to wire in. If listings are needed, check whether the site exposes a Drupal JSON:API / Views feed, or fall back to scraping (check robots/terms first).

## 13. DAAD scholarship database — PARTIAL

- **URL hit:** `GET https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/`
- **HTTP status:** 200 (23,476 bytes, `text/html`)
- **Usable data:** No structured scholarship data found. The page is HTML; the scholarship search itself is an interactive form with no RSS/feed and no scholarship JSON in the page source. The page does link a PDF (`.../21148-scholarship-database.pdf`) and a `?type=print` view.
- **Auth/key:** None required to load the page.
- **Rate limit:** None observed.
- **Note:** The page source references `api.daad.de/api/page/en/?API_FOR_LEGACY`, and `GET` on that URL returns 200 JSON (46,091 bytes) — but that is the DAAD **CMS page-content API** (`docId`, `meta.title`, page body), not a scholarship-listing API, so it does not give scholarship records.
- **Developer note:** Link-out only for now; the scholarship database has no public structured feed found in this check — do not promise live DAAD listings.

## 14. Erasmus+ — PARTIAL

- **URL hit:** `GET https://erasmus-plus.ec.europa.eu/opportunities`
- **HTTP status:** 200 (196,145 bytes, `text/html; charset=utf-8`)
- **Usable data:** No structured data found. No JSON-LD, no `/api/` or RSS/feed links in the page HTML; the page is a Drupal content page listing opportunity categories.
- **Auth/key:** None required to load the page.
- **Rate limit:** None observed.
- **Developer note:** Link-out only; no API to wire in. Erasmus+ calls themselves live on the EU Funding & Tenders portal (§15), so route users there for live calls.

## 15. EU Funding & Tenders portal — PARTIAL

- **URL hit:** `GET https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-search`
- **HTTP status:** 200 (59,961 bytes, `text/html; charset=UTF-8`)
- **Usable data:** Reachability only, as requested — no login was attempted. The response is an Angular SPA shell (`<title>EU Funding & Tenders Portal</title>`); topic/call data is loaded client-side by JavaScript, so no call records were visible in this check and no API base was found in the returned HTML.
- **Auth/key:** None required to load the page (login is only needed for applying, not browsing).
- **Rate limit:** None observed.
- **Developer note:** Reachable without login, but there is no documented public JSON feed on this page — live call data would need the portal's internal search API (undocumented here) or a link-out; do not assume a stable API exists.

---

## Surprising response shapes (for the developer)

1. **OpenAlex + Semantic Scholar both 429 from this VM** — not because keys are required, but because the shared outgoing IP's free budget/quota is already spent. Any keyless deployment on shared hosting will hit the same wall; plan keys or fallbacks.
2. **Grants.gov `oppStatuses: ["posted"]` silently returns 0 hits** — it wants a pipe-delimited string or omission, not an array; GET returns 403.
3. **NIH RePORTER ignored the `fiscalYears: [2024]` filter** in this run (returned FY 2018/2025/2020) — re-filter client-side.
4. **ORCID search returns iDs only** — no names; a second `/record` call per researcher is required.
5. **OpenAIRE defaults to XML** — append `&format=json`, and unwrap the `{"$": value}` nesting in the JSON form.
6. **NSF returns 25 awards and many unrequested fields** despite `printFields` listing 7 — `fundsObligatedAmt` is a string.
