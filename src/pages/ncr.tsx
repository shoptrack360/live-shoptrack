/**
 * /ncr — Dedicated NCR Workflow page.
 *
 * Own login (ncr_session in sessionStorage), own header.
 * Supports both Shop NCRs (NCR-XXXX) and Receiving NCRs (RNCR-XXXX).
 *
 * View states:
 *   'log'       — list of all NCRs for the selected type
 *   'new'       — Step 1 creation form
 *   'workflow'  — 6-step form for a specific NCR
 *   'supersede' — supersession confirmation
 */
import { Helmet } from '@dr.pogodin/react-helmet';
import { useState, useEffect } from 'react';
import { ncr as ncrContent } from 'virtual:content';
import type { NcrSession, NcrType, AnyNcr } from '../components/ncr/types';
import NcrLogin from '../components/ncr/NcrLogin';
import NcrHeader from '../components/ncr/NcrHeader';
import NcrLog from '../components/ncr/NcrLog';
import NcrNewFormShop from '../components/ncr/NcrNewFormShop';
import NcrNewFormRec from '../components/ncr/NcrNewFormRec';
import NcrWorkflow from '../components/ncr/NcrWorkflow';
import NcrSupersede from '../components/ncr/NcrSupersede';

const SESSION_KEY = 'ncr_session';

// NCR roles that are allowed to access the workflow
const NCR_ELIGIBLE_ROLES = new Set(['inspector', 'manufacturing_engineer', 'mrb_engineer', 'qa', 'admin']);

/** Try to build an NcrSession from the portal session stored in sessionStorage. */
function getPortalSession(): NcrSession | null {
  try {
    const username = sessionStorage.getItem('lst_portal_user');
    const role = sessionStorage.getItem('lst_portal_role');
    const stampNumber = sessionStorage.getItem('lst_portal_stamp') ?? null;
    if (username && role && NCR_ELIGIBLE_ROLES.has(role)) {
      return { username, role: role as NcrSession['role'], stampNumber };
    }
  } catch {
    // sessionStorage not available (SSR)
  }
  return null;
}

type ViewState = 'log' | 'new' | 'workflow' | 'supersede';

