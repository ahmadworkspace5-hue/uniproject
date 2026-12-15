import { useState } from "react";
import { asList, isBackendUnreachable, matchApi, profileApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, SectionTitle, btnPrimary, inputCls, labelCls } from "../components/ui";
import { OpportunityCard } from "../components/OpportunityCard";

export default function Matching() {
  const [profileId, setProfileId] = useState("");
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [note, setNote] = useState("");

  const loadProfileId = async () => {
    try {
      const p = await profileApi.get();
      const prof = p.profile || p;
      if (prof?.id) setProfileId(String(prof.id));
      else setNote("No saved profile found — create one on the Profile page first, or enter a profile ID manually.");
    } catch (err) {
      setNote(err.message);
    }
  };

  const run = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResults(null);
    try {
      const res = await matchApi.run(profileId || undefined);
      setResults(res);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  const matches = results ? asList(results, "matches") : [];
  const ranked = matches.length ? matches : (results ? asList(results, "opportunities") : []);

  return (
    <div>
      <SectionTitle title="Research Grant Matching" subtitle="Rank your profile against verified opportunities and see why each one matches." />
      <form onSubmit={run} className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="min-w-56 flex-1">
          <label className={labelCls} htmlFor="profileId">Profile ID</label>
          <input id="profileId" value={profileId} onChange={(e) => setProfileId(e.target.value)} placeholder="Leave blank to use your saved profile" className={inputCls} />
        </div>
        <button type="button" onClick={loadProfileId} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
          Use my profile
        </button>
        <button type="submit" disabled={loading} className={btnPrimary}>{loading ? "Matching..." : "Run matching"}</button>
      </form>
      {note && <p className="mb-4 text-sm text-gray-600">{note}</p>}
      {error && isBackendUnreachable(error) ? <BackendDown error={error} /> : error ? <ErrorState error={error} /> : null}

      {results && ranked.length === 0 && (
        <EmptyState title="No matches returned" hint="The matcher found no ranked opportunities for this profile. Check that your profile has keywords and a research field filled in." />
      )}
      {ranked.length > 0 && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">{ranked.length} ranked match(es). Scores are a guide only — always check the source requirements.</p>
          {ranked.map((m, i) => {
            const opp = m.opportunity || m;
            const score = m.score ?? m.match_score ?? opp.score ?? opp.match_score;
            const reasons = m.reasons || m.match_reasons || opp.reasons || [];
            return (
              <div key={opp.id || i}>
                <div className="mb-1 flex items-center gap-3">
                  <span className="rounded-full bg-primary-600 px-2.5 py-0.5 text-xs font-bold text-white">#{i + 1}</span>
                  {score !== undefined && score !== null && (
                    <span className="text-sm font-semibold text-gray-900">Match score: {typeof score === "number" ? `${Math.round(score * 100) / 100}` : score}</span>
                  )}
                </div>
                <OpportunityCard opp={opp} />
                {reasons.length > 0 && (
                  <div className="mt-2 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
                    <p className="font-semibold">Why this matches</p>
                    <ul className="mt-1 list-disc pl-5">{reasons.map((r, j) => <li key={j}>{typeof r === "string" ? r : JSON.stringify(r)}</li>)}</ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
