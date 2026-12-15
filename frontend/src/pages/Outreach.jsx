import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { isBackendUnreachable, outreachApi, profileApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, SectionTitle, btnPrimary, btnSecondary, inputCls, labelCls } from "../components/ui";

export default function Outreach() {
  const [params] = useSearchParams();
  const [supervisorName, setSupervisorName] = useState(params.get("name") || "");
  const [supervisorId, setSupervisorId] = useState(params.get("supervisor") || "");
  const [profileId, setProfileId] = useState("");
  const [draft, setDraft] = useState("");
  const [drafts, setDrafts] = useState(() => {
    try { return JSON.parse(localStorage.getItem("rgp_outreach_drafts") || "[]"); } catch { return []; }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSupervisorName(params.get("name") || "");
    setSupervisorId(params.get("supervisor") || "");
  }, [params]);

  const saveDrafts = (list) => {
    setDrafts(list);
    localStorage.setItem("rgp_outreach_drafts", JSON.stringify(list));
  };

  const generate = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await outreachApi.draft({
        supervisor_id: supervisorId || undefined,
        supervisor_name: supervisorName || undefined,
        profile_id: profileId || undefined,
      });
      // Backend returns draft as {subject, body, ...}; render it as readable email text.
      const raw = res.draft || res.email || res.text || res.content || "";
      const body = typeof raw === "string"
        ? raw
        : [raw.subject ? `Subject: ${raw.subject}` : "", raw.body || ""]
            .filter(Boolean).join("\n\n") || JSON.stringify(raw, null, 2);
      setDraft(body);
      saveDrafts([{ supervisor_name: supervisorName, draft: body, created_at: new Date().toISOString() }, ...drafts]);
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

  return (
    <div>
      <SectionTitle title="Professor Email Assistant" subtitle="Generate a polite outreach draft to a potential supervisor. Edit it before you use it." />
      <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
        Draft only — no email is sent without your approval and SMTP configuration.
      </div>

      <form onSubmit={generate} className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-3">
        <div>
          <label className={labelCls} htmlFor="supervisorName">Supervisor name</label>
          <input id="supervisorName" required value={supervisorName} onChange={(e) => setSupervisorName(e.target.value)} placeholder="Prof. Jane Smith" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="supervisorId">Supervisor ID (optional)</label>
          <input id="supervisorId" value={supervisorId} onChange={(e) => setSupervisorId(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="profileId">Profile ID (optional)</label>
          <div className="flex gap-2">
            <input id="profileId" value={profileId} onChange={(e) => setProfileId(e.target.value)} className={inputCls} />
            <button type="button" onClick={loadProfileId} className={btnSecondary}>Load</button>
          </div>
        </div>
        <div className="sm:col-span-3">
          <button type="submit" disabled={loading} className={btnPrimary}>{loading ? "Drafting..." : "Generate draft"}</button>
        </div>
      </form>
      {error && isBackendUnreachable(error) ? <BackendDown error={error} /> : error ? <ErrorState error={error} /> : null}

      {draft && (
        <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-gray-900">Draft email</h2>
            <button
              type="button"
              onClick={() => { navigator.clipboard?.writeText(draft); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
              className={btnSecondary}
            >
              {copied ? "Copied" : "Copy draft"}
            </button>
          </div>
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={14} className={`${inputCls} mt-3 font-mono`} />
          <p className="mt-2 text-xs text-gray-500">This draft is not sent anywhere. Copy it into your own email client when you are ready.</p>
        </div>
      )}

      <h2 className="mb-3 text-lg font-semibold text-gray-900">Saved drafts</h2>
      {drafts.length === 0 ? (
        <EmptyState title="No drafts saved yet" hint="Generated drafts are saved in this browser." />
      ) : (
        <div className="space-y-3">
          {drafts.map((d, i) => (
            <article key={i} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="font-medium text-gray-900">To: {d.supervisor_name || "Supervisor"}</p>
              <p className="text-xs text-gray-500">{d.created_at ? new Date(d.created_at).toLocaleString() : ""}</p>
              <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-gray-600">{d.draft}</p>
              <button type="button" onClick={() => setDraft(d.draft)} className="mt-2 text-sm font-medium text-primary-700 hover:underline">Edit this draft</button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
