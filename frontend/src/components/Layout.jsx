import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

/* Minimal stroke icons (24x24) so the sidebar can be scanned at a glance. */
const ICON_PATHS = {
  home: "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5h4v5",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8c.8-3.2 3.6-5 7-5s6.2 1.8 7 5",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0-3a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z",
  calendar: "M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm-1 4h16M8 3v4M16 3v4",
  compass: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm3.5-12.5-2 5-5 2 2-5 5-2Z",
  cap: "M2.5 9.5 12 5l9.5 4.5L12 14 2.5 9.5ZM6.5 11.5V16c0 1.5 2.5 3 5.5 3s5.5-1.5 5.5-3v-4.5M21.5 9.5V15",
  briefcase: "M4 8h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Zm5 0V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18",
  scale: "M12 4v16M6 20h12M12 6H5m7 0h7M5 6l-2.5 6a3.5 3.5 0 0 0 5 0L5 6Zm14 0-2.5 6a3.5 3.5 0 0 0 5 0L19 6Z",
  book: "M5 4h13a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5V4Zm0 0v16M9 8h6M9 12h4",
  building: "M5 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M15 10h4a1 1 0 0 1 1 1v10M3 21h18M8 8h3M8 12h3M8 16h3",
  users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9c.6-3 3-4.5 6-4.5s5.4 1.5 6 4.5M16 5.5a3.5 3.5 0 0 1 0 6.4M18.5 15.8c1.6.7 2.7 2 3 4.2",
  doc: "M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm7 0v4h4M9.5 13h5M9.5 17h5",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  calc: "M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm2 4h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 1 3.5 10.9c-.6.4-1 1-1 1.6V16h-5v-.5c0-.6-.4-1.2-1-1.6A6 6 0 0 1 12 3Z",
  mail: "M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm-.5 1L12 13l8.5-6",
  cpu: "M7 7h10v10H7V7Zm3 3v4h4v-4h-4ZM10 7V4m4 3V4M10 20v-3m4 3v-3M7 10H4m3 4H4m16-4h-3m3 4h-3",
  search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm4.5 10.5L21 21",
};

function NavIcon({ name, className = "h-5 w-5" }) {
  return (
    <svg
      className={`${className} shrink-0`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[name] || ICON_PATHS.compass} />
    </svg>
  );
}

const NAV_GROUPS = [
  {
    heading: "Your journey",
    items: [
      { to: "/", label: "Dashboard", icon: "home", end: true },
      { to: "/profile", label: "My Profile", icon: "user" },
      { to: "/my-matches", label: "My Matches", icon: "target" },
      { to: "/applications", label: "My Applications", icon: "folder" },
      { to: "/documents", label: "Document Vault", icon: "doc" },
      { to: "/deadlines", label: "Deadline Calendar", icon: "calendar" },
    ],
  },
  {
    heading: "Explore",
    items: [
      { to: "/opportunities", label: "Funding Explorer", icon: "compass" },
      { to: "/scholarships", label: "Scholarships & Fellowships", icon: "cap" },
      { to: "/postdocs", label: "Postdoctoral Opportunities", icon: "book" },
      { to: "/jobs", label: "Academic Jobs", icon: "briefcase" },
    ],
  },
  {
    heading: "Tools",
    collapsible: true,
    items: [
      { to: "/matching", label: "Grant Matching", icon: "target" },
      { to: "/eligibility", label: "Eligibility Assessment", icon: "scale" },
      { to: "/publications", label: "Publication Analytics", icon: "chart" },
      { to: "/institutions", label: "Institutions & Labs", icon: "building" },
      { to: "/supervisors", label: "Supervisor Discovery", icon: "users" },
      { to: "/proposal", label: "Proposal Generator", icon: "doc" },
      { to: "/analyzer", label: "Grant Requirement Analyzer", icon: "search" },
      { to: "/budget", label: "Budget Planner", icon: "calc" },
      { to: "/novelty", label: "Novelty Analyzer", icon: "bulb" },
      { to: "/outreach", label: "Email Assistant", icon: "mail" },
      { to: "/collaboration", label: "Collaboration Hub", icon: "users" },
      { to: "/orchestrator", label: "Research Orchestrator", icon: "cpu" },
    ],
  },
];

