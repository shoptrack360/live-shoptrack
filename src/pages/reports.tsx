import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import ReportsPanelContent from '@/components/ReportsPanelContent';
import { reports } from 'virtual:content';

const SESSION_TOKEN_KEY = 'lst_portal_token';

export default function ReportsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialReport = searchParams.get('report') ?? undefined;
  const [hydrated, setHydrated] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [roleAuthed, setRoleAuthed] = useState(false);

  useEffect(() => {
    setHydrated(true);
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    const role = sessionStorage.getItem("lst_portal_role") ?? localStorage.getItem("lst_portal_role");
    const allowedRoles = ["leadership", "p_planning", "admin", "system", "owner"];
    if (token) {
      setAuthed(true);
      if (role && allowedRoles.includes(role)) {
        setRoleAuthed(true);
      }
    }
  }, []);

  if (!hydrated) return <div style={{ minHeight: '100vh', background: 'hsl(var(--background))' }} />;

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
          <p className="text-sm font-mono mb-4" style={{ color: 'hsl(var(--foreground))' }}>
            <span>{reports.authGate.message}</span>
          </p>
          <button
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/?returnTo=/reports'); }}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            <span>{reports.authGate.signInButton}</span>
          </button>
        </div>
      </div>
    );
  }

  if (authed && !roleAuthed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "white" }}>
        <div className="rounded-xl p-8 text-center max-w-md w-full mx-4"
          style={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}>
          <h2 className="text-lg font-bold text-red-600 mb-2">Access Denied</h2>
          <p className="text-xs font-mono mb-6" style={{ color: "hsl(var(--muted-foreground))" }}>
            This resource is restricted to authorized compliance, planning, and management roles only under AS9100 & FAA security controls.
          </p>
          <button
            onClick={() => navigate("/")}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: "hsl(var(--primary))", color: "white" }}>
            Return to Workspace
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>Reports — ShopTrack 360</title>
        <meta name="description" content="ShopTrack 360 operational reports: timesheets, QA, NCR, receiving, compliance, and forms — filterable by S/N, task, WO, and date." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">Reports — ShopTrack 360</h1>

      <ReportsPanelContent
        initialReport={initialReport}
        onClose={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
      />
    </>
  );
}
