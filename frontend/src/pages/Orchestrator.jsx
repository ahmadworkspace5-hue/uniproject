import { useState } from "react";
import { isBackendUnreachable, orchestrateApi, profileApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, SectionTitle, btnPrimary, btnSecondary, inputCls, labelCls } from "../components/ui";

export default function Orchestrator() {
  const [goal, setGoal] = useState("");
  const [profileId, setProfileId] = useState("");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const run = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const res = await orchestrateApi.run({ goal, profile_id: profileId || undefined });
      setReport(res);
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

  const steps = report ? (report.steps || report.plan || report.agents || []) : [];
  const stepList = Array.isArray(steps) ? steps : [];
  const summary = report?.summary || report?.report || report?.result || "";

  return (
    <div>
      <SectionTitle title="Research Orchestrator" subtitle="Describe a research goal and the orchestrator runs discovery, matching, eligibility, proposal and outreach agents together into one plan." />
      <form onSubmit={run} className="mb-5 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <label className={labelCls} htmlFor="goal">Research goal</label>
        <textarea
          id="goal"
          required
          rows={3}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="e.g. Find and apply for a fully funded PhD in machine learning for healthcare, starting in 2027, in Europe or the United States."
          className={inputCls}
        />
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <label className={labelCls} htmlFor="profileId">Profile ID (optional)</label>
            <div className="flex gap-2">
              <input id="profileId" value={profileId} onChange={(e) => setProfileId(e.target.value)} className={inputCls} />
              <button type="button" onClick={loadProfileId} className={btnSecondary}>Use my profile</button>
            </div>
          </div>
          <button type="submit" disabled={loading} className={btnPrimary}>{loading ? "Running plan..." : "Run research plan"}</button>
        </div>
      </form>
      {error && isBackendUnreachable(error) ? <BackendDown error={error} /> : error ? <ErrorState error={error} /> : null}
      {loading && <p className="text-sm text-gray-600">Running the agents — discovery, matching, eligibility and outreach. This can take a while.</p>}

      {report && (
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-gray-900">Combined agent report</h2>
            {summary && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-gray-700">{typeof summary === "string" ? summary : JSON.stringify(summary, null, 2)}</p>}
            {!summary && <p className="mt-2 text-sm text-gray-600">The orchestrator returned a structured report below.</p>}
          </div>
          {stepList.length > 0 && (
            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-gray-900">Plan steps</h2>
              <ol className="mt-3 space-y-3">
                {stepList.map((s, i) => (
                  <li key={i} className="flex gap-3 border-b border-gray-100 pb-3 last:border-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-600 text-xs font-bold text-white">{i + 1}</span>
                    <div>
                      <p className="font-medium text-gray-900">{s.title || s.agent || s.name || `Step ${i + 1}`}</p>
                      <p className="text-sm text-gray-600">{typeof s === "string" ? s : s.detail || s.description || s.result || ""}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <details className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <summary className="cursor-pointer font-medium text-gray-900">Full raw report (JSON)</summary>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-gray-50 p-4 text-xs text-gray-800">{JSON.stringify(report, null, 2)}</pre>
          </details>
        </div>
      )}
      {!report && !loading && <EmptyState title="No plan run yet" hint="Describe your goal above and run the orchestrator. Every step is based on live backend results — no step is invented." />}
    </div>
  );
}
