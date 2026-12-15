import { useCallback, useEffect, useState } from "react";
import { asList, isBackendUnreachable, matchApi, opportunitiesApi, profileApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, SectionTitle, btnPrimary, inputCls, labelCls } from "../components/ui";

export default function Eligibility() {
  const [profileId, setProfileId] = useState("");
  const [opportunityId, setOpportunityId] = useState("");
  const [opps, setOpps] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadOpps = useCallback(async () => {
    try {
      setOpps(asList(await opportunitiesApi.list({ limit: 100 }), "opportunities"));
    } catch { /* shown only when assessing */ }
  }, []);

  useEffect(() => { loadOpps(); }, [loadOpps]);

  const loadProfileId = async () => {
    try {
      const p = await profileApi.get();
      const prof = p.profile || p;
      if (prof?.id) setProfileId(String(prof.id));
    } catch (err) {
      setError(err);
    }
  };

  const assess = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await matchApi.eligibility({ profile_id: profileId || undefined, opportunity_id: opportunityId });
      setResult(res);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  const criteria = result ? (result.criteria || result.checks || result.results || []) : [];
  const score = result?.score ?? result?.eligibility_score ?? result?.overall_score;
  const verdict = result?.eligible ?? result?.verdict ?? result?.eligible === true;

  return (
    <div>
      <SectionTitle title="Eligibility Assessment" subtitle="Check a profile against a specific opportunity, criterion by criterion." />
      <form onSubmit={assess} className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-3">
        <div>
          <label className={labelCls} htmlFor="profileId">Profile ID</label>
          <input id="profileId" value={profileId} onChange={(e) => setProfileId(e.target.value)} placeholder="Leave blank to use your saved profile" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="opportunityId">Opportunity</label>
          <select id="opportunityId" value={opportunityId} onChange={(e) => setOpportunityId(e.target.value)} className={inputCls} required>
            <option value="">Select an opportunity</option>
            {opps.map((o) => (
              <option key={o.id || o._id} value={o.id || o._id}>{o.title}</option>
            ))}
          </select>
        </div>
        <div className="flex items-end gap-2">
          <button type="button" onClick={loadProfileId} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Use my profile</button>
          <button type="submit" disabled={loading} className={btnPrimary}>{loading ? "Assessing..." : "Assess eligibility"}</button>
        </div>
      </form>
      {error && isBackendUnreachable(error) ? <BackendDown error={error} /> : error ? <ErrorState error={error} /> : null}

      {result && (
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <p className="text-sm text-gray-500">Overall score</p>
                <p className="text-3xl font-bold text-gray-900">{score !== undefined && score !== null ? score : "—"}</p>
              </div>
              {result.eligible !== undefined && (
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${verdict ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>
                  {verdict ? "Likely eligible" : "May not be eligible"}
                </span>
              )}
              {result.summary && <p className="w-full text-sm text-gray-700">{result.summary}</p>}
            </div>
            <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
              Eligibility scores do not guarantee funding.
            </p>
          </div>
          {criteria.length === 0 ? (
            <EmptyState title="No per-criterion breakdown returned" hint="The backend returned an overall result without individual criteria." />
          ) : (
            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-gray-900">Per-criterion results</h2>
              <ul className="mt-3 space-y-3">
                {criteria.map((c, i) => {
                  const name = c.criterion || c.name || c.label || `Criterion ${i + 1}`;
                  const passed = c.passed ?? c.met ?? c.eligible;
                  const detail = c.detail || c.reason || c.note || c.explanation || "";
                  const cScore = c.score;
                  return (
                    <li key={i} className="flex items-start gap-3 border-b border-gray-100 pb-3 last:border-0">
                      <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${passed === true ? "bg-green-100 text-green-800" : passed === false ? "bg-red-100 text-red-800" : "bg-gray-100 text-gray-700"}`}>
                        {passed === true ? "Met" : passed === false ? "Not met" : "Unknown"}
                      </span>
                      <div>
                        <p className="font-medium text-gray-900">{name}{cScore !== undefined ? ` — ${cScore}` : ""}</p>
                        {detail && <p className="text-sm text-gray-600">{detail}</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
