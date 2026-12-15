import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { asList, formatDate, isBackendUnreachable, applicationsApi, opportunitiesApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, Loading, SectionTitle, btnPrimary, inputCls, labelCls } from "../components/ui";

const STATUSES = ["draft", "ready", "submitted", "under review", "waitlisted", "accepted", "rejected"];

// Stored values stay exactly as the backend defines them; only the
// display label differs ("ready" is shown as "Ready to submit" —
// submission itself happens personally on the official portal).
export const STATUS_LABELS = {
  draft: "Draft",
  ready: "Ready to submit",
  submitted: "Submitted",
  "under review": "Under review",
  waitlisted: "Waitlisted",
  accepted: "Accepted",
  rejected: "Rejected",
};

const STATUS_STYLE = {
  draft: "bg-ink-100 text-ink-700 ring-ink-200",
  ready: "bg-blue-100 text-blue-800 ring-blue-200",
  submitted: "bg-primary-100 text-primary-800 ring-primary-200",
  "under review": "bg-amber-100 text-amber-800 ring-amber-200",
  waitlisted: "bg-violet-100 text-violet-800 ring-violet-200",
  accepted: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  rejected: "bg-red-100 text-red-800 ring-red-200",
};

const COLUMN_ACCENT = {
  draft: "bg-ink-400",
  ready: "bg-blue-500",
  submitted: "bg-primary-500",
  "under review": "bg-amber-500",
  waitlisted: "bg-violet-500",
  accepted: "bg-emerald-500",
  rejected: "bg-red-500",
};

export default function Applications() {
  const [items, setItems] = useState([]);
  const [opps, setOpps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ opportunity_id: "", status: "draft", notes: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [apps, oppRes] = await Promise.all([
        applicationsApi.list(),
        opportunitiesApi.list({ limit: 100 }).catch(() => []),
      ]);
      setItems(asList(apps, "applications"));
      setOpps(asList(oppRes, "opportunities"));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      // The backend requires a title for every application; use the
      // selected opportunity's title.
      const opp = opps.find((o) => String(o.id || o._id) === String(form.opportunity_id));
      await applicationsApi.create({
        opportunity_id: Number(form.opportunity_id),
        status: form.status,
        title: opp?.title || "Application",
        notes: form.notes || undefined,
      });
      setForm({ opportunity_id: "", status: "draft", notes: "" });
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (app, status) => {
    try {
      // PUT replaces the whole record, so send the stored fields back.
      await applicationsApi.update(app.id, { ...app, status });
      await load();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const remove = async (id) => {
    try {
      await applicationsApi.remove(id);
      await load();
    } catch (err) {
      setFormError(err.message);
    }
  };

  if (loading) return <Loading label="Loading applications..." />;
  if (error && isBackendUnreachable(error)) return <BackendDown error={error} />;

  return (
    <div>
      <SectionTitle
        eyebrow="Applications"
        title="Funding Application Management"
        subtitle="Track every application from draft to decision. Open a workspace to prepare with its checklist, daily check-ins and reminders — submission itself happens personally on the official portal."
      />
      {error && <div className="mb-4"><ErrorState error={error} onRetry={load} /></div>}

      <form onSubmit={submit} className="card mb-6 p-5">
        <p className="mb-3 text-sm font-bold text-ink-900">Add an application manually</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div>
            <label className={labelCls} htmlFor="opportunity_id">Opportunity</label>
            <select id="opportunity_id" required value={form.opportunity_id} onChange={(e) => setForm({ ...form, opportunity_id: e.target.value })} className={inputCls}>
              <option value="">Select an opportunity</option>
              {opps.map((o) => <option key={o.id || o._id} value={o.id || o._id}>{o.title}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="status">Status</label>
            <select id="status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls}>
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="notes">Notes</label>
            <input id="notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="e.g. Proposal draft v2" className={inputCls} />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={saving} className={btnPrimary}>{saving ? "Adding..." : "Add application"}</button>
          </div>
        </div>
      </form>
      {formError && <p className="mb-4 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">{formError}</p>}

      {items.length === 0 ? (
        <EmptyState
          title="No applications yet"
          hint="Start an application from My Matches or any opportunity card — its workspace appears here as a draft. Or add one manually above."
          action={<Link to="/my-matches" className={btnPrimary}>View my matches</Link>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {STATUSES.map((status) => {
            const group = items.filter((a) => String(a.status || "draft").toLowerCase() === status);
            return (
              <section key={status} className="rounded-2xl border border-ink-200 bg-ink-50/80 p-4">
                <h2 className="mb-3 flex items-center justify-between text-sm font-bold tracking-tight text-ink-700">
                  <span className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${COLUMN_ACCENT[status]}`} aria-hidden="true" />
                    {STATUS_LABELS[status]}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-ink-600 ring-1 ring-ink-200">{group.length}</span>
                </h2>
                <div className="space-y-3">
                  {group.map((a) => {
                    const opp = opps.find((o) => String(o.id || o._id) === String(a.opportunity_id));
                    return (
                      <article key={a.id} className="card p-4">
                        <p className="font-bold leading-snug text-ink-900">
                          <Link to={`/workspace/${encodeURIComponent(a.id)}`} className="transition hover:text-primary-700 hover:underline">
                            {a.title || opp?.title || a.opportunity_title || "Application"}
                          </Link>
                        </p>
                        {(a.deadline || opp?.deadline) && <p className="mt-0.5 text-xs font-medium text-ink-500">Deadline: {formatDate(a.deadline || opp.deadline)}</p>}
                        {a.confirmation_reference && <p className="mt-0.5 text-xs font-medium text-emerald-700">Confirmation: {a.confirmation_reference}</p>}
                        {a.notes && <p className="mt-1.5 text-sm leading-relaxed text-ink-600">{a.notes}</p>}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ring-1 ${STATUS_STYLE[status] || "bg-ink-100 text-ink-700 ring-ink-200"}`}>
                            {STATUS_LABELS[status]}
                          </span>
                          <select
                            value={status}
                            onChange={(e) => changeStatus(a, e.target.value)}
                            className="rounded-lg border border-ink-300 bg-white px-2 py-1 text-xs font-medium text-ink-700 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
                            aria-label={`Change status of ${a.title || "application"}`}
                          >
                            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                          </select>
                          <button type="button" onClick={() => remove(a.id)} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>
                        </div>
                        <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1">
                          <Link to={`/workspace/${encodeURIComponent(a.id)}`} className="text-xs font-bold text-primary-700 hover:underline">
                            Open workspace →
                          </Link>
                          {a.opportunity_id && (
                            <Link to={`/grants/${encodeURIComponent(a.opportunity_id)}`} className="text-xs font-semibold text-ink-500 hover:underline">
                              View opportunity
                            </Link>
                          )}
                        </div>
                      </article>
                    );
                  })}
                  {group.length === 0 && <p className="rounded-xl border-2 border-dashed border-ink-200 px-3 py-4 text-center text-sm text-ink-400">No applications in this stage.</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
