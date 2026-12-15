import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { formatAmount, formatDate, isBackendUnreachable, opportunitiesApi } from "../lib/api";
import { useMyApplications } from "../lib/useApplications";
import { BackendDown, EmptyState, ErrorState, Loading, SectionTitle, btnSecondary } from "../components/ui";
import { SeededBadge, SourceBadge, StartApplicationButton } from "../components/OpportunityCard";

export default function OpportunityDetail() {
  const { id } = useParams();
  const [opp, setOpp] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { byOppId, refresh: refreshApps } = useMyApplications();

  useEffect(() => {
    opportunitiesApi.get(id)
      .then((d) => setOpp(d.opportunity || d))
      .catch((err) => setError(err))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <Loading label="Loading opportunity..." />;
  if (error && isBackendUnreachable(error)) return <BackendDown error={error} />;
  if (error) return <ErrorState error={error} />;
  if (!opp) return <EmptyState title="Opportunity not found" hint="It may have been removed from the source." />;

  const sourceUrl = opp.source_url || opp.url;
  const existingApplication = byOppId[String(opp.id || opp._id || id)];
  return (
    <div>
      <Link to="/opportunities" className="text-sm font-semibold text-primary-700 hover:underline">
        ← Back to Funding Explorer
      </Link>
      <div className="mt-3">
        <SectionTitle
          eyebrow="Opportunity"
          title={opp.title || "Untitled opportunity"}
          subtitle={opp.source_name ? `Source: ${opp.source_name}` : undefined}
        />
      </div>
      <div className="card p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          {opp.type && <span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-bold capitalize text-primary-700 ring-1 ring-primary-100">{String(opp.type).replace(/_/g, " ")}</span>}
          <SourceBadge status={opp.source_status} />
          <SeededBadge opp={opp} />
          {opp.is_link_out && (
            <span className="rounded-full bg-ink-100 px-3 py-1 text-xs font-semibold text-ink-600 ring-1 ring-ink-200">Link-out</span>
          )}
        </div>
        <p className="mt-5 text-[15px] leading-relaxed text-ink-700">{opp.description || "No description provided by the source."}</p>
        <dl className="mt-7 grid grid-cols-1 gap-5 border-t border-ink-100 pt-6 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Deadline</dt><dd className="mt-1 text-base font-bold text-ink-900">{formatDate(opp.deadline)}</dd></div>
          <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Amount</dt><dd className="mt-1 text-base font-bold text-ink-900">{formatAmount(opp.amount)}</dd></div>
          <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Country</dt><dd className="mt-1 text-base font-bold text-ink-900">{opp.country || "Not listed"}</dd></div>
          <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Funder</dt><dd className="mt-1 text-base font-bold text-ink-900">{opp.funder || opp.organization || "Not listed"}</dd></div>
        </dl>
        <p className="mt-6 text-sm text-ink-400">
          Verified: {opp.verified_at ? formatDate(opp.verified_at) : "not verified"} · Source: {opp.source_name || opp.source || "Unknown source"}
        </p>
        {opp.requirements && (
          <div className="mt-6 rounded-xl bg-ink-50 p-4 ring-1 ring-ink-100">
            <h2 className="font-bold text-ink-900">Requirements</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-600">
              {Array.isArray(opp.requirements)
                ? opp.requirements.map((r) => (typeof r === "string" ? r : JSON.stringify(r))).join("; ")
                : typeof opp.requirements === "string"
                  ? opp.requirements
                  : JSON.stringify(opp.requirements)}
            </p>
          </div>
        )}
        {opp.note && !/^seeded on/i.test(opp.note.trim()) && (
          <p className="mt-4 text-sm leading-relaxed text-ink-500">
            <span className="font-semibold text-ink-700">Note:</span> {opp.note}
          </p>
        )}
        <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-ink-100 pt-6">
          <StartApplicationButton opp={opp} existingApplication={existingApplication} onApplied={refreshApps} />
          {sourceUrl && (
            <a href={sourceUrl} target="_blank" rel="noreferrer" className={btnSecondary}>
              Official source ↗
            </a>
          )}
          <Link to="/eligibility" className={btnSecondary}>
            Check my eligibility
          </Link>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-ink-400">
          “Start Application” opens a preparation workspace on your account — checklist, daily
          check-ins, reminders and drafts. The actual submission happens personally by you on the
          official portal. Always confirm the deadline and eligibility criteria there before submitting.
        </p>
      </div>
    </div>
  );
}
