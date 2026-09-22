import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';

import WorkspaceView from '@/components/WorkspaceView';
import ReportingPanel from '@/components/ReportingPanel';
import { home } from 'virtual:content';
import { workspace } from 'virtual:content';
import { reporting } from 'virtual:content';

const STATUS_TOKENS = new Set([
  'COMPLETE', 'IN PROGRESS', 'PASS', 'FAIL', 'REVIEW',
  'OPEN', 'CLOSED', 'SCRAP', 'ACCEPT', 'REWORK',
  'MAJOR', 'MINOR', 'CRITICAL',
]);

function statusColor(v: string): string {
  const u = v.toUpperCase();
  if (u === 'COMPLETE' || u === 'PASS' || u === 'CLOSED') return 'hsl(var(--portal-status-green))';
  if (u === 'IN PROGRESS') return 'hsl(var(--primary))';
  if (u === 'FAIL' || u === 'SCRAP' || u === 'CRITICAL') return 'hsl(0 72% 51%)';
  if (u === 'REVIEW' || u === 'OPEN' || u === 'MAJOR') return 'hsl(38 92% 50%)';
  return 'hsl(var(--foreground))';
}

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const positions: Record<string, string> = {
    tl: 'top-0 left-0 border-t border-l',
    tr: 'top-0 right-0 border-t border-r',
    bl: 'bottom-0 left-0 border-b border-l',
    br: 'bottom-0 right-0 border-b border-r',
  };
  return (
    <span
      className={`absolute w-4 h-4 ${positions[corner]}`}
      style={{ borderColor: 'hsl(var(--primary))' }}
    />
  );
}

interface PivotRow {
  aircraftNumber: string;
  taskNumber: string;
  hoursNo: number;
  hoursYes: number;
  grandTotal: number;
}

interface PivotData {
  rows: PivotRow[];
  totals: { hoursNo: number; hoursYes: number; grandTotal: number };
  recordCount: number;
}

interface TechLogRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  aircraftNumber: string;
  taskNumber: string;
  rework: boolean;
  dateTimeIn: string;
  dateTimeOut: string | null;
  totalHours: string | null;
  status: string;
}

const SESSION_KEY      = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';

