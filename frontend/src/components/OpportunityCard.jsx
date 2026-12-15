import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { formatAmount, formatDate, getToken, journeyApi } from "../lib/api";
import { btnGhost, btnPrimary } from "./ui";

const STATUS_STYLE = {
  verified: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  partial: "bg-amber-100 text-amber-800 ring-amber-200",
  unavailable: "bg-red-100 text-red-800 ring-red-200",
};

/**
 * Seeded rows are marked by the backend either with a `seeded_on` field
 * or with a note starting "Seeded on ...". Returns the date text to show,
 * or null when the record is not seeded.
 */
export function getSeededDate(opp) {
  if (!opp) return null;
  if (opp.seeded_on) {
    const d = new Date(opp.seeded_on);
    return Number.isNaN(d.getTime()) ? String(opp.seeded_on) : formatDate(opp.seeded_on);
  }
  const note = typeof opp.note === "string" ? opp.note.trim() : "";
  const m = note.match(/^seeded on\s+(.+)$/i);
  if (!m) return null;
  const raw = m[1].split(/[|;]/)[0].trim();
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? raw : formatDate(raw);
}

export function SeededBadge({ opp }) {
  const date = getSeededDate(opp);
  if (!date) return null;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800 ring-1 ring-violet-200"
      title="This listing was seeded into the database by the platform"
    >
      Seeded on {date}
    </span>
  );
}

