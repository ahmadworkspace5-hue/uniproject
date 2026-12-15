import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  daysUntilDeadline,
  formatAmount,
  formatDate,
  isBackendUnreachable,
  journeyApi,
  labelizeField,
} from "../lib/api";
import {
  BackendDown,
  EmptyState,
  ErrorState,
  SectionTitle,
  SkeletonCards,
  btnGhost,
  btnPrimary,
  btnSecondary,
  inputCls,
  labelCls,
} from "../components/ui";
import { CompletenessBar } from "./Profile";
import { PastAwardBadge, SeededBadge, isPastAward } from "../components/OpportunityCard";

/**
 * Personalized, grouped matches. Locked until the profile is complete
 * enough AND the student has confirmed the "what I understood" summary.
 * Opportunities that do not fit stay hidden until the student explicitly
 * chooses to explore beyond their profile.
 */

function scoreStyle(score) {
  if (score === null || score === undefined) return "bg-ink-100 text-ink-600 ring-ink-200";
  if (score >= 75) return "bg-emerald-100 text-emerald-800 ring-emerald-200";
  if (score >= 50) return "bg-amber-100 text-amber-800 ring-amber-200";
  return "bg-red-100 text-red-800 ring-red-200";
}

const ELIGIBILITY = {
  eligible: { label: "Eligible", cls: "bg-emerald-100 text-emerald-800 ring-emerald-200" },
  not_eligible: { label: "Not eligible", cls: "bg-red-100 text-red-800 ring-red-200" },
  unknown: { label: "Eligibility unknown", cls: "bg-ink-100 text-ink-600 ring-ink-200" },
};

function ScoreRing({ score }) {
  const value = Math.max(0, Math.min(100, Math.round(score)));
  const r = 16;
  const circumference = 2 * Math.PI * r;
  const color = value >= 75 ? "#059669" : value >= 50 ? "#d97706" : "#dc2626";
  return (
    <span
      className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center"
      title={`How well this matches your confirmed profile: ${value}%`}
      role="img"
      aria-label={`${value}% match`}
    >
      <svg className="h-11 w-11 -rotate-90" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r={r} fill="none" stroke="#e2e8f0" strokeWidth="4" />
        <circle
          cx="20" cy="20" r={r} fill="none" stroke={color} strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - value / 100)}
        />
      </svg>
      <span className="absolute text-[11px] font-extrabold text-ink-900">{value}%</span>
    </span>
  );
}

