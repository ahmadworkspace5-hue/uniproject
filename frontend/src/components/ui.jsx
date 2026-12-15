export function Loading({ label = "Loading..." }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-ink-500">
      <span className="inline-block h-6 w-6 animate-spin rounded-full border-[3px] border-primary-200 border-t-primary-600" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

/** Shimmering placeholder cards while a page loads its data. */
export function SkeletonCards({ count = 3 }) {
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card p-5">
          <div className="skeleton h-4 w-2/5 rounded-full" />
          <div className="skeleton mt-3 h-3 w-4/5 rounded-full" />
          <div className="skeleton mt-2 h-3 w-3/5 rounded-full" />
          <div className="mt-4 flex gap-2">
            <div className="skeleton h-6 w-20 rounded-full" />
            <div className="skeleton h-6 w-24 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 shadow-card">
      <p className="font-bold">Something went wrong</p>
      <p className="mt-1 leading-relaxed">{error?.message || String(error)}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-xl bg-red-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-50"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, hint, action }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-ink-200 bg-white/70 px-6 py-12 text-center shadow-card">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-50 text-xl text-primary-600" aria-hidden="true">
        ◇
      </div>
      <p className="text-base font-bold text-ink-900">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-ink-500">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function BackendDown({ error }) {
  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-900 shadow-card">
      <p className="font-bold">Backend not running on http://localhost:8000</p>
      <p className="mt-1 leading-relaxed">
        Start the backend server first, then reload this page. No data is shown until the backend
        responds — nothing here is sample or placeholder data.
      </p>
      {error && <p className="mt-2 text-xs text-amber-800">{error.message}</p>}
    </div>
  );
}

export function StatCard({ label, value, hint, accent = false, icon = null }) {
  return (
    <div className="card card-hover relative overflow-hidden p-5">
      {icon && (
        <span
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-xl bg-primary-50 text-base text-primary-600 ring-1 ring-primary-100"
          aria-hidden="true"
        >
          {icon}
        </span>
      )}
      <span
        className={`absolute inset-x-0 top-0 h-1 ${accent ? "bg-gradient-to-r from-primary-600 via-violet-500 to-accent-500" : "bg-gradient-to-r from-primary-600 to-violet-500"}`}
        aria-hidden="true"
      />
      <p className="text-sm font-semibold text-ink-500">{label}</p>
      <p className="mt-2 text-3xl font-extrabold tracking-tight text-ink-900">{value}</p>
      {hint && <p className="mt-1 text-xs leading-relaxed text-ink-500">{hint}</p>}
    </div>
  );
}

export function SectionTitle({ title, subtitle, eyebrow }) {
  return (
    <div className="mb-6 flex items-start gap-3.5">
      <span
        className="mt-1 hidden h-11 w-1.5 shrink-0 rounded-full bg-gradient-to-b from-primary-600 via-violet-500 to-accent-500 sm:block"
        aria-hidden="true"
      />
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="text-2xl font-extrabold tracking-tight text-ink-900 sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-500">{subtitle}</p>}
      </div>
    </div>
  );
}

export const inputCls =
  "w-full rounded-xl border border-ink-300 bg-white px-3.5 py-2.5 text-sm text-ink-900 placeholder:text-ink-400 shadow-sm transition focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100";
export const labelCls = "mb-1.5 block text-sm font-semibold text-ink-700";
export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-primary-600/25 transition hover:from-primary-700 hover:to-violet-700 hover:shadow-lg hover:shadow-primary-600/30 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";
export const btnSecondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-ink-300 bg-white px-4 py-2.5 text-sm font-semibold text-ink-700 shadow-sm transition hover:border-primary-300 hover:bg-primary-50 hover:text-primary-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";
export const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-primary-700 transition hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50";
