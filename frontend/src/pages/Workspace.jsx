import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  asList,
  daysUntilDeadline,
  formatAmount,
  formatDate,
  isBackendUnreachable,
  documentsApi,
  journeyApi,
  labelizeField,
} from "../lib/api";
import {
  BackendDown,
  EmptyState,
  ErrorState,
  Loading,
  SectionTitle,
  btnGhost,
  btnPrimary,
  btnSecondary,
  inputCls,
  labelCls,
} from "../components/ui";
import { SeededBadge } from "../components/OpportunityCard";

/**
 * Per-opportunity application workspace: prepare everything here
 * (checklist, daily check-ins, reminders, proposal, budget, professor
 * email draft, supervisors), then submit personally on the official
 * portal and mark it submitted with the confirmation reference.
 */

export const APPLICATION_STATUSES = [
  "draft",
  "ready",
  "submitted",
  "under review",
  "waitlisted",
  "accepted",
  "rejected",
];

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

/** Sensible next statuses from each state (current state always included). */
const NEXT_STATUSES = {
  draft: ["ready", "submitted"],
  ready: ["draft", "submitted"],
  submitted: ["under review"],
  "under review": ["waitlisted", "accepted", "rejected"],
  waitlisted: ["under review", "accepted", "rejected"],
  accepted: [],
  rejected: [],
};

const CHECKLIST_STATES = [
  ["pending", "Pending"],
  ["in_progress", "In progress"],
  ["done", "Done"],
  ["not_applicable", "Not applicable"],
];

const CHECKIN_OPTIONS = [
  ["done", "Done", "I completed today's step"],
  ["not_done", "Not done", "I could not work on it today"],
  ["stuck", "Stuck", "I need help or I am blocked"],
];

const SEVERITY_STYLE = {
  critical: "border-red-200 bg-red-50 text-red-900",
  high: "border-red-200 bg-red-50 text-red-900",
  overdue: "border-red-200 bg-red-50 text-red-900",
  medium: "border-amber-200 bg-amber-50 text-amber-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  low: "border-primary-100 bg-primary-50 text-primary-900",
  info: "border-primary-100 bg-primary-50 text-primary-900",
};