/* The five stops of the student journey, pinned to the bottom on mobile. */
const MOBILE_NAV = NAV_GROUPS[0].items;

function currentPageLabel(pathname) {
  if (pathname.startsWith("/workspace/")) return "Application Workspace";
  if (pathname.startsWith("/grants/")) return "Opportunity Details";
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (item.end ? pathname === item.to : pathname.startsWith(item.to)) return item.label;
    }
  }
  return "Research Grant Platform";
}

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
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const toolsGroup = NAV_GROUPS.find((g) => g.collapsible);
  const onToolPage = toolsGroup.items.some((item) => location.pathname.startsWith(item.to));
  const [toolsOpen, setToolsOpen] = useState(false);
  const showTools = toolsOpen || onToolPage;

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const navLink = (item) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.end}
      onClick={() => setOpen(false)}
      className={({ isActive }) =>
        `group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
          isActive
            ? "bg-white/10 text-white shadow-inner ring-1 ring-white/10"
            : "text-indigo-200/90 hover:bg-white/5 hover:text-white"
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={`absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-gradient-to-b from-accent-400 to-accent-600 transition-opacity ${
              isActive ? "opacity-100" : "opacity-0"
            }`}
            aria-hidden="true"
          />
          <NavIcon name={item.icon} className="h-[18px] w-[18px] opacity-80 transition group-hover:opacity-100" />
          <span className="min-w-0 truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );

  const links = (
    <nav className="space-y-6 px-3 py-5" aria-label="Main">
      {NAV_GROUPS.map((group) => (
        <div key={group.heading}>
          {group.collapsible ? (
            <button
              type="button"
              onClick={() => setToolsOpen((v) => !v)}
              aria-expanded={showTools}
              className="mb-2 flex w-full items-center justify-between px-3 text-[11px] font-bold uppercase tracking-widest text-indigo-300/80 transition hover:text-indigo-200"
            >
              {group.heading}
              <span
                className={`inline-block transition-transform duration-200 ${showTools ? "rotate-180" : ""}`}
                aria-hidden="true"
              >
                ▾
              </span>
            </button>
          ) : (
            <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-widest text-indigo-300/80">
              {group.heading}
            </p>
          )}
          {(!group.collapsible || showTools) && (
            <div className="space-y-0.5">{group.items.map(navLink)}</div>
          )}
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
            <div className="hidden min-w-0 lg:block">
              <p className="truncate text-base font-extrabold tracking-tight text-ink-900">
                {currentPageLabel(location.pathname)}
              </p>
              <p className="truncate text-xs font-medium text-ink-500">
                Complete your profile, confirm your matches, then prepare each application step by step.
              </p>
            </div>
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

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-28 sm:px-6 lg:px-8 lg:py-8 lg:pb-8">
          <div key={location.pathname} className="page-in">
            <Outlet />
          </div>
        </main>

        <footer className="border-t border-ink-200 bg-white px-4 py-5 pb-24 text-xs leading-relaxed text-ink-500 sm:px-6 lg:px-8 lg:pb-5">
          <p className="mx-auto max-w-7xl">
            <span className="font-semibold text-ink-700">Research Grant Platform</span> — listings are
            shown only when verified against their source. Always confirm deadlines and eligibility
            on the official portal, where you submit personally.
          </p>
        </footer>
      </div>

      {/* Mobile bottom navigation: the five journey stops, always in reach */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-200 bg-white/90 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_24px_-12px_rgba(15,23,42,0.35)] backdrop-blur-md lg:hidden"
        aria-label="Journey"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {MOBILE_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-semibold transition ${
                  isActive ? "text-primary-700" : "text-ink-500 hover:text-ink-800"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-12 items-center justify-center rounded-full transition ${
                      isActive ? "bg-primary-100" : ""
                    }`}
                  >
                    <NavIcon name={item.icon} className="h-5 w-5" />
                  </span>
                  <span className="max-w-full truncate">
                    {item.label.replace("My ", "").replace(" Calendar", "")}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
