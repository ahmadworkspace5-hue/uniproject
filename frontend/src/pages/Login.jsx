import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { btnPrimary, inputCls, labelCls } from "../components/ui";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(email, password);
      navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary-950 via-ink-900 to-violet-950 px-4 py-10">
      <div className="page-in w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-pop">
        <div className="relative overflow-hidden bg-gradient-to-r from-primary-700 via-primary-600 to-violet-600 px-8 py-7 text-white">
          <div className="pointer-events-none absolute -right-8 -top-14 h-36 w-36 rounded-full bg-white/10" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-16 right-16 h-28 w-28 rounded-full bg-accent-400/20" aria-hidden="true" />
          <div className="relative">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-lg font-black ring-1 ring-white/25" aria-hidden="true">
              R
            </span>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight">Welcome back</h1>
            <p className="mt-1 text-sm leading-relaxed text-indigo-100">
              Sign in to continue your journey — your profile, matches, application
              workspaces and deadline reminders are waiting for you.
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
              <label className={labelCls} htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="password">Password</label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="Your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputCls} pr-16`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-2 my-auto h-7 rounded-lg px-2 text-xs font-bold text-primary-700 transition hover:bg-primary-50"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
            <button type="submit" disabled={busy} className={`${btnPrimary} w-full py-2.5`}>
              {busy ? "Signing in..." : "Sign in & continue my journey"}
            </button>
          </form>
          <p className="mt-5 text-sm text-ink-600">
            No account yet?{" "}
            <Link to="/register" className="font-semibold text-primary-700 hover:underline">Create one</Link>
          </p>
          <p className="mt-2 text-sm text-ink-600">
            <Link to="/" className="font-semibold text-primary-700 hover:underline">Continue without signing in</Link>
            {" "}— public funding listings do not require an account.
          </p>
        </div>
      </div>
    </div>
  );
}