export default function NcrPage() {
  const [session, setSession] = useState<NcrSession | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [ncrType, setNcrType] = useState<NcrType>('shop');
  const [view, setView] = useState<ViewState>('log');
  const [activeNcr, setActiveNcr] = useState<AnyNcr | null>(null);

  // ── SSR-safe session restore ──────────────────────────────────────────────────
  useEffect(() => {
    try {
      // 1. Check for an existing NCR-specific session
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as NcrSession;
        setSession(parsed);
        setSessionLoaded(true);
        return;
      }
      // 2. Fall back to portal session — auto-login if role is NCR-eligible
      const portalSession = getPortalSession();
      if (portalSession) {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(portalSession));
        setSession(portalSession);
      }
    } catch {
      // ignore
    }
    setSessionLoaded(true);
  }, []);

  function handleLogin(s: NcrSession) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
    setSession(s);
  }

  function handleLock() {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setView('log');
    setActiveNcr(null);
  }

  // ── Navigation helpers ────────────────────────────────────────────────────────
  function openNcr(ncr: AnyNcr) {
    setActiveNcr(ncr);
    setView('workflow');
  }

  function openNew() {
    setActiveNcr(null);
    setView('new');
  }

  function backToLog() {
    setActiveNcr(null);
    setView('log');
  }

  async function afterCreate(id: number) {
    // Load the newly created NCR and open it in the workflow view
    try {
      const res = await fetch(`/api/ncr/workflow?type=${ncrType}&id=${id}`);
      const data = await res.json() as AnyNcr;
      setActiveNcr(data);
      setView('workflow');
    } catch {
      backToLog();
    }
  }

  function handleRefresh(updated: AnyNcr) {
    setActiveNcr(updated);
  }

  function startSupersede() {
    setView('supersede');
  }

  async function afterSupersede(newId: number) {
    // Open the new superseding NCR
    try {
      const res = await fetch(`/api/ncr/workflow?type=${ncrType}&id=${newId}`);
      const data = await res.json() as AnyNcr;
      setActiveNcr(data);
      setView('workflow');
    } catch {
      backToLog();
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────────
  if (!sessionLoaded) return null;

  if (!session) {
    return (
      <>
        <Helmet>
          <title>NCR Workflow — ShopTrack 360</title>
          <meta name="robots" content="noindex,nofollow" />
        </Helmet>
        <NcrLogin onLogin={handleLogin} />
      </>
    );
  }

  const activeNcrNumber = activeNcr
    ? ('ncrNumber' in activeNcr ? activeNcr.ncrNumber : activeNcr.recNcrNumber)
    : null;

  return (
    <>
      <Helmet>
        <title>NCR Workflow — ShopTrack 360</title>
        <meta name="description" content="Non-Conformance Report workflow — internal use only." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div
        className="min-h-screen flex flex-col"
        style={{ background: 'hsl(var(--background))' }}
      >
        {/* Visually hidden h1 for SEO/a11y — page is noindex */}
        <h1 className="sr-only">{ncrContent.pageTitle}</h1>
        {/* Header */}
        <NcrHeader
          session={session}
          activeNcrNumber={activeNcrNumber}
          ncrType={ncrType}
          onLock={handleLock}
          onBack={backToLog}
        />

        {/* Type tabs + portal return */}
        <div
          className="flex items-center justify-between gap-0 px-4 pt-3"
          style={{ borderBottom: '1px solid hsl(var(--border) / 0.2)' }}
        >
          <div className="flex items-center gap-0">
            {(['shop', 'rec'] as NcrType[]).map(t => (
              <button
                key={t}
                onClick={() => {
                  if (t !== ncrType) {
                    setNcrType(t);
                    setView('log');
                    setActiveNcr(null);
                  }
                }}
                className="px-5 py-2 text-sm font-semibold transition-colors"
                style={{
                  borderBottom: ncrType === t ? '2px solid hsl(var(--primary))' : '2px solid transparent',
                  color: ncrType === t ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                  background: 'transparent',
                }}
              >
                {t === 'shop' ? ncrContent.tabShop : ncrContent.tabRec}
              </button>
            ))}
          </div>
          <a
            href="/"
            className="flex items-center gap-1 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150 whitespace-nowrap"
            style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }}
            onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--muted))'; (e.currentTarget as HTMLAnchorElement).style.borderColor = 'hsl(var(--primary) / 0.4)'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--muted) / 0.5)'; (e.currentTarget as HTMLAnchorElement).style.borderColor = 'hsl(var(--border))'; }}
          >
            ← Workspace
          </a>
        </div>

        {/* Content area */}
        <div className="flex-1 overflow-y-auto">
          {view === 'log' && (
            <NcrLog
              session={session}
              ncrType={ncrType}
              onOpen={openNcr}
              onNew={openNew}
            />
          )}

          {view === 'new' && ncrType === 'shop' && (
            <NcrNewFormShop
              session={session}
              onCreated={id => void afterCreate(id)}
              onCancel={backToLog}
            />
          )}

          {view === 'new' && ncrType === 'rec' && (
            <NcrNewFormRec
              session={session}
              onCreated={id => void afterCreate(id)}
              onCancel={backToLog}
            />
          )}

          {view === 'workflow' && activeNcr && (
            <NcrWorkflow
              ncr={activeNcr}
              ncrType={ncrType}
              session={session}
              onRefresh={handleRefresh}
              onSupersede={startSupersede}
            />
          )}

          {view === 'supersede' && activeNcr && (
            <NcrSupersede
              ncr={activeNcr}
              ncrType={ncrType}
              session={session}
              onDone={id => void afterSupersede(id)}
              onCancel={() => setView('workflow')}
            />
          )}
        </div>

        {/* Footer — matches all other pages */}
        <footer
          className="shrink-0 mt-auto"
          style={{
            borderTop: '1px solid hsl(var(--border) / 0.5)',
            background: 'hsl(var(--background))',
          }}
        >
          <div className="max-w-5xl mx-auto px-8 py-1 flex items-center justify-center">
            <span
              className="text-[10px] font-mono tracking-[0.12em] uppercase whitespace-nowrap"
              style={{ color: 'hsl(var(--muted-foreground))' }}
            >
              All actions are audit-logged &nbsp;·&nbsp; ShopTrack 360 v3.0.0 &nbsp;·&nbsp; Engineered by{' '}
              <a
                href="https://shoptracksoft.com"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'hsl(var(--foreground))', textDecoration: 'none' }}
                onMouseEnter={(e) => {(e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--primary))';}}
                onMouseLeave={(e) => {(e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--foreground))';}}
              >
                ShopTrack Soft
              </a>
              &nbsp;·&nbsp; Confidential
            </span>
          </div>
        </footer>
      </div>
    </>
  );
}
