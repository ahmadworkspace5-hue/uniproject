import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { isBackendUnreachable, labelizeField, profileApi } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import {
  BackendDown,
  ErrorState,
  Loading,
  SectionTitle,
  btnGhost,
  btnPrimary,
  btnSecondary,
  inputCls,
  labelCls,
} from "../components/ui";

/**
 * Detailed multi-step student profile.
 *
 * Field names match the backend contract exactly (full_name,
 * degree_level, field_of_study, ...). The flow is:
 *   1 Academic background -> 2 Research -> 3 Your goal -> 4 Review
 * On the review step the student sees the completeness score, what is
 * still missing, and the backend's "What I understood" summary, and
 * confirms it before personalized matches are unlocked.
 */

const STEPS = ["Academic background", "Research", "Your goal", "Review & confirm"];

const DEGREE_LEVELS = ["Bachelor's", "Master's", "MPhil", "PhD", "Postdoctoral", "Other"];
const CAREER_STAGES = [
  "Student",
  "Recent graduate",
  "Early-career researcher",
  "Faculty / lecturer",
  "Industry professional",
  "Other",
];
const TARGET_DEGREES = ["MS", "PhD", "Postdoc", "Job", "Grant"];
const FUNDING_TYPES = [
  ["fully-funded", "Fully funded only"],
  ["partial", "Partial funding is acceptable"],
  ["any", "Any funding"],
];
const LANGUAGE_TESTS = ["IELTS", "TOEFL", "PTE", "Duolingo English Test", "Not taken yet", "Other"];
const PASSPORT_STATUSES = [
  "I have a valid passport",
  "Passport applied / in progress",
  "Not yet applied",
];

const DOCUMENTS = [
  ["transcript", "Transcript"],
  ["degree_certificate", "Degree certificate"],
  ["cv", "CV"],
  ["recommendation_letters", "Recommendation letters"],
  ["statement_of_purpose", "Statement of purpose"],
];
const DOCUMENT_STATES = [
  ["ready", "Ready"],
  ["in_progress", "In progress"],
  ["not_started", "Not started"],
  ["not_applicable", "Not applicable"],
];

const EMPTY_FORM = {
  full_name: "",
  email: "",
  country: "",
  nationality: "",
  current_institution: "",
  degree_level: "",
  field_of_study: "",
  cgpa: "",
  graduation_year: "",
  career_stage: "",
  experience_years: "",
  interests: "",
  skills: "",
  languages: "",
  summary: "",
  publication_titles: "",
  orcid: "",
  google_scholar_url: "",
  target_degree: "",
  target_countries: "",
  funding_type: "",
  language_test: "",
  language_score: "",
  passport_status: "",
  document_status: {},
};

const splitList = (value) =>
  String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const joinList = (value) => (Array.isArray(value) ? value.join(", ") : value || "");

/** Backend may return the profile flat or nested under `profile`. */
function normalizeProfileResponse(data) {
  if (!data || typeof data !== "object") return { profile: null, completeness: null, understanding: null };
  const profile = data.profile && typeof data.profile === "object" ? data.profile : data;
  return {
    profile,
    completeness: data.completeness || profile.completeness || null,
    understanding: data.understanding || profile.understanding || null,
  };
}

function formFromProfile(p) {
  if (!p) return { ...EMPTY_FORM };
  return {
    full_name: p.full_name || p.name || "",
    email: p.email || "",
    country: p.country || "",
    nationality: p.nationality || "",
    current_institution: p.current_institution || p.affiliation || p.institution || "",
    degree_level: p.degree_level || p.degree || "",
    field_of_study: p.field_of_study || p.field || p.research_field || "",
    cgpa: p.cgpa ?? "",
    graduation_year: p.graduation_year ?? "",
    career_stage: p.career_stage || "",
    experience_years: p.experience_years ?? "",
    interests: joinList(p.interests),
    skills: joinList(p.skills),
    languages: joinList(p.languages),
    summary: p.summary || p.bio || "",
    publication_titles: Array.isArray(p.publication_titles)
      ? p.publication_titles.join("\n")
      : p.publication_titles || "",
    orcid: p.orcid || "",
    google_scholar_url: p.google_scholar_url || "",
    target_degree: p.target_degree || "",
    target_countries: joinList(p.target_countries),
    funding_type: p.funding_type || "",
    language_test: p.language_test || "",
    language_score: p.language_score ?? "",
    passport_status: p.passport_status || "",
    document_status:
      p.document_status && typeof p.document_status === "object" ? { ...p.document_status } : {},
  };
}

