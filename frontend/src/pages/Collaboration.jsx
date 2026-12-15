import { useState } from "react";
import { asList, isBackendUnreachable, publicationsApi, supervisorsApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, SectionTitle, btnPrimary, inputCls, labelCls } from "../components/ui";

export default function Collaboration() {
  const [q, setQ] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const search = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const [pubRes, supRes] = await Promise.all([
        publicationsApi.search({ q }).catch(() => ({ publications: [] })),
        supervisorsApi.search(q).catch(() => ({ supervisors: [] })),
      ]);
      const papers = asList(pubRes, "publications");
      const people = asList(supRes, "supervisors");
      // Collaborator suggestions: researchers whose publication record overlaps the topic.
      const byAuthor = new Map();
      papers.forEach((p) => {
        const authors = Array.isArray(p.authors) ? p.authors : (p.author_string ? p.author_string.split(",") : []);
        authors.forEach((a) => {
          const name = String(a).trim();
          if (!name) return;
          if (!byAuthor.has(name)) byAuthor.set(name, { name, papers: [], overlap: 0 });
          const entry = byAuthor.get(name);
          entry.papers.push(p.title || "Untitled paper");
          entry.overlap += 1;
        });
      });
      const fromPapers = [...byAuthor.values()].sort((a, b) => b.overlap - a.overlap).slice(0, 10);
      const fromPeople = people.map((s) => ({
        name: s.name || s.full_name || "Unnamed researcher",
        affiliation: s.affiliation || s.institution || "",
        field: s.field || "",
        orcid: s.orcid || "",
        papers: [],
        overlap: 0,
      }));
      setSuggestions([...fromPapers, ...fromPeople]);
      setSearched(true);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <SectionTitle title="Research Collaboration Hub" subtitle="Find collaborators by publication overlap: researchers who publish on the same topic as you." />
      <form onSubmit={search} className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="min-w-56 flex-1">
          <label className={labelCls} htmlFor="q">Topic or field</label>
          <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. transformer models, cancer immunotherapy" className={inputCls} />
        </div>
        <button type="submit" disabled={loading} className={btnPrimary}>{loading ? "Searching..." : "Find collaborators"}</button>
      </form>
      {error && isBackendUnreachable(error) ? <BackendDown error={error} /> : error ? <ErrorState error={error} /> : null}

      {!searched && <EmptyState title="Find collaborators" hint="Enter a topic. Suggestions are built from live publication records and supervisor search results." />}
      {searched && suggestions.length === 0 && !error && (
        <EmptyState title="No collaborators found" hint="Try a broader topic. Suggestions come only from real publication records — none are invented." />
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {suggestions.map((c, i) => (
          <article key={c.orcid || c.name + i} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h3 className="font-semibold text-gray-900">{c.name}</h3>
            {c.affiliation && <p className="mt-1 text-sm text-gray-600">{c.affiliation}</p>}
            {c.overlap > 0 && (
              <p className="mt-1 text-sm font-medium text-primary-700">
                {c.overlap} overlapping publication{c.overlap > 1 ? "s" : ""} on this topic
              </p>
            )}
            {c.papers?.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-sm text-gray-600">
                {c.papers.slice(0, 3).map((t, j) => <li key={j}>{t}</li>)}
              </ul>
            )}
            {c.orcid && <p className="mt-2 text-xs text-gray-500">ORCID: {c.orcid}</p>}
          </article>
        ))}
      </div>
    </div>
  );
}