function Section({ title, subtitle, children, action }) {
  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold tracking-tight text-ink-900">{title}</h2>
          {subtitle && <p className="mt-0.5 max-w-xl text-sm leading-relaxed text-ink-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function renderRequirements(requirements) {
  if (!requirements) return null;
  if (typeof requirements === "string") return <p>{requirements}</p>;
  if (Array.isArray(requirements)) {
    return (
      <ul className="list-disc space-y-1 pl-5">
        {requirements.map((r, i) => (
          <li key={i}>{typeof r === "string" ? r : r.label || r.name || JSON.stringify(r)}</li>
        ))}
      </ul>
    );
  }
  return (
    <dl className="space-y-1.5">
      {Object.entries(requirements).map(([k, v]) => (
        <div key={k} className="flex flex-wrap gap-x-2">
          <dt className="font-semibold text-ink-800">{labelizeField(k)}:</dt>
          <dd>{Array.isArray(v) ? v.join(", ") : String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function proposalText(proposal) {
  if (!proposal) return "";
  if (typeof proposal === "string") return proposal;
  if (typeof proposal.draft === "string" && proposal.draft.trim()) return proposal.draft;
  const sections = proposal.sections;
  if (Array.isArray(sections)) {
    return sections
      .map((s) =>
        typeof s === "string" ? s : `${s.title || s.heading || ""}\n${s.content || s.body || s.text || ""}`.trim()
      )
      .filter(Boolean)
      .join("\n\n");
  }
  if (sections && typeof sections === "object") {
    return Object.entries(sections)
      .map(([k, v]) => `${labelizeField(k)}\n${typeof v === "string" ? v : JSON.stringify(v)}`)
      .join("\n\n");
  }
  return "";
}

export default function Workspace() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);

  const [checklist, setChecklist] = useState([]);
  const [checklistBusy, setChecklistBusy] = useState(false);
  const [checkins, setCheckins] = useState([]);
  const [checkinStatus, setCheckinStatus] = useState("done");
  const [checkinNote, setCheckinNote] = useState("");
  const [checkinBusy, setCheckinBusy] = useState(false);

  const [confirmationRef, setConfirmationRef] = useState("");
  const [statusBusy, setStatusBusy] = useState(false);

  const [topic, setTopic] = useState("");
  const [proposal, setProposal] = useState(null);
  const [proposalBusy, setProposalBusy] = useState(false);

  const [budgetTotal, setBudgetTotal] = useState("");
  const [budgetMonths, setBudgetMonths] = useState(12);
  const [budget, setBudget] = useState(null);
  const [budgetBusy, setBudgetBusy] = useState(false);

  const [supName, setSupName] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supPurpose, setSupPurpose] = useState("");
  const [emailDraft, setEmailDraft] = useState(null);
  const [emailBusy, setEmailBusy] = useState(false);

  const [supQuery, setSupQuery] = useState("");
  const [supervisors, setSupervisors] = useState(null);
  const [supervisorsBusy, setSupervisorsBusy] = useState(false);

  const say = (msg, isError = false) => {
    setNotice(msg);
    setNoticeIsError(isError);
  };

  const applyPayload = useCallback((payload) => {
    setData(payload);
    const app = payload?.application || {};
    setChecklist(
      (payload?.checklist || app.checklist || []).map((item) => ({
        key: item.key,
        label: item.label || labelizeField(item.key),
        status: item.status || "pending",
        note: item.note || "",
        kind: item.kind || null,
        source: item.source || null,
      }))
    );
    setCheckins(asList(payload?.checkins, "checkins"));
    if (payload?.proposal) setProposal(payload.proposal);
    if (app.budget) setBudget(app.budget);
    if (payload?.email_draft) {
      setEmailDraft(
        payload.email_draft.draft ? payload.email_draft : { draft: payload.email_draft }
      );
    }
    if (payload?.supervisor_query) setSupQuery((q) => q || payload.supervisor_query);
    if (app.confirmation_reference) setConfirmationRef(app.confirmation_reference);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      applyPayload(await journeyApi.workspace(id));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [applyPayload, id]);

  useEffect(() => {
    load();
  }, [load]);

  const application = data?.application || {};
  const opportunity = data?.opportunity || {};
  const status = String(application.status || "draft").toLowerCase();
  const deadline = application.deadline || opportunity.deadline;
  const days = daysUntilDeadline(deadline);
  const officialUrl = opportunity.source_url || opportunity.url;
  const reminders = asList(data?.reminders, "reminders");
  const nextStep = data?.next_step;

  const localProgress = useMemo(() => {
    const relevant = checklist.filter((c) => c.status !== "not_applicable");
    if (relevant.length === 0) return 0;
    return Math.round((relevant.filter((c) => c.status === "done").length / relevant.length) * 100);
  }, [checklist]);
  const progress = data?.progress_percent ?? localProgress;

  const [discoverBusy, setDiscoverBusy] = useState(false);
  const discoverRequirements = async () => {
    setDiscoverBusy(true);
    say("");
    try {
      const res = await documentsApi.discoverRequirements(id);
      if (res?.checklist) {
        setChecklist(
          res.checklist.map((item) => ({
            key: item.key,
            label: item.label || labelizeField(item.key),
            status: item.status || "pending",
            note: item.note || "",
            kind: item.kind || null,
            source: item.source || null,
          }))
        );
      }
      const missingCount = (res?.missing || []).length;
      const where =
        res?.source === "official_page"
          ? "Official website se parh kar checklist bana di hai."
          : "Official page se list nahi mil saki, standard checklist bana di hai — final list portal par confirm kar lena.";
      say(
        `${where} ${missingCount > 0 ? `${missingCount} document(s) abhi tayyar karne hain — neeche tick karte jao.` : "Saare documents vault mein tayyar hain."}`
      );
    } catch (err) {
      say(err.message || "Required documents nahi mil sake.", true);
    } finally {
      setDiscoverBusy(false);
    }
  };

  const [autoDiscoverTried, setAutoDiscoverTried] = useState(false);
  useEffect(() => {
    if (loading || autoDiscoverTried || checklist.length === 0) return;
    if (checklist.some((c) => c.kind)) return;
    setAutoDiscoverTried(true);
    discoverRequirements();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, checklist, autoDiscoverTried]);

  if (loading) return <Loading label="Opening your application workspace..." />;
  if (error && isBackendUnreachable(error)) return <BackendDown error={error} />;
  if (error) {
    return (
      <div>
        <SectionTitle eyebrow="Application workspace" title="Workspace" />
        <ErrorState error={error} onRetry={load} />
        <Link to="/applications" className={`${btnSecondary} mt-4`}>
          ← Back to my applications
        </Link>
      </div>
    );
  }
  if (!data) return <EmptyState title="Workspace not found" hint="This application may have been removed." />;

  const title = opportunity.title || application.title || "Application workspace";
  const nextOptions = [status, ...(NEXT_STATUSES[status] || [])].filter(
    (s, i, arr) => arr.indexOf(s) === i
  );

  const changeStatus = async (nextStatus, reference) => {
    setStatusBusy(true);
    say("");
    try {
      await journeyApi.setStatus(id, {
        status: nextStatus,
        confirmation_reference: reference || undefined,
      });
      await load();
      say(
        nextStatus === "submitted"
          ? "Marked as submitted. Keep your confirmation reference safe."
          : `Status updated to ${STATUS_LABELS[nextStatus] || nextStatus}.`
      );
    } catch (err) {
      say(err.message || "Could not update the status.", true);
    } finally {
      setStatusBusy(false);
    }
  };

  const saveChecklist = async () => {
    setChecklistBusy(true);
    say("");
    try {
      const payload = await journeyApi.saveChecklist(id, checklist);
      if (payload && (payload.application || payload.checklist)) applyPayload(payload);
      else await load();
      say("Checklist saved.");
    } catch (err) {
      say(err.message || "Could not save the checklist.", true);
    } finally {
      setChecklistBusy(false);
    }
  };

  const submitCheckin = async () => {
    setCheckinBusy(true);
    say("");
    try {
      const res = await journeyApi.checkin(id, {
        status: checkinStatus,
        note: checkinNote.trim() || undefined,
      });
      if (res?.checkin) {
        setCheckins((prev) => [res.checkin, ...prev.filter((c) => c.id !== res.checkin.id)]);
      } else {
        setCheckins(asList(await journeyApi.checkins(id), "checkins"));
      }
      if (res && (res.next_step || res.reminders)) {
        setData((d) => ({
          ...d,
          ...(res.next_step ? { next_step: res.next_step } : {}),
          ...(res.reminders ? { reminders: res.reminders } : {}),
        }));
      }
      setCheckinNote("");
      say("Check-in recorded. Small daily progress wins deadlines.");
    } catch (err) {
      say(err.message || "Could not record the check-in.", true);
    } finally {
      setCheckinBusy(false);
    }
  };

  const generateProposal = async () => {
    setProposalBusy(true);
    say("");
    try {
      setProposal(await journeyApi.proposal(id, { topic: topic.trim() || undefined }));
    } catch (err) {
      say(err.message || "Could not generate the proposal draft.", true);
    } finally {
      setProposalBusy(false);
    }
  };

  const generateBudget = async () => {
    setBudgetBusy(true);
    say("");
    try {
      setBudget(
        await journeyApi.budget(id, {
          total: budgetTotal === "" ? undefined : Number(budgetTotal),
          duration_months: Number(budgetMonths) || 12,
        })
      );
    } catch (err) {
      say(err.message || "Could not build the budget plan.", true);
    } finally {
      setBudgetBusy(false);
    }
  };

  const generateEmail = async () => {
    if (!supName.trim()) {
      say("Enter the professor's name first.", true);
      return;
    }
    setEmailBusy(true);
    say("");
    try {
      setEmailDraft(
        await journeyApi.emailDraft(id, {
          supervisor_name: supName.trim(),
          supervisor_email: supEmail.trim() || undefined,
          purpose: supPurpose.trim() || undefined,
        })
      );
    } catch (err) {
      say(err.message || "Could not draft the email.", true);
    } finally {
      setEmailBusy(false);
    }
  };

  const findSupervisors = async () => {
    setSupervisorsBusy(true);
    say("");
    try {
      setSupervisors(await journeyApi.supervisors(id, { query: supQuery.trim() || undefined }));
    } catch (err) {
      say(err.message || "Could not load supervisor suggestions.", true);
    } finally {
      setSupervisorsBusy(false);
    }
  };

  const sortedCheckins = [...checkins].sort(
    (a, b) => new Date(b.checkin_date || b.created_at || 0) - new Date(a.checkin_date || a.created_at || 0)
  );
  const draft = emailDraft?.draft || emailDraft;
  const supervisorList = asList(supervisors?.supervisors, "supervisors");

  return (
    <div>
      <Link to="/applications" className="text-sm font-semibold text-primary-700 hover:underline">
        ← My Applications / Workspaces
      </Link>

      {/* Header */}
      <div className="relative mt-3 overflow-hidden rounded-2xl bg-gradient-to-r from-primary-700 via-primary-600 to-violet-600 p-6 text-white shadow-pop sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-accent-400/20" aria-hidden="true" />
        <div className="relative">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-200">Application workspace</p>
          <h1 className="mt-1 max-w-3xl text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${STATUS_STYLE[status] || STATUS_STYLE.draft}`}>
              {STATUS_LABELS[status] || labelizeField(status)}
            </span>
            {opportunity.type && (
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold capitalize ring-1 ring-white/25">
                {String(opportunity.type).replace(/_/g, " ")}
              </span>
            )}
            <SeededBadge opp={opportunity} />
            {opportunity.is_link_out && (
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold ring-1 ring-white/25">
                Link-out — full details on the official site
              </span>
            )}
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-indigo-200">Deadline</dt>
              <dd className="mt-0.5 font-bold">{formatDate(deadline)}</dd>
              {days !== null && (
                <dd className={`text-xs font-semibold ${days < 0 ? "text-red-200" : days <= 14 ? "text-amber-200" : "text-emerald-200"}`}>
                  {days < 0 ? "Deadline passed" : days === 0 ? "Due today" : `${days} day${days === 1 ? "" : "s"} left`}
                </dd>
              )}
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-indigo-200">Amount</dt>
              <dd className="mt-0.5 font-bold">{formatAmount(opportunity.amount)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-indigo-200">Country</dt>
              <dd className="mt-0.5 font-bold">{opportunity.country || "Not listed"}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-indigo-200">Preparation progress</dt>
              <dd className="mt-0.5 font-bold">{Math.round(progress)}%</dd>
            </div>
          </dl>
          <div className="mt-3 max-w-md overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} aria-label={`Preparation ${Math.round(progress)}% complete`}>
            <div className="h-2.5 rounded-full bg-gradient-to-r from-accent-400 to-emerald-400 transition-all duration-500" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
          </div>

          <div className="mt-6 flex flex-wrap items-end gap-3">
            {officialUrl && (
              <a
                href={officialUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-primary-700 shadow-lg transition hover:bg-indigo-50 active:scale-[0.98]"
              >
                Apply on Official Portal ↗
              </a>
            )}
            <div>
              <label className="mb-1 block text-xs font-semibold text-indigo-100" htmlFor="status-select">
                Application status
              </label>
              <select
                id="status-select"
                value={status}
                disabled={statusBusy}
                onChange={(e) => changeStatus(e.target.value, confirmationRef.trim() || undefined)}
                className="rounded-xl border border-white/30 bg-white/10 px-3 py-2.5 text-sm font-semibold text-white shadow-sm focus:border-white focus:outline-none [&>option]:text-ink-900"
              >
                {nextOptions.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s] || labelizeField(s)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-indigo-100">
            Prepare everything in this workspace, but the actual submission happens personally by you
            on the official portal — this platform never submits on your behalf.
          </p>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className={`mt-4 rounded-xl px-4 py-3 text-sm font-medium ring-1 ${
            noticeIsError
              ? "bg-red-50 text-red-800 ring-red-200"
              : "bg-emerald-50 text-emerald-800 ring-emerald-200"
          }`}
        >
          {notice}
        </p>
      )}

      {/* Next step + mark submitted */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border-2 border-primary-100 bg-gradient-to-br from-primary-50 to-violet-50 p-5 sm:p-6">
          <p className="eyebrow">Your next step</p>
          <p className="mt-2 text-[15px] font-semibold leading-relaxed text-ink-800">
            {typeof nextStep === "string" && nextStep
              ? nextStep
              : nextStep?.message || nextStep?.label ||
                "Work through the checklist below, check in daily, and submit on the official portal before the deadline."}
          </p>
          {reminders.length > 0 && (
            <ul className="mt-4 space-y-2">
              {reminders.map((r, i) => (
                <li
                  key={`${r.kind || "reminder"}-${i}`}
                  className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${SEVERITY_STYLE[String(r.severity || "info").toLowerCase()] || SEVERITY_STYLE.info}`}
                >
                  <span className="font-bold">{labelizeField(r.kind || r.severity || "Reminder")}:</span>{" "}
                  {r.message}
                  {r.due_date && <span className="block text-xs font-semibold opacity-80">Due {formatDate(r.due_date)}{r.days_left !== undefined && r.days_left !== null ? ` · ${r.days_left} day${r.days_left === 1 ? "" : "s"} left` : ""}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <Section
          title="Submitted on the official portal?"
          subtitle="After you submit there personally, record it here with the confirmation reference the portal gave you."
        >
          {application.confirmation_reference && (
            <p className="mb-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
              ✓ Confirmation reference on file:{" "}
              <span className="font-bold">{application.confirmation_reference}</span>
            </p>
          )}
          <label className={labelCls} htmlFor="confirmation-reference">
            Confirmation reference
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="confirmation-reference"
              value={confirmationRef}
              onChange={(e) => setConfirmationRef(e.target.value)}
              placeholder="e.g. APP-2026-12345"
              className={`${inputCls} min-w-[200px] flex-1`}
            />
            <button
              type="button"
              disabled={statusBusy || status === "submitted"}
              onClick={() => changeStatus("submitted", confirmationRef.trim() || undefined)}
              className={btnPrimary}
            >
              {status === "submitted" ? "✓ Marked submitted" : statusBusy ? "Saving..." : "Mark as submitted"}
            </button>
          </div>
          {officialUrl && (
            <a href={officialUrl} target="_blank" rel="noreferrer" className={`${btnGhost} mt-2 px-0`}>
              Open the official portal ↗
            </a>
          )}
        </Section>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Daily check-in */}
        <Section
          title="Daily check-in"
          subtitle="What did you complete today? A short honest check-in keeps the deadline from sneaking up on you."
        >
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Today's progress">
            {CHECKIN_OPTIONS.map(([value, label, hint]) => (
              <button
                key={value}
                type="button"
                onClick={() => setCheckinStatus(value)}
                aria-pressed={checkinStatus === value}
                title={hint}
                className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition active:scale-[0.98] ${
                  checkinStatus === value
                    ? value === "done"
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-md shadow-emerald-600/25"
                      : value === "stuck"
                        ? "border-amber-500 bg-amber-500 text-white shadow-md shadow-amber-500/25"
                        : "border-ink-600 bg-ink-600 text-white shadow-md"
                    : "border-ink-300 bg-white text-ink-700 hover:border-primary-300 hover:bg-primary-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className={`${labelCls} mt-4`} htmlFor="checkin-note">
            Note (optional)
          </label>
          <textarea
            id="checkin-note"
            rows={2}
            value={checkinNote}
            onChange={(e) => setCheckinNote(e.target.value)}
            placeholder="e.g. Finished the statement of purpose draft; waiting for one recommendation letter."
            className={inputCls}
          />
          <button type="button" onClick={submitCheckin} disabled={checkinBusy} className={`${btnPrimary} mt-3`}>
            {checkinBusy ? "Recording..." : "Record today's check-in"}
          </button>

          <h3 className="mt-6 text-sm font-extrabold uppercase tracking-wide text-ink-700">Progress log</h3>
          {sortedCheckins.length === 0 ? (
            <p className="mt-2 text-sm text-ink-500">No check-ins yet — today is a great day to start.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {sortedCheckins.map((c, i) => (
                <li key={c.id ?? i} className="rounded-xl bg-ink-50 px-4 py-3 ring-1 ring-ink-100">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ring-1 ${
                        c.status === "done"
                          ? "bg-emerald-100 text-emerald-800 ring-emerald-200"
                          : c.status === "stuck"
                            ? "bg-amber-100 text-amber-800 ring-amber-200"
                            : "bg-ink-100 text-ink-600 ring-ink-200"
                      }`}
                    >
                      {labelizeField(c.status)}
                    </span>
                    <span className="font-semibold text-ink-700">
                      {formatDate(c.checkin_date || c.created_at)}
                    </span>
                  </div>
                  {c.note && <p className="mt-1 text-sm leading-relaxed text-ink-600">{c.note}</p>}
                  {c.next_step && (
                    <p className="mt-1 text-sm text-primary-700">
                      <span className="font-semibold">Next:</span> {c.next_step}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* Checklist */}
        <Section
          title="Document & steps checklist"
          subtitle={`Preparation is ${Math.round(localProgress)}% complete based on this checklist.`}
          action={
            <span className="flex flex-wrap gap-2">
              <button type="button" onClick={discoverRequirements} disabled={discoverBusy} className={btnSecondary}>
                {discoverBusy ? "Official website parh raha hai..." : "Required documents dhundo"}
              </button>
              <button type="button" onClick={saveChecklist} disabled={checklistBusy} className={btnPrimary}>
                {checklistBusy ? "Saving..." : "Save checklist"}
              </button>
            </span>
          }
        >
          {(() => {
            const docItems = checklist.filter((c) => c.kind);
            if (docItems.length === 0) return null;
            const ready = docItems.filter((c) => c.status === "done");
            const missing = docItems.filter((c) => c.status !== "done" && c.status !== "not_applicable");
            const allReady = missing.length === 0;
            return (
              <div className={`mb-4 rounded-2xl p-4 ring-1 ${allReady ? "bg-emerald-50 ring-emerald-200" : "bg-amber-50 ring-amber-200"}`}>
                <p className="text-sm font-extrabold text-ink-900">
                  {allReady
                    ? "✓ Admission ke liye saare documents tayyar hain — ab official portal par apply kar do."
                    : `Documents report: ${ready.length} tayyar, ${missing.length} abhi baqi hain.`}
                </p>
                {ready.length > 0 && (
                  <p className="mt-1 text-sm text-emerald-800">
                    Tayyar: {ready.map((c) => c.label).join(", ")}
                  </p>
                )}
                {missing.length > 0 && (
                  <p className="mt-1 text-sm text-amber-900">
                    Ye wala bhi tayyar kar lo: {missing.map((c) => c.label).join(", ")} —{" "}
                    <Link to="/documents" className="font-bold underline">Document Vault</Link> mein upload karke yahan tick kar do.
                  </p>
                )}
                {allReady && officialUrl && (
                  <a href={officialUrl} target="_blank" rel="noreferrer" className={`${btnPrimary} mt-3 inline-block`}>
                    Official portal par apply karo →
                  </a>
                )}
              </div>
            );
          })()}
          <div className="mb-4 overflow-hidden rounded-full bg-ink-100 ring-1 ring-ink-200/70" role="progressbar" aria-valuenow={localProgress} aria-valuemin={0} aria-valuemax={100} aria-label={`Checklist ${localProgress}% complete`}>
            <div className="h-2.5 rounded-full bg-gradient-to-r from-primary-600 via-violet-500 to-accent-500 transition-all duration-500" style={{ width: `${localProgress}%` }} />
          </div>
          {checklist.length === 0 ? (
            <p className="text-sm text-ink-500">
              No checklist was returned for this workspace yet. Reload the page, or check the official
              portal for the required documents.
            </p>
          ) : (
            <ul className="space-y-3">
              {checklist.map((item, i) => (
                <li key={item.key || i} className="rounded-xl bg-ink-50 px-4 py-3 ring-1 ring-ink-100">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className={`text-sm font-semibold ${item.status === "done" ? "text-emerald-800 line-through decoration-emerald-300" : "text-ink-800"}`}>
                      {item.status === "done" ? "✓ " : ""}
                      {item.label}
                      {item.source === "official_page" && (
                        <span className="ml-2 rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-bold text-primary-700 ring-1 ring-primary-200">
                          official page se
                        </span>
                      )}
                      {item.source === "standard" && (
                        <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200">
                          standard list
                        </span>
                      )}
                    </p>
                    <select
                      value={item.status}
                      aria-label={`Status of ${item.label}`}
                      onChange={(e) =>
                        setChecklist((prev) =>
                          prev.map((c, j) => (j === i ? { ...c, status: e.target.value } : c))
                        )
                      }
                      className="rounded-lg border border-ink-300 bg-white px-2.5 py-1.5 text-sm font-medium text-ink-700 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
                    >
                      {!CHECKLIST_STATES.some(([v]) => v === item.status) && (
                        <option value={item.status}>{labelizeField(item.status)}</option>
                      )}
                      {CHECKLIST_STATES.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    value={item.note || ""}
                    aria-label={`Note for ${item.label}`}
                    onChange={(e) =>
                      setChecklist((prev) =>
                        prev.map((c, j) => (j === i ? { ...c, note: e.target.value } : c))
                      )
                    }
                    placeholder="Note (optional) — e.g. requested from university office"
                    className="mt-2 w-full rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-sm text-ink-700 placeholder:text-ink-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
                  />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {/* Requirements */}
      {opportunity.requirements && (
        <div className="mt-6">
          <Section
            title="Requirements from the opportunity"
            subtitle="As listed by the source. Always confirm the final list on the official portal."
          >
            <div className="text-sm leading-relaxed text-ink-700">
              {renderRequirements(opportunity.requirements)}
            </div>
            {opportunity.description && (
              <p className="mt-4 border-t border-ink-100 pt-4 text-sm leading-relaxed text-ink-600">
                {opportunity.description}
              </p>
            )}
            <p className="mt-3 text-xs text-ink-400">
              Source: {opportunity.source || opportunity.source_name || "Unknown source"} · Verified:{" "}
              {opportunity.verified_at ? formatDate(opportunity.verified_at) : "not verified"}
              {opportunity.note && !/^seeded on/i.test(String(opportunity.note).trim())
                ? ` · ${opportunity.note}`
                : ""}
            </p>
          </Section>
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Proposal */}
        <Section
          title="Proposal draft"
          subtitle="Generate a structured first draft from your profile. Edit it into your own words before using it."
        >
          <label className={labelCls} htmlFor="proposal-topic">
            Proposal topic (optional)
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="proposal-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Leave empty to use your research interests"
              className={`${inputCls} min-w-[200px] flex-1`}
            />
            <button type="button" onClick={generateProposal} disabled={proposalBusy} className={btnPrimary}>
              {proposalBusy ? "Generating..." : proposal ? "Regenerate draft" : "Generate draft"}
            </button>
          </div>
          {proposal && (
            <div className="mt-4">
              <p className="text-xs font-semibold text-ink-500">
                {proposal.topic ? `Topic: ${proposal.topic} · ` : ""}
                {proposal.generated_by ? `Generated by: ${proposal.generated_by} · ` : ""}
                {proposal.literature_count !== undefined && proposal.literature_count !== null
                  ? `Literature sources used: ${proposal.literature_count}`
                  : ""}
              </p>
              {proposalText(proposal) ? (
                <div className="mt-2 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl bg-ink-50 px-4 py-3 text-sm leading-relaxed text-ink-700 ring-1 ring-ink-100">
                  {proposalText(proposal)}
                </div>
              ) : (
                <p className="mt-2 text-sm text-ink-500">The draft came back empty — try a more specific topic.</p>
              )}
            </div>
          )}
        </Section>

        {/* Budget */}
        <Section
          title="Budget planner"
          subtitle="Split a total amount across the months of the programme or project."
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="budget-total">Total amount (optional)</label>
              <input
                id="budget-total"
                type="number"
                min="0"
                value={budgetTotal}
                onChange={(e) => setBudgetTotal(e.target.value)}
                placeholder="e.g. 30000"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="budget-months">Duration (months)</label>
              <input
                id="budget-months"
                type="number"
                min="1"
                value={budgetMonths}
                onChange={(e) => setBudgetMonths(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <button type="button" onClick={generateBudget} disabled={budgetBusy} className={`${btnPrimary} mt-3`}>
            {budgetBusy ? "Planning..." : budget ? "Rebuild budget" : "Build budget plan"}
          </button>
          {budget && (
            <div className="mt-4">
              <p className="text-sm font-semibold text-ink-800">
                Total: {budget.currency ? `${budget.currency} ` : ""}
                {typeof budget.total === "number" ? budget.total.toLocaleString("en-US") : budget.total ?? "—"}
                {budget.duration_months ? ` over ${budget.duration_months} months` : ""}
              </p>
              {Array.isArray(budget.lines) && budget.lines.length > 0 && (
                <table className="mt-3 w-full text-sm">
                  <thead>
                    <tr className="border-b border-ink-200 text-left text-xs uppercase tracking-wide text-ink-400">
                      <th className="py-2 pr-3 font-semibold">Category</th>
                      <th className="py-2 pr-3 font-semibold">Amount</th>
                      <th className="py-2 font-semibold">Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {budget.lines.map((line, i) => (
                      <tr key={i} className="border-b border-ink-100">
                        <td className="py-2 pr-3 font-semibold text-ink-800">{labelizeField(line.category)}</td>
                        <td className="py-2 pr-3 text-ink-700">
                          {typeof line.amount === "number" ? line.amount.toLocaleString("en-US") : line.amount}
                        </td>
                        <td className="py-2 text-ink-500">{line.note || ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {budget.note && <p className="mt-3 text-sm leading-relaxed text-ink-500">{budget.note}</p>}
            </div>
          )}
        </Section>

        {/* Professor email draft */}
        <Section
          title="Professor email draft"
          subtitle="A polite first-contact draft you can personalise. Draft only — nothing is sent from here."
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="supervisor-name">Professor name</label>
              <input id="supervisor-name" value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Prof. Jane Smith" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="supervisor-email">Professor email (optional)</label>
              <input id="supervisor-email" type="email" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} placeholder="j.smith@university.edu" className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls} htmlFor="email-purpose">Purpose (optional)</label>
              <input id="email-purpose" value={supPurpose} onChange={(e) => setSupPurpose(e.target.value)} placeholder="e.g. Ask about supervision for this scholarship" className={inputCls} />
            </div>
          </div>
          <button type="button" onClick={generateEmail} disabled={emailBusy} className={`${btnPrimary} mt-3`}>
            {emailBusy ? "Drafting..." : "Generate email draft"}
          </button>
          {draft && (draft.subject || draft.body) && (
            <div className="mt-4 rounded-xl bg-ink-50 px-4 py-3 ring-1 ring-ink-100">
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                Draft only — not sent
              </span>
              {draft.subject && (
                <p className="mt-3 text-sm text-ink-800">
                  <span className="font-bold">Subject:</span> {draft.subject}
                </p>
              )}
              {draft.body && (
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-700">{draft.body}</p>
              )}
              {emailDraft?.note && <p className="mt-3 text-xs leading-relaxed text-ink-500">{emailDraft.note}</p>}
              <button
                type="button"
                className={`${btnGhost} mt-2 px-0`}
                onClick={() => {
                  const text = `${draft.subject ? `Subject: ${draft.subject}\n\n` : ""}${draft.body || ""}`;
                  if (navigator.clipboard) {
                    navigator.clipboard.writeText(text).then(
                      () => say("Email draft copied — paste it into your own email and personalise it before sending."),
                      () => say("Could not copy automatically; select the text and copy it manually.", true)
                    );
                  }
                }}
              >
                Copy draft
              </button>
            </div>
          )}
        </Section>

        {/* Supervisors */}
        <Section
          title="Supervisor suggestions"
          subtitle="Possible supervisors for this opportunity, with sources shown honestly."
        >
          <label className={labelCls} htmlFor="supervisor-query">Search query (optional)</label>
          <div className="flex flex-wrap gap-2">
            <input
              id="supervisor-query"
              value={supQuery}
              onChange={(e) => setSupQuery(e.target.value)}
              placeholder="e.g. machine learning medical imaging"
              className={`${inputCls} min-w-[200px] flex-1`}
            />
            <button type="button" onClick={findSupervisors} disabled={supervisorsBusy} className={btnPrimary}>
              {supervisorsBusy ? "Searching..." : "Find supervisors"}
            </button>
          </div>
          {supervisors && (
            <div className="mt-4">
              {supervisorList.length === 0 ? (
                <p className="text-sm leading-relaxed text-ink-500">
                  No supervisor suggestions were returned. Try a broader query, or search the
                  Supervisor Discovery page.
                </p>
              ) : (
                <ul className="space-y-3">
                  {supervisorList.map((s, i) => {
                    const name = s.name || s.full_name || "Unnamed researcher";
                    const url = s.url || s.profile_url || s.orcid_url || (s.orcid ? `https://orcid.org/${s.orcid}` : null);
                    return (
                      <li key={s.id || s.orcid || i} className="rounded-xl bg-ink-50 px-4 py-3 ring-1 ring-ink-100">
                        <p className="font-bold text-ink-900">
                          {url ? (
                            <a href={url} target="_blank" rel="noreferrer" className="text-primary-700 hover:underline">
                              {name} ↗
                            </a>
                          ) : (
                            name
                          )}
                        </p>
                        <p className="mt-0.5 text-sm text-ink-600">
                          {[s.institution || s.affiliation, s.country, s.email].filter(Boolean).join(" · ")}
                        </p>
                        {(s.topics || s.interests || s.research_areas) && (
                          <p className="mt-1 text-sm text-ink-500">
                            {Array.isArray(s.topics || s.interests || s.research_areas)
                              ? (s.topics || s.interests || s.research_areas).join(", ")
                              : s.topics || s.interests || s.research_areas}
                          </p>
                        )}
                        <button
                          type="button"
                          className={`${btnGhost} mt-1 px-0`}
                          onClick={() => {
                            setSupName(name);
                            if (s.email) setSupEmail(s.email);
                            say(`Professor ${name} added to the email draft form above.`);
                          }}
                        >
                          Use in email draft
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {Array.isArray(supervisors.sources) && supervisors.sources.length > 0 && (
                <p className="mt-3 text-xs leading-relaxed text-ink-400">
                  Sources:{" "}
                  {supervisors.sources
                    .map((s) => (typeof s === "string" ? s : `${s.name || s.source || "source"}${s.status ? ` (${s.status})` : ""}`))
                    .join(" · ")}
                </p>
              )}
              {supervisors.note && (
                <p className="mt-2 text-sm leading-relaxed text-ink-500">{supervisors.note}</p>
              )}
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}
