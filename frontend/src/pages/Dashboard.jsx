import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { asList, formatDate, isBackendUnreachable, journeyApi, labelizeField, opportunitiesApi, sourcesApi, deadlinesApi } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useMyApplications } from "../lib/useApplications";
import { BackendDown, EmptyState, ErrorState, SectionTitle, SkeletonCards, StatCard, btnPrimary, btnSecondary } from "../components/ui";
import { OpportunityCard, SourceStatusCard } from "../components/OpportunityCard";
import { CompletenessBar } from "./Profile";

const REMINDER_STYLE = {
  critical: "border-red-200 bg-red-50 text-red-900",
  high: "border-red-200 bg-red-50 text-red-900",
  overdue: "border-red-200 bg-red-50 text-red-900",
  medium: "border-amber-200 bg-amber-50 text-amber-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  low: "border-primary-100 bg-primary-50 text-primary-900",
  info: "border-primary-100 bg-primary-50 text-primary-900",
};

/**
 * Journey panel: where the signed-in student is in the flow
 * (profile -> confirm -> matches -> workspace) and what to do next.
 * Renders nothing when signed out or when the journey status cannot
 * be loaded, so the rest of the dashboard is never blocked by it.
 */
function JourneyPanel() {
  const { user } = useAuth();
  const [status, setStatus] = useState(null);
  const [reminders, setReminders] = useState([]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    journeyApi
      .status()
      .then((s) => {
        if (!cancelled) setStatus(s);
      })
      .catch(() => {});
    journeyApi
      .reminders()
      .then((r) => {
        if (!cancelled) setReminders(asList(r, "reminders").slice(0, 3));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user || !status) return null;

  const completeness = status.completeness || null;
  const percent = completeness ? Math.round(completeness.percent ?? 0) : 0;
  const ready = Boolean(completeness?.ready);
  const confirmed = Boolean(status.profile_confirmed);
  const applicationsCount = status.applications_count ?? 0;

  let cta;
  if (!status.has_profile || !ready) {
    cta = { to: "/profile", label: status.has_profile ? "Complete your profile →" : "Start your profile →" };
  } else if (!confirmed) {
    cta = { to: "/profile", label: "Review & confirm your profile →" };
  } else if (applicationsCount > 0) {
    cta = { to: "/applications", label: "Open your application workspaces →" };
  } else {
    cta = { to: "/my-matches", label: "View my matches →" };
  }

  const nextAction = !status.has_profile
        ? "Complete your detailed profile so we can find opportunities that genuinely fit you."
        : !ready
          ? "Add the missing profile details to unlock your personalized matches."
          : !confirmed
            ? "Read what we understood about you and confirm it to unlock your matches."
            : applicationsCount > 0
              ? "Keep preparing in your application workspaces and check in daily."
              : "Your profile is confirmed — see your Best Match and Partial Match groups.";

  return (
    <section className="card mb-6 overflow-hidden">
      <div className="h-1 bg-gradient-to-r from-primary-600 via-violet-500 to-accent-500" aria-hidden="true" />
      <div className="grid grid-cols-1 gap-6 p-5 sm:p-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <p className="eyebrow">Your journey</p>
          <h2 className="mt-1 text-lg font-extrabold tracking-tight text-ink-900">{nextAction}</h2>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="min-w-[200px] flex-1">
              <p className="mb-1.5 text-sm font-semibold text-ink-700">
                Profile {percent}% complete
                {confirmed ? (
                  <span className="ml-2 font-bold text-emerald-700">✓ Confirmed</span>
                ) : (
                  <span className="ml-2 font-medium text-amber-700">Not confirmed yet</span>
                )}
              </p>
              <CompletenessBar completeness={completeness} size="lg" />
            </div>
            <div className="text-sm text-ink-600">
              <p>
                <span className="text-xl font-extrabold text-ink-900">{applicationsCount}</span>{" "}
                application workspace{applicationsCount === 1 ? "" : "s"}
              </p>
              <p>
                <span className="text-xl font-extrabold text-ink-900">{status.reminders_count ?? reminders.length}</span>{" "}
                reminder{(status.reminders_count ?? reminders.length) === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to={cta.to} className={btnPrimary}>
              {cta.label}
            </Link>
            {confirmed && applicationsCount > 0 && (
              <Link to="/my-matches" className={btnSecondary}>
                View my matches
              </Link>
            )}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-ink-700">Reminders</h3>
          {reminders.length === 0 ? (
            <p className="mt-2 text-sm leading-relaxed text-ink-500">
              No reminders right now. Start an application from your matches and deadline reminders
              will appear here.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {reminders.map((r, i) => (
                <li
                  key={`${r.application_id || "reminder"}-${i}`}
                  className={`rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed ${REMINDER_STYLE[String(r.severity || "info").toLowerCase()] || REMINDER_STYLE.info}`}
                >
                  {r.application_id ? (
                    <Link to={`/workspace/${encodeURIComponent(r.application_id)}`} className="font-bold hover:underline">
                      {r.application_title || "Application"}
                    </Link>
                  ) : (
                    <span className="font-bold">{r.application_title || labelizeField(r.kind || "Reminder")}</span>
                  )}
                  <span className="block">{r.message}</span>
                  {r.due_date && (
                    <span className="block text-xs font-semibold opacity-80">
                      Due {formatDate(r.due_date)}
                      {r.days_left !== undefined && r.days_left !== null
                        ? ` · ${r.days_left} day${r.days_left === 1 ? "" : "s"} left`
                        : ""}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

export default function Dashboard() {
  const [opps, setOpps] = useState([]);
  const [sources, setSources] = useState([]);
  const [deadlines, setDeadlines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [deadlineError, setDeadlineError] = useState(null);
  const { byOppId, refresh: refreshApps } = useMyApplications();
  const { user } = useAuth();

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    // Each section fills in as soon as its own call returns, so one
    // slow endpoint can never hold the whole dashboard hostage.
    opportunitiesApi
      .list({ limit: 6 })
      .then((res) => setOpps(asList(res, "opportunities").slice(0, 6)))
      .catch((err) => setError(err))
      .finally(() => setLoading(false));
    sourcesApi
      .list()
      .then((res) => setSources(asList(res, "sources")))
      .catch(() => {});
    deadlinesApi
      .list()
      .then((res) => setDeadlines(asList(res, "deadlines")))
      .catch((err) => setDeadlineError(err));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div>
        <SectionTitle eyebrow="Overview" title="Overview Dashboard" subtitle="Loading your journey, deadlines and verified opportunities..." />
        <SkeletonCards count={3} />
      </div>
    );
  }
  if (error && isBackendUnreachable(error)) return <BackendDown error={error} />;
  if (error) return <ErrorState error={error} onRetry={load} />;

  const verified = sources.filter((s) => String(s.status).toLowerCase() === "verified").length;
  const upcoming = [...deadlines]
    .filter((d) => d.due_date || d.date || d.deadline)
    .sort((a, b) => new Date(a.due_date || a.date || a.deadline) - new Date(b.due_date || b.date || b.deadline))
    .slice(0, 5);
  const openOpps = opps.filter((o) => !o.deadline || new Date(o.deadline) >= new Date()).length;

  return (
    <div>
      <SectionTitle
        eyebrow="Overview"
        title={user ? `Welcome back, ${String(user.name || user.email).split(" ")[0]}` : "Overview Dashboard"}
        subtitle="Verified funding opportunities, your deadlines, and the live status of every data source."
      />

      <div className="mb-6 flex flex-wrap gap-2">
        {[
          { to: "/profile", label: "My Profile" },
          { to: "/my-matches", label: "My Matches" },
          { to: "/opportunities", label: "Funding Explorer" },
          { to: "/scholarships", label: "Scholarships" },
          { to: "/deadlines", label: "Deadlines" },
          { to: "/orchestrator", label: "Research Orchestrator" },
        ].map((a) => (
          <Link
            key={a.to}
            to={a.to}
            className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-ink-700 shadow-sm ring-1 ring-ink-200 transition hover:-translate-y-0.5 hover:text-primary-700 hover:ring-primary-300"
          >
            {a.label} →
          </Link>
        ))}
      </div>

      <JourneyPanel />

      <div className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-r from-primary-700 via-primary-600 to-violet-600 p-6 text-white shadow-pop sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-accent-400/20" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="text-xl font-extrabold tracking-tight">Autonomous research plan</h2>
            <p className="mt-1 text-sm leading-relaxed text-indigo-100">
              Describe a research goal and the orchestrator combines discovery, matching, eligibility and outreach into one plan.
            </p>
          </div>
          <Link to="/orchestrator" className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-primary-700 shadow-lg transition hover:bg-indigo-50 active:scale-[0.98]">
            Run research plan →
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon="◎" label="Opportunities listed" value={opps.length} hint="Latest from the backend" accent />
        <StatCard icon="✓" label="Open opportunities" value={openOpps} hint="Deadline not yet passed" />
        <StatCard icon="⬢" label="Verified sources" value={`${verified} / ${sources.length}`} hint="Live feeds checked" />
        <StatCard icon="◷" label="Your deadlines" value={deadlines.length} hint="Tracked in Deadline Calendar" />
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-extrabold tracking-tight text-ink-900">Recent opportunities</h2>
            <Link to="/opportunities" className="text-sm font-semibold text-primary-700 hover:underline">View all →</Link>
          </div>
          {opps.length === 0 ? (
            <EmptyState title="No opportunities returned" hint="The backend returned no listings. Try the Funding Explorer or check the source status below." />
          ) : (
            <div className="space-y-4">
              {opps.map((o, i) => (
                <OpportunityCard
                  key={o.id || o._id || i}
                  opp={o}
                  existingApplication={byOppId[String(o.id || o._id)]}
                  onApplied={refreshApps}
                />
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-extrabold tracking-tight text-ink-900">Upcoming deadlines</h2>
            <Link to="/deadlines" className="text-sm font-semibold text-primary-700 hover:underline">All deadlines →</Link>
          </div>
          {deadlineError ? (
            <p className="card px-4 py-3 text-sm leading-relaxed text-ink-600">
              Sign in to see your deadlines ({deadlineError.message}).
            </p>
          ) : upcoming.length === 0 ? (
            <EmptyState title="No upcoming deadlines" hint="Add deadlines from the Deadline Calendar page." />
          ) : (
            <ul className="space-y-2">
              {upcoming.map((d, i) => (
                <li key={d.id || i} className="card card-hover px-4 py-3 text-sm">
                  <p className="font-bold text-ink-900">{d.title || d.name || "Deadline"}</p>
                  <p className="mt-0.5 font-medium text-accent-600">{formatDate(d.due_date || d.date || d.deadline)}</p>
                </li>
              ))}
            </ul>
          )}

          <h2 className="mb-3 mt-8 text-lg font-extrabold tracking-tight text-ink-900">Source status</h2>
          {sources.length === 0 ? (
            <EmptyState title="No source status available" hint="The backend did not return source information." />
          ) : (
            <div className="space-y-3">
              {sources.map((s, i) => <SourceStatusCard key={s.name || i} source={s} />)}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
