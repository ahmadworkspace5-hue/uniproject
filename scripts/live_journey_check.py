"""Live end-to-end journey check against a running backend.

Start the backend with a FRESH database first, for example:
  DATABASE_URL=sqlite:////tmp/rgp-live.db python -m uvicorn app.main:app --port 8000
Then run:  python scripts/live_journey_check.py
It registers two contrasting test students and verifies the full pipeline.
"""
import json, sys, time
import httpx

B = "http://127.0.0.1:8000"
out = {}
def check(name, cond, extra=""):
    out[name] = bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (f" | {extra}" if extra else ""))
    if not cond:
        print(json.dumps(out, indent=1)); sys.exit(1)

c = httpx.Client(base_url=B, timeout=240, trust_env=False)
stamp = int(time.time())

def register(name, email):
    r = c.post("/api/auth/register", json={"name": name, "email": email, "password": "testpass123"})
    check(f"register {email}", r.status_code in (200, 201), str(r.status_code))
    r = c.post("/api/auth/login", json={"email": email, "password": "testpass123"})
    check(f"login {email}", r.status_code == 200)
    return {"Authorization": f"Bearer {r.json()['access_token']}"}

h1 = register("Ayesha Khan", f"ayesha{stamp}@example.com")

# 1. Incomplete profile -> search blocked
r = c.post("/api/profile", headers=h1, json={"full_name": "Ayesha Khan", "field_of_study": "Artificial Intelligence"})
comp = r.json().get("completeness", {})
check("incomplete profile saved with completeness", r.status_code == 200 and comp.get("percent", 100) < 80, f"{comp.get('percent')}% missing={comp.get('missing')}")
r = c.post("/api/journey/search", headers=h1, json={})
check("search blocked when profile incomplete", r.status_code == 400, r.text[:200])

# 2. Complete detailed profile
profile1 = {
 "full_name": "Ayesha Khan", "email": f"ayesha{stamp}@example.com",
 "degree_level": "Bachelor's", "field_of_study": "Artificial Intelligence",
 "cgpa": 3.6, "country": "Pakistan", "nationality": "Pakistani",
 "current_institution": "The Islamia University of Bahawalpur",
 "career_stage": "Final-year undergraduate", "graduation_year": 2026,
 "interests": ["machine learning", "medical imaging", "computer vision"],
 "skills": ["Python", "PyTorch", "data analysis"],
 "publication_titles": ["Attendance System Using QR Code and Face Scan"],
 "target_degree": "MS", "target_countries": ["Germany", "Canada"],
 "funding_type": "fully-funded", "language_test": "IELTS", "language_score": "7.0",
 "passport_status": "Valid passport",
 "document_status": {"transcript": "ready", "degree_certificate": "in_progress",
   "cv": "ready", "recommendation_letters": "not_started", "statement_of_purpose": "in_progress"},
 "languages": ["English", "Urdu"], "summary": "AI student working on medical imaging with deep learning.",
}
r = c.post("/api/profile", headers=h1, json=profile1)
body = r.json(); comp = body.get("completeness", {}); und = body.get("understanding", {})
check("detailed profile complete", comp.get("ready") is True, f"{comp.get('percent')}%")
check("understanding summary present", bool(und.get("summary")), und.get("summary", "")[:160])
out["understanding_1"] = und.get("summary"); out["keywords_1_preview"] = und.get("keywords")

r = c.post("/api/journey/search", headers=h1, json={})
check("search blocked before confirmation", r.status_code == 400, r.text[:160])
r = c.post("/api/profile/confirm", headers=h1, json={"confirmed": True})
check("profile confirmed", r.status_code == 200 and r.json().get("profile_confirmed") is True)

