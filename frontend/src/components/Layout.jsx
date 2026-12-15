import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const NAV_GROUPS = [
  {
    heading: "Your journey",
    items: [
      { to: "/", label: "Dashboard", end: true },
      { to: "/profile", label: "My Profile" },
      { to: "/my-matches", label: "My Matches" },
      { to: "/applications", label: "My Applications / Workspaces" },
    ],
  },
  {
    heading: "Explore",
    items: [
      { to: "/opportunities", label: "Funding Explorer" },
      { to: "/scholarships", label: "Scholarships & Fellowships" },
      { to: "/postdocs", label: "Postdoctoral Opportunities" },
      { to: "/jobs", label: "Academic Jobs" },
    ],
  },
  {
    heading: "Tools",
    items: [
      { to: "/matching", label: "Grant Matching" },
      { to: "/eligibility", label: "Eligibility Assessment" },
      { to: "/publications", label: "Publication Analytics" },
      { to: "/institutions", label: "Institutions & Labs" },
      { to: "/supervisors", label: "Supervisor Discovery" },
      { to: "/proposal", label: "Proposal Generator" },
      { to: "/analyzer", label: "Grant Requirement Analyzer" },
      { to: "/budget", label: "Budget Planner" },
      { to: "/novelty", label: "Novelty Analyzer" },
      { to: "/outreach", label: "Email Assistant" },
      { to: "/deadlines", label: "Deadline Calendar" },
      { to: "/collaboration", label: "Collaboration Hub" },
      { to: "/orchestrator", label: "Research Orchestrator" },
    ],
  },
];

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary-500 to-violet-600 text-lg font-black text-white shadow-lg shadow-primary-600/40" aria-hidden="true">
        R
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-extrabold leading-tight tracking-tight text-white">
          Research Grant Platform
        </span>
        <span className="block text-[11px] font-medium leading-tight text-indigo-300">
          Verified funding &amp; grants
        </span>
      </span>
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const links = (
    <nav className="space-y-6 px-3 py-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.heading}>
          <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-widest text-indigo-300/80">
            {group.heading}
          </p>
          <div className="space-y-0.5">
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `block rounded-xl px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? "bg-white/10 text-white shadow-inner ring-1 ring-white/10"
                      : "text-indigo-200/90 hover:bg-white/5 hover:text-white"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );

  const userBlock = (
    <div className="border-t border-white/10 px-5 py-4 text-sm">
      {user ? (
        <>
          <p className="truncate font-semibold text-white">{user.name || user.email}</p>
          <p className="truncate text-xs text-indigo-300">{user.email}</p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 inline-flex items-center rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/20"
          >
            Sign out
          </button>
        </>
      ) : (
        <a href="/login" className="font-semibold text-white hover:underline">
          Sign in
        </a>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-ink-100">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col bg-gradient-to-b from-primary-950 via-ink-900 to-ink-950 shadow-pop lg:flex">
        <div className="border-b border-white/10 px-5 py-5">
          <Brand />
        </div>
        <div className="nice-scroll-dark flex-1 overflow-y-auto">{links}</div>
        {userBlock}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-20 border-b border-ink-200/80 bg-white/85 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3 lg:hidden">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary-500 to-violet-600 text-base font-black text-white" aria-hidden="true">
                R
              </span>
              <p className="truncate font-extrabold tracking-tight text-ink-900">Research Grant Platform</p>
            </div>
            <p className="hidden text-sm font-medium text-ink-500 lg:block">
              Complete your profile, confirm your matches, then prepare each application step by step.
            </p>
            <div className="flex items-center gap-2">
              {user ? (
                <span className="hidden items-center gap-2 rounded-full bg-primary-50 px-3 py-1.5 text-xs font-semibold text-primary-700 ring-1 ring-primary-100 sm:inline-flex">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                  {user.name || user.email}
                </span>
              ) : (
                <a href="/login" className="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-primary-700">
                  Sign in
                </a>
              )}
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="rounded-xl border border-ink-300 bg-white px-3 py-1.5 text-sm font-semibold text-ink-700 shadow-sm transition hover:bg-ink-50 lg:hidden"
                aria-label="Toggle navigation"
                aria-expanded={open}
              >
                Menu
              </button>
            </div>
          </div>
          {open && (
            <div className="mt-3 max-h-[60vh] overflow-y-auto rounded-2xl bg-gradient-to-b from-primary-950 to-ink-950 shadow-pop lg:hidden">
              {links}
              {userBlock}
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>

        <footer className="border-t border-ink-200 bg-white px-4 py-5 text-xs leading-relaxed text-ink-500 sm:px-6 lg:px-8">
          <p className="mx-auto max-w-7xl">
            <span className="font-semibold text-ink-700">Research Grant Platform</span> — listings are
            shown only when verified against their source. Always confirm deadlines and eligibility
            on the official portal, where you submit personally.
          </p>
        </footer>
      </div>
    </div>
  );
}
