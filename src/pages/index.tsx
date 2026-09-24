import React from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { Zap, AlertTriangle, ShieldCheck, ClipboardCheck, FileWarning, Wrench, GraduationCap, ClipboardList, Package, Truck, Clock, CheckSquare, FilePen, Timer } from 'lucide-react';

import WorkspaceView from '@/components/WorkspaceView';
import ReportsSection from '@/components/ReportsSection';
import { EVT_GUIDE_TOGGLE, EVT_SESSION_CHANGE } from '@/layouts/parts/Header';
import { home } from 'virtual:content';
import { workspace } from 'virtual:content';

function Reticle({ corner }: {corner: 'tl' | 'tr' | 'bl' | 'br';}) {
  const positions: Record<string, string> = {
    tl: 'top-0 left-0 border-t border-l',
    tr: 'top-0 right-0 border-t border-r',
    bl: 'bottom-0 left-0 border-b border-l',
    br: 'bottom-0 right-0 border-b border-r'
  };
  return (
    <span
      className={`absolute w-4 h-4 ${positions[corner]}`}
      style={{ borderColor: 'hsl(var(--primary))' }} />);
}

const SESSION_KEY = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';

export default function HomePage() {
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [authorized, setAuthorized] = useState(false);

  // Restore session from sessionStorage on client mount (safe — no SSR access).
  useEffect(() => {
    const stored = sessionStorage.getItem(SESSION_KEY);
    if (stored) {
      setUsername(stored);
      setAuthorized(true);
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
    }
  }, []);
  const [authError, setAuthError] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);

  // ── Live KPI state ──────────────────────────────────────────────────────────
  interface KpiData {
    reworkHours:       string;
    openNcrs:          number;
    productivity:      string;
    firstPassPct:      number | null;
    firstPassApproved: number;
    firstPassTotal:    number;
  }
  const [kpis, setKpis] = useState<KpiData | null>(null);

  useEffect(() => {
    if (!authorized) return;
    fetch('/api/portal/kpis')
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setKpis(data); })
      .catch(() => {/* silently ignore — cards keep showing — */});
  }, [authorized]);

  // Listen for the header's Visitor Guide toggle button
  useEffect(() => {
    function onGuideToggle() {setGuideOpen((o) => !o);}
    window.addEventListener(EVT_GUIDE_TOGGLE, onGuideToggle);
    return () => window.removeEventListener(EVT_GUIDE_TOGGLE, onGuideToggle);
  }, []);

  async function handleAuthorize() {
    if (!username.trim()) return;
    setAuthError('');
    try {
      const res = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: passcode.trim() })
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? 'Authorization failed');
        return;
      }
      sessionStorage.setItem(SESSION_KEY, data.username);
      sessionStorage.setItem(SESSION_ROLE_KEY, data.role ?? '');
      setAuthorized(true);
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
    } catch {
      sessionStorage.setItem(SESSION_KEY, username.trim());
      sessionStorage.setItem(SESSION_ROLE_KEY, '');
      setAuthorized(true);
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
    }
  }

  function handleLock() {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_ROLE_KEY);
    setAuthorized(false);
    setUsername('');
    setPasscode('');
    setAuthError('');
    window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
  }

  return (
    <>
      <Helmet>
        <title>{home.seoTitle}</title>
        <meta name="description" content="Live-ShopTrack corporate access portal. Authorized personnel only." />
        <meta name="robots" content="noindex, nofollow" />
        <link rel="canonical" href="https://live-shoptrack.com" />
      </Helmet>

      <main
        className="relative min-h-screen w-full flex flex-col items-center justify-center overflow-hidden"
        style={{ background: 'hsl(var(--background))' }}>
        
        {/* Background grid */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: `
              linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px),
              linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)
            `,
            backgroundSize: '40px 40px'
          }} />
        

        {/* Radial vignette */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'radial-gradient(ellipse 80% 70% at 50% 50%, transparent 40%, hsl(var(--background)) 100%)'
          }} />
        

        <AnimatePresence mode="wait">
          {!authorized ? (
          /* ── LOGIN VIEW ── */
          <motion.div
            key="login"
            className="relative z-10 flex flex-col items-center gap-8 w-full px-4"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.3, ease: 'easeOut' as const }}>
            
              <img
              src="/airo-assets/images/logo/horizontal"
              alt="Live-ShopTrack"
              className="block h-auto max-h-12 w-auto max-w-xs object-contain" />
            

              <p
              className="text-xs tracking-[0.3em] uppercase font-mono -mt-4"
              style={{ color: 'hsl(var(--primary))' }}>
              
                {home.kicker}
              </p>

              <motion.div
              className="relative w-full max-w-sm rounded-sm p-8"
              style={{
                background: 'hsl(var(--card))',
                border: '1px solid hsl(var(--primary) / 0.6)'
              }}
              animate={{
                boxShadow: [
                '0 0 16px hsl(var(--primary) / 0.15), 0 0 40px hsl(var(--primary) / 0.06)',
                '0 0 28px hsl(var(--primary) / 0.3), 0 0 64px hsl(var(--primary) / 0.12)',
                '0 0 16px hsl(var(--primary) / 0.15), 0 0 40px hsl(var(--primary) / 0.06)']

              }}
              transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' as const }}>
              
                <Reticle corner="tl" />
                <Reticle corner="tr" />
                <Reticle corner="bl" />
                <Reticle corner="br" />

                {/* Visually hidden h1 for SEO */}
                <h1 className="sr-only">{home.seoTitle}</h1>

                <div className="mb-8">
                  <div
                  className="h-px w-full"
                  style={{ background: 'hsl(var(--primary) / 0.25)' }} />
                
                </div>

                <div className="flex flex-col gap-6">
                  <div className="flex flex-col gap-2">
                    <label
                    htmlFor="username"
                    className="text-[10px] tracking-[0.25em] uppercase font-mono"
                    style={{ color: 'hsl(var(--primary))' }}>
                    
                      Username
                    </label>
                    <input
                    id="username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAuthorize()}
                    className="w-full rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150"
                    style={{
                      background: 'hsl(var(--background))',
                      border: '1px solid hsl(var(--primary) / 0.3)',
                      color: 'hsl(var(--foreground))'
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.border = '1px solid hsl(var(--primary))';
                      e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
                      e.currentTarget.style.boxShadow = 'none';
                    }}
                    placeholder={home.usernamePlaceholder} />
                  
                  </div>

                  <div className="flex flex-col gap-2">
                    <label
                    htmlFor="passcode"
                    className="text-[10px] tracking-[0.25em] uppercase font-mono"
                    style={{ color: 'hsl(var(--primary))' }}>
                    
                      Passcode
                    </label>
                    <input
                    id="passcode"
                    type="password"
                    inputMode="numeric"
                    autoComplete="current-password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAuthorize()}
                    className="w-full rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150"
                    style={{
                      background: 'hsl(var(--background))',
                      border: '1px solid hsl(var(--primary) / 0.3)',
                      color: 'hsl(var(--foreground))'
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.border = '1px solid hsl(var(--primary))';
                      e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
                      e.currentTarget.style.boxShadow = 'none';
                    }}
                    placeholder={home.passcodePlaceholder} />
                  
                  </div>

                  <motion.button
                  type="button"
                  onClick={handleAuthorize}
                  className="w-full py-3 rounded-sm text-sm font-bold tracking-[0.15em] uppercase font-mono transition-all duration-150"
                  style={{
                    background: 'hsl(var(--primary))',
                    color: 'hsl(var(--portal-btn-text))'
                  }}
                  whileHover={{ filter: 'brightness(1.15)' }}
                  whileTap={{ scale: 0.98 }}>
                  
                    {home.authorizeButton}
                  </motion.button>

                  {authError &&
                <p className="text-xs text-center font-mono" style={{ color: 'hsl(var(--destructive))' }}>
                      ⚠ {authError}
                    </p>
                }

                  <div className="flex items-center justify-center gap-2 pt-1">
                    <span
                    className="inline-block w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{ background: 'hsl(var(--portal-status-green))' }} />
                  
                    <span
                    className="text-[10px] tracking-[0.2em] uppercase font-mono"
                    style={{ color: 'hsl(var(--muted-foreground))' }}>
                    
                      {home.statusText}
                    </span>
                  </div>
                </div>
              </motion.div>

              <p
              className="text-[10px] tracking-[0.15em] uppercase font-mono text-center"
              style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
              
                {home.footerNote}
              </p>
            </motion.div>) : (

          /* ── WORKSPACE VIEW ── */
          <motion.div
            key="workspace"
            className="relative z-10 w-full min-h-screen flex items-start justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' as const }}>
            
              <WorkspaceView onLock={handleLock}>

                {/* Metric strip */}
                <div className="grid grid-cols-4 gap-2">
                  {workspace.metrics.map((metric, i) => {
                    // Resolve live value for each card
                    let liveValue: string = '—';
                    let liveDelta: string = metric.delta;
                    if (kpis) {
                      if (metric.id === 'm1') liveValue = `${kpis.reworkHours} hrs`;
                      if (metric.id === 'm2') liveValue = String(kpis.openNcrs);
                      if (metric.id === 'm3') liveValue = `${kpis.productivity} hrs`;
                      if (metric.id === 'm4') {
                        liveValue = kpis.firstPassPct !== null ? `${kpis.firstPassPct}%` : '—';
                        liveDelta = kpis.firstPassTotal > 0
                          ? `${kpis.firstPassApproved} / ${kpis.firstPassTotal}`
                          : '';
                      }
                    }
                    return (
                <motion.div
                  key={metric.id}
                  className="relative rounded-sm px-3 py-2 flex flex-col gap-0"
                  style={{
                    background: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--primary) / 0.25)'
                  }}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: i * 0.07, ease: 'easeOut' as const }}>

                      <div
                    className="absolute top-0 left-0 right-0 h-px rounded-t-sm"
                    style={{ background: 'hsl(var(--primary) / 0.5)' }} />

                      <span
                    className="text-[9px] tracking-[0.2em] uppercase font-mono truncate"
                    style={{ color: 'hsl(var(--muted-foreground))' }}>
                        {metric.label}
                      </span>
                      <span
                    className="text-base font-bold font-mono leading-tight"
                    style={{ color: kpis ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground) / 0.4)' }}>
                        {liveValue}
                      </span>
                      <span
                    className="text-[9px] font-mono"
                    style={{ color: 'hsl(var(--primary))' }}>
                        {liveDelta}
                      </span>
                    </motion.div>
                  );
                })}
                </div>

                {/* Two-column grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                  {/* Left — tracker buttons */}
                  <motion.div
                  className="relative rounded-sm p-6 flex flex-col gap-2"
                  style={{
                    background: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--primary) / 0.25)'
                  }}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.35, delay: 0.3, ease: 'easeOut' as const }}>
                  
                    <p
                    className="text-[10px] tracking-[0.25em] uppercase font-mono mb-2"
                    style={{ color: 'hsl(var(--muted-foreground))' }}>
                    
                      Tracker Modules
                    </p>

                    {([
                  { Icon: Zap, label: 'TASK TIMESHEET TRACKER', onClick: () => navigate('/timesheet') },
                  { Icon: FilePen, label: 'WO TIMESHEET TRACKER' },
                  { Icon: ShieldCheck, label: 'QA TASK APPROVAL TRACKER' },
                  { Icon: ClipboardCheck, label: 'QA WO APPROVAL TRACKER' },

                  { Icon: AlertTriangle, label: 'NCR PROCESS TRACKER', onClick: () => navigate('/ncr') },
                  { Icon: Wrench, label: 'TOOLING CERTIFICATION TRACKER' },
                  { Icon: GraduationCap, label: 'EMPLOYEE TRAINING TRACKER' },
                  { Icon: Package, label: 'INVENTORY TRACKER' }] as
                  {Icon: React.ElementType;label: string;onClick?: () => void;}[]).map(({ Icon, label, onClick }) =>
                  <motion.button
                    key={label}
                    type="button"
                    onClick={onClick}
                    className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono flex items-center justify-start gap-3 py-2.5 px-4"
                    style={{
                      background: 'transparent',
                      border: '1px solid hsl(var(--primary) / 0.35)',
                      color: 'hsl(var(--primary) / 0.65)'
                    }}
                    whileHover={{
                      borderColor: 'hsl(var(--primary))',
                      color: 'hsl(var(--primary))',
                      background: 'hsl(var(--primary) / 0.10)'
                    }}
                    whileTap={{ scale: 0.98 }}
                    transition={{ duration: 0.15 }}>
                    
                        <Icon size={15} strokeWidth={2} className="shrink-0" />
                        <span className="text-xs">{label}</span>
                      </motion.button>
                  )}
                  </motion.div>

                  {/* Right — Report shortcuts + collapsible Visitor Guide */}
                  <motion.div
                  className="relative rounded-sm overflow-hidden flex flex-col"
                  style={{
                    background: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--primary) / 0.25)'
                  }}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.35, delay: 0.35, ease: 'easeOut' as const }}>

                    {/* Visitor Guide panel — slides in when open */}
                    <AnimatePresence initial={false}>
                      {guideOpen &&
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: 'easeInOut' as const }}
                      className="overflow-hidden"
                      style={{ borderBottom: '1px solid hsl(var(--portal-status-amber) / 0.25)' }}>
                      
                          <div className="px-5 pt-4 pb-4 flex flex-col gap-3"
                      style={{ background: 'hsl(var(--portal-guide-card))' }}>
                            <div className="flex items-center justify-between">
                              <p
                            className="text-[10px] tracking-[0.25em] uppercase font-mono"
                            style={{ color: 'hsl(var(--portal-status-amber))' }}>
                            
                                {workspace.guideTitle}
                              </p>
                              {/* Retract button */}
                              <button
                            type="button"
                            onClick={() => setGuideOpen(false)}
                            className="text-[9px] font-mono tracking-[0.15em] uppercase px-2 py-0.5 rounded-sm transition-all duration-150"
                            style={{
                              color: 'hsl(var(--portal-status-amber))',
                              border: '1px solid hsl(var(--portal-status-amber) / 0.35)',
                              background: 'transparent'
                            }}
                            onMouseEnter={(e) => {e.currentTarget.style.background = 'hsl(var(--portal-status-amber) / 0.12)';}}
                            onMouseLeave={(e) => {e.currentTarget.style.background = 'transparent';}}>
                            
                                ✕ Retract
                              </button>
                            </div>
                            <div className="h-px w-full" style={{ background: 'hsl(var(--portal-status-amber) / 0.2)' }} />
                            <ol className="flex flex-col gap-2.5">
                              {workspace.guideInstructions.map((item) =>
                          <li
                            key={item.id}
                            className="text-xs font-mono leading-relaxed"
                            style={{ color: 'hsl(var(--muted-foreground))' }}>
                            
                                  {item.text}
                                </li>
                          )}
                            </ol>
                          </div>
                        </motion.div>
                    }
                    </AnimatePresence>

                    {/* Report shortcut buttons */}
                    <div className="p-6 flex flex-col gap-2">
                      <p
                      className="text-[10px] tracking-[0.25em] uppercase font-mono mb-2"
                      style={{ color: 'hsl(var(--muted-foreground))' }}>
                      
                        Report Shortcuts
                      </p>
                      {([
                    { Icon: Zap, label: 'TASK TIMESHEET', id: 'task-timesheet' },
                    { Icon: Timer, label: 'WO TIMESHEET', id: 'wo-timesheet' },
                    { Icon: ShieldCheck, label: 'QA TASK REPORT', id: 'qa-task' },
                    { Icon: ClipboardList, label: 'QA NCR REPORT', id: 'qa-ncr' },
                    { Icon: FileWarning, label: 'NCR LOG', id: 'ncr-log' },
                    { Icon: Truck, label: 'REC NCR LOG', id: 'rec-ncr' },
                    { Icon: Clock, label: 'ACTUAL HOURS', id: 'actual-hours' },
                    { Icon: CheckSquare, label: 'QA ACTIVITIES LIVE DATA', id: 'qa-activities' }] as
                    {Icon: React.ElementType;label: string;id: string;}[]).map(({ Icon, label, id }) =>
                    <motion.button
                      key={id}
                      type="button"
                      onClick={() => {
                        if (id === 'ncr-form') {
                          window.location.href = '/ncr';
                          return;
                        }
                        window.dispatchEvent(new CustomEvent('lst:report-select', { detail: { id } }));
                      }}
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono flex items-center justify-start gap-3 py-2.5 px-4"
                      style={{
                        background: 'transparent',
                        border: '1px solid hsl(var(--primary) / 0.35)',
                        color: 'hsl(var(--primary) / 0.65)'
                      }}
                      whileHover={{
                        borderColor: 'hsl(var(--primary))',
                        color: 'hsl(var(--primary))',
                        background: 'hsl(var(--primary) / 0.10)'
                      }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ duration: 0.15 }}>
                      
                          <Icon size={15} strokeWidth={2} className="shrink-0" />
                          <span className="text-xs">{label}</span>
                        </motion.button>
                    )}
                    </div>
                  </motion.div>
                </div>

                {/* Footer */}
                <p
                className="text-[10px] tracking-[0.15em] uppercase font-mono text-center"
                style={{ color: "#c0c4cb" }}>
                
                  All actions are audit-logged &nbsp;·&nbsp; ShopTrack Live v2.4.1
                </p>

                {/* Reports drawer — fixed to bottom of viewport */}
                <ReportsSection />

              </WorkspaceView>
            </motion.div>)
          }
        </AnimatePresence>
      </main>
    </>);

}