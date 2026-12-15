import { useCallback, useEffect, useState } from "react";
import { asList, isBackendUnreachable, opportunitiesApi, sourcesApi } from "../lib/api";
import { useMyApplications } from "../lib/useApplications";
import { BackendDown, EmptyState, ErrorState, SectionTitle, SkeletonCards, btnPrimary, btnSecondary, inputCls, labelCls } from "../components/ui";
import { OpportunityCard, SourceStatusCard } from "../components/OpportunityCard";

const TYPES = [
  { value: "", label: "All types" },
  { value: "grant", label: "Grant" },
  { value: "scholarship", label: "Scholarship" },
  { value: "fellowship", label: "Fellowship" },
  { value: "postdoc", label: "Postdoc" },
  { value: "job", label: "Job" },
];

export default function Opportunities({ presetType = "", title, subtitle }) {
  const [q, setQ] = useState("");
  const [type, setType] = useState(presetType);
  const [country, setCountry] = useState("");
  const [sort, setSort] = useState("deadline");
  const [openOnly, setOpenOnly] = useState(true);
  const [hidePastAwards, setHidePastAwards] = useState(true);
  const [opps, setOpps] = useState([]);
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [discovering, setDiscovering] = useState(false);
  const [discoverNote, setDiscoverNote] = useState("");
  const { byOppId, refresh: refreshApps } = useMyApplications();

  useEffect(() => setType(presetType), [presetType]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [oppRes, srcRes] = await Promise.all([
        opportunitiesApi.list({
          type: type || undefined,
          country: country || undefined,
          q: q || undefined,
          sort,
          open_only: openOnly || undefined,
          exclude_past_awards: hidePastAwards || undefined,
          limit: 50,
        }),
        sourcesApi.list(),
      ]);
      setOpps(asList(oppRes, "opportunities"));
      setSources(asList(srcRes, "sources"));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [type, country, q, sort, openOnly, hidePastAwards]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  const discover = async () => {
    setDiscovering(true);
    setDiscoverNote("");
    try {
      const res = await sourcesApi.discoverFunding({ keywords: q || undefined, type: type || undefined, country: country || undefined, limit: 20 });
      const found = asList(res, "opportunities");
      setOpps(found);
      const srcs = asList(res, "sources");
      if (srcs.length) setSources(srcs);
      setDiscoverNote(found.length ? `Live discovery returned ${found.length} opportunity(ies).` : "Live discovery returned no opportunities for these filters.");
    } catch (err) {
      setDiscoverNote(err.message);
    } finally {
      setDiscovering(false);
    }
  };

  if (loading && opps.length === 0) {
    return (
      <div>
        <SectionTitle
          eyebrow="Funding Explorer"
          title={title || "Global Funding Explorer"}
          subtitle="Loading verified opportunities..."
        />
        <SkeletonCards count={4} />
      </div>
    );
  }
  if (error && isBackendUnreachable(error)) return <BackendDown error={error} />;

  return (
    <div>
      <SectionTitle
        eyebrow="Funding Explorer"
        title={title || "Global Funding Explorer"}
        subtitle={subtitle || "Search verified funding opportunities from live sources. Every listing shows its source and verification date — open one and apply in a single click."}
      />

      <div className="card mb-5 p-5">
        <p className="mb-3 text-sm font-bold text-ink-900">Find funding</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={labelCls} htmlFor="q">Search</label>
            <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Keywords, e.g. artificial intelligence" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="type">Type</label>
            <select id="type" value={type} onChange={(e) => setType(e.target.value)} className={inputCls}>
              {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="country">Country</label>
            <input id="country" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="e.g. United States" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="sort">Sort by</label>
            <select id="sort" value={sort} onChange={(e) => setSort(e.target.value)} className={inputCls}>
              <option value="deadline">Deadline soonest first</option>
              <option value="newest">Newest verified first</option>
              <option value="title">Title A-Z</option>
              <option value="relevance">Default order</option>
            </select>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink-700">
            <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)}
              className="h-4 w-4 rounded accent-primary-600" />
            Still open only
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink-700">
            <input type="checkbox" checked={hidePastAwards} onChange={(e) => setHidePastAwards(e.target.checked)}
              className="h-4 w-4 rounded accent-primary-600" />
            Hide past awards
            <span className="font-normal text-ink-500">(already-funded NSF/NIH records)</span>
          </label>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={load} className={btnPrimary}>Search</button>
            <button type="button" onClick={discover} disabled={discovering} className={btnSecondary}>
              {discovering ? "Discovering..." : "Discover live"}
            </button>
          </div>
        </div>
      </div>
      {discoverNote && <p className="mb-4 rounded-xl bg-primary-50 px-4 py-2.5 text-sm font-medium text-primary-800 ring-1 ring-primary-100">{discoverNote}</p>}
      {error && <div className="mb-4"><ErrorState error={error} onRetry={load} /></div>}

      {sources.length > 0 && (
        <div className="mb-6">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-500">Source status</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {sources.map((s, i) => <SourceStatusCard key={s.name || i} source={s} />)}
          </div>
        </div>
      )}

      {opps.length === 0 ? (
        <EmptyState title="No opportunities found" hint="Try different keywords, clear the country filter, or run Discover live. Listings are never invented — if a source has no live feed, its status above says so." />
      ) : (
        <>
          <p className="mb-3 text-sm font-medium text-ink-500">
            <span className="font-bold text-ink-900">{opps.length}</span> opportunity(ies) found.
          </p>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {opps.map((o, i) => (
              <OpportunityCard
                key={o.id || o._id || i}
                opp={o}
                existingApplication={byOppId[String(o.id || o._id)]}
                onApplied={refreshApps}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
