import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { btnPrimary, inputCls, labelCls } from "../components/ui";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await register(name, email, password);
      // Next step in the journey: the detailed profile form. Matches
      // are only shown after the profile is complete and confirmed.
      navigate("/profile");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary-950 via-ink-900 to-violet-950 px-4 py-10">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-pop">
        <div className="relative overflow-hidden bg-gradient-to-r from-primary-700 via-primary-600 to-violet-600 px-8 py-7 text-white">
          <div className="pointer-events-none absolute -right-8 -top-14 h-36 w-36 rounded-full bg-white/10" aria-hidden="true" />
          <div className="relative">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-lg font-black ring-1 ring-white/25" aria-hidden="true">
              R
            </span>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight">Create an account</h1>
            <p className="mt-1 text-sm leading-relaxed text-indigo-100">
              Step 1 of your journey. Next you will complete a detailed profile, confirm what we
              understood about you, and only then see opportunities that genuinely fit.
            </p>
          </div>
        </div>
        <div className="px-8 py-7">
          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800" role="alert">
              {error}
            </div>
          )}
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className={labelCls} htmlFor="name">Full name</label>
              <input id="name" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="email">Email</label>
              <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="password">Password</label>
              <input id="password" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
            </div>
            <button type="submit" disabled={busy} className={`${btnPrimary} w-full py-2.5`}>
              {busy ? "Creating account..." : "Create account & start my profile"}
            </button>
          </form>
          <ol className="mt-5 space-y-1.5 text-sm text-ink-500">
            <li><span className="font-bold text-primary-700">1.</span> Detailed profile — background, research, goal</li>
            <li><span className="font-bold text-primary-700">2.</span> Confirm “what I understood”</li>
            <li><span className="font-bold text-primary-700">3.</span> Best Match &amp; Partial Match opportunities</li>
            <li><span className="font-bold text-primary-700">4.</span> Prepare in a workspace, submit on the official portal</li>
          </ol>
          <p className="mt-5 text-sm text-ink-600">
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-primary-700 hover:underline">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