function MatchCard({ item, onRemove, index = 0 }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const match = item.match || {};
  const eligibility = ELIGIBILITY[match.eligibility?.result] || ELIGIBILITY.unknown;
  const days = daysUntilDeadline(item.deadline);
  const sourceUrl = item.source_url || item.url;

  const startApplication = async () => {
    setBusy("start");
    setError("");
    try {
      const payload = await journeyApi.startApplication(item.id);
      const appId = payload?.application?.id ?? payload?.application_id ?? payload?.id;
      if (appId === undefined || appId === null) {
        throw new Error("The workspace was created but no application id was returned.");
      }
      navigate(`/workspace/${encodeURIComponent(appId)}`);
    } catch (err) {
      setError(err.message || "Could not start the application workspace.");
    } finally {
      setBusy("");
    }
  };

  const feedback = async (action) => {
    setBusy(action);
    setError("");
    try {
      await journeyApi.feedback({ opportunity_id: item.id, action });
      if (action === "rejected") onRemove(item.id);
      else setSaved(true);
    } catch (err) {
      setError(err.message || "Could not save your feedback.");
    } finally {
      setBusy("");
    }
  };

  return (
    <article
      className="card card-hover card-in flex flex-col p-5"
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-bold leading-snug text-ink-900">
          {item.id ? (
            <Link to={`/grants/${encodeURIComponent(item.id)}`} className="transition hover:text-primary-700 hover:underline">
              {item.title || "Untitled opportunity"}
            </Link>
          ) : (
            item.title || "Untitled opportunity"
          )}
        </h3>
        {match.score !== undefined && match.score !== null && (
          <ScoreRing score={match.score} />
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {item.type && (
          <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-bold capitalize text-primary-700 ring-1 ring-primary-100">
            {String(item.type).replace(/_/g, " ")}
          </span>
        )}
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${eligibility.cls}`}>
          {eligibility.label}
        </span>
        <PastAwardBadge opp={item} />
        <SeededBadge opp={item} />
        {item.is_link_out && (
          <span
            className="rounded-full bg-ink-100 px-2.5 py-0.5 text-xs font-semibold text-ink-600 ring-1 ring-ink-200"
            title="Full details live on the official site, not here"
          >
            Link-out — details on official site
          </span>
        )}
        {days !== null &&
          (days < 0 ? (
            <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-red-200">
              Deadline passed
            </span>
          ) : (
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                days <= 14
                  ? "bg-amber-100 text-amber-800 ring-amber-200"
                  : "bg-emerald-100 text-emerald-800 ring-emerald-200"
              }`}
            >
              {days} day{days === 1 ? "" : "s"} left
            </span>
          ))}
      </div>

      <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-ink-500">
        {item.description || "No description provided by the source."}
      </p>

      {Array.isArray(match.reasons) && match.reasons.length > 0 && (
        <div className="mt-3 rounded-xl bg-primary-50/70 px-4 py-3 ring-1 ring-primary-100">
          <p className="text-xs font-bold uppercase tracking-wide text-primary-700">Why this matches you</p>
          <ul className="mt-1.5 space-y-1 text-sm leading-relaxed text-ink-700">
            {match.reasons.map((r, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-primary-600" aria-hidden="true">✓</span>
                <span>{typeof r === "string" ? r : JSON.stringify(r)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {match.eligibility?.summary && (
        <p className="mt-3 text-sm leading-relaxed text-ink-600">
          <span className="font-semibold text-ink-800">Eligibility:</span> {match.eligibility.summary}
        </p>
      )}
      {Array.isArray(match.eligibility?.criteria) && match.eligibility.criteria.length > 0 && (
        <details className="mt-2 text-sm text-ink-600">
          <summary className="cursor-pointer font-semibold text-primary-700 hover:underline">
            Eligibility criteria checked
          </summary>
          <ul className="mt-2 space-y-1.5">
            {match.eligibility.criteria.map((c, i) => (
              <li key={i} className="rounded-lg bg-ink-50 px-3 py-2 ring-1 ring-ink-100">
                {typeof c === "string"
                  ? c
                  : [c.criterion || c.label || c.name, c.detail || c.message, c.met === true ? "Met" : c.met === false ? "Not met" : c.status]
                      .filter(Boolean)
                      .join(" — ") || JSON.stringify(c)}
              </li>
            ))}
          </ul>
        </details>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-ink-100 pt-4 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Deadline</dt>
          <dd className="mt-0.5 font-semibold text-ink-900">{formatDate(item.deadline)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Amount</dt>
          <dd className="mt-0.5 font-semibold text-ink-900">{formatAmount(item.amount)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Country</dt>
          <dd className="mt-0.5 font-semibold text-ink-900">{item.country || "Not listed"}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Funder</dt>
          <dd className="mt-0.5 truncate font-semibold text-ink-900" title={item.funder || ""}>
            {item.funder || "Not listed"}
          </dd>
        </div>
      </dl>

      <p className="mt-3 text-xs text-ink-400">
        Verified: {item.verified_at ? formatDate(item.verified_at) : "not verified"} · Source:{" "}
        {item.source || item.source_name || "Unknown source"}
        {item.note && !/^seeded on/i.test(String(item.note).trim()) ? ` · ${item.note}` : ""}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-4">
        {isPastAward(item) ? (
          <Link to="/supervisors" className={btnPrimary}>
            Find supervisors in this field
          </Link>
        ) : (
          <button type="button" onClick={startApplication} disabled={busy !== ""} className={btnPrimary}>
            {busy === "start" ? "Opening workspace..." : "Start Application"}
          </button>
        )}
        {sourceUrl && (
          <a href={sourceUrl} target="_blank" rel="noreferrer" className={btnGhost}>
            Official source ↗
          </a>
        )}
        <button
          type="button"
          onClick={() => feedback("saved")}
          disabled={busy !== "" || saved}
          className={btnGhost}
        >
          {saved ? "✓ Saved" : busy === "saved" ? "Saving..." : "Save for later"}
        </button>
        <button
          type="button"
          onClick={() => feedback("rejected")}
          disabled={busy !== ""}
          className="inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-ink-500 transition hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === "rejected" ? "Removing..." : "Not interested"}
        </button>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-400">
        “Start Application” opens your preparation workspace here. The actual submission happens
        personally on the official portal.
      </p>
      {error && <p className="mt-2 text-sm font-medium text-red-700" role="alert">{error}</p>}
    </article>
  );
}

function GroupSection({ title, subtitle, items, emptyTitle, emptyHint, accent, onRemove }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-ink-900">
          <span className={`h-2.5 w-2.5 rounded-full ${accent}`} aria-hidden="true" />
          {title}
        </h2>
        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-ink-600 ring-1 ring-ink-200">
          {items.length}
        </span>
        <p className="w-full text-sm text-ink-500">{subtitle}</p>
      </div>
      {items.length === 0 ? (
        <EmptyState title={emptyTitle} hint={emptyHint} />
      ) : (
        <div className="space-y-4">
          {items.map((item, i) => (
            <MatchCard key={item.id ?? i} item={item} onRemove={onRemove} index={i} />
          ))}
        </div>
      )}
    </section>
  );
}

function sourceLine(source) {
  if (typeof source === "string") return { name: source, label: null, cls: "" };
  const name = source.name || source.source || "Unknown source";
  const status = String(source.status || "").toLowerCase();
  const count = source.count ?? source.results ?? source.returned;
  let label = source.detail || source.message || null;
  let cls = "bg-ink-100 text-ink-600 ring-ink-200";
  if (status.includes("block")) {
    label = label || "Blocked — this source could not be searched";
    cls = "bg-red-100 text-red-800 ring-red-200";
  } else if (status.includes("empty") || count === 0) {
    label = label || "Searched — no results for your profile";
    cls = "bg-amber-100 text-amber-800 ring-amber-200";
  } else if (status.includes("link")) {
    label = label || "Link-out source — browse on the official site";
    cls = "bg-violet-100 text-violet-800 ring-violet-200";
  } else if (status) {
    label = label || status;
    cls = "bg-emerald-100 text-emerald-800 ring-emerald-200";
  }
  if (count !== undefined && count !== null && count !== 0) {
    label = label ? `${label} · ${count} result${count === 1 ? "" : "s"}` : `${count} results`;
  }
  return { name, label, cls, url: source.url || source.source_url };
}

export default function MyMatches() {
  const [phase, setPhase] = useState("loading"); // loading | gate | ready | error
  const [status, setStatus] = useState(null);
  const [gateDetail, setGateDetail] = useState(null);
  const [result, setResult] = useState(null);
  const [beyondIncluded, setBeyondIncluded] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(null);
  // Client-side filters over the returned groups: instant, no re-search.
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [minScore, setMinScore] = useState(0);
  const [deadlineFilter, setDeadlineFilter] = useState("all");
  const [sortBy, setSortBy] = useState("score");
  const [openOnly, setOpenOnly] = useState(true);

  const runSearch = useCallback(async (includeBeyond) => {
    setSearching(true);
    setError(null);
    try {
      const data = await journeyApi.search({ include_beyond_profile: includeBeyond, limit: 60 });
      setResult(data);
      setBeyondIncluded(Boolean(data.beyond_profile_included ?? includeBeyond));
      setPhase("ready");
    } catch (err) {
      if (err.status === 400 && err.detail && typeof err.detail === "object") {
        setGateDetail(err.detail);
        setPhase("gate");
      } else {
        setError(err);
        setPhase("error");
      }
    } finally {
      setSearching(false);
    }
  }, []);

  const load = useCallback(async () => {
    setPhase("loading");
    setError(null);
    setGateDetail(null);
    try {
      const s = await journeyApi.status();
      setStatus(s);
      const ready = Boolean(s.completeness?.ready);
      if (!s.has_profile || !ready || !s.profile_confirmed) {
        setPhase("gate");
        return;
      }
      await runSearch(false);
    } catch (err) {
      setError(err);
      setPhase("error");
    }
  }, [runSearch]);

  useEffect(() => {
    load();
  }, [load]);

  const removeFromGroups = useCallback((id) => {
    setResult((r) => {
      if (!r?.groups) return r;
      const groups = {};
      for (const [key, items] of Object.entries(r.groups)) {
        groups[key] = (items || []).filter((item) => String(item.id) !== String(id));
      }
      return { ...r, groups };
    });
  }, []);

  if (phase === "loading") {
    return (
      <div>
        <SectionTitle
          eyebrow="Your journey · Step 2"
          title="My Matches"
          subtitle="Searching live sources against your confirmed profile — this can take up to a minute when a source is slow."
        />
        <SkeletonCards count={3} />
      </div>
    );
  }
  if (error && isBackendUnreachable(error)) return <BackendDown error={error} />;

  const header = (
    <SectionTitle
      eyebrow="Your journey · Step 2"
      title="My Matches"
      subtitle="Opportunities grouped by how well they fit your confirmed profile — never a generic list."
    />
  );

  if (phase === "error") {
    return (
      <div>
        {header}
        <ErrorState error={error} onRetry={load} />
      </div>
    );
  }

  if (phase === "gate") {
    const completeness = status?.completeness || null;
    const missing = gateDetail?.missing || completeness?.missing || [];
    const percent =
      gateDetail?.completeness_percent ?? completeness?.percent ?? null;
    const confirmed = gateDetail?.profile_confirmed ?? status?.profile_confirmed ?? false;
    const hasProfile = status?.has_profile ?? percent !== null;
    return (
      <div>
        {header}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-primary-700 via-primary-600 to-violet-600 p-6 text-white shadow-pop sm:p-8">
          <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10" aria-hidden="true" />
          <div className="relative max-w-2xl">
            <h2 className="text-xl font-extrabold tracking-tight">
              {!hasProfile
                ? "First, tell us about yourself"
                : !confirmed && completeness?.ready
                  ? "One step left: confirm what we understood"
                  : "Your profile needs a little more detail"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-indigo-100">
              {gateDetail?.message ||
                "Personalized matches are based on your detailed profile. We do not show a generic list — complete your profile, confirm the summary of what we understood, and your Best Match and Partial Match groups will appear here."}
            </p>
            {percent !== null && (
              <div className="mt-5 max-w-md">
                <p className="mb-2 text-sm font-semibold text-indigo-100">
                  Profile completeness: {Math.round(percent)}%
                  {completeness?.threshold ? ` (${completeness.threshold}% needed)` : ""}
                  {confirmed ? " · ✓ Confirmed" : " · Not confirmed yet"}
                </p>
                <CompletenessBar completeness={{ percent }} size="lg" />
              </div>
            )}
            {missing.length > 0 && (
              <div className="mt-4">
                <p className="text-sm font-semibold text-indigo-100">Still missing:</p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {missing.map((m, i) => (
                    <li key={`${labelizeField(m)}-${i}`} className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white ring-1 ring-white/25">
                      {labelizeField(m)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Link
              to="/profile"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-primary-700 shadow-lg transition hover:bg-indigo-50 active:scale-[0.98]"
            >
              {!hasProfile
                ? "Start my profile →"
                : !confirmed && completeness?.ready
                  ? "Review & confirm my profile →"
                  : "Complete my profile →"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const groups = result?.groups || {};
  const allItems = [
    ...(groups.best_match || []),
    ...(groups.partial_match || []),
    ...(groups.not_for_profile || []),
  ];
  const typeOptions = [...new Set(allItems.map((i) => i.type).filter(Boolean))].sort();
  const sourceOptions = [...new Set(allItems.map((i) => i.source).filter(Boolean))].sort();
  const applyFilters = (items) => {
      const q = query.trim().toLowerCase();
      const filtered = (items || []).filter((item) => {
        if (openOnly && (isPastAward(item) || item.match?.expired)) return false;
        if (typeFilter && item.type !== typeFilter) return false;
        if (sourceFilter && item.source !== sourceFilter) return false;
        if ((item.match?.score ?? 0) < minScore) return false;
        const days = daysUntilDeadline(item.deadline);
        if (deadlineFilter === "open" && days !== null && days < 0) return false;
        if (deadlineFilter === "30" && (days === null || days < 0 || days > 30)) return false;
        if (deadlineFilter === "90" && (days === null || days < 0 || days > 90)) return false;
        if (deadlineFilter === "none" && days !== null) return false;
        if (q) {
          const haystack = [item.title, item.description, item.funder, item.country, item.type]
            .filter(Boolean).join(" ").toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      });
      return filtered.sort((a, b) => {
        if (sortBy === "deadline") {
          const da = daysUntilDeadline(a.deadline);
          const db = daysUntilDeadline(b.deadline);
          if (da === null && db === null) return (b.match?.score ?? 0) - (a.match?.score ?? 0);
          if (da === null) return 1;
          if (db === null) return -1;
          return da - db;
        }
        return (b.match?.score ?? 0) - (a.match?.score ?? 0);
      });
  };
  const best = applyFilters(groups.best_match);
  const partial = applyFilters(groups.partial_match);
  const beyond = applyFilters(groups.not_for_profile);
  const filtersActive =
    query || typeFilter || sourceFilter || minScore > 0 || deadlineFilter !== "all" || !openOnly;
  const clearFilters = () => {
    setQuery("");
    setTypeFilter("");
    setSourceFilter("");
    setMinScore(0);
    setDeadlineFilter("all");
    setSortBy("score");
    setOpenOnly(true);
  };
  const beyondCount = result?.counts?.not_for_profile ?? beyond.length;
  const understanding = result?.understanding || status?.understanding;
  const keywords = result?.keywords || understanding?.keywords || [];
  const sources = Array.isArray(result?.sources) ? result.sources : [];

  return (
    <div>
      {header}

      <div className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <p className="eyebrow">Based on your confirmed profile</p>
            {understanding?.summary && (
              <p className="mt-2 text-[15px] leading-relaxed text-ink-800">{understanding.summary}</p>
            )}
            {keywords.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-bold uppercase tracking-wide text-ink-500">Keywords used for this search</p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {keywords.map((k) => (
                    <li key={k} className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700 ring-1 ring-primary-100">
                      {k}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {result?.note && <p className="mt-3 text-sm leading-relaxed text-ink-500">{result.note}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <button type="button" onClick={() => runSearch(beyondIncluded)} disabled={searching} className={btnSecondary}>
              {searching ? "Searching..." : "Search again"}
            </button>
            <Link to="/profile" className={btnGhost}>
              Edit profile
            </Link>
          </div>
        </div>

        {sources.length > 0 && (
          <div className="mt-5 border-t border-ink-100 pt-4">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-500">Sources searched</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {sources.map((s, i) => {
                const line = sourceLine(s);
                return (
                  <li key={`${line.name}-${i}`} className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-semibold text-ink-700 ring-1 ring-ink-200">
                    {line.url ? (
                      <a href={line.url} target="_blank" rel="noreferrer" className="text-primary-700 hover:underline">
                        {line.name}
                      </a>
                    ) : (
                      line.name
                    )}
                    {line.label && (
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${line.cls}`}>{line.label}</span>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs leading-relaxed text-ink-400">
              Blocked or empty sources are labelled honestly — no results are invented to fill a group.
            </p>
          </div>
        )}
      </div>

      <div className="card sticky top-[72px] z-10 mt-6 bg-white/95 p-5 shadow-pop backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-ink-900">
            Filter your matches
            <span className="ml-2 font-semibold text-ink-500">
              {best.length + partial.length} shown
              {best.length > 0 ? ` · ${best.length} best` : ""}
              {partial.length > 0 ? ` · ${partial.length} partial` : ""}
            </span>
          </p>
          {filtersActive && (
            <button type="button" onClick={clearFilters} className="text-sm font-semibold text-primary-700 hover:underline">
              Clear all filters
            </button>
          )}
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={labelCls} htmlFor="mm-q">Search in results</label>
            <input id="mm-q" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Title, funder, country..." className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="mm-type">Type</label>
            <select id="mm-type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={inputCls}>
              <option value="">All types</option>
              {typeOptions.map((tp) => (
                <option key={tp} value={tp}>{String(tp).replace(/_/g, " ")}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="mm-source">Source</label>
            <select id="mm-source" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className={inputCls}>
              <option value="">All sources</option>
              {sourceOptions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="mm-deadline">Deadline</label>
            <select id="mm-deadline" value={deadlineFilter} onChange={(e) => setDeadlineFilter(e.target.value)} className={inputCls}>
              <option value="all">Any deadline</option>
              <option value="open">Still open</option>
              <option value="30">Closing in 30 days</option>
              <option value="90">Closing in 90 days</option>
              <option value="none">No deadline published</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="mm-score">
              Minimum match: <span className="text-primary-700">{minScore}%</span>
            </label>
            <input id="mm-score" type="range" min="0" max="90" step="5" value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="w-full accent-primary-600" />
          </div>
          <div>
            <label className={labelCls} htmlFor="mm-sort">Sort by</label>
            <select id="mm-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={inputCls}>
              <option value="score">Best match first</option>
              <option value="deadline">Deadline soonest first</option>
            </select>
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 self-end pb-2 text-sm font-semibold text-ink-700">
            <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)}
              className="h-4 w-4 rounded accent-primary-600" />
            Open to apply only
            <span className="font-normal text-ink-500">(hides past awards &amp; expired)</span>
          </label>
        </div>
      </div>

      <GroupSection
        title="Best Match"
        subtitle="Strong fit with your profile and goal, with no eligibility problem found."
        items={best}
        accent="bg-emerald-500"
        emptyTitle="No best matches right now"
        emptyHint="Nothing currently reaches a strong match for your profile. Check Partial Match below, or explore beyond your profile at the bottom of this page."
        onRemove={removeFromGroups}
      />

      <GroupSection
        title="Partial Match"
        subtitle="Relevant to you, but with gaps — read the reasons and eligibility notes before starting."
        items={partial}
        accent="bg-amber-500"
        emptyTitle="No partial matches right now"
        emptyHint="No partly-fitting opportunities were returned for your profile in this search."
        onRemove={removeFromGroups}
      />

      <section className="mt-10 rounded-2xl border-2 border-dashed border-ink-300 bg-ink-50/70 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-ink-700">
              <span className="h-2.5 w-2.5 rounded-full bg-ink-400" aria-hidden="true" />
              Not for Your Profile
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-ink-600 ring-1 ring-ink-200">
                {beyondIncluded ? beyond.length : beyondCount}
              </span>
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-500">
              These do not match your profile or you may not be eligible. They are hidden by default so
              they do not distract from your real matches.
            </p>
          </div>
          {!beyondIncluded && (
            <button type="button" onClick={() => runSearch(true)} disabled={searching} className={btnSecondary}>
              {searching ? "Searching..." : "Explore beyond my profile"}
            </button>
          )}
        </div>

        {beyondIncluded &&
          (beyond.length === 0 ? (
            <p className="mt-4 rounded-xl border-2 border-dashed border-ink-200 bg-white/70 px-4 py-6 text-center text-sm text-ink-500">
              No opportunities outside your profile were returned in this search.
            </p>
          ) : (
            <div className="mt-4 space-y-4 opacity-95">
              {beyond.map((item, i) => (
                <MatchCard key={item.id ?? i} item={item} onRemove={removeFromGroups} />
              ))}
            </div>
          ))}
      </section>
    </div>
  );
}