# 3. Personalized grouped search (live sources)
t0 = time.time()
r = c.post("/api/journey/search", headers=h1, json={"include_beyond_profile": False, "limit": 30})
check("personalized search ok", r.status_code == 200, r.text[:200])
s1 = r.json(); out["search1_seconds"] = round(time.time() - t0, 1)
out["keywords_1"] = s1.get("keywords"); out["counts_1"] = s1.get("counts"); out["sources_1"] = s1.get("sources")
check("keywords from profile", any("machine" in k or "medical" in k or "artificial" in k for k in s1["keywords"]), str(s1["keywords"]))
check("not-for-profile hidden until asked", s1["groups"]["not_for_profile"] == [] and s1["counts"]["not_for_profile"] >= 0,
      f"hidden count={s1['counts']['not_for_profile']}")
items = s1["groups"]["best_match"] + s1["groups"]["partial_match"]
check("grouped results returned", len(items) > 0, f"best={len(s1['groups']['best_match'])} partial={len(s1['groups']['partial_match'])}")
top = items[0]
check("top item has score/reasons/eligibility/source link",
      top["match"]["score"] is not None and bool(top["match"]["reasons"]) and bool(top["source_url"]),
      f"{top['title'][:70]} score={top['match']['score']} elig={top['match']['eligibility']['result']}")
out["top_match_1"] = {"title": top["title"], "score": top["match"]["score"], "source": top["source"],
                      "deadline": top.get("deadline"), "url": top["source_url"]}

r = c.post("/api/journey/search", headers=h1, json={"include_beyond_profile": True, "limit": 30})
s1b = r.json()
check("beyond-profile shown on request", r.status_code == 200 and 0 < len(s1b["groups"]["not_for_profile"]) <= s1b["counts"]["not_for_profile"],
      f"shown={len(s1b['groups']['not_for_profile'])} count={s1b['counts']['not_for_profile']}")

# 4. Start Application -> workspace
chosen = next((i for i in items if not i.get("is_link_out")), top)
r = c.post("/api/journey/applications", headers=h1, json={"opportunity_id": chosen["id"]})
ws = r.json(); app = ws.get("application", {})
check("start application creates workspace", r.status_code in (200, 201) and app.get("id"), r.text[:200])
aid = app["id"]; out["application_id"] = aid; out["chosen"] = chosen["title"]
check("checklist created", len(ws.get("checklist") or []) >= 8, f"{len(ws.get('checklist') or [])} items")
check("next step present", bool(ws.get("next_step")), ws.get("next_step", "")[:120])
check("official portal link in workspace", bool((ws.get("opportunity") or {}).get("source_url")), (ws.get("opportunity") or {}).get("source_url", "")[:100])
r2 = c.post("/api/journey/applications", headers=h1, json={"opportunity_id": chosen["id"]})
check("start application idempotent", r2.json()["application"]["id"] == aid)

# checklist update
cl = ws["checklist"]; cl[0]["status"] = "done"
r = c.put(f"/api/journey/applications/{aid}/checklist", headers=h1, json={"checklist": cl})
check("checklist update saved", r.status_code == 200 and r.json()["checklist"][0]["status"] == "done",
      f"progress={r.json().get('progress_percent')}%")

# 5. Daily check-in + reminders
r = c.post(f"/api/journey/applications/{aid}/checkin", headers=h1,
           json={"status": "done", "note": "Collected transcript and updated CV today."})
check("daily check-in recorded", r.status_code in (200, 201) and bool(r.json().get("next_step")), r.text[:160])
r = c.get(f"/api/journey/applications/{aid}", headers=h1)
check("check-in in progress log", len(r.json().get("checkins") or []) >= 1, str(r.json()["checkins"][-1])[:160])
r = c.get("/api/journey/reminders", headers=h1)
rems = r.json() if isinstance(r.json(), list) else r.json().get("reminders", [])
check("reminders generated", len(rems) > 0, "; ".join(f"{x['kind']}/{x['severity']}" for x in rems[:5]))
out["reminders"] = rems[:6]

# 6. Proposal, budget, email draft, supervisors
r = c.post(f"/api/journey/applications/{aid}/proposal", headers=h1,
           json={"topic": "Deep learning for medical imaging diagnosis"})
