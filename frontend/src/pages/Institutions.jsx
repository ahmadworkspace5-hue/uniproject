import { useState } from "react";
import { asList, isBackendUnreachable, institutionsApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, SectionTitle, btnPrimary, inputCls, labelCls } from "../components/ui";

export default function Institutions() {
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
      const res = await institutionsApi.search(q);
      setResults(asList(res, "institutions"));
      setSearched(true);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <SectionTitle title="University & Laboratory Intelligence" subtitle="Search universities and research labs via ROR and Wikidata — verified institution records, not invented profiles." />
      <form onSubmit={search} className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="min-w-56 flex-1">
          <label className={labelCls} htmlFor="q">Institution name</label>
          <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. University of Oxford" className={inputCls} />
        </div>
        <button type="submit" disabled={loading} className={btnPrimary}>{loading ? "Searching..." : "Search"}</button>
      </form>
      {error && isBackendUnreachable(error) ? <BackendDown error={error} /> : error ? <ErrorState error={error} /> : null}

      {!searched && <EmptyState title="Search an institution" hint="Results include ROR identifiers, location and links when the source provides them." />}
      {searched && results.length === 0 && !error && (
        <EmptyState title="No institutions found" hint="Try a shorter name, e.g. Oxford instead of University of Oxford." />
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {results.map((inst, i) => {
          const name = inst.name || inst.label || "Unnamed institution";
          const links = inst.links || [];
          const website = inst.website || (Array.isArray(links) ? (links.find((l) => l.type === "website") || {}).value : null);
          const location = inst.location || inst.country || (inst.locations?.[0]?.geonames_details?.country_name);
          return (
            <article key={inst.id || inst.ror_id || i} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <h3 className="font-semibold text-gray-900">{name}</h3>
              <p className="mt-1 text-sm text-gray-600">{inst.description || inst.types?.join(", ") || ""}</p>
              <dl className="mt-3 space-y-1 text-sm">
                <div className="flex gap-2"><dt className="text-gray-500">ROR ID:</dt><dd className="font-medium text-gray-900">{inst.id || inst.ror_id || "Not listed"}</dd></div>
                <div className="flex gap-2"><dt className="text-gray-500">Location:</dt><dd className="font-medium text-gray-900">{typeof location === "string" ? location : location?.name || "Not listed"}</dd></div>
                <div className="flex gap-2"><dt className="text-gray-500">Status:</dt><dd className="font-medium text-gray-900">{inst.status || "Not listed"}</dd></div>
                {inst.established && <div className="flex gap-2"><dt className="text-gray-500">Established:</dt><dd className="font-medium text-gray-900">{inst.established}</dd></div>}
              </dl>
              {website && <a href={website} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-primary-700 hover:underline">Visit website</a>}
              {inst.wikidata && <a href={`https://www.wikidata.org/wiki/${inst.wikidata}`} target="_blank" rel="noreferrer" className="ml-4 mt-3 inline-block text-sm font-medium text-primary-700 hover:underline">Wikidata</a>}
            </article>
          );
        })}
      </div>
    </div>
  );
}
