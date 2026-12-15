import { useCallback, useEffect, useState } from "react";
import { asList, formatDate, isBackendUnreachable, deadlinesApi } from "../lib/api";
import { BackendDown, EmptyState, ErrorState, Loading, SectionTitle, btnPrimary, btnSecondary, inputCls, labelCls } from "../components/ui";

function urgency(dateStr) {
  if (!dateStr) return { label: "No date", cls: "bg-gray-100 text-gray-700" };
  const days = Math.ceil((new Date(dateStr) - new Date()) / (1000 * 60 * 60 * 24));
  if (days < 0) return { label: "Overdue", cls: "bg-red-100 text-red-800" };
  if (days <= 7) return { label: `Due in ${days} day${days === 1 ? "" : "s"}`, cls: "bg-red-100 text-red-800" };
  if (days <= 30) return { label: `Due in ${days} days`, cls: "bg-amber-100 text-amber-800" };
  return { label: `Due in ${days} days`, cls: "bg-green-100 text-green-800" };
}

export default function Deadlines() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ title: "", due_date: "", notes: "" });
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(asList(await deadlinesApi.list(), "deadlines"));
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
      if (editing) await deadlinesApi.update(editing, form);
      else await deadlinesApi.create(form);
      setForm({ title: "", due_date: "", notes: "" });
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    try {
      await deadlinesApi.remove(id);
      await load();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const startEdit = (d) => {
    setEditing(d.id);
    setForm({ title: d.title || d.name || "", due_date: (d.due_date || d.date || d.deadline || "").slice(0, 10), notes: d.notes || "" });
  };

  if (loading) return <Loading label="Loading deadlines..." />;
  if (error && isBackendUnreachable(error)) return <BackendDown error={error} />;

  const sorted = [...items].sort((a, b) => new Date(a.due_date || a.date || a.deadline || "9999") - new Date(b.due_date || b.date || b.deadline || "9999"));
  const groups = { Overdue: [], "Due within 7 days": [], "Due within 30 days": [], Later: [] };
  sorted.forEach((d) => {
    const dateStr = d.due_date || d.date || d.deadline;
    const days = dateStr ? Math.ceil((new Date(dateStr) - new Date()) / (1000 * 60 * 60 * 24)) : Infinity;
    if (days < 0) groups.Overdue.push(d);
    else if (days <= 7) groups["Due within 7 days"].push(d);
    else if (days <= 30) groups["Due within 30 days"].push(d);
    else groups.Later.push(d);
  });

  return (
    <div>
      <SectionTitle title="Deadline Calendar & Notifications" subtitle="Track every funding deadline, grouped by urgency." />
      {error && <div className="mb-4"><ErrorState error={error} onRetry={load} /></div>}

      <form onSubmit={submit} className="mb-6 grid grid-cols-1 gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-4">
        <div>
          <label className={labelCls} htmlFor="title">Deadline title</label>
          <input id="title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. NSF CAREER submission" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="due_date">Due date</label>
          <input id="due_date" type="date" required value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="notes">Notes</label>
          <input id="notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
        </div>
        <div className="flex items-end gap-2">
          <button type="submit" disabled={saving} className={btnPrimary}>{saving ? "Saving..." : editing ? "Update" : "Add deadline"}</button>
          {editing && <button type="button" onClick={() => { setEditing(null); setForm({ title: "", due_date: "", notes: "" }); }} className={btnSecondary}>Cancel</button>}
        </div>
      </form>
      {formError && <p className="mb-4 text-sm text-red-700">{formError}</p>}

      {items.length === 0 ? (
        <EmptyState title="No deadlines tracked" hint="Add your first deadline above. Sign in first — deadlines are stored on your account." />
      ) : (
        Object.entries(groups).map(([group, list]) => list.length > 0 && (
          <section key={group} className="mb-6">
            <h2 className="mb-2 text-lg font-semibold text-gray-900">{group} ({list.length})</h2>
            <ul className="space-y-2">
              {list.map((d) => {
                const dateStr = d.due_date || d.date || d.deadline;
                const u = urgency(dateStr);
                return (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm">
                    <div>
                      <p className="font-medium text-gray-900">{d.title || d.name}</p>
                      <p className="text-sm text-gray-500">{formatDate(dateStr)}{d.notes ? ` · ${d.notes}` : ""}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${u.cls}`}>{u.label}</span>
                      <button type="button" onClick={() => startEdit(d)} className="text-sm font-medium text-primary-700 hover:underline">Edit</button>
                      <button type="button" onClick={() => remove(d.id)} className="text-sm font-medium text-red-600 hover:underline">Delete</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
