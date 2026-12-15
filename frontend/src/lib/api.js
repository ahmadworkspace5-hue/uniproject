/** Base URL of the FastAPI backend. Set VITE_API_URL in .env (see .env.example). */
export const API_BASE =
  (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");

const TOKEN_KEY = "research_grant_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function isBackendUnreachable(err) {
  return err && /Could not reach the API/i.test(err.message || "");
}

/**
 * Minimal fetch wrapper. Throws an Error with the backend's message.
 * On 401 it clears the token and dispatches "rgp:unauthorized" so the
 * app can redirect to /login. Authenticated requests attach the JWT.
 */
export async function api(path, { method = "GET", body, auth = false, isForm = false } = {}) {
  const headers = {};
  if (!isForm) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
  } catch (err) {
    throw new Error(
      `Backend not running on ${API_BASE}. Start the backend, then reload this page. (${err.message})`
    );
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    // Only log the user out when the failing call actually sent auth.
    // A public call must never wipe a valid login.
    if (res.status === 401 && auth) {
      setToken(null);
      window.dispatchEvent(new Event("rgp:unauthorized"));
    }
    const msg =
      (data && (data.detail || data.message)) ||
      `Request failed (${res.status} ${res.statusText})`;
    const err = new Error(
      typeof msg === "string"
        ? msg
        : msg && typeof msg === "object" && typeof msg.message === "string"
          ? msg.message
          : JSON.stringify(msg)
    );
    err.status = res.status;
    // Keep the structured payload: some endpoints (e.g. the journey
    // search gate) return detail as an object with missing fields etc.
    err.detail = data ? data.detail : undefined;
    err.data = data;
    throw err;
  }
  return data;
}

/** Build a query string from an object, skipping empty values. */
export function qs(params = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) v.forEach((x) => sp.append(k, x));
    else sp.append(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** Normalise list responses: array, {items: []}, {results: []}, {opportunities: []}. */
export function asList(data, key) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];
  if (key && Array.isArray(data[key])) return data[key];
  for (const k of ["items", "results", "opportunities", "data"]) {
    if (Array.isArray(data[k])) return data[k];
  }
  return [];
}

