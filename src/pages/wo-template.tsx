/**
 * /wo-template — Work Order Template Workflow page.
 *
 * Own login (wo_template_session in sessionStorage), own header.
 * Roles allowed: admin | qa | tech | inspector | manufacturing_engineer
 *
 * View states:
 *   'log'      — list of all WO Planners
 *   'new'      — creation form (admin only)
 *   'workflow' — 7-step form for a specific WO Planner
 */
import { Helmet } from '@dr.pogodin/react-helmet';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { wo_template } from 'virtual:content';
import type { WoTemplate, WoSession } from '../components/wo-template/types';
import WoLogin from '../components/wo-template/WoLogin';
import WoHeader from '../components/wo-template/WoHeader';
import WoLog from '../components/wo-template/WoLog';
import WoNewForm from '../components/wo-template/WoNewForm';
import WoWorkflow from '../components/wo-template/WoWorkflow';
import WoStepBuilder from '../components/wo-template/WoStepBuilder';
import WoRelease from '../components/wo-template/WoRelease';
import { openWoPrintView } from '../components/wo-template/WoTemplatePrintView';

const SESSION_KEY = 'wo_template_session';

type ViewState = 'log' | 'new' | 'workflow' | 'steps' | 'release';

export default function WoTemplatePage() {
  const navigate = useNavigate();
  const [session, setSession] = useState<WoSession | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [view, setView] = useState<ViewState>('log');
  const [activeWo, setActiveWo] = useState<WoTemplate | null>(null);

  // ── SSR-safe session restore ──────────────────────────────────────────────
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) setSession(JSON.parse(raw) as WoSession);
    } catch {



      // ignore
    }setSessionLoaded(true);}, []);
  function handleLogin(s: WoSession) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
    setSession(s);
  }

  function handleLock() {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setView('log');
    setActiveWo(null);
  }

  // ── Navigation helpers ────────────────────────────────────────────────────
  function openWo(wo: WoTemplate) {
    setActiveWo(wo);
    setView('workflow');
  }

  function openNew() {
    setActiveWo(null);
    setView('new');
  }

  function backToLog() {
    setActiveWo(null);
    setView('log');
  }

  async function afterCreate(id: number | null) {
    if (!id) {
      // insertId missing — fall back to log so the user can open the new WO manually
      backToLog();
      return;
    }
    try {
      const res = await fetch(`/api/wo-template?id=${id}`);
      if (!res.ok) {backToLog();return;}
      const data = (await res.json()) as WoTemplate;
      // Guard: ensure we got a single object, not an array (id=0 fallthrough defence)
      if (!data || Array.isArray(data) || !data.id) {backToLog();return;}
      setActiveWo(data);
      setView('workflow');
    } catch {
      backToLog();
    }
  }

  function handleRefresh(updated: WoTemplate) {
    setActiveWo(updated);
  }

  function handlePrint() {
    if (!activeWo) return;
    const mode =
      activeWo.supervisorStamp ? 'step7' as const :
      activeWo.qaFinalStamp    ? 'step6' as const :
      activeWo.qa1Stamp        ? 'step5' as const :
      'step3' as const;
    openWoPrintView(activeWo, mode);
  }

  // ── Render ────────────────────────────────────────────────────────────────
  if (!sessionLoaded) return null;

  if (!session) {
    return (
      <>
        <Helmet>
          <title>WO Planning — ShopTrack 360</title>
          <meta name="description" content="Work Order Template workflow — internal use only." />
          <meta name="robots" content="noindex,nofollow" />
        </Helmet>
        <WoLogin onLogin={handleLogin} />
      </>);

  }

  const activeWoNumber = activeWo?.woNumber ?? null;

  return (
    <>
      <Helmet>
        <title>WO Planning — ShopTrack 360</title>
        <meta name="description" content="Work Order Planning workflow — internal use only." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div
        className="min-h-screen flex flex-col"
        style={{ background: 'hsl(var(--background))' }}>
        
        <h1 className="sr-only">{wo_template.srHeading}</h1>

        {/* Header */}
        <WoHeader
          session={session}
          activeWoNumber={activeWoNumber}
          onLock={handleLock}
          onBack={backToLog}
          onPrint={activeWo ? handlePrint : undefined} />
        

        {/* Page title block */}
        <div
          className="px-5 pt-5 pb-0"
          style={{ background: 'hsl(var(--background))' }}>
          
          <h2
            className="text-2xl font-bold leading-tight"
            style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}>
            
            Work Order Planning
          </h2>
          <p
            className="text-sm mt-0.5 mb-3"
            style={{ color: 'hsl(var(--muted-foreground))', fontFamily: 'var(--font-sans)' }}>
            
            Initiate, track, and sign off MRO and Manufacturing work orders.
          </p>
        </div>

        {/* Tab bar + portal return */}
        <div
          className="flex items-center justify-between gap-0 px-5"
          style={{ borderBottom: '1px solid hsl(var(--border) / 0.2)' }}>
          
          <div className="flex items-center gap-0">
            <button
              onClick={backToLog}
              className="px-0 mr-6 py-2 text-sm font-semibold transition-colors"
              style={{
                borderBottom: view === 'log' ? '2px solid hsl(var(--primary))' : '2px solid transparent',
                color: view === 'log' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                background: 'transparent'
              }}>Work Orders Log


            </button>
            {activeWo &&
            <button
              onClick={() => setView('workflow')}
              className="px-0 mr-6 py-2 text-sm font-semibold transition-colors"
              style={{
                borderBottom: view === 'workflow' ? '2px solid hsl(var(--primary))' : '2px solid transparent',
                color: view === 'workflow' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                background: 'transparent'
              }}>
              
                {activeWo.woNumber}
              </button>
            }
            {activeWo &&
            <button
              onClick={() => setView('steps')}
              className="px-0 mr-6 py-2 text-sm font-semibold transition-colors"
              style={{
                borderBottom: view === 'steps' ? '2px solid hsl(var(--primary))' : '2px solid transparent',
                color: view === 'steps' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                background: 'transparent'
              }}>
              Step Builder
            </button>
            }
            {activeWo &&
            <button
              onClick={() => setView('release')}
              className="px-0 mr-6 py-2 text-sm font-semibold transition-colors"
              style={{
                borderBottom: view === 'release' ? '2px solid hsl(var(--primary))' : '2px solid transparent',
                color: view === 'release' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                background: 'transparent'
              }}>
              Release
            </button>
            }
          </div>
          <button
            type="button"
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="flex items-center gap-1 px-3 py-1.5 mb-1 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150 whitespace-nowrap"
            style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'hsl(var(--muted))';
              e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.4)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'hsl(var(--muted) / 0.5)';
              e.currentTarget.style.borderColor = 'hsl(var(--border))';
            }}>
            ← Workspace
          </button>
        </div>

        {/* Content area */}
        <div className="flex-1 overflow-y-auto">
          {view === 'log' &&
          <WoLog
            session={session}
            onOpen={openWo}
            onNew={openNew} />

          }

          {view === 'new' &&
          <WoNewForm
            session={session}
            onCreated={(id: number | null) => void afterCreate(id)}
            onCancel={backToLog} />

          }

          {view === 'workflow' && activeWo &&
          <WoWorkflow
            wo={activeWo}
            session={session}
            onRefresh={handleRefresh} />

          }

          {view === 'steps' && activeWo &&
          <WoStepBuilder
            wo={activeWo}
            session={session} />

          }

          {view === 'release' && activeWo &&
          <WoRelease
            wo={activeWo}
            session={session}
            onReleased={(updated) => { setActiveWo(updated); }} />

          }
        </div>

        {/* Footer — matches all other pages */}
        <footer
          className="shrink-0 mt-auto"
          style={{ borderTop: '1px solid hsl(var(--border) / 0.5)', background: 'hsl(var(--background))' }}>
          
          <div className="max-w-5xl mx-auto px-8 py-1 flex items-center justify-between gap-4">
            <span className="text-[10px] font-mono tracking-[0.18em] uppercase shrink-0" style={{ color: 'hsl(var(--primary))' }}>
              {wo_template.footer.brand}
            </span>
            <span className="text-[10px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {wo_template.footer.auditNote}
            </span>
            <span className="text-[10px] font-mono tracking-[0.12em] uppercase shrink-0" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {wo_template.footer.confidential}
            </span>
          </div>
        </footer>
      </div>
    </>);

}