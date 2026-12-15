# Test Report — Complete Student Journey Upgrade

Date of verification run: 2026-12-12

## What was upgraded

The existing project was upgraded in place into the agreed pipeline:
detailed multi-step profile form with completeness gate -> "what I
understood" summary confirmation -> personalized grouped search
(Best Match / Partial Match / Not for Your Profile, last group hidden
until requested) -> Start Application workspace (checklist, proposal,
budget, professor email draft, supervisor suggestions) -> daily check-in
with dated progress record -> in-app reminders -> apply personally on the
official portal -> mark Submitted with confirmation reference -> tracking
through under review / waitlisted / accepted / rejected.

## Automated tests

Command (from `backend/`):

```
.venv/bin/python -m pytest -q
```

Result: **70 passed** (55 pre-existing + 15 new journey tests in
`backend/tests/test_journey.py`). Tests use mocked transports and never
hit live APIs. New coverage includes: profile completeness gate (search
blocked at 400 when incomplete and when unconfirmed), confirm flow and
reset on key-field change, understanding summary and keyword generation,
personalization (an AI profile and a marine-biology profile rank the same
opportunity pool oppositely), grouping with Not-for-Your-Profile hidden
until `include_beyond_profile=true`, rejected-feedback exclusion,
Start Application idempotency + checklist creation + ownership 404,
checklist validation, daily check-in record + next step, reminder
generation (urgent deadline + missing documents), workspace
proposal/budget/email-draft/supervisors (mocked), status transitions
valid/invalid + confirmation reference, official link-out portal
surfacing as Partial Match, and `ensure_columns` migration on an
old-schema SQLite database.

## Frontend build

Command (from `frontend/`):

```
npm run build
```

Result: **passed** — 51 modules transformed, production bundle produced
(`dist/assets/index-*.js` about 437 kB, gzip about 121 kB).

## Live end-to-end journey (real servers, fresh database)

Backend started with a fresh SQLite database
(`DATABASE_URL=sqlite:////tmp/rgp-live.db`, uvicorn on port 8000) and the
built frontend served with `npm run preview` on port 5173. The scripted
journey in `scripts/live_journey_check.py` was run against the live HTTP
APIs: **36 checks passed, 0 failed** (`ALL LIVE JOURNEY CHECKS PASSED`).

Verified live, in order:

1. Register + login a new student.
2. Incomplete profile saved at 14% completeness with the missing-field
   list; personalized search correctly blocked (HTTP 400).
3. Detailed profile completed to 100%; understanding summary generated:
   "Ayesha Khan holds a Bachelor's in Artificial Intelligence ... Looking
   for an MS in Germany, Canada with fully-funded support. Language test:
   IELTS (score 7.0). Passport status: Valid passport."
4. Search still blocked before confirmation (HTTP 400); profile confirmed.
5. Personalized search ran live in about 12 seconds with profile keywords
   `machine learning, medical imaging, computer vision, Artificial
   Intelligence, Python, PyTorch, data analysis, ...`. Group counts:
   Best Match 0, Partial Match 6, Not for Your Profile 23 (hidden until
   "explore beyond profile" was requested, then shown).
6. Start Application created a workspace with a 14-item checklist, a clear
   next step, and the official source link; repeating it returned the same
   workspace (idempotent).
7. Checklist item updated and saved (progress 21%).
8. Daily check-in ("done", with note) recorded and visible in the dated
   progress log; next step recomputed.
9. Reminders generated (documents, proposal, email draft).
10. Proposal draft generated (template generator, literature from live
    Crossref), budget generated for a 20,000 total over 24 months,
    professor email draft created with `sent: false`.
11. Supervisor search returned 5 live results (ORCID count 3, Crossref
    count 2) with honest source statuses.
12. Invalid status transition draft -> accepted rejected (HTTP 400);
    draft -> ready -> submitted (confirmation reference stored) ->
    under review all succeeded.
13. A second, contrasting student (Master's in Marine Biology, target PhD
    in Australia/Norway) produced completely different keywords
    (`marine ecology, coral reef conservation, oceanography, ...`) and a
    different ranking: Best Match 2, Partial Match 2, Not for Your
    Profile 41; top match "EPSCoR Research Fellows: NSF: Using Ancient DNA
    From Ocean Sediments to Forecast Ecosystem Shifts" (score 57).

Frontend serving checks: `/`, `/login`, `/register`, `/my-matches`,
`/profile`, and `/workspace/1` all returned HTTP 200 from the preview
server. No headless browser was available in the verification VM, so no
browser click-through or screenshot test was performed; UI behaviour is
covered by the production build plus the live API journey above.

## Live external sources in this run

Personalized search (both students):

| Source | Result |
|---|---|
| NSF Awards | ok, 28 records per search |
| NIH RePORTER | ok, 28 records per search |
| Grants.gov | ok, 0 records for these keywords |
| DAAD Scholarship Database | link-out only (no live feed), labelled as such |
| Erasmus+ | link-out only (no live feed), labelled as such |

Proposal literature search:

| Source | Result |
|---|---|
| Crossref | ok, 2 records |
| Europe PMC | error in this run ("request failed"), reported honestly |
| OpenAIRE | error, HTTP 405, reported honestly |
| OpenAlex | error, HTTP 429 (shared-IP free daily budget exhausted) |
| Semantic Scholar | error, HTTP 429 (unauthenticated tier exceeded on shared IP) |

Supervisor search: ORCID ok (3), Crossref ok (2).

Empty or blocked sources degrade honestly in the API and UI; no records
are fabricated and link-outs are always labelled.

## Honest caveats

- Live structured funding data comes from NSF, NIH RePORTER, and
  Grants.gov. These are research-award/funding databases: some records
  are past awards and many publish no deadline (the top AI partial match
  in this run had no published deadline). The UI states this and every
  result links to the official page, which must be checked before
  preparing an application. Scholarship portals (DAAD, EURAXESS,
  Erasmus+, EU Funding & Tenders) have no free machine-readable feed and
  are official link-outs only.
- Eligibility for most live records is "unknown" because the sources do
  not publish structured requirements; the system says so instead of
  guessing.
- OpenAlex and Semantic Scholar were rate-limited (HTTP 429) from the
  verification VM's shared IP; they may work from a home connection.
- Final submission is never performed by this platform; it happens
  personally on the official portal.
