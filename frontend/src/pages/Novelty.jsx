import { useState } from "react";
import { asList, isBackendUnreachable, noveltyApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, SectionTitle, btnPrimary, inputCls, labelCls } from "../components/ui";

export default function Novelty() {
  const [topic, setTopic] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const assess = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await noveltyApi.assess(topic);
      setResult(res);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  const similar = result ? asList(result, "similar_papers") : [];
  const gaps = result ? asList(result, "gaps") : [];
  const score = result?.novelty_score ?? result?.score;

  return (
    <div>
      <SectionTitle title="Research Novelty Analyzer" subtitle="Compare a topic against similar published work and see where the gaps are." />
      <form onSubmit={assess} className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="min-w-56 flex-1">
          <label className={labelCls} htmlFor="topic">Research topic</label>
          <input id="topic" required value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Federated learning for low-resource languages" className={inputCls} />
        </div>
        <button type="submit" disabled={loading} className={btnPrimary}>{loading ? "Assessing..." : "Assess novelty"}</button>
      </form>
      {error && isBackendUnreachable(error) ? <BackendDown error={error} /> : error ? <ErrorState error={error} /> : null}

      {result && (
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-4">
              {score !== undefined && score !== null && (
                <div>
                  <p className="text-sm text-gray-500">Novelty score</p>
                  <p className="text-3xl font-bold text-gray-900">{score}</p>
                </div>
              )}
              {result.summary && <p className="text-sm text-gray-700">{result.summary}</p>}
            </div>
            <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
              Novelty assessment does not guarantee scientific originality.
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-gray-900">Similar papers</h2>
            {similar.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">No similar papers were returned.</p>
            ) : (
              <ul className="mt-2 space-y-3">
                {similar.map((p, i) => (
                  <li key={p.id || p.doi || i} className="border-b border-gray-100 pb-3 last:border-0">
                    <p className="font-medium text-gray-900">{p.title || "Untitled paper"}</p>
                    <p className="text-sm text-gray-600">
                      {p.year ? `${p.year} · ` : ""}{p.journal || p.venue || ""}{p.similarity !== undefined ? ` · Similarity: ${p.similarity}` : ""}
                    </p>
                    {(p.url || p.doi) && (
                      <a href={p.url || `https://doi.org/${p.doi}`} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary-700 hover:underline">View paper</a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-gray-900">Gap notes</h2>
            {gaps.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">No gap notes were returned.</p>
            ) : (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
                {gaps.map((g, i) => <li key={i}>{typeof g === "string" ? g : JSON.stringify(g)}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}
      {!result && !error && <EmptyState title="No assessment yet" hint="Enter a topic above. Similar papers come from the live publication sources the backend queries." />}
    </div>
  );
}