export function formatDate(value) {
  if (!value) return "No deadline listed";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

/** "field_of_study" -> "Field of study" (for missing-field lists etc.). */
export function labelizeField(value) {
  if (value === undefined || value === null) return "";
  if (typeof value === "object") return value.label || labelizeField(value.field || value.key || "");
  const s = String(value).replace(/_/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Whole days from today until a deadline; null when unknown/invalid. */
export function daysUntilDeadline(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

export function formatAmount(value) {
  if (value === undefined || value === null || value === "") return "Amount not listed";
  if (typeof value === "number") return `$${value.toLocaleString("en-US")}`;
  return String(value);
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export const authApi = {
  register: ({ name, email, password }) =>
    api("/api/auth/register", { method: "POST", body: { name, email, password } }),
  login: ({ email, password }) =>
    api("/api/auth/login", { method: "POST", body: { email, password } }),
  me: () => api("/api/auth/me", { auth: true }),
};

// ---------------------------------------------------------------------------
// Sources & discovery
// ---------------------------------------------------------------------------
export const sourcesApi = {
  list: () => api("/api/sources"),
  discoverFunding: ({ keywords, type, country, limit }) =>
    api("/api/discover/funding", {
      method: "POST",
      body: { keywords, type, country, limit },
      auth: true,
    }),
  health: () => api("/api/health"),
};

// ---------------------------------------------------------------------------
// Opportunities
// ---------------------------------------------------------------------------
export const opportunitiesApi = {
  list: (params = {}) => api(`/api/opportunities${qs(params)}`),
  get: (id) => api(`/api/opportunities/${encodeURIComponent(id)}`),
};

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------
export const profileApi = {
  get: () => api("/api/profile", { auth: true }),
  save: (payload) => api("/api/profile", { method: "POST", body: payload, auth: true }),
  // Confirm the "what I understood" summary. Backend returns 400 when
  // the profile is still below the completeness threshold.
  confirm: () =>
    api("/api/profile/confirm", { method: "POST", body: { confirmed: true }, auth: true }),
  uploadCv: (file) => {
    const form = new FormData();
    form.append("file", file);
    return api("/api/profile/cv", { method: "POST", body: form, auth: true, isForm: true });
  },
};

// ---------------------------------------------------------------------------
// Student journey: profile -> confirmed understanding -> grouped matches
// -> per-opportunity workspace. Submission itself always happens on the
// official portal; these endpoints only prepare and track the work.
// ---------------------------------------------------------------------------
export const journeyApi = {
  status: () => api("/api/journey/status", { auth: true }),
  search: ({ include_beyond_profile = false, limit } = {}) =>
    api("/api/journey/search", {
      method: "POST",
      body: { include_beyond_profile, ...(limit !== undefined ? { limit } : {}) },
      auth: true,
    }),
  feedback: ({ opportunity_id, action, reason }) =>
    api("/api/journey/feedback", {
      method: "POST",
      body: { opportunity_id, action, ...(reason ? { reason } : {}) },
      auth: true,
    }),
  // "Start Application": creates (or returns) the workspace for an
  // opportunity. This does NOT submit anything to the funder.
  startApplication: (opportunity_id) =>
    api("/api/journey/applications", {
      method: "POST",
      body: { opportunity_id },
      auth: true,
    }),
  workspace: (id) =>
    api(`/api/journey/applications/${encodeURIComponent(id)}`, { auth: true }),
  saveChecklist: (id, checklist) =>
    api(`/api/journey/applications/${encodeURIComponent(id)}/checklist`, {
      method: "PUT",
      body: { checklist },
      auth: true,
    }),
  checkin: (id, { status, note }) =>
    api(`/api/journey/applications/${encodeURIComponent(id)}/checkin`, {
      method: "POST",
      body: { status, ...(note ? { note } : {}) },
      auth: true,
    }),
  checkins: (id) =>
    api(`/api/journey/applications/${encodeURIComponent(id)}/checkin`, { auth: true }),
  reminders: () => api("/api/journey/reminders", { auth: true }),
  proposal: (id, { topic } = {}) =>
    api(`/api/journey/applications/${encodeURIComponent(id)}/proposal`, {
      method: "POST",
      body: { ...(topic ? { topic } : {}) },
      auth: true,
    }),
  budget: (id, { total, duration_months }) =>
    api(`/api/journey/applications/${encodeURIComponent(id)}/budget`, {
      method: "POST",
      body: {
        ...(total !== undefined && total !== null && total !== "" ? { total } : {}),
        duration_months,
      },
      auth: true,
    }),
  emailDraft: (id, { supervisor_name, supervisor_email, purpose }) =>
    api(`/api/journey/applications/${encodeURIComponent(id)}/email-draft`, {
      method: "POST",
      body: {
        supervisor_name,
        ...(supervisor_email ? { supervisor_email } : {}),
        ...(purpose ? { purpose } : {}),
      },
      auth: true,
    }),
  supervisors: (id, { query } = {}) =>
    api(`/api/journey/applications/${encodeURIComponent(id)}/supervisors`, {
      method: "POST",
      body: { ...(query ? { query } : {}) },
      auth: true,
    }),
  setStatus: (id, { status, confirmation_reference, notes }) =>
    api(`/api/journey/applications/${encodeURIComponent(id)}/status`, {
      method: "PUT",
      body: {
        status,
        ...(confirmation_reference ? { confirmation_reference } : {}),
        ...(notes ? { notes } : {}),
      },
      auth: true,
    }),
};

// ---------------------------------------------------------------------------
// Publications, institutions, supervisors
// ---------------------------------------------------------------------------
export const documentsApi = {
  kinds: () => api("/api/documents/kinds"),
  list: () => api("/api/documents", { auth: true }),
  upload: (kind, file, label) => {
    const form = new FormData();
    form.append("kind", kind);
    if (label) form.append("label", label);
    form.append("file", file);
    return api("/api/documents", { method: "POST", body: form, auth: true, isForm: true });
  },
  previewUrl: async (id) => {
    const res = await fetch(`${API_BASE}/api/documents/${encodeURIComponent(id)}/download`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error("Preview nahi mil saka.");
    return URL.createObjectURL(await res.blob());
  },
  remove: (id) => api(`/api/documents/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  discoverRequirements: (applicationId) =>
    api(`/api/journey/applications/${encodeURIComponent(applicationId)}/requirements/discover`, {
      method: "POST",
      auth: true,
    }),
};

export const publicationsApi = {
  search: ({ q, source }) =>
    api(`/api/publications/search${qs({ q, source })}`, { auth: true }),
  analytics: () => api("/api/publications/analytics", { auth: true }),
};

export const institutionsApi = {
  search: (q) => api(`/api/institutions${qs({ q })}`, { auth: true }),
};

export const supervisorsApi = {
  search: (q) => api(`/api/supervisors${qs({ q })}`, { auth: true }),
};

// ---------------------------------------------------------------------------
// Matching, eligibility, proposal, novelty, outreach
// ---------------------------------------------------------------------------
export const matchApi = {
  run: (profile_id) =>
    api("/api/match", { method: "POST", body: { profile_id }, auth: true }),
  eligibility: ({ profile_id, opportunity_id }) =>
    api("/api/eligibility", {
      method: "POST",
      body: { profile_id, opportunity_id },
      auth: true,
    }),
};

export const proposalApi = {
  generate: ({ topic, profile_id, opportunity_id }) =>
    api("/api/proposal/generate", {
      method: "POST",
      body: { topic, profile_id, opportunity_id },
      auth: true,
    }),
  budget: (payload) =>
    api("/api/proposal/budget", { method: "POST", body: payload, auth: true }),
};

export const noveltyApi = {
  assess: (topic) =>
    api("/api/novelty/assess", { method: "POST", body: { topic }, auth: true }),
};

export const outreachApi = {
  draft: ({ supervisor_id, supervisor_name, profile_id }) =>
    api("/api/outreach/draft", {
      method: "POST",
      // Backend contract: supervisor must be an object with at least a name.
      body: {
        supervisor: {
          name: supervisor_name || supervisor_id || "Professor",
          ...(supervisor_id ? { orcid: supervisor_id } : {}),
        },
        profile_id,
      },
      auth: true,
    }),
};

// ---------------------------------------------------------------------------
// Applications, communications, deadlines, orchestrator
// ---------------------------------------------------------------------------
export const applicationsApi = {
  list: () => api("/api/applications", { auth: true }),
  create: (payload) => api("/api/applications", { method: "POST", body: payload, auth: true }),
  update: (id, payload) =>
    api(`/api/applications/${encodeURIComponent(id)}`, { method: "PUT", body: payload, auth: true }),
  remove: (id) =>
    api(`/api/applications/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
};

export const communicationsApi = {
  list: () => api("/api/communications", { auth: true }),
  create: (payload) => api("/api/communications", { method: "POST", body: payload, auth: true }),
  update: (id, payload) =>
    api(`/api/communications/${encodeURIComponent(id)}`, { method: "PUT", body: payload, auth: true }),
  remove: (id) =>
    api(`/api/communications/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
};

export const deadlinesApi = {
  list: () => api("/api/deadlines", { auth: true }),
  create: (payload) => api("/api/deadlines", { method: "POST", body: payload, auth: true }),
  update: (id, payload) =>
    api(`/api/deadlines/${encodeURIComponent(id)}`, { method: "PUT", body: payload, auth: true }),
  remove: (id) =>
    api(`/api/deadlines/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
};

export const orchestrateApi = {
  run: ({ goal, profile_id }) =>
    api("/api/orchestrate", { method: "POST", body: { goal, profile_id }, auth: true }),
};