check("proposal draft generated", r.status_code == 200 and bool(r.json().get("draft")), f"by={r.json().get('generated_by')} lit={r.json().get('literature_count')} sources={r.json().get('sources')}")
out["proposal_sources"] = r.json().get("sources")
r = c.post(f"/api/journey/applications/{aid}/budget", headers=h1, json={"total": 20000, "duration_months": 24})
check("budget generated", r.status_code == 200 and r.json().get("total") == 20000, str(r.json().get("lines"))[:160])
r = c.post(f"/api/journey/applications/{aid}/email-draft", headers=h1,
           json={"supervisor_name": "Dr. Example Professor", "purpose": "MS supervision in medical imaging"})
check("email draft only, not sent", r.status_code == 200 and r.json().get("sent") is False and bool(r.json().get("draft")))
r = c.post(f"/api/journey/applications/{aid}/supervisors", headers=h1, json={"query": "medical imaging machine learning"})
sup = r.json()
check("supervisor search responds honestly", r.status_code == 200 and "sources" in sup,
      f"found={len(sup.get('supervisors') or [])} sources={sup.get('sources')}")
out["supervisors_found"] = len(sup.get("supervisors") or []); out["supervisor_sources"] = sup.get("sources")

# 7. Status flow to submitted + tracking
r = c.put(f"/api/journey/applications/{aid}/status", headers=h1, json={"status": "accepted"})
check("invalid transition rejected", r.status_code == 400, r.text[:120])
r = c.put(f"/api/journey/applications/{aid}/status", headers=h1, json={"status": "ready"})
check("draft -> ready", r.status_code == 200)
r = c.put(f"/api/journey/applications/{aid}/status", headers=h1,
          json={"status": "submitted", "confirmation_reference": "PORTAL-REF-2026-001"})
check("marked submitted with reference", r.status_code == 200 and
      r.json()["application"].get("confirmation_reference") == "PORTAL-REF-2026-001")
r = c.put(f"/api/journey/applications/{aid}/status", headers=h1, json={"status": "under review"})
check("submitted -> under review", r.status_code == 200 and r.json()["application"]["status"] == "under review")

# 8. Second contrasting profile -> different keywords/results
h2 = register("Bilal Ahmed", f"bilal{stamp}@example.com")
profile2 = dict(profile1)
profile2.update({"full_name": "Bilal Ahmed", "email": f"bilal{stamp}@example.com",
  "degree_level": "Master's", "field_of_study": "Marine Biology", "cgpa": 3.4,
  "interests": ["marine ecology", "coral reef conservation", "oceanography"],
  "skills": ["field sampling", "GIS", "statistics"], "publication_titles": [],
  "target_degree": "PhD", "target_countries": ["Australia", "Norway"],
  "summary": "Marine biologist studying coral reef ecosystems."})
r = c.post("/api/profile", headers=h2, json=profile2)
check("second profile complete", r.json().get("completeness", {}).get("ready") is True, r.json().get("understanding", {}).get("summary", "")[:140])
out["understanding_2"] = r.json().get("understanding", {}).get("summary")
c.post("/api/profile/confirm", headers=h2, json={"confirmed": True})
r = c.post("/api/journey/search", headers=h2, json={"include_beyond_profile": False, "limit": 30})
s2 = r.json(); out["keywords_2"] = s2.get("keywords"); out["counts_2"] = s2.get("counts"); out["sources_2"] = s2.get("sources")
check("second profile different keywords", set(s2["keywords"]) != set(s1["keywords"]), f"{s2['keywords']} vs {s1['keywords']}")
items2 = s2["groups"]["best_match"] + s2["groups"]["partial_match"]
out["top_match_2"] = {"title": items2[0]["title"], "score": items2[0]["match"]["score"]} if items2 else None
check("second profile grouped results", len(items2) > 0, f"best={len(s2['groups']['best_match'])} partial={len(s2['groups']['partial_match'])} top={out['top_match_2']}")

print("\n=== SUMMARY JSON ===")
print(json.dumps(out, indent=1, default=str))
with open("/tmp/live_journey_result.json", "w") as f:
    json.dump(out, f, indent=1, default=str)
print("ALL LIVE JOURNEY CHECKS PASSED")
