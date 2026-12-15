import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { asList, formatDate, isBackendUnreachable, opportunitiesApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, Loading, SectionTitle, btnPrimary, inputCls, labelCls } from "../components/ui";
import { SourceBadge } from "../components/OpportunityCard";

export default function Analyzer() {
  const { id } = useParams();
  const [oppId, setOppId] = useState(id || "");
  const [opps, setOpps] = useState([]);
  const [opp, setOpp] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    opportunitiesApi.list({ limit: 100 }).then((r) => setOpps(asList(r, "opportunities"))).catch(() => {});
  }, []);

  useEffect(() => {
    if (id) analyze(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const analyze = async (targetId) => {
    const useId = targetId || oppId;
    if (!useId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await opportunitiesApi.get(useId);
      setOpp(res.opportunity || res);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  const requirements = opp ? (opp.requirements || opp.eligibility_criteria || opp.criteria || []) : [];
  const reqList = Array.isArray(requirements) ? requirements : (requirements ? [requirements] : []);
  const documents = opp ? (opp.required_documents || opp.documents || []) : [];
  const docList = Array.isArray(documents) ? documents : (documents ? [documents] : []);

  return (
    <div>
      <SectionTitle title="Grant Requirement Analyzer" subtitle="Pick an opportunity to see its extracted requirements, deadline and documents checklist." />
      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="min-w-56 flex-1">
          <label className={labelCls} htmlFor="opp">Opportunity</label>
          <select id="opp" value={oppId} onChange={(e) => setOppId(e.target.value)} className={inputCls}>
            <option value="">Select an opportunity</option>
            {opps.map((o) => <option key={o.id || o._id} value={o.id || o._id}>{o.title}</option>)}
          </select>
        </div>
        <button type="button" onClick={() => analyze()} disabled={loading || !oppId} className={btnPrimary}>
          {loading ? "Analyzing..." : "Analyze requirements"}
        </button>
      </div>
      {error && isBackendUnreachable(error) ? <BackendDown error={error} /> : error ? <ErrorState error={error} /> : null}
      {loading && <Loading label="Analyzing opportunity..." />}

      {!opp && !loading && <EmptyState title="No opportunity analyzed yet" hint="Select an opportunity above. Requirements are taken from the source record — nothing is invented." />}

      {opp && (
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-gray-900">{opp.title}</h2>
              <SourceBadge status={opp.source_status} />
            </div>
            <p className="mt-1 text-sm text-gray-600">{opp.description || ""}</p>
            <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              <div><dt className="text-gray-500">Deadline</dt><dd className="font-semibold text-gray-900">{formatDate(opp.deadline)}</dd></div>
              <div><dt className="text-gray-500">Source</dt><dd className="font-semibold text-gray-900">{opp.source_name || "Unknown source"}</dd></div>
              <div><dt className="text-gray-500">Verified</dt><dd className="font-semibold text-gray-900">{opp.verified_at ? formatDate(opp.verified_at) : "Not verified"}</dd></div>
            </dl>
            {opp.source_url && <a href={opp.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-primary-700 hover:underline">View on source site</a>}
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-gray-900">Extracted requirements</h2>
            {reqList.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">No structured requirements were returned for this opportunity. Check the source site for the full call text.</p>
            ) : (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
                {reqList.map((r, i) => <li key={i}>{typeof r === "string" ? r : JSON.stringify(r)}</li>)}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-gray-900">Documents checklist</h2>
            {docList.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">No document list was returned for this opportunity. Confirm the required documents on the source site.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {docList.map((d, i) => (
                  <li key={i} className="flex items-center gap-2 text-sm text-gray-700">
                    <input type="checkbox" className="h-4 w-4 accent-indigo-600" aria-label={`Document ${d}`} />
                    <span>{typeof d === "string" ? d : JSON.stringify(d)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