export default function HomePage() {
  const navigate = useNavigate();

  // Restore session from sessionStorage so navigating away and back doesn't
  // force a re-login. sessionStorage clears automatically when the tab closes.
  const [username, setUsername] = useState(() => sessionStorage.getItem(SESSION_KEY) ?? '');
  const [passcode, setPasscode] = useState('');
  const [authorized, setAuthorized] = useState(() => !!sessionStorage.getItem(SESSION_KEY));
  const [authError, setAuthError] = useState('');
  const [reportTab, setReportTab] = useState('t1');
  const [pivotData, setPivotData] = useState<PivotData | null>(null);
  const [pivotLoading, setPivotLoading] = useState(false);
  const [techLog, setTechLog] = useState<TechLogRow[]>([]);
  const [techLogLoading, setTechLogLoading] = useState(false);

  const fetchPivot = useCallback(async () => {
    setPivotLoading(true);
    try {
      const res = await fetch('/api/timesheet/pivot');
      if (res.ok) setPivotData(await res.json());
    } catch { /* silent */ } finally {
      setPivotLoading(false);
    }
  }, []);

  const fetchTechLog = useCallback(async () => {
    setTechLogLoading(true);
    try {
      const res = await fetch('/api/timesheet/tech-log');
      if (res.ok) setTechLog(await res.json());
    } catch { /* silent */ } finally {
      setTechLogLoading(false);
    }
  }, []);

  useEffect(() => {
    if (reportTab === 't5' && !pivotData) fetchPivot();
    if (reportTab === 't3' && techLog.length === 0) fetchTechLog();
  }, [reportTab, pivotData, fetchPivot, techLog.length, fetchTechLog]);

  async function handleAuthorize() {
    if (!username.trim()) return;
    setAuthError('');
    try {
      const res = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: passcode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? 'Authorization failed');
        return;
      }
      sessionStorage.setItem(SESSION_KEY, data.username);
      sessionStorage.setItem(SESSION_ROLE_KEY, data.role ?? '');
      setAuthorized(true);
    } catch {
      // Fallback: allow access without role (demo/visitor mode)
      sessionStorage.setItem(SESSION_KEY, username.trim());
      sessionStorage.setItem(SESSION_ROLE_KEY, '');
      setAuthorized(true);
    }
  }

  function handleLock() {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_ROLE_KEY);
    setAuthorized(false);
    setUsername('');
    setPasscode('');
    setAuthError('');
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
        style={{ background: 'hsl(var(--background))' }}
      >
        {/* Background grid */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: `
              linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px),
              linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)
            `,
            backgroundSize: '40px 40px',
          }}
        />

        {/* Radial vignette */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'radial-gradient(ellipse 80% 70% at 50% 50%, transparent 40%, hsl(var(--background)) 100%)',
          }}
        />

        <AnimatePresence mode="wait">
          {!authorized ? (
            /* ── LOGIN VIEW ── */
            <motion.div
              key="login"
              className="relative z-10 flex flex-col items-center gap-8 w-full px-4"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.3, ease: 'easeOut' as const }}
            >
              <img
                src="/airo-assets/images/logo/horizontal"
                alt="ShopTrack Live"
                className="block h-auto max-h-12 w-auto max-w-xs object-contain"
              />

              <p
                className="text-xs tracking-[0.3em] uppercase font-mono -mt-4"
                style={{ color: 'hsl(var(--primary))' }}
              >
                {home.kicker}
              </p>

              <motion.div
                className="relative w-full max-w-sm rounded-sm p-8"
                style={{
                  background: 'hsl(var(--card))',
                  border: '1px solid hsl(var(--primary) / 0.6)',
                }}
                animate={{
                  boxShadow: [
                    '0 0 16px hsl(var(--primary) / 0.15), 0 0 40px hsl(var(--primary) / 0.06)',
                    '0 0 28px hsl(var(--primary) / 0.3), 0 0 64px hsl(var(--primary) / 0.12)',
                    '0 0 16px hsl(var(--primary) / 0.15), 0 0 40px hsl(var(--primary) / 0.06)',
                  ],
                }}
                transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' as const }}
              >
                <Reticle corner="tl" />
                <Reticle corner="tr" />
                <Reticle corner="bl" />
                <Reticle corner="br" />

                {/* Visually hidden h1 for SEO */}
                <h1 className="sr-only">{home.seoTitle}</h1>

                <div className="mb-8">
                  <div
                    className="h-px w-full"
                    style={{ background: 'hsl(var(--primary) / 0.25)' }}
                  />
                </div>

                <div className="flex flex-col gap-6">
                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor="username"
                      className="text-[10px] tracking-[0.25em] uppercase font-mono"
                      style={{ color: 'hsl(var(--primary))' }}
                    >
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
                        color: 'hsl(var(--foreground))',
                      }}
                      onFocus={(e) => {
                        e.currentTarget.style.border = '1px solid hsl(var(--primary))';
                        e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
                      }}
                      onBlur={(e) => {
                        e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
                        e.currentTarget.style.boxShadow = 'none';
                      }}
                      placeholder={home.usernamePlaceholder}
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor="passcode"
                      className="text-[10px] tracking-[0.25em] uppercase font-mono"
                      style={{ color: 'hsl(var(--primary))' }}
                    >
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
                        color: 'hsl(var(--foreground))',
                      }}
                      onFocus={(e) => {
                        e.currentTarget.style.border = '1px solid hsl(var(--primary))';
                        e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
                      }}
                      onBlur={(e) => {
                        e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
                        e.currentTarget.style.boxShadow = 'none';
                      }}
                      placeholder={home.passcodePlaceholder}
                    />
                  </div>

                  <motion.button
                    type="button"
                    onClick={handleAuthorize}
                    className="w-full py-3 rounded-sm text-sm font-bold tracking-[0.15em] uppercase font-mono transition-all duration-150"
                    style={{
                      background: 'hsl(var(--primary))',
                      color: 'hsl(var(--portal-btn-text))',
                    }}
                    whileHover={{ filter: 'brightness(1.15)' }}
                    whileTap={{ scale: 0.98 }}
                  >
                    {home.authorizeButton}
                  </motion.button>

                  {authError && (
                    <p className="text-xs text-center font-mono" style={{ color: 'hsl(var(--destructive))' }}>
                      ⚠ {authError}
                    </p>
                  )}

                  <div className="flex items-center justify-center gap-2 pt-1">
                    <span
                      className="inline-block w-1.5 h-1.5 rounded-full flex-shrink-0"
                      style={{ background: 'hsl(var(--portal-status-green))' }}
                    />
                    <span
                      className="text-[10px] tracking-[0.2em] uppercase font-mono"
                      style={{ color: 'hsl(var(--muted-foreground))' }}
                    >
                      {home.statusText}
                    </span>
                  </div>
                </div>
              </motion.div>

              <p
                className="text-[10px] tracking-[0.15em] uppercase font-mono text-center"
                style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}
              >
                {home.footerNote}
              </p>
            </motion.div>
          ) : (
            /* ── WORKSPACE VIEW ── */
            <motion.div
              key="workspace"
              className="relative z-10 w-full min-h-screen flex items-start justify-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: 'easeOut' as const }}
            >
              <WorkspaceView onLock={handleLock}>

                {/* Metric strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {workspace.metrics.map((metric, i) => (
                    <motion.div
                      key={metric.id}
                      className="relative rounded-sm p-5 flex flex-col gap-1"
                      style={{
                        background: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--primary) / 0.25)',
                      }}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: i * 0.07, ease: 'easeOut' as const }}
                    >
                      <div
                        className="absolute top-0 left-0 right-0 h-px rounded-t-sm"
                        style={{ background: 'hsl(var(--primary) / 0.5)' }}
                      />
                      <span
                        className="text-[10px] tracking-[0.25em] uppercase font-mono"
                        style={{ color: 'hsl(var(--muted-foreground))' }}
                      >
                        {metric.label}
                      </span>
                      <span
                        className="text-2xl font-bold font-mono leading-none"
                        style={{ color: 'hsl(var(--foreground))' }}
                      >
                        {metric.value}
                      </span>
                      <span
                        className="text-[10px] font-mono"
                        style={{ color: 'hsl(var(--primary))' }}
                      >
                        {metric.delta}
                      </span>
                    </motion.div>
                  ))}
                </div>

                {/* Two-column grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                  {/* Left — tracker buttons */}
                  <motion.div
                    className="relative rounded-sm p-6 flex flex-col gap-2"
                    style={{
                      background: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--primary) / 0.25)',
                    }}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.35, delay: 0.3, ease: 'easeOut' as const }}
                  >
                    <p
                      className="text-[10px] tracking-[0.25em] uppercase font-mono mb-2"
                      style={{ color: 'hsl(var(--muted-foreground))' }}
                    >
                      Tracker Modules
                    </p>

                    <motion.button
                      type="button"
                      onClick={() => navigate('/timesheet')}
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono transition-all duration-150 flex items-center justify-center gap-2 py-2.5"
                      style={{
                        background: 'hsl(var(--primary) / 0.75)',
                        color: 'hsl(var(--portal-btn-text))',
                        border: '1px solid hsl(var(--primary))',
                      }}
                      whileHover={{ filter: 'brightness(1.12)' }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <span className="text-lg leading-none">⚡</span>
                      <span className="text-xs">TASK TIMESHEET TRACKER</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono transition-all duration-150 flex items-center justify-center gap-2 py-2.5"
                      style={{
                        background: 'transparent',
                        border: '1px solid hsl(var(--primary))',
                        color: 'hsl(var(--primary))',
                      }}
                      whileHover={{ background: 'hsl(var(--primary) / 0.12)' }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <span className="text-lg leading-none">⚠️</span>
                      <span className="text-xs">NCR PROCESS TRACKER</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono transition-all duration-150 flex items-center justify-center gap-2 py-2.5"
                      style={{
                        background: 'transparent',
                        border: '1px solid hsl(var(--primary))',
                        color: 'hsl(var(--primary))',
                      }}
                      whileHover={{ background: 'hsl(var(--primary) / 0.12)' }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <span className="text-lg leading-none">🛡️</span>
                      <span className="text-xs">QA APPROVAL TRACKER</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono transition-all duration-150 flex items-center justify-center gap-2 py-2.5"
                      style={{
                        background: 'transparent',
                        border: '1px solid hsl(var(--primary))',
                        color: 'hsl(var(--primary))',
                      }}
                      whileHover={{ background: 'hsl(var(--primary) / 0.12)' }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <span className="text-lg leading-none">📌</span>
                      <span className="text-xs">QA NCR APPROVAL TRACKER</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono transition-all duration-150 flex items-center justify-center gap-2 py-2.5"
                      style={{
                        background: 'transparent',
                        border: '1px solid hsl(var(--primary))',
                        color: 'hsl(var(--primary))',
                      }}
                      whileHover={{ background: 'hsl(var(--primary) / 0.12)' }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <span className="text-lg leading-none">📋</span>
                      <span className="text-xs">WO APPROVAL TRACKER</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono transition-all duration-150 flex items-center justify-center gap-2 py-2.5"
                      style={{
                        background: 'transparent',
                        border: '1px solid hsl(var(--primary))',
                        color: 'hsl(var(--primary))',
                      }}
                      whileHover={{ background: 'hsl(var(--primary) / 0.12)' }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <span className="text-lg leading-none">🔍</span>
                      <span className="text-xs">QA WORK ORDER APPROVAL TRACKER</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono transition-all duration-150 flex items-center justify-center gap-2 py-2.5"
                      style={{
                        background: 'transparent',
                        border: '1px solid hsl(var(--primary))',
                        color: 'hsl(var(--primary))',
                      }}
                      whileHover={{ background: 'hsl(var(--primary) / 0.12)' }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <span className="text-lg leading-none">🔎</span>
                      <span className="text-xs">REC INSPECTION TRACKER</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono transition-all duration-150 flex items-center justify-center gap-2 py-2.5"
                      style={{
                        background: 'transparent',
                        border: '1px solid hsl(var(--primary))',
                        color: 'hsl(var(--primary))',
                      }}
                      whileHover={{ background: 'hsl(var(--primary) / 0.12)' }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <span className="text-lg leading-none">🧾</span>
                      <span className="text-xs">REC INSPECTION NCR TRACKER</span>
                    </motion.button>
                  </motion.div>

                  {/* Right — Visitor Simulation Guide */}
                  <motion.div
                    className="relative rounded-sm p-6 flex flex-col gap-4 overflow-hidden"
                    style={{
                      background: 'hsl(var(--portal-guide-card))',
                      border: '1px solid hsl(var(--primary) / 0.15)',
                    }}
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.35, delay: 0.35, ease: 'easeOut' as const }}
                  >
                    <div
                      className="absolute -top-6 -right-6 w-24 h-24 opacity-10 pointer-events-none"
                      style={{
                        background: 'hsl(var(--primary))',
                        transform: 'rotate(45deg)',
                      }}
                    />

                    <p
                      className="text-[10px] tracking-[0.25em] uppercase font-mono"
                      style={{ color: 'hsl(var(--primary))' }}
                    >
                      {workspace.guideTitle}
                    </p>

                    <div
                      className="h-px w-full"
                      style={{ background: 'hsl(var(--primary) / 0.2)' }}
                    />

                    <ol className="flex flex-col gap-3">
                      {workspace.guideInstructions.map((item) => (
                        <li
                          key={item.id}
                          className="text-xs font-mono leading-relaxed"
                          style={{ color: 'hsl(var(--muted-foreground))' }}
                        >
                          {item.text}
                        </li>
                      ))}
                    </ol>
                  </motion.div>
                </div>

                {/* Footer */}
                <p
                  className="text-[10px] tracking-[0.15em] uppercase font-mono text-center"
                  style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}
                >
                  All actions are audit-logged &nbsp;·&nbsp; ShopTrack Live v2.4.1
                </p>

                {/* Reporting panel */}
                <ReportingPanel
                  rowCount={8}
                  activeTabId={reportTab}
                  tabBar={
                    <>
                      <div
                        className="hidden sm:flex items-center px-4 border-r shrink-0"
                        style={{ borderColor: 'hsl(var(--primary) / 0.2)' }}
                      >
                        <span
                          className="text-[9px] tracking-[0.3em] uppercase font-mono"
                          style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}
                        >
                          Reports
                        </span>
                      </div>
                      {reporting.tabs.map((tab) => (
                        <button
                          key={tab.id}
                          role="tab"
                          aria-selected={reportTab === tab.id}
                          type="button"
                          onClick={() => setReportTab(tab.id)}
                          className="relative px-5 py-3 text-[11px] tracking-[0.1em] uppercase font-mono font-medium whitespace-nowrap transition-colors duration-150 shrink-0"
                          style={{
                            color: reportTab === tab.id ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                            background: 'transparent',
                            borderBottom: reportTab === tab.id
                              ? '2px solid hsl(var(--primary))'
                              : '2px solid transparent',
                          }}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </>
                  }
                >
                  {/* All four grids rendered; CSS visibility drives which is shown */}
                  <div style={{ display: reportTab === 't1' ? 'block' : 'none' }}>
                    <div className="w-full overflow-x-auto" style={{ userSelect: 'none' }}>
                      <table className="w-full text-[11px] font-mono border-collapse min-w-max">
                        <thead>
                          <tr>
                            <th className="sticky left-0 z-10 w-8 px-2 py-2 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--muted-foreground) / 0.5)' }} />
                            {reporting.shopFloorLogs.columns.map((col, ci) => (
                              <th key={ci} className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))', minWidth: '100px' }}>
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {reporting.shopFloorLogs.rows.map((row, ri) => (
                            <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                              <td className="sticky left-0 z-10 text-center px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                              {row.cells.map((cell, ci) => (
                                <td key={ci} className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: STATUS_TOKENS.has(cell.toUpperCase()) ? statusColor(cell) : 'hsl(var(--foreground))', fontWeight: STATUS_TOKENS.has(cell.toUpperCase()) ? 600 : 400 }}>
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div style={{ display: reportTab === 't2' ? 'block' : 'none' }}>
                    <div className="w-full overflow-x-auto" style={{ userSelect: 'none' }}>
                      <table className="w-full text-[11px] font-mono border-collapse min-w-max">
                        <thead>
                          <tr>
                            <th className="sticky left-0 z-10 w-8 px-2 py-2 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--muted-foreground) / 0.5)' }} />
                            {reporting.qaMetrics.columns.map((col, ci) => (
                              <th key={ci} className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))', minWidth: '100px' }}>
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {reporting.qaMetrics.rows.map((row, ri) => (
                            <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                              <td className="sticky left-0 z-10 text-center px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                              {row.cells.map((cell, ci) => (
                                <td key={ci} className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: STATUS_TOKENS.has(cell.toUpperCase()) ? statusColor(cell) : 'hsl(var(--foreground))', fontWeight: STATUS_TOKENS.has(cell.toUpperCase()) ? 600 : 400 }}>
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div style={{ display: reportTab === 't3' ? 'block' : 'none' }}>
                    {techLogLoading ? (
                      <div className="px-4 py-8 text-center text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading tech timesheet…</div>
                    ) : (
                      <div className="w-full overflow-x-auto" style={{ userSelect: 'none' }}>
                        <table className="w-full text-[11px] font-mono border-collapse min-w-max">
                          <thead>
                            <tr>
                              <th className="sticky left-0 z-10 w-8 px-2 py-2 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--muted-foreground) / 0.5)' }} />
                              {['Log ID','Name','Stamp #','Aircraft S/N','Task #','Rework','Date/Time In','Date/Time Out','Total Hrs','Status'].map((col, ci) => (
                                <th key={ci} className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))', minWidth: '100px' }}>
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {techLog.length === 0 ? (
                              <tr>
                                <td colSpan={12} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                                  No timesheet records yet. Clock in on the Task Timesheet to populate this log.
                                </td>
                              </tr>
                            ) : (
                              techLog.map((row, ri) => {
                                const dtIn = row.dateTimeIn ? new Date(row.dateTimeIn).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true }) : '—';
                                const dtOut = row.dateTimeOut ? new Date(row.dateTimeOut).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true }) : '—';
                                const reworkColor = row.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.4)';
                                return (
                                  <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                                    <td className="sticky left-0 z-10 text-center px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{row.logId}</td>
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.name}</td>
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.stampNumber}</td>
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.aircraftNumber}</td>
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.taskNumber}</td>
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-center font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: reworkColor }}>{row.rework ? 'Yes' : '—'}</td>
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{dtIn}</td>
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{dtOut}</td>
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.totalHours ? `${row.totalHours}h` : '—'}</td>
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: statusColor(row.status) }}>{row.status}</td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div style={{ display: reportTab === 't4' ? 'block' : 'none' }}>
                    <div className="w-full overflow-x-auto" style={{ userSelect: 'none' }}>
                      <table className="w-full text-[11px] font-mono border-collapse min-w-max">
                        <thead>
                          <tr>
                            <th className="sticky left-0 z-10 w-8 px-2 py-2 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--muted-foreground) / 0.5)' }} />
                            {reporting.ncrTracker.columns.map((col, ci) => (
                              <th key={ci} className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))', minWidth: '100px' }}>
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {reporting.ncrTracker.rows.map((row, ri) => (
                            <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                              <td className="sticky left-0 z-10 text-center px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                              {row.cells.map((cell, ci) => (
                                <td key={ci} className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: STATUS_TOKENS.has(cell.toUpperCase()) ? statusColor(cell) : 'hsl(var(--foreground))', fontWeight: STATUS_TOKENS.has(cell.toUpperCase()) ? 600 : 400 }}>
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* ── Tab 5: Hours Pivot ── */}
                  <div style={{ display: reportTab === 't5' ? 'block' : 'none' }}>
                    {/* Sub-header */}
                    <div
                      className="px-4 py-2 border-b flex items-center justify-between gap-4"
                      style={{ borderColor: 'hsl(var(--primary) / 0.12)' }}
                    >
                      <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        <span>{reporting.hoursPivot.subtitle}</span>
                      </span>
                      {pivotData && (
                        <span className="text-[10px] font-mono shrink-0" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
                          {pivotData.recordCount} <span>{reporting.hoursPivot.recordsLabel}</span>
                        </span>
                      )}
                    </div>

                    <div className="w-full overflow-x-auto" style={{ userSelect: 'none' }}>
                      {pivotLoading ? (
                        <div className="px-4 py-8 text-center">
                          <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                            <span>{reporting.hoursPivot.loadingLabel}</span>
                          </span>
                        </div>
                      ) : (
                        <table className="w-full text-[11px] font-mono border-collapse min-w-max">
                          <thead>
                            <tr>
                              {/* Row-number gutter */}
                              <th
                                className="sticky left-0 z-10 w-8 px-2 py-2 border-r border-b select-none"
                                style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--muted-foreground) / 0.5)' }}
                              />
                              {/* Aircraft # */}
                              <th
                                className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none"
                                style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))', minWidth: '110px' }}
                              >
                                <span>{reporting.hoursPivot.colAircraft}</span>
                              </th>
                              {/* Task # */}
                              <th
                                className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none"
                                style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))', minWidth: '100px' }}
                              >
                                <span>{reporting.hoursPivot.colTask}</span>
                              </th>
                              {/* Rework group header spanning No / Yes */}
                              <th
                                colSpan={2}
                                className="px-3 py-2 text-center font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none"
                                style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--muted-foreground))' }}
                              >
                                <span>{reporting.hoursPivot.colRework}</span>
                              </th>
                              {/* Grand Total */}
                              <th
                                className="px-3 py-2 text-right font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none"
                                style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))', minWidth: '100px' }}
                              >
                                <span>{reporting.hoursPivot.colGrandTotal}</span>
                              </th>
                            </tr>
                            {/* Sub-header: No / Yes */}
                            <tr>
                              <th className="sticky left-0 z-10 w-8 px-2 py-1 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)' }} />
                              <th className="px-3 py-1 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)' }} />
                              <th className="px-3 py-1 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)' }} />
                              <th
                                className="px-3 py-1 text-center font-medium tracking-[0.06em] uppercase whitespace-nowrap border-r border-b select-none"
                                style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--portal-status-green))', minWidth: '80px' }}
                              >
                                <span>{reporting.hoursPivot.colNo}</span>
                              </th>
                              <th
                                className="px-3 py-1 text-center font-medium tracking-[0.06em] uppercase whitespace-nowrap border-r border-b select-none"
                                style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--portal-status-amber))', minWidth: '80px' }}
                              >
                                <span>{reporting.hoursPivot.colYes}</span>
                              </th>
                              <th className="px-3 py-1 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)' }} />
                            </tr>
                          </thead>
                          <tbody>
                            {(!pivotData || pivotData.rows.length === 0) ? (
                              <tr>
                                <td colSpan={6} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                                  <span>{reporting.hoursPivot.emptyLabel}</span>
                                </td>
                              </tr>
                            ) : (
                              <>
                                {pivotData.rows.map((row, ri) => (
                                  <tr key={`${row.aircraftNumber}-${row.taskNumber}`} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                                    {/* Row # */}
                                    <td className="sticky left-0 z-10 text-center px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                                    {/* Aircraft # */}
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-medium" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.aircraftNumber}</td>
                                    {/* Task # */}
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.taskNumber}</td>
                                    {/* Rework No */}
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: row.hoursNo > 0 ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground) / 0.35)' }}>
                                      {row.hoursNo > 0 ? row.hoursNo.toFixed(2) : '—'}
                                    </td>
                                    {/* Rework Yes */}
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: row.hoursYes > 0 ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.35)' }}>
                                      {row.hoursYes > 0 ? row.hoursYes.toFixed(2) : '—'}
                                    </td>
                                    {/* Grand Total */}
                                    <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>
                                      {row.grandTotal.toFixed(2)}
                                    </td>
                                  </tr>
                                ))}
                                {/* Grand Total row */}
                                <tr style={{ background: 'hsl(var(--primary) / 0.06)' }}>
                                  <td className="sticky left-0 z-10 px-2 py-2 border-r border-t select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.2)' }} />
                                  <td colSpan={2} className="px-3 py-2 border-r border-t font-bold tracking-[0.08em] uppercase" style={{ borderColor: 'hsl(var(--primary) / 0.2)', color: 'hsl(var(--primary))' }}>
                                    <span>{reporting.hoursPivot.grandTotalLabel}</span>
                                  </td>
                                  <td className="px-3 py-2 border-r border-t text-right tabular-nums font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.2)', color: 'hsl(var(--portal-status-green))' }}>
                                    {pivotData.totals.hoursNo.toFixed(2)}
                                  </td>
                                  <td className="px-3 py-2 border-r border-t text-right tabular-nums font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.2)', color: 'hsl(var(--portal-status-amber))' }}>
                                    {pivotData.totals.hoursYes.toFixed(2)}
                                  </td>
                                  <td className="px-3 py-2 border-r border-t text-right tabular-nums font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.2)', color: 'hsl(var(--foreground))' }}>
                                    {pivotData.totals.grandTotal.toFixed(2)}
                                  </td>
                                </tr>
                              </>
                            )}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </ReportingPanel>

              </WorkspaceView>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </>
  );
}
