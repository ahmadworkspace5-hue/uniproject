import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Layout from "./components/Layout";
import Dashboard from "./pages/Dashboard";
import Login from "./pages/Login";
import Register from "./pages/Register";
const Profile = lazy(() => import("./pages/Profile"));
const MyMatches = lazy(() => import("./pages/MyMatches"));
const Workspace = lazy(() => import("./pages/Workspace"));
const Opportunities = lazy(() => import("./pages/Opportunities"));
const Matching = lazy(() => import("./pages/Matching"));
const Publications = lazy(() => import("./pages/Publications"));
const Institutions = lazy(() => import("./pages/Institutions"));
const Supervisors = lazy(() => import("./pages/Supervisors"));
const Collaboration = lazy(() => import("./pages/Collaboration"));
const Eligibility = lazy(() => import("./pages/Eligibility"));
const Proposal = lazy(() => import("./pages/Proposal"));
const Analyzer = lazy(() => import("./pages/Analyzer"));
const Budget = lazy(() => import("./pages/Budget"));
const Novelty = lazy(() => import("./pages/Novelty"));
const Outreach = lazy(() => import("./pages/Outreach"));
const Deadlines = lazy(() => import("./pages/Deadlines"));
const Applications = lazy(() => import("./pages/Applications"));
const Orchestrator = lazy(() => import("./pages/Orchestrator"));
const OpportunityDetail = lazy(() => import("./pages/OpportunityDetail"));
const Documents = lazy(() => import("./pages/Documents"));
import { Loading } from "./components/ui";

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading label="Checking your session..." />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function UnauthorizedRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    const handler = () => navigate("/login");
    window.addEventListener("rgp:unauthorized", handler);
    return () => window.removeEventListener("rgp:unauthorized", handler);
  }, [navigate]);
  return null;
}

function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-4xl font-bold text-gray-900">Page not found</h1>
      <p className="mt-2 text-gray-600">The page you are looking for does not exist.</p>
      <a href="/" className="mt-6 inline-block rounded-lg bg-primary-600 px-5 py-2.5 font-medium text-white hover:bg-primary-700">
        Go to dashboard
      </a>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <UnauthorizedRedirect />
        <Suspense fallback={<Loading label="Loading page..." />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route element={<Layout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/profile" element={<RequireAuth><Profile /></RequireAuth>} />
            <Route path="/my-matches" element={<RequireAuth><MyMatches /></RequireAuth>} />
            <Route path="/workspace/:id" element={<RequireAuth><Workspace /></RequireAuth>} />
            <Route path="/opportunities" element={<Opportunities />} />
            <Route path="/scholarships" element={<Opportunities presetType="scholarship" title="Scholarship & Fellowship Finder" subtitle="Scholarships and fellowships from verified sources. Type filter preset to scholarship." />} />
            <Route path="/postdocs" element={<Opportunities presetType="postdoc" title="Postdoctoral Opportunities" subtitle="Postdoctoral positions and fellowships from verified sources." />} />
            <Route path="/jobs" element={<Opportunities presetType="job" title="International Academic Jobs" subtitle="Academic and research jobs from verified sources." />} />
            <Route path="/grants/:id" element={<OpportunityDetail />} />
            <Route path="/matching" element={<Matching />} />
            <Route path="/publications" element={<Publications />} />
            <Route path="/institutions" element={<Institutions />} />
            <Route path="/supervisors" element={<Supervisors />} />
            <Route path="/collaboration" element={<Collaboration />} />
            <Route path="/eligibility" element={<Eligibility />} />
            <Route path="/proposal" element={<Proposal />} />
            <Route path="/analyzer" element={<Analyzer />} />
            <Route path="/budget" element={<Budget />} />
            <Route path="/novelty" element={<Novelty />} />
            <Route path="/outreach" element={<Outreach />} />
            <Route path="/deadlines" element={<Deadlines />} />
            <Route path="/applications" element={<Applications />} />
            <Route path="/documents" element={<RequireAuth><Documents /></RequireAuth>} />
            <Route path="/orchestrator" element={<Orchestrator />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
