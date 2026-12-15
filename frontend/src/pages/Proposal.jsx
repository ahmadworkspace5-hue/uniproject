import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { asList, isBackendUnreachable, opportunitiesApi, proposalApi, profileApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, SectionTitle, btnPrimary, btnSecondary, inputCls, labelCls } from "../components/ui";

export default function Proposal() {
  const [params] = useSearchParams();
  const [topic, setTopic] = useState("");
  const [profileId, setProfileId] = useState("");
  const [opportunityId, setOpportunityId] = useState("");
  const [opps, setOpps] = useState([]);
  const [draft, setDraft] = useState(null);
  const [draftText, setDraftText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    opportunitiesApi.list({ limit: 100 }).then((r) => setOpps(asList(r, "opportunities"))).catch(() => {});
    const opp = params.get("opportunity");
    if (opp) setOpportunityId(opp);
  }, [params]);

  const generate = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSavedMsg("");
    try {
      const res = await proposalApi.generate({ topic, profile_id: profileId || undefined, opportunity_id: opportunityId || undefined });
      setDraft(res);
      const text = res.draft || res.proposal || res.text || res.content || "";
      setDraftText(typeof text === "string" ? text : JSON.stringify(text, null, 2));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  const loadProfileId = async () => {
    try {
      const p = await profileApi.get();
      const prof = p.profile || p;
      if (prof?.id) setProfileId(String(prof.id));
    } catch (err) {
      setError(err);
    }
  };

  const saveDraft = () => {
    try {
      const saved = JSON.parse(localStorage.getItem("rgp_proposals") || "[]");
      saved.unshift({ topic, draft: draftText, created_at: new Date().toISOString(), opportunity_id: opportunityId || null });
      localStorage.setItem("rgp_proposals", JSON.stringify(saved));
      setSavedMsg("Draft saved in this browser.");
    } catch {
      setSavedMsg("Could not save the draft in this browser.");
    }
  };

  const sections = draft && typeof draft === "object" ? (draft.sections || draft.structure || null) : null;

  return (
    <div>
      <SectionTitle title="Research Proposal Generator" subtitle="Generate a structured proposal draft from your topic and profile, then edit it before saving." />
      <form onSubmit={generate} className="mb-5 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="topic">Research topic</label>
            <input id="topic" required value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Low-cost AI screening for crop disease in South Asia" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="profileId">Profile ID (optional)</label>
            <div className="flex gap-2">
              <input id="profileId" value={profileId} onChange={(e) => setProfileId(e.target.value)} placeholder="Use my profile" className={inputCls} />
              <button type="button" onClick={loadProfileId} className={btnSecondary}>Load</button>
            </div>
          </div>
          <div className="sm:col-span-3">
            <label className={labelCls} htmlFor="opportunityId">Target opportunity (optional)</label>
            <select id="opportunityId" value={opportunityId} onChange={(e) => setOpportunityId(e.target.value)} className={inputCls}>
              <option value="">No specific opportunity</option>
              {opps.map((o) => <option key={o.id || o._id} value={o.id || o._id}>{o.title}</option>)}
            </select>
          </div>
        </div>
        <button type="submit" disabled={loading} className={`${btnPrimary} mt-4`}>{loading ? "Generating..." : "Generate proposal draft"}</button>
      </form>
      {error && isBackendUnreachable(error) ? <BackendDown error={error} /> : error ? <ErrorState error={error} /> : null}

      {draft && (
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-gray-900">Generated draft — edit freely</h2>
            <div className="flex gap-2">
              <button type="button" onClick={saveDraft} className={btnSecondary}>Save draft</button>
              <button type="button" onClick={() => navigator.clipboard?.writeText(draftText)} className={btnSecondary}>Copy</button>
            </div>
          </div>
          {savedMsg && <p className="mt-2 text-sm text-green-700">{savedMsg}</p>}
          {sections && Array.isArray(sections) && (
            <div className="mt-4 space-y-3">
              {sections.map((s, i) => (
                <div key={i}>
                  <h3 className="font-semibold text-gray-900">{s.title || s.heading || `Section ${i + 1}`}</h3>
                  <p className="text-sm text-gray-700">{typeof s === "string" ? s : s.content || s.text || ""}</p>
                </div>
              ))}
            </div>
          )}
          <textarea value={draftText} onChange={(e) => setDraftText(e.target.value)} rows={20} className={`${inputCls} mt-4 font-mono`} />
          <p className="mt-2 text-xs text-gray-500">This is a generated draft. Review every claim, citation and figure against the source opportunity before submitting.</p>
        </div>
      )}
      {!draft && <EmptyState title="No draft yet" hint="Enter a research topic and generate a structured draft." />}
    </div>
  );
}
