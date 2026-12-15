import { useEffect, useState } from "react";
import { asList, isBackendUnreachable, publicationsApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, Loading, SectionTitle, btnPrimary, inputCls, labelCls } from "../components/ui";

function BarChart({ data, labelKey, valueKey }) {
  if (!data || data.length === 0) return null;
  const max = Math.max(...data.map((d) => Number(d[valueKey]) || 0), 1);
  return (
    <div className="space-y-2">
      {data.map((d, i) => (
        <div key={i} className="flex items-center gap-3 text-sm">
          <span className="w-32 shrink-0 truncate text-gray-600">{d[labelKey]}</span>
          <div className="h-5 flex-1 overflow-hidden rounded bg-gray-100">
            <div className="h-full rounded bg-primary-500" style={{ width: `${(Number(d[valueKey]) / max) * 100}%` }} />
          </div>
          <span className="w-10 shrink-0 text-right font-semibold text-gray-900">{d[valueKey]}</span>
        </div>
      ))}
    </div>
  );
}

export default function Publications() {
  const [q, setQ] = useState("");
  const [source, setSource] = useState("");
  const [papers, setPapers] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(null);
  const [searchError, setSearchError] = useState(null);

  useEffect(() => {
    publicationsApi.analytics()
      .then((d) => setAnalytics(d.analytics || d))
      .catch((err) => setError(err))
      .finally(() => setLoading(false));
  }, []);

  const search = async (e) => {
    e.preventDefault();
    setSearching(true);
    setSearchError(null);
    try {
      const res = await publicationsApi.search({ q, source: source || undefined });
      setPapers(asList(res, "publications"));
    } catch (err) {
      setSearchError(err);
    } finally {
      setSearching(false);
    }
  };

  if (loading) return <Loading label="Loading publication analytics..." />;
  if (error && isBackendUnreachable(error)) return <BackendDown error={error} />;

  const byYear = analytics?.by_year || analytics?.papers_by_year || analytics?.byYear || [];
  const venues = analytics?.top_venues || analytics?.venues || analytics?.topVenues || [];
  const total = analytics?.total_papers ?? analytics?.total ?? papers.length;

  return (
    <div>
      <SectionTitle title="Publication & Citation Analytics" subtitle="Search papers across Crossref, Europe PMC and OpenAIRE, and see your publication trends." />
      {error && <div className="mb-4"><ErrorState error={error} /></div>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-gray-900">Papers by year</h2>
          {byYear.length === 0 ? (
            <p className="mt-2 text-sm text-gray-500">No yearly data returned by the backend.</p>
          ) : (
            <div className="mt-3"><BarChart data={byYear} labelKey={Object.keys(byYear[0])[0]} valueKey={Object.keys(byYear[0])[1]} /></div>
          )}
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-gray-900">Top venues</h2>
          {venues.length === 0 ? (
            <p className="mt-2 text-sm text-gray-500">No venue data returned by the backend.</p>
          ) : (
            <div className="mt-3"><BarChart data={venues} labelKey={Object.keys(venues[0])[0]} valueKey={Object.keys(venues[0])[1]} /></div>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-gray-500">Total papers</p>
          <p className="text-3xl font-bold text-gray-900">{total ?? "—"}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-gray-500">Total citations</p>
          <p className="text-3xl font-bold text-gray-900">{analytics?.total_citations ?? analytics?.citations ?? "—"}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-gray-500">h-index</p>
          <p className="text-3xl font-bold text-gray-900">{analytics?.h_index ?? analytics?.hIndex ?? "—"}</p>
        </div>
      </div>

      <form onSubmit={search} className="mt-8 flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="min-w-56 flex-1">
          <label className={labelCls} htmlFor="q">Search publications</label>
          <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. deep learning for climate" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="source">Source</label>
          <select id="source" value={source} onChange={(e) => setSource(e.target.value)} className={inputCls}>
            <option value="">All sources</option>
            <option value="crossref">Crossref</option>
            <option value="europepmc">Europe PMC</option>
            <option value="openaire">OpenAIRE</option>
            <option value="openalex">OpenAlex</option>
            <option value="semantic_scholar">Semantic Scholar</option>
          </select>
        </div>
        <button type="submit" disabled={searching} className={btnPrimary}>{searching ? "Searching..." : "Search"}</button>
      </form>
      {searchError && <div className="mt-4"><ErrorState error={searchError} /></div>}

      <div className="mt-4 space-y-3">
        {papers.length === 0 ? (
          <EmptyState title="No publications yet" hint="Search above to find papers. Results come from the live sources the backend queries — nothing is invented." />
        ) : (
          papers.map((p, i) => (
            <article key={p.id || p.doi || i} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <h3 className="font-semibold text-gray-900">{p.title || "Untitled paper"}</h3>
              <p className="mt-1 text-sm text-gray-600">
                {Array.isArray(p.authors) ? p.authors.join(", ") : p.authors || p.author_string || ""} {p.year ? `· ${p.year}` : ""} {p.journal || p.venue ? `· ${p.journal || p.venue}` : ""}
              </p>
              {p.abstract && <p className="mt-2 line-clamp-3 text-sm text-gray-600">{p.abstract}</p>}
              <p className="mt-2 text-xs text-gray-500">
                {p.cited_by_count !== undefined ? `Cited by ${p.cited_by_count} · ` : ""}
                {p.source ? `Source: ${p.source}` : ""}
              </p>
              {(p.url || p.doi) && (
                <a href={p.url || `https://doi.org/${p.doi}`} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-medium text-primary-700 hover:underline">
                  View paper
                </a>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