function daysUntil(deadline) {
  if (!deadline) return null;
  const d = new Date(deadline);
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

/** NSF/NIH rows are already-funded past awards, not open applications. */
export function isPastAward(opp) {
  if (!opp) return false;
  if (opp.match?.past_award) return true;
  if (opp.requirements?.kind === "past_award") return true;
  return ["nsf", "nih"].includes(String(opp.source || "").toLowerCase());
}

export function PastAwardBadge({ opp }) {
  if (!isPastAward(opp)) return null;
  return (
    <span
      className="inline-flex rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800 ring-1 ring-violet-200"
      title="Already funded — use it to find active labs and supervisors, not as an open application"
    >
      Past award — not open to apply
    </span>
  );
}

export function SourceBadge({ status }) {
  if (!status) return null;
  const style = STATUS_STYLE[String(status).toLowerCase()] || "bg-ink-100 text-ink-700 ring-ink-200";
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold capitalize ring-1 ${style}`}>
      {status}
    </span>
  );
}

export function SourceStatusCard({ source }) {
  const name = source.name || source.source || "Unknown source";
  const status = (source.status || "unknown").toLowerCase();
  const detail = source.detail || source.message || "";
  const url = source.url || source.source_url;
  return (
    <div className="card card-hover p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold text-ink-900">{name}</p>
        <SourceBadge status={status} />
      </div>
      <p className="mt-1 text-sm leading-relaxed text-ink-500">
        {detail ||
          (status === "verified"
            ? "Live feed verified."
            : status === "partial"
              ? "Partial feed — some data may be missing. No live feed — visit the source site."
              : "No live feed — visit the source site.")}
      </p>
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-primary-700 hover:underline">
          Visit source site
        </a>
      )}
    </div>
  );
}

/**
 * "Start Application" flow for one opportunity.
 * - No application yet: creates the per-opportunity workspace via the
 *   journey API and navigates to it. Nothing is submitted to the funder
 *   here — submission happens personally on the official portal.
 * - Application already exists: link straight to its workspace.
 * - A 401 redirects to login (the api wrapper dispatches
 *   rgp:unauthorized); a missing token navigates there directly.
 */
export function StartApplicationButton({ opp, existingApplication, onApplied }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (existingApplication) {
    return (
      <Link
        to={`/workspace/${encodeURIComponent(existingApplication.id)}`}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 active:scale-[0.98]"
        title={`Tracking this opportunity (status: ${existingApplication.status || "draft"})`}
      >
        ✓ Tracking — open workspace
      </Link>
    );
  }

  const start = async () => {
    if (!getToken()) {
      navigate("/login");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload = await journeyApi.startApplication(opp.id ?? opp._id);
      const appId = payload?.application?.id ?? payload?.application_id ?? payload?.id;
      if (appId === undefined || appId === null) {
        throw new Error("The workspace was created but no application id was returned.");
      }
      if (onApplied) onApplied(payload.application || payload);
      navigate(`/workspace/${encodeURIComponent(appId)}`);
    } catch (err) {
      if (err.status === 401) {
        navigate("/login");
        return;
      }
      setError(err.message || "Could not start the application workspace.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={start} disabled={busy} className={btnPrimary}>
        {busy ? "Opening workspace..." : "Start Application"}
      </button>
      {error && (
        <span className="max-w-[16rem] text-xs font-medium text-red-700">
          {error}{" "}
          <Link to="/profile" className="font-semibold underline">
            Check your profile
          </Link>
        </span>
      )}
    </span>
  );
}

// Backwards-compatible alias for existing imports.
export const ApplyButton = StartApplicationButton;

export function OpportunityCard({ opp, existingApplication, onApplied }) {
  const title = opp.title || opp.name || "Untitled opportunity";
  const sourceName = opp.source_name || opp.source || "Unknown source";
  const sourceUrl = opp.source_url || opp.url;
  const verifiedAt = opp.verified_at || opp.verifiedAt;
  const id = opp.id || opp._id;
  const days = daysUntil(opp.deadline);
  const deadlineChip =
    days === null
      ? null
      : days < 0
        ? { text: "Deadline passed", cls: "bg-red-100 text-red-800 ring-red-200" }
        : days <= 14
          ? { text: `${days} day${days === 1 ? "" : "s"} left`, cls: "bg-amber-100 text-amber-800 ring-amber-200" }
          : { text: `${days} days left`, cls: "bg-emerald-100 text-emerald-800 ring-emerald-200" };

  return (
    <article className="card card-hover flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-bold leading-snug text-ink-900">
          {id ? (
            <Link to={`/grants/${encodeURIComponent(id)}`} className="transition hover:text-primary-700 hover:underline">
              {title}
            </Link>
          ) : (
            title
          )}
        </h3>
        {opp.type && (
          <span className="shrink-0 rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-bold capitalize text-primary-700 ring-1 ring-primary-100">
            {String(opp.type).replace(/_/g, " ")}
          </span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <PastAwardBadge opp={opp} />
        <SeededBadge opp={opp} />
        {deadlineChip && (
          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${deadlineChip.cls}`}>
            {deadlineChip.text}
          </span>
        )}
        {opp.is_link_out && (
          <span className="inline-flex rounded-full bg-ink-100 px-2 py-0.5 text-xs font-semibold text-ink-600 ring-1 ring-ink-200">
            Link-out
          </span>
        )}
      </div>

      <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-ink-500">
        {opp.description || "No description provided by the source."}
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-ink-100 pt-4 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Deadline</dt>
          <dd className="mt-0.5 font-semibold text-ink-900">{formatDate(opp.deadline)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Amount</dt>
          <dd className="mt-0.5 font-semibold text-ink-900">{formatAmount(opp.amount)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Country</dt>
          <dd className="mt-0.5 font-semibold text-ink-900">{opp.country || "Not listed"}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">Funder</dt>
          <dd className="mt-0.5 truncate font-semibold text-ink-900" title={opp.funder || opp.organization || ""}>
            {opp.funder || opp.organization || "Not listed"}
          </dd>
        </div>
      </dl>

      <p className="mt-3 text-xs text-ink-400">
        Verified: {verifiedAt ? formatDate(verifiedAt) : "not verified"} · Source: {sourceName}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-4">
        {isPastAward(opp) ? (
          <Link to="/supervisors" className={btnPrimary}>
            Find supervisors in this field
          </Link>
        ) : (
          <StartApplicationButton opp={opp} existingApplication={existingApplication} onApplied={onApplied} />
        )}
        {id && (
          <Link to={`/grants/${encodeURIComponent(id)}`} className={btnGhost}>
            View details
          </Link>
        )}
        {sourceUrl && (
          <a href={sourceUrl} target="_blank" rel="noreferrer" className={btnGhost}>
            Source site ↗
          </a>
        )}
      </div>
    </article>
  );
}