function Field({ id, label, hint, children, span }) {
  return (
    <div className={span ? "sm:col-span-2" : ""}>
      <label className={labelCls} htmlFor={id}>
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs leading-relaxed text-ink-400">{hint}</p>}
    </div>
  );
}

/** Select that keeps an unknown stored value selectable instead of dropping it. */
function Select({ id, value, onChange, options, placeholder = "Select..." }) {
  const pairs = options.map((o) => (Array.isArray(o) ? o : [o, o]));
  const known = pairs.some(([v]) => v === value);
  return (
    <select id={id} value={value} onChange={onChange} className={inputCls}>
      <option value="">{placeholder}</option>
      {value && !known && <option value={value}>{value}</option>}
      {pairs.map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  );
}

export function CompletenessBar({ completeness, size = "md" }) {
  const percent = Math.max(0, Math.min(100, Math.round(completeness?.percent ?? 0)));
  return (
    <div>
      <div
        className={`w-full overflow-hidden rounded-full bg-ink-100 ring-1 ring-ink-200/70 ${
          size === "lg" ? "h-4" : "h-2.5"
        }`}
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Profile ${percent}% complete`}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-primary-600 via-violet-500 to-accent-500 transition-all duration-500"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

export default function Profile() {
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [baseProfile, setBaseProfile] = useState(null); // preserves education/experience etc.
  const [completeness, setCompleteness] = useState(null);
  const [understanding, setUnderstanding] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [hasProfile, setHasProfile] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [cvFile, setCvFile] = useState(null);
  const [cvBusy, setCvBusy] = useState(false);
  const [cvResult, setCvResult] = useState(null);

  const applyResponse = useCallback((data, { fillForm = true } = {}) => {
    const { profile, completeness: comp, understanding: und } = normalizeProfileResponse(data);
    if (profile) {
      setBaseProfile(profile);
      setHasProfile(true);
      setConfirmed(Boolean(profile.profile_confirmed));
      if (fillForm) setForm(formFromProfile(profile));
      if (!und && profile.understood_summary) {
        setUnderstanding({ summary: profile.understood_summary, keywords: [] });
      }
    }
    if (comp) setCompleteness(comp);
    if (und) setUnderstanding(und);
    return profile;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await profileApi.get();
      applyResponse(data);
    } catch (err) {
      if (err.status === 404) {
        // No profile yet is the normal starting point, not an error.
        setHasProfile(false);
        setForm((f) => ({
          ...EMPTY_FORM,
          full_name: user?.name || f.full_name,
          email: user?.email || f.email,
        }));
      } else {
        setError(err);
      }
    } finally {
      setLoading(false);
    }
  }, [applyResponse, user]);

  useEffect(() => {
    load();
    // Run once on mount; `user` is only used to prefill a blank form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setDocument = (key, value) =>
    setForm((f) => ({ ...f, document_status: { ...f.document_status, [key]: value } }));

  const buildPayload = useCallback(() => {
    const numOrNull = (v) => {
      if (v === "" || v === null || v === undefined) return null;
      const n = Number(v);
      return Number.isNaN(n) ? v : n;
    };
    const intOrNull = (v) => {
      const n = numOrNull(v);
      return typeof n === "number" ? Math.trunc(n) : n;
    };
    return {
      // Preserve fields this form does not edit (education, experience, ...).
      ...(baseProfile
        ? {
            education: baseProfile.education,
            experience: baseProfile.experience,
          }
        : {}),
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      country: form.country.trim(),
      nationality: form.nationality.trim(),
      current_institution: form.current_institution.trim(),
      degree_level: form.degree_level,
      field_of_study: form.field_of_study.trim(),
      cgpa: numOrNull(form.cgpa),
      graduation_year: intOrNull(form.graduation_year),
      career_stage: form.career_stage,
      experience_years: numOrNull(form.experience_years),
      interests: splitList(form.interests),
      skills: splitList(form.skills),
      languages: splitList(form.languages),
      summary: form.summary.trim(),
      publication_titles: form.publication_titles
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      orcid: form.orcid.trim(),
      google_scholar_url: form.google_scholar_url.trim(),
      target_degree: form.target_degree,
      target_countries: splitList(form.target_countries),
      funding_type: form.funding_type,
      language_test: form.language_test,
      language_score: form.language_score === "" ? null : String(form.language_score).trim(),
      passport_status: form.passport_status,
      document_status: form.document_status,
    };
  }, [baseProfile, form]);

  const save = useCallback(async () => {
    setSaving(true);
    setMessage("");
    setMessageIsError(false);
    try {
      const data = await profileApi.save(buildPayload());
      // Do not refill the form from the response mid-typing; the values
      // the student sees stay exactly what they entered.
      applyResponse(data, { fillForm: false });
      setMessage("Profile saved.");
      return true;
    } catch (err) {
      setMessage(err.message || "Could not save your profile.");
      setMessageIsError(true);
      return false;
    } finally {
      setSaving(false);
    }
  }, [applyResponse, buildPayload]);

  const goToStep = async (next) => {
    if (next === step) return;
    // Save before moving forward (and before review, so completeness and
    // the understood summary reflect the latest answers).
    if (next > step || next === STEPS.length - 1) {
      const ok = await save();
      if (!ok) return;
    }
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const confirm = async () => {
    setConfirming(true);
    setMessage("");
    setMessageIsError(false);
    try {
      const ok = await save();
      if (!ok) return;
      const data = await profileApi.confirm();
      applyResponse(data, { fillForm: false });
      setConfirmed(true);
      setMessage("Profile confirmed. Your personalized matches are ready.");
    } catch (err) {
      setMessage(err.message || "Could not confirm your profile yet.");
      setMessageIsError(true);
    } finally {
      setConfirming(false);
    }
  };

  const uploadCv = async () => {
    if (!cvFile) return;
    setCvBusy(true);
    setCvResult(null);
    try {
      const res = await profileApi.uploadCv(cvFile);
      setCvResult(res);
      // Re-fetch so parsed fields land in the form with backend names.
      try {
        applyResponse(await profileApi.get());
      } catch {
        const p = res.profile || res.parsed;
        if (p && typeof p === "object") applyResponse(p);
      }
    } catch (err) {
      setCvResult({ error: err.message });
    } finally {
      setCvBusy(false);
    }
  };

  const percent = completeness ? Math.round(completeness.percent ?? 0) : null;
  const missing = useMemo(
    () => (Array.isArray(completeness?.missing) ? completeness.missing : []),
    [completeness]
  );
  const ready = Boolean(completeness?.ready);
  const threshold = completeness?.threshold;

  if (loading) return <Loading label="Loading your profile..." />;
  if (error && isBackendUnreachable(error)) return <BackendDown error={error} />;

  const text = (id, props = {}) => (
    <input
      id={id}
      value={form[id]}
      onChange={(e) => set(id, e.target.value)}
      className={inputCls}
      {...props}
    />
  );

  return (
    <div>
      <SectionTitle
        eyebrow="Your journey · Step 1"
        title="My Profile"
        subtitle="Tell us about your background and your goal in detail. We then show you what we understood, you confirm it, and only then do we search for opportunities that genuinely fit you."
      />
      {error && (
        <div className="mb-4">
          <ErrorState error={error} onRetry={load} />
        </div>
      )}

      {/* Completeness banner */}
      <div className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-r from-primary-700 via-primary-600 to-violet-600 p-5 text-white shadow-pop sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-16 h-44 w-44 rounded-full bg-white/10" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-[220px] flex-1">
            <p className="text-sm font-semibold text-indigo-100">Profile completeness</p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight">
              {percent === null ? "Not saved yet" : `${percent}%`}
              {confirmed && (
                <span className="ml-3 align-middle text-sm font-bold text-emerald-200">
                  ✓ Confirmed
                </span>
              )}
            </p>
            <div className="mt-3 max-w-md">
              <CompletenessBar completeness={completeness} size="lg" />
            </div>
            <p className="mt-2 text-sm text-indigo-100">
              {!hasProfile
                ? "Start with step 1 below — your answers are saved as you move through the form."
                : ready
                  ? confirmed
                    ? "Your profile is confirmed and your personalized matches are unlocked."
                    : "Your profile is complete enough — review what we understood and confirm it."
                  : `Keep going${threshold ? ` — ${threshold}% unlocks confirmation` : ""}. Missing details are listed on the review step.`}
            </p>
          </div>
          {confirmed ? (
            <Link
              to="/my-matches"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-primary-700 shadow-lg transition hover:bg-indigo-50 active:scale-[0.98]"
            >
              View my matches →
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => goToStep(STEPS.length - 1)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/15 px-5 py-2.5 text-sm font-bold text-white ring-1 ring-white/30 transition hover:bg-white/25 active:scale-[0.98]"
            >
              Review &amp; confirm
            </button>
          )}
        </div>
      </div>

      {/* Stepper */}
      <ol className="mb-6 grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Profile steps">
        {STEPS.map((label, i) => {
          const state = i === step ? "current" : i < step ? "done" : "todo";
          return (
            <li key={label}>
              <button
                type="button"
                onClick={() => goToStep(i)}
                aria-current={i === step ? "step" : undefined}
                className={`flex w-full items-center gap-2.5 rounded-2xl border px-4 py-3 text-left text-sm font-semibold shadow-card transition ${
                  state === "current"
                    ? "border-primary-600 bg-gradient-to-r from-primary-600 to-violet-600 text-white shadow-md shadow-primary-600/25"
                    : state === "done"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300"
                      : "border-ink-200 bg-white text-ink-600 hover:border-primary-200 hover:text-primary-700"
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                    state === "current"
                      ? "bg-white/20 text-white"
                      : state === "done"
                        ? "bg-emerald-500 text-white"
                        : "bg-ink-100 text-ink-500"
                  }`}
                  aria-hidden="true"
                >
                  {state === "done" ? "✓" : i + 1}
                </span>
                {label}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="card p-6 lg:col-span-2">
          {step === 0 && (
            <>
              <h2 className="text-lg font-extrabold tracking-tight text-ink-900">Academic background</h2>
              <p className="mt-1 text-sm text-ink-500">Where you are now, so eligibility can be checked honestly.</p>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field id="full_name" label="Full name">{text("full_name", { autoComplete: "name" })}</Field>
                <Field id="email" label="Email">{text("email", { type: "email", autoComplete: "email" })}</Field>
                <Field id="country" label="Country you live in">{text("country", { placeholder: "e.g. Pakistan" })}</Field>
                <Field id="nationality" label="Nationality">{text("nationality", { placeholder: "e.g. Pakistani" })}</Field>
                <Field id="current_institution" label="Current institution" span>
                  {text("current_institution", { placeholder: "University or organisation" })}
                </Field>
                <Field id="degree_level" label="Highest degree completed (or in progress)">
                  <Select id="degree_level" value={form.degree_level} onChange={(e) => set("degree_level", e.target.value)} options={DEGREE_LEVELS} />
                </Field>
                <Field id="field_of_study" label="Field of study">
                  {text("field_of_study", { placeholder: "e.g. Artificial Intelligence" })}
                </Field>
                <Field id="cgpa" label="CGPA" hint="On your institution's scale, e.g. 3.65">
                  {text("cgpa", { type: "number", step: "0.01", min: "0", placeholder: "3.65" })}
                </Field>
                <Field id="graduation_year" label="Graduation year">
                  {text("graduation_year", { type: "number", min: "1950", max: "2100", placeholder: "2026" })}
                </Field>
                <Field id="career_stage" label="Career stage">
                  <Select id="career_stage" value={form.career_stage} onChange={(e) => set("career_stage", e.target.value)} options={CAREER_STAGES} />
                </Field>
                <Field id="experience_years" label="Years of research / work experience">
                  {text("experience_years", { type: "number", step: "0.5", min: "0", placeholder: "0" })}
                </Field>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="text-lg font-extrabold tracking-tight text-ink-900">Research</h2>
              <p className="mt-1 text-sm text-ink-500">Your interests and skills become the keywords we search with.</p>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field id="interests" label="Research interests (comma separated)" span>
                  {text("interests", { placeholder: "machine learning, medical imaging, NLP" })}
                </Field>
                <Field id="skills" label="Skills (comma separated)" span>
                  {text("skills", { placeholder: "Python, PyTorch, data analysis" })}
                </Field>
                <Field id="languages" label="Languages you speak (comma separated)" span>
                  {text("languages", { placeholder: "English, Urdu" })}
                </Field>
                <Field id="summary" label="Short summary of your background and goal" span>
                  <textarea
                    id="summary"
                    rows={4}
                    value={form.summary}
                    onChange={(e) => set("summary", e.target.value)}
                    className={inputCls}
                    placeholder="Two or three sentences about what you have done and what you want next."
                  />
                </Field>
                <Field id="publication_titles" label="Publication titles (one per line)" span>
                  <textarea
                    id="publication_titles"
                    rows={4}
                    value={form.publication_titles}
                    onChange={(e) => set("publication_titles", e.target.value)}
                    className={inputCls}
                    placeholder={"Leave empty if you have no publications yet."}
                  />
                </Field>
                <Field id="orcid" label="ORCID iD">{text("orcid", { placeholder: "0000-0000-0000-0000" })}</Field>
                <Field
                  id="google_scholar_url"
                  label="Google Scholar profile link"
                  hint="Google Scholar has no official API; this link is stored for reference only and is never scraped."
                >
                  {text("google_scholar_url", { type: "url", placeholder: "https://scholar.google.com/citations?user=..." })}
                </Field>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="text-lg font-extrabold tracking-tight text-ink-900">Your goal</h2>
              <p className="mt-1 text-sm text-ink-500">What you are aiming for decides which opportunities count as a match.</p>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field id="target_degree" label="What are you looking for?">
                  <Select id="target_degree" value={form.target_degree} onChange={(e) => set("target_degree", e.target.value)} options={TARGET_DEGREES} />
                </Field>
                <Field id="funding_type" label="Funding you need">
                  <Select id="funding_type" value={form.funding_type} onChange={(e) => set("funding_type", e.target.value)} options={FUNDING_TYPES} />
                </Field>
                <Field id="target_countries" label="Target countries (comma separated)" span>
                  {text("target_countries", { placeholder: "Germany, Canada, United Kingdom — or leave empty for anywhere" })}
                </Field>
                <Field id="language_test" label="English language test">
                  <Select id="language_test" value={form.language_test} onChange={(e) => set("language_test", e.target.value)} options={LANGUAGE_TESTS} />
                </Field>
                <Field id="language_score" label="Language test score" hint="e.g. IELTS band 7.0 — leave empty if not taken yet.">
                  {text("language_score", { placeholder: "7.0" })}
                </Field>
                <Field id="passport_status" label="Passport status">
                  <Select id="passport_status" value={form.passport_status} onChange={(e) => set("passport_status", e.target.value)} options={PASSPORT_STATUSES} />
                </Field>
              </div>

              <h3 className="mt-7 text-sm font-extrabold uppercase tracking-wide text-ink-700">Document readiness</h3>
              <p className="mt-1 text-sm text-ink-500">
                Be honest here — your application workspace checklist starts from this.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {DOCUMENTS.map(([key, label]) => (
                  <div key={key} className="flex items-center justify-between gap-3 rounded-xl bg-ink-50 px-4 py-3 ring-1 ring-ink-100">
                    <label className="text-sm font-semibold text-ink-700" htmlFor={`doc-${key}`}>
                      {label}
                    </label>
                    <select
                      id={`doc-${key}`}
                      value={form.document_status[key] || ""}
                      onChange={(e) => setDocument(key, e.target.value)}
                      className="rounded-lg border border-ink-300 bg-white px-2.5 py-1.5 text-sm font-medium text-ink-700 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
                    >
                      <option value="">Not set</option>
                      {form.document_status[key] &&
                        !DOCUMENT_STATES.some(([v]) => v === form.document_status[key]) && (
                          <option value={form.document_status[key]}>{labelizeField(form.document_status[key])}</option>
                        )}
                      {DOCUMENT_STATES.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h2 className="text-lg font-extrabold tracking-tight text-ink-900">Review &amp; confirm</h2>
              <p className="mt-1 text-sm text-ink-500">
                Check that we understood you correctly. Personalized matches stay locked until you confirm.
              </p>

              <div className="mt-5 rounded-2xl bg-ink-50 p-5 ring-1 ring-ink-100">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-bold text-ink-900">Profile completeness</p>
                  <p className="text-2xl font-extrabold tracking-tight text-primary-700">
                    {percent === null ? "—" : `${percent}%`}
                  </p>
                </div>
                <div className="mt-2">
                  <CompletenessBar completeness={completeness} size="lg" />
                </div>
                {missing.length > 0 ? (
                  <div className="mt-4">
                    <p className="text-sm font-semibold text-ink-700">Still missing:</p>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {missing.map((m, i) => (
                        <li
                          key={`${labelizeField(m)}-${i}`}
                          className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200"
                        >
                          {labelizeField(m)}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="mt-3 text-sm font-medium text-emerald-700">
                    Nothing essential is missing.
                  </p>
                )}
                {!ready && (
                  <p className="mt-3 text-sm text-ink-500">
                    Add the missing details above
                    {threshold ? ` to reach ${threshold}%` : ""}, then come back to confirm.
                  </p>
                )}
              </div>

              <div className="mt-5 rounded-2xl border-2 border-primary-100 bg-gradient-to-br from-primary-50 to-violet-50 p-5">
                <p className="eyebrow">What I understood</p>
                {understanding?.summary ? (
                  <p className="mt-2 text-[15px] leading-relaxed text-ink-800">{understanding.summary}</p>
                ) : (
                  <p className="mt-2 text-sm leading-relaxed text-ink-500">
                    Save your profile and the summary of what we understood will appear here for you to check.
                  </p>
                )}
                {Array.isArray(understanding?.keywords) && understanding.keywords.length > 0 && (
                  <div className="mt-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-ink-500">
                      Keywords we will search with
                    </p>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {understanding.keywords.map((k) => (
                        <li key={k} className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-primary-700 ring-1 ring-primary-100">
                          {k}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="mt-3 text-sm text-ink-500">
                  Does this sound like you? If anything is wrong, go back and edit — the summary updates when you save.
                </p>
              </div>

              {confirmed ? (
                <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                  <p className="font-bold text-emerald-900">✓ Profile confirmed</p>
                  <p className="mt-1 text-sm leading-relaxed text-emerald-800">
                    Your personalized matches are grouped into Best Match and Partial Match based on this profile.
                    Editing and saving your profile may ask you to confirm again.
                  </p>
                  <Link to="/my-matches" className={`${btnPrimary} mt-4`}>
                    View my matches →
                  </Link>
                </div>
              ) : (
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={confirm}
                    disabled={!ready || saving || confirming}
                    className={btnPrimary}
                    title={ready ? undefined : "Complete the missing fields first"}
                  >
                    {confirming ? "Confirming..." : "This is correct — confirm my profile"}
                  </button>
                  <button type="button" onClick={() => goToStep(0)} className={btnSecondary}>
                    Edit my answers
                  </button>
                  {!ready && (
                    <p className="text-sm font-medium text-amber-700">
                      Confirm unlocks once your profile is complete enough.
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {/* Step navigation */}
          <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-ink-100 pt-5">
            {step > 0 && (
              <button type="button" onClick={() => goToStep(step - 1)} className={btnSecondary} disabled={saving}>
                ← Back
              </button>
            )}
            <button type="button" onClick={save} disabled={saving || confirming} className={btnSecondary}>
              {saving ? "Saving..." : "Save profile"}
            </button>
            {step < STEPS.length - 1 && (
              <button type="button" onClick={() => goToStep(step + 1)} disabled={saving} className={btnPrimary}>
                {saving ? "Saving..." : `Save & continue to ${STEPS[step + 1]}`} →
              </button>
            )}
            {message && (
              <p className={`text-sm font-medium ${messageIsError ? "text-red-700" : "text-emerald-700"}`} role="status">
                {message}
              </p>
            )}
          </div>
        </section>

        <aside className="space-y-6">
          <div className="card p-6">
            <h2 className="font-extrabold tracking-tight text-ink-900">Upload CV</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-500">
              Upload a PDF or document CV. The backend parses it and pre-fills this form — always review the
              filled-in fields before confirming.
            </p>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.txt"
              onChange={(e) => setCvFile(e.target.files?.[0] || null)}
              className="mt-3 w-full text-sm text-ink-700"
              aria-label="CV file"
            />
            <button type="button" onClick={uploadCv} disabled={!cvFile || cvBusy} className={`${btnSecondary} mt-3`}>
              {cvBusy ? "Parsing CV..." : "Upload and parse CV"}
            </button>
            {cvResult?.error && <p className="mt-3 text-sm font-medium text-red-700">{cvResult.error}</p>}
            {cvResult && !cvResult.error && (
              <p className="mt-3 text-sm font-medium text-emerald-700">
                CV parsed. Review the filled-in fields, complete any gaps, then save.
              </p>
            )}
          </div>

          <div className="card p-6">
            <h2 className="font-extrabold tracking-tight text-ink-900">How this works</h2>
            <ol className="mt-3 space-y-3 text-sm leading-relaxed text-ink-600">
              <li><span className="font-bold text-primary-700">1.</span> Complete this detailed profile.</li>
              <li><span className="font-bold text-primary-700">2.</span> Read “What I understood” and confirm or edit it.</li>
              <li><span className="font-bold text-primary-700">3.</span> See matches grouped by how well they fit you — never a generic list.</li>
              <li><span className="font-bold text-primary-700">4.</span> Start an application workspace, prepare step by step, and submit personally on the official portal.</li>
            </ol>
            {confirmed && (
              <Link to="/my-matches" className={`${btnGhost} mt-3 px-0`}>
                Go to my matches →
              </Link>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
