# An Autonomous Multi-Agent Research Intelligence Framework for Funding Discovery, Research Collaboration, Grant Development, and Proposal Management

An autonomous platform that helps a researcher discover funding, scholarships,
fellowships, postdocs and jobs; build a researcher profile (including CV
parsing); search real publications; match opportunities to the profile; check
eligibility; draft proposals and budgets; assess novelty; and draft outreach
emails — with a Master Orchestrator that runs all specialist agents in one
combined report.

**Free and open-source only. No paid APIs, no API keys, no sign-in required
for any data source.** Everything works on an ordinary laptop with limited
RAM and no GPU. All text in the project is 100% English.

## The student journey (start here)

The platform is one connected pipeline, not separate pages:

1. **Register**, then complete the **detailed multi-step profile form**
   (academic background, degree, CGPA, field, research interests,
   publications, skills, target degree/position, target countries, funding
   type needed, language test, passport and document readiness). A
   completeness bar shows progress; search stays blocked until the profile
   is at least 80% complete.
2. **Confirm what the system understood.** The system shows a plain summary
   (for example "Looking for an MS in Germany, Canada with fully-funded
   support") plus the search keywords it generated from your profile. Edit
   or confirm it — no search runs before confirmation.
3. **Personalized results in My Matches**, grouped as **Best Match**,
   **Partial Match**, and **Not for Your Profile**. The last group is
   labelled honestly and stays hidden until you click "Explore beyond my
   profile". Every result shows a match score with reasons, an eligibility
   result, the deadline (or an honest "no deadline published" note), and
   the official source link. Keywords come only from your confirmed
   profile, so two different students get different searches and rankings.
   Opportunities you mark "Not interested" are excluded from future runs.
4. **Start Application** (not "Apply") opens a saved **workspace** for that
   opportunity: requirements, a document/steps checklist pre-filled from
   your document readiness, deadline, supervisor suggestions, proposal
   draft, budget planner, and a professor email draft (draft only, never
   sent automatically).
5. **Daily check-in:** the workspace asks "What did you complete today?"
   (Done / Not Done / Stuck, with a note), shows one clear next step, and
   keeps a dated progress record until you submit. In-app reminders cover
   incomplete documents, missing proposal/email draft, stale check-ins,
   and deadlines — with severity rising as a deadline approaches.
6. **Apply on the official portal.** Final submission always happens
   personally on the university/funder portal, because it needs your own
   login, documents, and declaration. This platform never submits for you.
   Afterwards, mark the application **Submitted** here (with the portal
   confirmation reference) and track it through under review, waitlisted,
   accepted, or rejected.

### Honest limits

- **Google Scholar has no official public API.** Publication and citation
  data come from OpenAlex, Crossref, Semantic Scholar, Europe PMC, and
  ORCID. A Google Scholar profile link can be stored for reference only.
- **Scholarship portals such as DAAD, EURAXESS, Erasmus+, and the EU
  Funding & Tenders Portal publish no free machine-readable feed.** They
  appear as clearly labelled link-outs to the official site, never as
  invented listings. Live structured funding data comes from NSF, NIH
  RePORTER, and Grants.gov, which are research-award/funding databases:
  some records are past awards and many publish no deadline, so always
  confirm that an opportunity is open on its official page before
  preparing an application.
- OpenAlex and Semantic Scholar may return HTTP 429 on shared IPs; their
  status is shown honestly in the UI and other sources still work.
- Eligibility and novelty results are screening aids, not guarantees.
- No email is sent by the system. Outreach is draft-only.


## Architecture

```
research-grant-platform/
├── api-verification.md          # live verification of every source (2026-11-28)
├── README.md                    # this file
├── backend/                     # Python FastAPI + SQLAlchemy (this README's focus)
│   ├── app/
│   │   ├── main.py              # FastAPI app, lifespan (create tables, seed admin, scheduler)
│   │   ├── config.py            # settings; DATABASE_URL switch (SQLite default)
│   │   ├── database.py          # SQLAlchemy engine/session
│   │   ├── models.py            # User, ResearcherProfile, Opportunity, Publication,
│   │   │                        # Institution, Application, Communication, Proposal,
│   │   │                        # Deadline, AgentRunLog
│   │   ├── schemas.py           # Pydantic request/response models
│   │   ├── security.py          # JWT auth (passlib bcrypt, python-jose, 7-day tokens)
│   │   ├── seed.py              # seeds the admin user on first start
│   │   ├── sources.py           # source registry: verified / partial / unavailable
│   │   ├── clients.py           # httpx clients for every verified source
│   │   ├── dedupe.py            # duplicate detection (opportunities + publications)
│   │   ├── matching.py          # embeddings (optional) + TF-IDF fallback + keyword overlap
│   │   ├── eligibility.py       # rule-based eligibility checks
│   │   ├── cvparse.py           # CV parsing (PDF / DOCX / TXT)
│   │   ├── proposal.py          # template/extractive proposal, budget, novelty
│   │   ├── journey.py           # profile completeness, understanding, grouping, check-ins, reminders
│   │   ├── migrations.py        # adds new columns to an existing database on startup
│   │   ├── scheduler.py         # APScheduler in-process deadline reminders
│   │   ├── serializers.py       # model -> dict helpers
│   │   ├── agents/              # Master Orchestrator + 7 specialists
│   │   └── routers/             # one router module per feature area
│   ├── tests/                   # pytest suite (mocked transports, no live calls)
│   ├── requirements.txt         # light install (no model downloads)
│   ├── requirements-optional.txt# sentence-transformers + torch (optional)
│   ├── requirements-dev.txt     # pytest
│   └── .env.example             # all settings optional, with safe defaults
└── frontend/                    # Vite + React dashboard (port 5173)
```

### Next.js vs Vite — why Vite

The spec allows lighter alternatives to Next.js. **Vite was chosen** because
Next.js server-side rendering adds nothing for this dashboard (all data comes
from the FastAPI backend) and is heavier to run on an ordinary laptop. Vite
gives a fast dev server, a small production build, and the same React UI with
less memory and CPU use.

## Agents

Every agent is a class in `backend/app/agents/` with the same contract:

- **Input:** a plain `dict` (documented in each module's docstring).
- **Output:** `{"agent": name, "status": "ok" | "degraded" | "failed",
  "data": {...}, "duration_ms": int, "run_id": str}`.
- **Error handling:** each agent runs through `run_safe()`. A failing source
  or agent degrades only its own section — it never crashes the whole run.
- **Run log:** every agent run writes a row to `agent_run_logs`
  (`agent_name`, `run_id`, `status`, `duration_ms`, `detail`).

| Agent | Input | Output |
|---|---|---|
| Master Orchestrator | `{goal, profile, keywords, topic, type, limit, requirements, supervisor, ...}` | One combined report: `sections` per agent, `summary`, `sources` |
| Discovery | `{keywords, type, country, limit}` | Opportunities from NSF, NIH, Grants.gov + link-out records for partial sources |
| Profile | `{cv_text}` / `{filename, content}` / `{profile}` | Structured profile (education, skills, experience, interests) |
| Publication | `{query, limit}` | Publications + per-source statuses + analytics (from real records only) |
| Matching | `{profile, opportunities, method}` | Ranked matches with score, semantic/keyword scores, reasons |
| Eligibility | `{profile, requirements}` | Per-criterion pass/fail/unknown + score + disclaimer |
| ProposalBudget | `{topic, profile, literature, total_budget, duration_months}` | Proposal sections + budget breakdown |
| CommunicationMonitoring | `{supervisor, profile, purpose, applications, deadlines}` | Outreach email draft + upcoming deadlines + follow-up suggestions |

## Data sources — verified live on 2026-11-28

Full evidence (URLs hit, status codes, sample records, quirks) is in
`api-verification.md`. Summary:

| Source | Status | Used for | Notes |
|---|---|---|---|
| Crossref | **Verified** | Publications | No key. Polite `mailto` in User-Agent. |
| Europe PMC | **Verified** | Publications | Best keyless biomedical source; `resultType=core` for abstracts. |
| OpenAIRE | **Verified** | Publications | Append `&format=json` (default is XML); unwrap `{"$": value}` nesting. |
| ORCID | **Verified** | Supervisors | Search returns iDs only; a second `/record` call fetches name/affiliation. |
| ROR | **Verified** | Institutions | Slow (~5 s); results are cached by callers. |
| Wikidata | **Verified** | Institutions | Entity search returns label/description only. |
| NSF Awards | **Verified** | Funding | `fundsObligatedAmt` is a string; extra fields are returned. |
| NIH RePORTER | **Verified** | Funding | POST only. Server-side fiscal-year filter was not honoured — re-filter client-side. |
| Grants.gov | **Verified** | Funding | POST only (GET returns 403). `oppStatuses` must be a pipe string (`"posted"`) or omitted — an array silently returns zero hits. |
| EURAXESS | **Partial** | Link-out only | Page loads; no machine-readable feed found. |
| DAAD Scholarship Database | **Partial** | Link-out only | Interactive form; no structured scholarship data. |
| Erasmus+ | **Partial** | Link-out only | No structured data; calls live on the EU portal. |
| EU Funding & Tenders | **Partial** | Link-out only | Angular SPA shell; no public JSON feed found. |
| OpenAlex | **Unavailable** | Attempted, graceful 429 | Shared-IP free daily budget exhausted (verified 2026-11-28). Needs a free API key for its own budget. |
| Semantic Scholar | **Unavailable** | Attempted, graceful 429 | Unauthenticated tier (100 req / 5 min) exceeded on shared IP. |

**Honesty rules (enforced in code):**
- `GET /api/sources` reports live status; a source is only called "verified"
  when a live probe returns HTTP 200. Any error is reported as unavailable
  with the reason.
- **Partial sources never get invented listings.** They are stored only as
  link-out records: title, source name, official URL, and the note
  *"No live feed — visit the source site"*.
- If a source errors or returns nothing, endpoints return an empty result
  with that source's status — never fabricated entries.
- Every opportunity carries `source_url` and `verified_at` (date).
- Eligibility responses always include the disclaimer that the score does
  not guarantee funding. Novelty responses always state they do not
  guarantee originality.

## Matching — embeddings are optional

1. If `sentence-transformers` is installed, `all-MiniLM-L6-v2` embeddings
   (L2-normalized, cosine = dot product — the proven pattern from the RAG
   lab) are used.
2. Otherwise the app falls back to **TF-IDF cosine similarity**
   (scikit-learn), which is always available.
3. Final score = `0.6 * semantic + 0.4 * keyword overlap`, with reasons
   (shared keywords, similarity values) on every match.

The app starts and all matching works with **no model installed**.
Install the optional model only if you want it:
`pip install -r requirements-optional.txt` (downloads torch — large).

## Proposal generation — Ollama is optional

Default generation is deterministic template/extractive: structured sections
built from the topic, the profile, and sentences extracted from retrieved
literature. If `OLLAMA_HOST` is set (e.g. `http://localhost:11434`) and a
local model such as `llama3.2:1b` is available, the abstract is refined by
the local model; any Ollama failure falls back to the template.

## Email — draft-only, no email without approval

**No email is ever sent unless SMTP is configured AND the user explicitly
approves.** There is no endpoint in this build that sends email at all:
`POST /api/outreach/draft` returns a draft, and communications are stored
as drafts. Deadline reminders are logged by the scheduler, not emailed,
unless SMTP is configured in the future — and even then only with explicit
user approval. See `.env.example` (`SMTP_*`).

## Database — SQLite by default, PostgreSQL supported

Default: a local SQLite file (`backend/app/research_grant.db`), zero setup.
For production, set `DATABASE_URL` to a PostgreSQL URL, e.g.

```
DATABASE_URL=postgresql+psycopg2://user:password@host:5432/research_grant
```

and install `psycopg2`. pgvector can be enabled on the same database for
vector search; the app does not require it — matching falls back to TF-IDF.
No code changes are needed; only the `DATABASE_URL` value changes.

## Scheduler

APScheduler runs in-process (no Redis required). Every hour it checks for
deadlines due within 7 days, logs a reminder, and marks `reminder_sent`.
Redis is an optional upgrade if the app is ever run on multiple workers —
see the note in `backend/app/scheduler.py`.

## Setup — Windows PowerShell (one command at a time)

Run each command separately and wait for it to finish. Use quoted full
paths. Never use `&&` chaining and never use `.ps1` forms
(`Activate.ps1` is blocked by the execution policy) — use `activate.bat`
and `npm.cmd`.

**Updating an existing copy (recommended):** first back up your database
file `D:\research-grant-platform\backend\app\research_grant.db` (copy it
somewhere safe). Then extract the new zip into a temporary folder, open that
extracted `research-grant-platform` folder, select everything inside it
(Ctrl+A), copy (Ctrl+C), paste into your existing
`D:\research-grant-platform`, and choose "Replace the files in the
destination". Do NOT drag the extracted folder itself into
`D:\research-grant-platform`, or you will get a nested
`research-grant-platform\research-grant-platform` folder. Pasting the
contents over the existing folder keeps your `.venv`, `node_modules`,
`.env`, database, and account untouched; on first start the backend adds
any new database columns automatically. Then restart both servers — no
reinstall is needed unless a command below fails.

**Fresh install:** extract the zip to `D:\research-grant-platform` and use
that folder in the commands below.

Backend (port 8000):

```
cd "D:\research-grant-platform\backend"
python -m venv .venv
".venv\Scripts\activate.bat"
pip install -r requirements.txt
copy ".env.example" ".env"
".venv\Scripts\python.exe" -m uvicorn app.main:app --port 8000
```

Optional extras (only if you want them):

```
pip install -r requirements-optional.txt
pip install -r requirements-dev.txt
".venv\Scripts\python.exe" -m pytest tests -q
```

Frontend (port 5173), in a second PowerShell window:

```
cd "D:\research-grant-platform\frontend"
npm.cmd install
npm.cmd run dev
```

Then open `http://localhost:5173` in the browser. The API docs are at
`http://localhost:8000/docs`.

### Linux / macOS

```
cd research-grant-platform/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --port 8000
```

## Admin login

Seeded on first start (password overridable with the `ADMIN_PASSWORD`
environment variable):

- Email: `admin@researchhub.local`
- Password: `admin123` (change it in production via `ADMIN_PASSWORD`)

## API reference

All endpoints except `/`, `/api/health` and `/api/sources` require a JWT
(`Authorization: Bearer <token>` from `POST /api/auth/login`).

| Method & path | Description |
|---|---|
| `POST /api/auth/register` | Register a user |
| `POST /api/auth/login` | Login, returns JWT (7 days) |
| `GET /api/auth/me` | Current user |
| `GET /api/health` | Service health |
| `GET /api/sources` | Source availability (`?live=true` probes live) |
| `POST /api/discover/funding` | Discover funding (`keywords`, `type`: funding\|scholarship\|fellowship\|postdoc\|job, `country`, `limit`) |
| `GET /api/opportunities` | Stored opportunities (filters `q`, `type`, `country`, `source`; pagination `skip`, `limit`) |
| `GET /api/opportunities/{id}` | One opportunity |
| `POST /api/profile` | Create/update detailed profile; returns completeness + understanding summary |
| `GET /api/profile` | Current profile with completeness + understanding |
| `POST /api/profile/confirm` | Confirm the "what I understood" summary (400 until profile is complete) |
| `GET /api/journey/status` | Journey state: completeness, confirmed, next action, reminder count |
| `POST /api/journey/search` | Personalized grouped search (Best/Partial/Not for Your Profile); 400 until profile complete + confirmed |
| `POST /api/journey/feedback` | Save or reject an opportunity (rejected items are excluded later) |
| `POST /api/journey/applications` | Start Application: create/open the workspace for an opportunity |
| `GET /api/journey/applications/{id}` | Workspace: checklist, check-ins, reminders, next step, proposal, email draft |
| `PUT /api/journey/applications/{id}/checklist` | Update checklist item statuses |
| `POST/GET /api/journey/applications/{id}/checkin` | Daily check-in (done/not_done/stuck) and progress log |
| `GET /api/journey/reminders` | Generated in-app reminders across active applications |
| `POST /api/journey/applications/{id}/proposal` | Generate and store a proposal draft for the workspace |
| `POST /api/journey/applications/{id}/budget` | Generate and store a budget for the workspace |
| `POST /api/journey/applications/{id}/email-draft` | Professor email draft for the workspace (draft only) |
| `POST /api/journey/applications/{id}/supervisors` | Live supervisor suggestions (ORCID + Crossref) |
| `PUT /api/journey/applications/{id}/status` | Validated status transitions incl. submitted + confirmation reference, waitlisted |
| `POST /api/profile/cv` | Upload CV (PDF/DOCX/TXT) and parse it into the profile |
| `GET /api/publications/search?q=&limit=` | Paper search (Crossref, Europe PMC, OpenAIRE + graceful OpenAlex/Semantic Scholar) |
| `GET /api/publications/analytics?q=&limit=` | Citation counts, trends by year, top venues (real records only) |
| `GET /api/institutions?q=` | Institutions (ROR + Wikidata) |
| `GET /api/supervisors?q=` | Supervisors (ORCID + Crossref author search) |
| `POST /api/match` | Ranked profile-vs-opportunity matches with reasons |
| `POST /api/eligibility` | Per-criterion pass/fail + score + disclaimer |
| `POST /api/proposal/generate` | Structured proposal draft |
| `POST /api/proposal/budget` | Budget breakdown (personnel, equipment, travel, overhead) |
| `POST /api/novelty/assess` | Similar-paper search + gap notes + disclaimer |
| `POST /api/outreach/draft` | Personalized professor email draft (draft-only, never sent) |
| `GET/POST/GET/{id}/PUT/{id}/DELETE/{id} /api/applications` | Applications (statuses: draft, ready, submitted, under review, waitlisted, accepted, rejected) |
| `GET/POST/GET/{id}/PUT/{id}/DELETE/{id} /api/communications` | Communication drafts, follow-ups, history |
| `GET/POST/GET/{id}/PUT/{id}/DELETE/{id} /api/deadlines` | Deadlines (APScheduler reminders logged) |
| `POST /api/orchestrate` | Master Orchestrator: `{goal, profile_id}` → combined report with per-agent sections and sources |

## Tests

```
".venv\Scripts\python.exe" -m pytest tests -q
```

The suite uses mocked `httpx` transports — it never hits live APIs — and
never downloads the embedding model (the TF-IDF path is tested, and the
embedding path is tested with a simulated missing model). Current result:
**70 passed** (see `TEST-REPORT.md` for the full live verification run).

## Configuration

See `backend/.env.example`. Every setting is optional:

| Variable | Default | Purpose |
|---|---|---|
| `SECRET_KEY` | `change-me-in-production` | JWT signing key |
| `DATABASE_URL` | SQLite file | PostgreSQL URL for production |
| `ADMIN_PASSWORD` | `admin123` | Seeded admin password |
| `OLLAMA_HOST` | (unset) | Local Ollama server, e.g. `http://localhost:11434` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | (unset) | SMTP — only used with explicit user approval |
#   u n i p r o j e c t  
 