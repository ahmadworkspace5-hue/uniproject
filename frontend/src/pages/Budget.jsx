import { useState } from "react";
import { isBackendUnreachable, proposalApi } from "../lib/api";
import { BackendDown, ErrorState, SectionTitle, btnPrimary, btnSecondary, inputCls, labelCls } from "../components/ui";

const EMPTY_LINE = { label: "", amount: "", notes: "" };

export default function Budget() {
  const [proposalId, setProposalId] = useState("");
  const [lines, setLines] = useState([
    { label: "Personnel", amount: "0", notes: "Research assistant" },
    { label: "Equipment", amount: "0", notes: "" },
    { label: "Travel", amount: "0", notes: "Conference travel" },
    { label: "Consumables", amount: "0", notes: "" },
  ]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const total = lines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);

  const setLine = (i, key, value) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [key]: value } : l)));
  const addLine = () => setLines((ls) => [...ls, { ...EMPTY_LINE }]);
  const removeLine = (i) => setLines((ls) => ls.filter((_, j) => j !== i));

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const payload = {
        proposal_id: proposalId || undefined,
        lines: lines.map((l) => ({ label: l.label, amount: Number(l.amount) || 0, notes: l.notes })),
        total,
      };
      const res = await proposalApi.budget(payload);
      setResult(res);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  const serverTotal = result?.total ?? result?.budget?.total ?? result?.grand_total;

  return (
    <div>
      <SectionTitle title="Research Budget Planner" subtitle="Build a line-item budget for a proposal. Totals update as you edit." />
      <form onSubmit={submit} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-4 max-w-md">
          <label className={labelCls} htmlFor="proposalId">Proposal ID (optional)</label>
          <input id="proposalId" value={proposalId} onChange={(e) => setProposalId(e.target.value)} placeholder="Link this budget to a generated proposal" className={inputCls} />
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-gray-500">
              <th className="py-2 pr-2 font-medium">Budget line</th>
              <th className="w-32 py-2 pr-2 font-medium">Amount (USD)</th>
              <th className="py-2 pr-2 font-medium">Notes</th>
              <th className="w-10 py-2" />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} className="border-b border-gray-100">
                <td className="py-2 pr-2"><input value={l.label} onChange={(e) => setLine(i, "label", e.target.value)} placeholder="e.g. Personnel" className={inputCls} /></td>
                <td className="py-2 pr-2"><input type="number" min="0" step="0.01" value={l.amount} onChange={(e) => setLine(i, "amount", e.target.value)} className={inputCls} /></td>
                <td className="py-2 pr-2"><input value={l.notes} onChange={(e) => setLine(i, "notes", e.target.value)} className={inputCls} /></td>
                <td className="py-2"><button type="button" onClick={() => removeLine(i)} className="text-red-600 hover:underline" aria-label="Remove line">Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={addLine} className={btnSecondary}>Add budget line</button>
          <p className="text-lg font-bold text-gray-900">Total: ${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
        </div>
        <button type="submit" disabled={loading} className={`${btnPrimary} mt-4`}>{loading ? "Validating..." : "Validate budget with backend"}</button>
      </form>
      {error && isBackendUnreachable(error) ? <div className="mt-4"><BackendDown error={error} /></div> : error ? <div className="mt-4"><ErrorState error={error} /></div> : null}
      {result && (
        <div className="mt-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-gray-900">Backend budget result</h2>
          {serverTotal !== undefined && <p className="mt-1 text-sm text-gray-700">Server total: ${Number(serverTotal).toLocaleString("en-US")}</p>}
          {result.notes && <p className="mt-1 text-sm text-gray-700">{result.notes}</p>}
          {result.warnings && Array.isArray(result.warnings) && result.warnings.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-sm text-amber-800">{result.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          )}
          {!serverTotal && !result.warnings && <p className="mt-1 text-sm text-gray-600">Budget accepted by the backend.</p>}
        </div>
      )}
    </div>
  );
}
