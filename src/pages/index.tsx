import React from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Zap, AlertTriangle, ShieldCheck, ClipboardCheck, FileWarning, Wrench, GraduationCap, ClipboardList, Package, Truck, Clock, CheckSquare, FilePen, Timer, QrCode, KeyRound, ChevronDown, Warehouse, Fingerprint, Monitor, BarChart2 } from 'lucide-react';

import WorkspaceView from '@/components/WorkspaceView';
import ReportsSection, { EVT_REPORTS_STATE, type FilterState } from '@/components/ReportsSection';
import { useLiveKpis } from '@/hooks/useLiveKpis';
import { EVT_GUIDE_TOGGLE, EVT_SESSION_CHANGE } from '@/layouts/parts/Header';
import { bootstrapDemoSession, endDemoSession, isDemoSession } from '@/lib/demo-session';
import { home } from 'virtual:content';
import { workspace } from 'virtual:content';
import { authenticateWithPasskey, checkPasskeyExists } from '@/hooks/usePasskey';


const SESSION_KEY = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';
const SESSION_TOKEN_KEY = 'lst_portal_token';

export default function HomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Hydration guard — SSR always renders authorized=false (no sessionStorage on server),
  // which causes the login card to flash briefly before React hydrates and reads the
  // real session. Suppress all auth-dependent rendering until the first client paint.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {setHydrated(true);}, []);

  // Lazy initializers — read sessionStorage synchronously on first render so the
  // component mounts already in the correct authorized/username state. This eliminates
  // the false→true flip that was causing the login card to flash and jump on every
  // page load for users who already had a valid session.
  const [username, setUsername] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return sessionStorage.getItem(SESSION_KEY) ?? '';
  });
  const [passcode, setPasscode] = useState('');
  const [authorized, setAuthorized] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const stored = sessionStorage.getItem(SESSION_KEY);
    const storedToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    return !!(stored && storedToken);
  });
  const [loginTab, setLoginTab] = useState<'passcode' | 'qr'>('passcode');
  const [helpOpen, setHelpOpen] = useState(false);

  // QR code state (mobile scanner tab only)
  // Lazy initializer runs synchronously on first render (client-only, no SSR window access needed
  // because this component only mounts in the browser). Avoids the flash caused by a false→true
  // flip on the first useEffect tick, which shifted the card layout and made the passcode box jump.
  const [isMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const ua = navigator.userAgent;
    const uaMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const narrowScreen = window.screen.width <= 768;
    return uaMobile || narrowScreen;
  });

  // On mount: fire the session-change event if already authorized (so the header
  // updates), and pre-fill username from ?user= query param if not already set.
  useEffect(() => {
    // ── Demo visitor bootstrap ────────────────────────────────────────────────
    // If ?t= is present, verify the token and auto-log in as a visitor.
    const tParam = searchParams.get('t');
    if (tParam && !authorized) {
      bootstrapDemoSession().then((session) => {
        if (session) {
          sessionStorage.setItem(SESSION_KEY, 'Demo Visitor');
          sessionStorage.setItem(SESSION_ROLE_KEY, 'visitor');
          sessionStorage.setItem(SESSION_TOKEN_KEY, session.token);
          setUsername('Demo Visitor');
          setAuthorized(true);
          window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
        }
      }).catch(() => { /* non-fatal */ });
      return;
    }
    // ── Normal session restore ────────────────────────────────────────────────
    if (authorized) {
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
      return;
    }
    // Pre-fill username from ?user= query param (e.g. from a username-only QR code)
    const userParam = searchParams.get('user');
    if (userParam) setUsername(userParam);
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps
  const [authError, setAuthError] = useState('');
  const [passkeyAvailable, setPasskeyAvailable] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const guidePanelRef = useRef<HTMLDivElement>(null);
  const [reportsOpen, setReportsOpen] = useState(false);
  const [reportsShortcutMode, setReportsShortcutMode] = useState(false);
  const [reportFilters, setReportFilters] = useState<FilterState>({ sn: [], task: [], wo: [], po: [], date: '' });
  const [reportActiveLabel, setReportActiveLabel] = useState('Task Timesheet');

  // Feature flags
  const [woTemplateEnabled, setWoTemplateEnabled] = useState(true);
  useEffect(() => {
    fetch('/api/feature-flags').
    then((r) => r.json()).
    then((d) => {if (typeof d.woTemplateEnabled === 'boolean') setWoTemplateEnabled(d.woTemplateEnabled);}).
    catch(() => {/* default true on error */});
  }, []);

  // Live KPI polling — only active once the user is authorized
  const { data: liveKpis, lastUpdated: kpiUpdatedAt } = useLiveKpis(authorized);

  // Red-tagged tool polling — only active once authorized




  // Listen for the header's Visitor Guide toggle button
  useEffect(() => {
    function onGuideToggle() {
      setGuideOpen((o) => {
        const next = !o;
        if (next) {
          setTimeout(() => {
            guidePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 50);
        }
        return next;
      });
    }
    window.addEventListener(EVT_GUIDE_TOGGLE, onGuideToggle);
    return () => window.removeEventListener(EVT_GUIDE_TOGGLE, onGuideToggle);
  }, []);

  // Mirror reports panel state for KPI crossfade
  useEffect(() => {
    function onReportsState(e: Event) {
      const d = (e as CustomEvent<{open: boolean;filters: FilterState;activeReport: string;activePeriod: string;shortcutMode: boolean;}>).detail;
      setReportsOpen(d.open);
      setReportFilters(d.filters);
      setReportActiveLabel(d.activeReport.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
      setReportsShortcutMode(d.shortcutMode ?? false);
    }
    window.addEventListener(EVT_REPORTS_STATE, onReportsState);
    return () => window.removeEventListener(EVT_REPORTS_STATE, onReportsState);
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
      if (data.stampNumber != null) {
        sessionStorage.setItem('lst_portal_stamp', data.stampNumber);
      }
      if (data.token) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, data.token);
        localStorage.setItem(SESSION_TOKEN_KEY, data.token); // persist for G-Dash overhead monitor
      }
      // Clear passcode before flipping authorized so the field is empty when
      // the login form unmounts — prevents Chrome's save-password prompt.
      setPasscode('');
      setAuthorized(true);
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
    } catch {
      setAuthError('Connection error — please try again.');
    }
  }

  function handleLock() {
    // If this is a demo visitor session, wipe sandbox data and redirect to /explore
    if (isDemoSession()) {
      void endDemoSession();
      return;
    }
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_ROLE_KEY);
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem('lst_portal_stamp');
    localStorage.removeItem(SESSION_TOKEN_KEY); // clear G-Dash persistent token on lock
    setAuthorized(false);
    setUsername('');
    setPasscode('');
    setAuthError('');
    window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
  }


  // Auto-switch back to passcode tab if somehow on QR tab on desktop
  useEffect(() => {
    if (loginTab === 'qr' && !isMobile) setLoginTab('passcode');
  }, [isMobile, loginTab]);

  // Check if a passkey is registered for the entered username
  useEffect(() => {
    if (!username.trim() || authorized) { setPasskeyAvailable(false); return; }
    const t = setTimeout(() => {
      checkPasskeyExists(username.trim()).then(setPasskeyAvailable).catch(() => setPasskeyAvailable(false));
    }, 400);
    return () => clearTimeout(t);
  }, [username, authorized]);

  async function handlePasskeyLogin() {
    if (!username.trim()) { setAuthError('Enter your Workspace ID first.'); return; }
    setPasskeyLoading(true);
    setAuthError('');
    try {
      const result = await authenticateWithPasskey(username.trim());
      if (!result.ok) {
        if (result.error === 'NO_PASSKEY') { setPasskeyAvailable(false); return; }
        setAuthError(result.error ?? 'Biometric login failed.');
        return;
      }
      sessionStorage.setItem(SESSION_KEY, result.username!);
      sessionStorage.setItem(SESSION_ROLE_KEY, result.role ?? '');
      if (result.stampNumber != null) {
        sessionStorage.setItem('lst_portal_stamp', result.stampNumber as string);
      }
      if (result.token) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, result.token);
        localStorage.setItem(SESSION_TOKEN_KEY, result.token); // persist for G-Dash overhead monitor
      }
      setPasscode('');
      setAuthorized(true);
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
    } finally {
      setPasskeyLoading(false);
    }
  }

  return (
    <>
      <Helmet>
        <title>{home.seoTitle}</title>
        <meta name="description" content="ShopTrack 360 corporate access portal. Authorized personnel only." />
        <meta name="robots" content="noindex, nofollow" />
        <link rel="canonical" href="https://shoptrack360.com" />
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
        

        {/* ── Top-left logo box — desktop only (absolute); hidden on mobile (shown inline in card) ── */}
        {hydrated && !authorized &&
        <div
          className="hidden md:flex absolute top-4 left-4 z-20 items-center gap-3 px-3 py-2 rounded-sm"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
            <img
            src="/airo-assets/images/logo/horizontal"
            alt="ShopTrack 360"
            className="block h-auto max-h-20 w-auto max-w-[260px] object-contain" />
          </div>
        }

        <AnimatePresence mode="wait">
          {!hydrated ? (
          /* ── PRE-HYDRATION: blank slate — no flash of login card ── */
          <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }} />) :
          !authorized ? (
          /* ── LOGIN VIEW ── */
          <motion.div
            key="login"
            className="relative z-10 flex flex-col items-center w-full px-0 md:px-4 pt-6 md:pt-0"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.3, ease: 'easeOut' as const }}>

            {/* ── Login card ── */}
            <motion.div
              className="w-full md:max-w-md rounded-none md:rounded-lg px-5 py-6 md:px-10 md:py-10 flex flex-col gap-6"
              style={{ background: 'hsl(var(--card))' }}>

              {/* Mobile-only logo inside card */}
              <div className="flex md:hidden justify-center">
                <img
                  src="/airo-assets/images/logo/horizontal"
                  alt="ShopTrack 360"
                  className="block h-auto max-h-10 w-auto max-w-[160px] object-contain" />
              </div>

              <h1 className="text-xl font-bold text-center" style={{ color: 'hsl(var(--foreground))' }}>Secure Portal Login
              </h1>
              <p className="text-sm text-center -mt-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Authorized personnel only
              </p>

              {/* ── Tab switcher — QR tab shown on mobile only ── */}
              {isMobile &&
              <div className="flex rounded-sm overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.3)' }}>
                  {(['passcode', 'qr'] as const).map((tab) =>
                <button
                  key={tab}
                  type="button"
                  onClick={() => {setLoginTab(tab);setAuthError('');}}
                  className="flex-1 flex items-center justify-center gap-2 py-2 text-[10px] tracking-[0.2em] uppercase font-mono transition-all duration-150"
                  style={{
                    background: loginTab === tab ? 'hsl(var(--primary))' : 'transparent',
                    color: loginTab === tab ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))'
                  }}>
                      {tab === 'passcode' ? <KeyRound size={11} /> : <QrCode size={11} />}
                      {tab === 'passcode' ? 'Passcode' : 'QR Code'}
                    </button>
                )}
                </div>
              }

              <AnimatePresence mode="wait">
                {loginTab === 'passcode' ?
                <motion.div
                  key="passcode-tab"
                  className="flex flex-col gap-5"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.18, ease: 'easeOut' as const }}>

                    {/* Portal ID field */}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="username" className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>WorkSpace ID

                    </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          <KeyRound size={15} />
                        </span>
                        <input
                        id="username"
                        type="text"
                        autoComplete="off"
                        value={username}
                        onChange={(e) => {setUsername(e.target.value);}}
                        onKeyDown={(e) => e.key === 'Enter' && handleAuthorize()}
                        className="w-full rounded-md pl-9 pr-3 py-3 text-sm outline-none transition-all duration-150"
                        style={{
                          background: 'hsl(var(--background))',
                          border: '1px solid hsl(var(--border))',
                          color: 'hsl(var(--foreground))'
                        }}
                        onFocus={(e) => {e.currentTarget.style.border = '1px solid hsl(var(--primary))';e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';}}
                        onBlur={(e) => {e.currentTarget.style.border = '1px solid hsl(var(--border))';e.currentTarget.style.boxShadow = 'none';}}
                        placeholder={home.usernamePlaceholder} />
                      </div>
                    </div>

                    {/* Numerical Passcode field */}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="passcode" className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        Numerical Passcode
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          <KeyRound size={15} />
                        </span>
                        <input
                        id="passcode"
                        type="text"
                        inputMode="numeric"
                        autoComplete="new-password"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleAuthorize()}
                        className="w-full rounded-md pl-9 pr-3 py-3 text-sm outline-none transition-all duration-150"
                        style={{
                          background: 'hsl(var(--background))',
                          border: '1px solid hsl(var(--border))',
                          color: 'hsl(var(--foreground))',
                          WebkitTextSecurity: 'disc',
                          letterSpacing: '0.2em'
                        } as React.CSSProperties}
                        onFocus={(e) => {e.currentTarget.style.border = '1px solid hsl(var(--primary))';e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';}}
                        onBlur={(e) => {e.currentTarget.style.border = '1px solid hsl(var(--border))';e.currentTarget.style.boxShadow = 'none';}}
                        placeholder={home.passcodePlaceholder} />
                      </div>
                    </div>

                    {/* Authorize button */}
                    <motion.button
                    type="button"
                    onClick={handleAuthorize}
                    className="w-full py-3 rounded-md text-sm font-bold tracking-[0.15em] uppercase font-mono flex items-center justify-center gap-2"
                    style={{ background: 'transparent', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary))' }}
                    whileHover={{ filter: 'brightness(1.12)' }}
                    whileTap={{ scale: 0.98 }}>
                      <Zap size={15} />
                      {home.authorizeButton}
                    </motion.button>

                    {/* Biometric login button — shown only when a passkey is registered for this username */}
                    {passkeyAvailable && (
                      <motion.button
                        type="button"
                        onClick={handlePasskeyLogin}
                        disabled={passkeyLoading}
                        className="w-full py-1.5 rounded-md text-[8px] font-bold tracking-[0.15em] uppercase font-mono flex items-center justify-center gap-1"
                        style={{
                          background: passkeyLoading ? 'hsl(var(--primary) / 0.08)' : 'hsl(var(--primary) / 0.1)',
                          color: 'hsl(var(--primary))',
                          border: '1px solid hsl(var(--primary) / 0.4)'
                        }}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, ease: 'easeOut' as const }}
                        whileHover={{ filter: 'brightness(1.1)' }}
                        whileTap={{ scale: 0.98 }}>
                        <Fingerprint size={10} />
                        {passkeyLoading ? 'Verifying…' : 'Use Biometrics'}
                      </motion.button>
                    )}

                    {authError &&
                  <p className="text-xs text-center font-mono" style={{ color: 'hsl(var(--destructive))' }}>
                        ⚠ {authError}
                      </p>
                  }

                    {/* ── Help accordion ── */}
                    <div className="flex flex-col">
                      <button
                      type="button"
                      onClick={() => setHelpOpen((o) => !o)}
                      className="flex items-center justify-between w-full py-2 px-3 rounded-sm text-[10px] font-mono tracking-[0.15em] uppercase transition-colors duration-150"
                      style={{
                        background: helpOpen ? 'hsl(var(--primary) / 0.08)' : 'transparent',
                        border: '1px solid hsl(var(--primary) / 0.2)',
                        color: 'hsl(var(--muted-foreground))'
                      }}>
                        <span className="flex items-center gap-2">
                          <QrCode size={11} style={{ color: 'hsl(var(--primary))' }} />
                          {home.helpTitle}
                        </span>
                        <motion.span
                        animate={{ rotate: helpOpen ? 180 : 0 }}
                        transition={{ duration: 0.2, ease: 'easeOut' as const }}>
                          <ChevronDown size={12} />
                        </motion.span>
                      </button>

                      <AnimatePresence initial={false}>
                        {helpOpen &&
                      <motion.div
                        key="help-panel"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22, ease: 'easeOut' as const }}
                        style={{ overflow: 'hidden' }}>
                            <div
                          className="flex flex-col gap-4 px-3 pt-3 pb-3 mt-1 rounded-sm"
                          style={{
                            background: 'hsl(var(--background))',
                            border: '1px solid hsl(var(--primary) / 0.15)'
                          }}>
                              <div className="flex flex-col gap-1.5">
                                <p className="text-[10px] font-mono font-semibold tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
                                  {home.helpQrLoginTitle}
                                </p>
                                <ol className="flex flex-col gap-1">
                                  {home.helpQrLoginSteps.map((step, i) =>
                              <li key={step.id} className="flex items-start gap-2 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                      <span className="shrink-0 font-bold" style={{ color: 'hsl(var(--primary))' }}>{i + 1}.</span>
                                      <span>{step.text}</span>
                                    </li>
                              )}
                                </ol>
                              </div>
                              <div style={{ height: '1px', background: 'hsl(var(--primary) / 0.1)' }} />
                              <div className="flex flex-col gap-1.5">
                                <p className="text-[10px] font-mono font-semibold tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
                                  {home.helpQrClockTitle}
                                </p>
                                <ol className="flex flex-col gap-1">
                                  {home.helpQrClockSteps.map((step, i) =>
                              <li key={step.id} className="flex items-start gap-2 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                      <span className="shrink-0 font-bold" style={{ color: 'hsl(var(--primary))' }}>{i + 1}.</span>
                                      <span>{step.text}</span>
                                    </li>
                              )}
                                </ol>
                              </div>
                              <p className="text-[9px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
                                {home.helpNote}
                              </p>
                            </div>
                          </motion.div>
                      }
                      </AnimatePresence>
                    </div>
                  </motion.div> : (

                /* ── QR tab (mobile scanner) ── */
                <motion.div
                  key="qr-tab"
                  className="flex flex-col items-center gap-5 w-full"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ duration: 0.18, ease: 'easeOut' as const }}>
                    <div
                    className="w-full rounded-sm p-4 flex flex-col gap-2"
                    style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
                      <div className="flex items-center gap-2">
                        <QrCode size={16} style={{ color: 'hsl(var(--primary))' }} />
                        <p className="text-[11px] font-mono font-semibold tracking-[0.1em] uppercase" style={{ color: 'hsl(var(--foreground))' }}>
                          How to use QR login
                        </p>
                      </div>
                      <ol className="flex flex-col gap-1 pl-1">
                        {[
                      'Open the portal on a desktop or laptop',
                      'Go to /qr-generate and enter your username',
                      'A QR code will appear on screen',
                      'Point your phone camera at the code to log in'].
                      map((step, i) =>
                      <li key={i} className="flex items-start gap-2 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                            <span className="shrink-0 font-bold" style={{ color: 'hsl(var(--primary))' }}>{i + 1}.</span>
                            {step}
                          </li>
                      )}
                      </ol>
                    </div>
                    <p className="text-[9px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                      Use your phone's native camera app to scan
                    </p>
                  </motion.div>)
                }
              </AnimatePresence>
            </motion.div>

            {/* Footer security note */}
            <p
              className="mt-6 text-[11px] font-mono text-center flex items-center gap-2"
              style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
              🔒 <span>{home.footerNote}</span>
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
            
              <WorkspaceView onLock={handleLock} woTemplateEnabled={woTemplateEnabled} kpiSlot={
            /* KPI strip / Filter summary — crossfade when reports panel opens */
            <div className="relative flex flex-col gap-2" style={{ minHeight: '32px' }}>

                  <AnimatePresence mode="sync">
                    {!reportsOpen ? (
                /* ── KPI metric cards ── */
                <motion.div
                  key="kpi-cards"
                  className="flex flex-col gap-1"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, position: 'absolute', top: 0, left: 0, right: 0 } as never}
                  transition={{ duration: 1.8, ease: 'easeInOut' as const }}>
                  
                        <div className="grid grid-cols-4 gap-2">
                          {/* Card 1 — Rework Hours */}
                          <motion.div
                      className="relative rounded-sm px-3 py-1 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[0]?.label ?? 'Rework Hours'}
                            </span>
                            <span className="text-base font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                              {liveKpis ? `${liveKpis.reworkHours} hrs` : workspace.metrics[0]?.value ?? '—'}
                            </span>
                          </motion.div>
                          {/* Card 2 — Open NCRs */}
                          <motion.div
                      className="relative rounded-sm px-3 py-1 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.07, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[1]?.label ?? 'Open NCRs'}
                            </span>
                            <span className="text-base font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                              {liveKpis ? String(liveKpis.openNcrs) : workspace.metrics[1]?.value ?? '—'}
                            </span>
                            {liveKpis &&
                      <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                                active
                              </span>
                      }
                          </motion.div>
                          {/* Card 3 — Productivity */}
                          <motion.div
                      className="relative rounded-sm px-3 py-1 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.14, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[2]?.label ?? 'Productivity'}
                            </span>
                            <span className="text-base font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                              {liveKpis ? liveKpis.productivity : workspace.metrics[2]?.value ?? '—'}
                            </span>
                            {liveKpis &&
                      <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                                hrs logged
                              </span>
                      }
                          </motion.div>
                          {/* Card 4 — QA 1st Pass % */}
                          <motion.div
                      className="relative rounded-sm px-3 py-1 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.21, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[3]?.label ?? 'QA 1st Pass %'}
                            </span>
                            <span className="text-base font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                              {liveKpis?.firstPassPct != null ? `${liveKpis.firstPassPct}%` : workspace.metrics[3]?.value ?? '—'}
                            </span>
                            {liveKpis?.firstPassPct != null &&
                      <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                                {liveKpis.firstPassApproved}/{liveKpis.firstPassTotal}
                              </span>
                      }
                          </motion.div>
                        </div>



                        {/* Last-updated timestamp (left) + All Reports button (right, shortcut mode only) */}
                        <div className="flex items-center justify-between pr-0.5 pl-0.5">
                          {kpiUpdatedAt ?
                    <div className="flex items-center gap-1">
                              <span
                        className="inline-block w-1.5 h-1.5 rounded-full"
                        style={{ background: 'hsl(var(--primary))' }} />
                              <span
                        className="text-[8px] font-mono tracking-[0.12em]"
                        style={{ color: "hsl(var(--label-soft))" }}>
                                LIVE · UPDATED {kpiUpdatedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                              </span>
                            </div> :
                    <span />}
                          <button
                            type="button"
                            onClick={() => {
                              window.dispatchEvent(new Event('lst:reports-open'));
                              window.dispatchEvent(new Event('lst:reports-clear-shortcut'));
                            }}
                            className="text-[9px] flex items-center gap-1.5 px-2.5 py-1 rounded-sm font-mono font-semibold tracking-[0.12em] uppercase transition-all whitespace-nowrap"
                            style={{
                              color: 'hsl(var(--label-soft))',
                              border: 'none',
                              background: reportsShortcutMode ? 'hsl(var(--primary) / 0.08)' : 'transparent',
                            }}
                            onMouseEnter={e => {
                              e.currentTarget.style.background = 'hsl(var(--primary) / 0.12)';
                            }}
                            onMouseLeave={e => {
                              e.currentTarget.style.background = reportsShortcutMode ? 'hsl(var(--primary) / 0.08)' : 'transparent';
                            }}>
                            ← All Reports
                          </button>
                        </div>

                      </motion.div>) : (

                /* ── Active filter summary bar ── */
                <motion.div
                  key="filter-bar"
                  className="w-full rounded-sm px-4 flex items-center gap-2"
                  style={{
                    background: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--primary) / 0.35)',
                    borderTop: '2px solid hsl(var(--primary) / 0.7)',
                    height: '56px'
                  }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.8, ease: 'easeInOut' as const }}>
                  
                        {/* Report label */}
                        <span className="text-[9px] tracking-[0.22em] uppercase font-mono font-semibold shrink-0" style={{ color: 'hsl(var(--primary))' }}>
                          {reportActiveLabel}
                        </span>
                        <span className="text-[9px] font-mono shrink-0" style={{ color: 'hsl(var(--primary) / 0.3)' }}>·</span>

                        {/* Up to 5 active filter chips */}
                        {(() => {
                    const chips = [
                    ...reportFilters.sn.map((v) => `S/N: ${v}`),
                    ...reportFilters.task.map((v) => `Task: ${v}`),
                    ...reportFilters.wo.map((v) => `WO: ${v}`),
                    ...reportFilters.po.map((v) => `PO: ${v}`),
                    ...(reportFilters.date ? [`Date: ${reportFilters.date}`] : [])];

                    if (chips.length === 0) {
                      return (
                        <span className="text-[9px] font-mono italic" style={{ color: 'hsl(var(--muted-foreground) / 0.45)' }}>
                                No filters active
                              </span>);

                    }
                    const visible = chips.slice(0, 5);
                    const overflow = chips.length - visible.length;
                    return (
                      <>
                              {visible.map((lbl) =>
                        <span
                          key={lbl}
                          className="px-2 py-0.5 rounded-sm text-[9px] font-mono font-semibold shrink-0"
                          style={{
                            background: 'hsl(var(--primary) / 0.12)',
                            border: '1px solid hsl(var(--primary) / 0.4)',
                            color: 'hsl(var(--primary))'
                          }}>
                          
                                  {lbl}
                                </span>
                        )}
                              {overflow > 0 &&
                        <span className="text-[9px] font-mono shrink-0" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                                  +{overflow} more
                                </span>
                        }
                            </>);

                  })()}

                        {/* Spacer */}
                        <span className="flex-1" />

                        {/* Clear All — only when filters are active */}
                        {reportFilters.sn.length + reportFilters.task.length + reportFilters.wo.length + reportFilters.po.length + (reportFilters.date ? 1 : 0) > 0 &&
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('lst:reports-clear-filters'))}
                    className="shrink-0 text-[9px] font-mono px-2.5 py-1 rounded-sm tracking-[0.12em] uppercase"
                    style={{ color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.4)', background: 'transparent' }}>
                    
                            Clear All
                          </button>
                  }

                        {/* Live indicator */}
                        <span className="flex items-center gap-1.5 shrink-0 ml-2">
                          <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--portal-status-green))' }} />
                          <span className="text-[9px] tracking-[0.18em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.45)' }}>
                            Live
                          </span>
                        </span>
                      </motion.div>)
                }
                  </AnimatePresence>
                </div>
            }>

                {/* Two-column grid — fades when reports panel is open */}
                <motion.div
                className="grid grid-cols-1 md:grid-cols-2 gap-6"
                animate={{ opacity: reportsOpen ? 0.08 : 1 }}
                transition={{ duration: 2.4, ease: 'easeInOut' as const }}
                style={{ pointerEvents: reportsOpen ? 'none' : 'auto' }}>
                

                  {/* Left — tracker buttons */}
                  <motion.div
                  className="relative rounded-sm p-4 flex flex-col gap-2"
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
                  { Icon: FilePen, label: 'WO TIMESHEET TRACKER', onClick: () => navigate('/wo-tracker') },
                  { Icon: ShieldCheck, label: 'QA TRACKER', onClick: () => navigate('/qa-tracker') },
                  { Icon: ClipboardCheck, label: 'RECEIVING INSPECTION', onClick: () => navigate('/receiving') },

                  { Icon: AlertTriangle, label: 'NCR PROCESS TRACKER', onClick: () => navigate('/ncr') },
                  { Icon: Wrench, label: 'TOOLING DATABASE', onClick: () => navigate('/tooling-cert') },
                  { Icon: GraduationCap, label: 'TRAINING DATABASE', onClick: () => navigate('/employee-training') },
                  { Icon: Package, label: 'INVENTORY TRACKER', onClick: () => navigate('/inventory') },
                  { Icon: Warehouse, label: 'STOCKROOM', onClick: () => navigate('/stockroom') }] as
                  {Icon: React.ElementType;label: string;onClick?: () => void;}[]).map(({ Icon, label, onClick }) =>
                  <motion.button
                    key={label}
                    type="button"
                    onClick={onClick}
                    className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono flex items-center justify-start gap-3 py-2 px-4"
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
                        <span className="text-[10px] truncate">{label}</span>
                      </motion.button>
                  )}

                  {/* Dashboard monitors section */}
                  <p className="text-[10px] tracking-[0.25em] uppercase font-mono mt-3 mb-1"
                    style={{ color: 'hsl(var(--muted-foreground))' }}>
                    Live Dashboards
                  </p>

                  {([
                    { Icon: Monitor, label: 'G-DASH MONITOR', href: '/gdash' },
                    { Icon: BarChart2, label: 'PULSE DASHBOARD', href: '/metrics' },
                  ] as { Icon: React.ElementType; label: string; href: string }[]).map(({ Icon, label, href }) => (
                    <motion.button
                      key={label}
                      type="button"
                      onClick={() => window.open(href, '_blank')}
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono flex items-center justify-start gap-3 py-2 px-4"
                      style={{
                        background: 'transparent',
                        border: '1px solid hsl(var(--accent) / 0.35)',
                        color: 'hsl(var(--accent) / 0.65)'
                      }}
                      whileHover={{
                        borderColor: 'hsl(var(--accent))',
                        color: 'hsl(var(--accent))',
                        background: 'hsl(var(--accent) / 0.10)'
                      }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ duration: 0.15 }}>
                      <Icon size={15} strokeWidth={2} className="shrink-0" />
                      <span className="text-[10px] truncate">{label}</span>
                    </motion.button>
                  ))}
                  </motion.div>

                  {/* Right — Report shortcuts + collapsible Visitor Guide */}
                  <motion.div
                  ref={guidePanelRef}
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
                    <div className="p-4 flex flex-col gap-2">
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
                    { Icon: CheckSquare, label: 'QA LIVE DATA', id: 'qa-activities' },
                    { Icon: Package, label: 'REC INSPECTION', id: 'rec-inspection' }] as
                    {Icon: React.ElementType;label: string;id: string;}[]).map(({ Icon, label, id }) =>
                    <motion.button
                      key={id}
                      type="button"
                      onClick={() => {
                        if (id === 'ncr-form') {
                          window.location.href = '/ncr';
                          return;
                        }
                        if (id === 'rec-inspection') {
                          window.location.href = '/reports/rec-inspection';
                          return;
                        }
                        window.dispatchEvent(new CustomEvent('lst:report-select', { detail: { id } }));
                      }}
                      className="w-full rounded-sm font-bold tracking-[0.12em] uppercase font-mono flex items-center justify-start gap-3 py-2 px-4"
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
                          <span className="text-[10px] truncate">{label}</span>
                        </motion.button>
                    )}
                    </div>
                  </motion.div>
                </motion.div>

                {/* Footer */}
                <p
                className="text-[10px] tracking-[0.12em] uppercase font-mono text-center whitespace-nowrap"
                style={{ color: 'hsl(var(--muted-foreground))' }}>
                  All actions are audit-logged &nbsp;·&nbsp; ShopTrack 360 v3.0.0 &nbsp;·&nbsp; Engineered by{' '}
                  <a
                    href="https://shoptracksoft.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: 'hsl(var(--foreground))', textDecoration: 'none' }}
                    onMouseEnter={(e) => {(e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--primary))';}}
                    onMouseLeave={(e) => {(e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--foreground))';}}>
                    ShopTrack Soft
                  </a>
                  &nbsp;·&nbsp; Confidential &nbsp;·&nbsp;{' '}
                  <a
                    href="/platform-guide"
                    style={{ color: 'hsl(var(--muted-foreground))', textDecoration: 'none' }}
                    onMouseEnter={(e) => {(e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--primary))';}}
                    onMouseLeave={(e) => {(e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--muted-foreground))';}}>
                    Platform Guide
                  </a>
                </p>

                {/* Reports drawer — fixed to bottom of viewport */}
                <ReportsSection woTemplateEnabled={woTemplateEnabled} />

              </WorkspaceView>
            </motion.div>)
          }
        </AnimatePresence>
      </main>
    </>);

}