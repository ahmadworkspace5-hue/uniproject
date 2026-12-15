import { useState } from "react";
import { Link } from "react-router-dom";
import { asList, isBackendUnreachable, supervisorsApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, SectionTitle, btnPrimary, btnSecondary, inputCls, labelCls } from "../components/ui";

export default function Supervisors() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const search = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await supervisorsApi.search(q);
      setResults(asList(res, "supervisors"));
      setSearched(true);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <SectionTitle title="Professor & Supervisor Discovery" subtitle="Find potential supervisors by name, field or institution. Contact details are shown only when the source provides them." />
      <form onSubmit={search} className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="min-w-56 flex-1">
          <label className={labelCls} htmlFor="q">Search supervisors</label>
          <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, field or institution" className={inputCls} />
        </div>
        <button type="submit" disabled={loading} className={btnPrimary}>{loading ? "Searching..." : "Search"}</button>
      </form>
      {error && isBackendUnreachable(error) ? <BackendDown error={error} /> : error ? <ErrorState error={error} /> : null}

      {!searched && <EmptyState title="Search for a supervisor" hint="Try a research field such as machine learning, or an institution name." />}
      {searched && results.length === 0 && !error && (
        <EmptyState title="No supervisors found" hint="Try a broader field or a different spelling." />
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {results.map((s, i) => {
          const name = s.name || s.full_name || "Unnamed researcher";
          return (
            <article key={s.id || s.orcid || i} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <h3 className="font-semibold text-gray-900">{name}</h3>
              <p className="mt-1 text-sm text-gray-600">{s.affiliation || s.institution || "Affiliation not listed"}</p>
              <p className="mt-1 text-sm text-gray-600">{s.field || s.research_interests || s.keywords || ""}</p>
              {s.orcid && <p className="mt-2 text-xs text-gray-500">ORCID: {s.orcid}</p>}
              {s.email && <p className="mt-1 text-sm text-gray-700">{s.email}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  to={`/outreach?supervisor=${encodeURIComponent(s.id || "")}&name=${encodeURIComponent(name)}`}
                  className={btnSecondary}
                >
                  Draft email
                </Link>
                {s.profile_url && <a href={s.profile_url} target="_blank" rel="noreferrer" className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">View profile</a>}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
