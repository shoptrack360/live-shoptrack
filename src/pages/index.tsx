import React from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Zap, AlertTriangle, ShieldCheck, ClipboardCheck, FileWarning, Wrench, GraduationCap, ClipboardList, Package, Truck, Clock, CheckSquare, FilePen, Timer, QrCode, KeyRound, ChevronDown, Warehouse, Fingerprint, BarChart2, Activity, LayoutDashboard, MonitorDot, TrendingUp, Coffee } from 'lucide-react';

import WorkspaceView from '@/components/WorkspaceView';
import { useLiveKpis } from '@/hooks/useLiveKpis';
import { useInactivityTimeout } from '@/hooks/useInactivityTimeout';
import { EVT_GUIDE_TOGGLE, EVT_SESSION_CHANGE } from '@/layouts/parts/Header';
import { bootstrapDemoSession, endDemoSession, isDemoSession } from '@/lib/demo-session';
import { home } from 'virtual:content';
import { workspace } from 'virtual:content';
import { authenticateWithPasskey, checkPasskeyExists } from '@/hooks/usePasskey';


const SESSION_KEY = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';
const SESSION_TOKEN_KEY = 'lst_portal_token';

// ── Reusable group button ──────────────────────────────────────────────────────
function WorkspaceGroupBtn({
  Icon,
  label,
  desc,
  onClick,
  accent = false,
}: {
  Icon: React.ElementType;
  label: string;
  desc: string;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      className="rounded-sm flex items-start gap-2.5 py-2.5 px-3 text-left w-full"
      style={{
        background: accent ? 'hsl(var(--primary) / 0.08)' : 'transparent',
        border: `1px solid hsl(var(--primary) / ${accent ? '0.5' : '0.25'})`,
        color: `hsl(var(--primary) / ${accent ? '1' : '0.7'})`,
      }}
      whileHover={{
        borderColor: 'hsl(var(--primary))',
        color: 'hsl(var(--primary))',
        background: 'hsl(var(--primary) / 0.10)',
      }}
      whileTap={{ scale: 0.98 }}
      transition={{ duration: 0.15 }}>
      <Icon size={14} strokeWidth={2} className="shrink-0 mt-0.5" />
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="text-[10px] tracking-[0.12em] uppercase font-mono font-semibold leading-tight truncate">
          {label}
        </span>
        <span
          className="text-[9px] font-mono leading-tight truncate"
          style={{ color: 'hsl(var(--muted-foreground) / 0.7)' }}>
          {desc}
        </span>
      </div>
    </motion.button>
  );
}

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
  // Two refs — one for the mobile card, one for the desktop card.
  // scrollIntoView targets whichever is currently visible (offsetParent !== null).
  const guidePanelMobileRef = useRef<HTMLDivElement>(null);
  const guidePanelDesktopRef = useRef<HTMLDivElement>(null);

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
            // Scroll to whichever panel is currently in the layout (visible)
            const target = guidePanelMobileRef.current?.offsetParent !== null
              ? guidePanelMobileRef.current
              : guidePanelDesktopRef.current;
            target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 50);
        }
        return next;
      });
    }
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
      // Return-URL: if the user was redirected here from a protected page, send them back
      const returnTo = searchParams.get('returnTo');
      if (returnTo && returnTo.startsWith('/')) {
        navigate(returnTo, { replace: true });
      }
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


  // ── 10-minute inactivity timeout (shop floor sessions) ───────────────────────
  // Disabled for demo visitor sessions — those have their own lifecycle.
  const isRealSession = authorized && !isDemoSession();
  const { warningSecs } = useInactivityTimeout({
    timeoutMs: 10 * 60 * 1000, // 10 minutes
    onTimeout: handleLock,
    enabled: isRealSession,
  });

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
      // Return-URL: same pattern as passcode login
      const returnTo = searchParams.get('returnTo');
      if (returnTo && returnTo.startsWith('/')) {
        navigate(returnTo, { replace: true });
      }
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

              <h1 className="text-xl font-bold text-center" style={{ color: 'hsl(var(--foreground))' }}>Secure Workspace Login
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

            {/* Visitor CTA */}
            <p className="mt-3 text-[11px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
              Just browsing?{' '}
              <a
                href="/explore"
                className="underline underline-offset-2 transition-colors duration-150"
                style={{ color: 'hsl(var(--primary) / 0.7)' }}
                onMouseEnter={(e) => { e.currentTarget.style.color = 'hsl(var(--primary))'; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = 'hsl(var(--primary) / 0.7)'; }}>
                Request a visitor pass
              </a>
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

            {/* ── Inactivity warning banner ── */}
            {warningSecs !== null && (
              <div
                className="fixed top-0 left-0 right-0 z-50 flex items-center justify-center gap-3 px-4 py-2.5 text-xs font-mono"
                style={{ background: 'hsl(var(--destructive))', color: 'hsl(var(--destructive-foreground))' }}>
                <span className="font-bold tracking-wide uppercase">Session timeout in {warningSecs}s</span>
                <span style={{ opacity: 0.75 }}>— Move or tap to stay logged in</span>
              </div>
            )}
            
              <WorkspaceView onLock={handleLock} liveUpdatedAt={kpiUpdatedAt ?? undefined} kpiSlot={
            /* KPI strip / Filter summary — crossfade when reports panel opens */
            <div className="relative flex flex-col gap-2" style={{ minHeight: '32px' }}>

                  {/* ── KPI metric cards ── */}
                <div className="flex flex-col gap-1">
                  
                        <div className="grid grid-cols-4 gap-2">
                          {/* Card 1 — Rework Hours */}
                          <motion.div
                      className="relative rounded-sm px-3 py-0.5 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[0]?.label ?? 'Rework Hours'}
                            </span>
                            <span className="text-sm font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                              {liveKpis ? `${liveKpis.reworkHours} hrs` : workspace.metrics[0]?.value ?? '—'}
                            </span>
                          </motion.div>
                          {/* Card 2 — Open NCRs */}
                          <motion.div
                      className="relative rounded-sm px-3 py-0.5 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.07, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[1]?.label ?? 'Open NCRs'}
                            </span>
                            <span className="text-sm font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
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
                      className="relative rounded-sm px-3 py-0.5 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.14, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[2]?.label ?? 'Productivity'}
                            </span>
                            <span className="text-sm font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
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
                      className="relative rounded-sm px-3 py-0.5 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.21, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[3]?.label ?? 'QA 1st Pass %'}
                            </span>
                            <span className="text-sm font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                              {liveKpis?.firstPassPct != null ? `${liveKpis.firstPassPct}%` : workspace.metrics[3]?.value ?? '—'}
                            </span>
                            {liveKpis?.firstPassPct != null &&
                      <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                                {liveKpis.firstPassApproved}/{liveKpis.firstPassTotal}
                              </span>
                      }
                          </motion.div>
                        </div>



                        {/* Last-updated timestamp removed — badge moved to workspace header */}

                      </div>
                </div>
            }>

                {/* ── 5-Group Workspace Card Grid ── */}
                <div className="flex flex-col gap-4">

                  {/* Row 1: Manufacturing (equal) + Quality Assurance (equal) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                    {/* Manufacturing */}
                    <motion.div
                      className="md:col-span-1 rounded-sm p-4 flex flex-col gap-2"
                      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)' }}
                      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.32, delay: 0.28, ease: 'easeOut' as const }}>
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-0.5 h-3 rounded-full" style={{ background: 'hsl(var(--primary))' }} />
                        <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          Manufacturing
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {([
                          { Icon: Zap,           label: 'Task Timesheet',   desc: 'Log task hours by S/N',         onClick: () => navigate('/timesheet') },
                          { Icon: FilePen,       label: 'WO Timesheet',     desc: 'Track hours per work order',    onClick: () => navigate('/wo-tracker') },
                          { Icon: Coffee,        label: 'Indirect Hours',   desc: 'Log non-task labor time',       onClick: () => navigate('/timesheet', { state: { tab: 'indirect' } }) },
                          { Icon: Wrench,        label: 'Tooling Database', desc: 'Certifications & tool records', onClick: () => navigate('/tooling-cert') },
                          { Icon: GraduationCap, label: 'Training Database',desc: 'Employee training & certs',    onClick: () => navigate('/employee-training') },
                        ] as { Icon: React.ElementType; label: string; desc: string; onClick: () => void }[]).map(({ Icon, label, desc, onClick }) => (
                          <WorkspaceGroupBtn key={label} Icon={Icon} label={label} desc={desc} onClick={onClick} />
                        ))}
                      </div>
                    </motion.div>

                    {/* Quality Assurance */}
                    <motion.div
                      className="md:col-span-1 rounded-sm p-4 flex flex-col gap-2"
                      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)' }}
                      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.32, delay: 0.34, ease: 'easeOut' as const }}>
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-0.5 h-3 rounded-full" style={{ background: 'hsl(var(--primary))' }} />
                        <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          Quality Assurance
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {([
                          { Icon: ShieldCheck,   label: 'QA Tracker',          desc: 'Inspection records & results',   onClick: () => navigate('/qa-tracker') },
                          { Icon: AlertTriangle, label: 'NCR Process Tracker',  desc: 'Non-conformance workflow',       onClick: () => navigate('/ncr') },
                          { Icon: ClipboardCheck,label: 'Receiving Inspection', desc: 'Incoming parts & materials',     onClick: () => navigate('/receiving') },
                          { Icon: Warehouse,     label: 'Stockroom',            desc: 'Stockroom inventory access',     onClick: () => navigate('/stockroom') },
                          { Icon: Package,       label: 'Inventory Tracker',    desc: 'Parts & materials inventory',    onClick: () => navigate('/inventory') },
                        ] as { Icon: React.ElementType; label: string; desc: string; onClick: () => void }[]).map(({ Icon, label, desc, onClick }) => (
                          <WorkspaceGroupBtn key={label} Icon={Icon} label={label} desc={desc} onClick={onClick} />
                        ))}
                      </div>
                    </motion.div>
                  </div>

                  {/* Mobile-only: Pulse Dash shortcut */}
                  <motion.div
                    className="md:hidden rounded-sm p-4 flex flex-col gap-2"
                    style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)' }}
                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.32, delay: 0.40, ease: 'easeOut' as const }}>
                    <div className="flex items-center gap-2 mb-1">
                      <div className="w-0.5 h-3 rounded-full" style={{ background: 'hsl(var(--primary))' }} />
                      <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        Dashboard
                      </p>
                    </div>
                    <WorkspaceGroupBtn
                      Icon={Activity}
                      label="Pulse Dash"
                      desc="Hours & schedule attainment"
                      onClick={() => navigate('/metrics')} />
                  </motion.div>

                  {/* Mobile-only: Reports card with Visitor Guide */}
                  <motion.div
                    ref={guidePanelMobileRef}
                    className="md:hidden rounded-sm overflow-hidden flex flex-col"
                    style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)' }}
                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.32, delay: 0.44, ease: 'easeOut' as const }}>

                    {/* Visitor Guide panel — slides in when open */}
                    <AnimatePresence initial={false}>
                      {guideOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.22, ease: 'easeInOut' as const }}
                          className="overflow-hidden"
                          style={{ borderBottom: '1px solid hsl(var(--portal-status-amber) / 0.25)' }}>
                          <div className="px-5 pt-4 pb-4 flex flex-col gap-3" style={{ background: 'hsl(var(--portal-guide-card))' }}>
                            <div className="flex items-center justify-between">
                              <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                                {workspace.guideTitle}
                              </p>
                              <button
                                type="button"
                                onClick={() => setGuideOpen(false)}
                                className="text-[9px] font-mono tracking-[0.15em] uppercase px-2 py-0.5 rounded-sm transition-all duration-150"
                                style={{ color: 'hsl(var(--portal-status-amber))', border: '1px solid hsl(var(--portal-status-amber) / 0.35)', background: 'transparent' }}
                                onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--portal-status-amber) / 0.12)'; }}
                                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                                ✕ Retract
                              </button>
                            </div>
                            <div className="h-px w-full" style={{ background: 'hsl(var(--portal-status-amber) / 0.2)' }} />
                            <ol className="flex flex-col gap-2.5">
                              {workspace.guideInstructions.map((item) => (
                                <li key={item.id} className="text-xs font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                  {item.text}
                                </li>
                              ))}
                            </ol>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="p-4 flex flex-col gap-2 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-0.5 h-3 rounded-full" style={{ background: 'hsl(var(--primary))' }} />
                        <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          Reports
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-2 mt-1">
                        {([
                          { Icon: BarChart2,      label: 'All Reports',    id: 'all-reports' },
                          { Icon: Zap,            label: 'Task Timesheet', id: 'task-timesheet' },
                          { Icon: Timer,          label: 'WO Timesheet',   id: 'wo-tracker-hours' },
                          { Icon: ShieldCheck,    label: 'QA Task',        id: 'qa-task' },
                          { Icon: ClipboardList,  label: 'QA NCR',         id: 'qa-ncr' },
                          { Icon: FileWarning,    label: 'NCR Log',        id: 'ncr-log' },
                          { Icon: Truck,          label: 'Rec NCR',        id: 'rec-ncr' },
                          { Icon: Clock,          label: 'Actual Hours',   id: 'actual-hours' },
                          { Icon: LayoutDashboard,label: 'MRO Report',     id: 'mro-report' },
                        ] as { Icon: React.ElementType; label: string; id: string }[]).map(({ Icon, label, id }) => (
                          <motion.button
                            key={id}
                            type="button"
                            onClick={() => {
                              if (id === 'all-reports') { navigate('/reports'); return; }
                              if (id === 'mro-report') { navigate('/mro-demo'); return; }
                              navigate(`/reports?report=${id}`);
                            }}
                            className="rounded-sm font-mono flex items-center gap-2 py-2 px-3 text-left"
                            style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--primary) / 0.65)' }}
                            whileHover={{ borderColor: 'hsl(var(--primary))', color: 'hsl(var(--primary))', background: 'hsl(var(--primary) / 0.08)' }}
                            whileTap={{ scale: 0.98 }}
                            transition={{ duration: 0.15 }}>
                            <Icon size={12} strokeWidth={2} className="shrink-0" />
                            <span className="text-[9px] tracking-[0.1em] uppercase font-semibold truncate">{label}</span>
                          </motion.button>
                        ))}
                      </div>
                    </div>
                  </motion.div>

                  {/* Row 2: Planning (1 col) + Reports (3 col) + Dashboards (1 col) — desktop only */}
                  <div className="hidden md:grid md:grid-cols-5 gap-4">

                    {/* Planning */}
                    <motion.div
                      className="md:col-span-1 rounded-sm p-4 flex flex-col gap-2"
                      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)' }}
                      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.32, delay: 0.40, ease: 'easeOut' as const }}>
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-0.5 h-3 rounded-full" style={{ background: 'hsl(var(--primary))' }} />
                        <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          Planning
                        </p>
                      </div>
                      <div className="flex flex-col gap-2">
                        <WorkspaceGroupBtn
                          Icon={ClipboardList}
                          label="Product Planning"
                          desc="Aircraft task planning board"
                          onClick={() => navigate('/planning')} />
                        <WorkspaceGroupBtn
                          Icon={FilePen}
                          label="WO Planning"
                          desc="Work order template builder"
                          onClick={() => navigate('/wo-template')} />
                      </div>
                    </motion.div>

                    {/* Reports — 3 cols wide; shortcuts in 3-col grid to stay compact */}
                    <motion.div
                      ref={guidePanelDesktopRef}
                      className="md:col-span-3 rounded-sm overflow-hidden flex flex-col"
                      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)' }}
                      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.32, delay: 0.46, ease: 'easeOut' as const }}>

                      {/* Visitor Guide panel — slides in when open */}
                      <AnimatePresence initial={false}>
                        {guideOpen && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: 'easeInOut' as const }}
                            className="overflow-hidden"
                            style={{ borderBottom: '1px solid hsl(var(--portal-status-amber) / 0.25)' }}>
                            <div className="px-5 pt-4 pb-4 flex flex-col gap-3" style={{ background: 'hsl(var(--portal-guide-card))' }}>
                              <div className="flex items-center justify-between">
                                <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                                  {workspace.guideTitle}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setGuideOpen(false)}
                                  className="text-[9px] font-mono tracking-[0.15em] uppercase px-2 py-0.5 rounded-sm transition-all duration-150"
                                  style={{ color: 'hsl(var(--portal-status-amber))', border: '1px solid hsl(var(--portal-status-amber) / 0.35)', background: 'transparent' }}
                                  onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--portal-status-amber) / 0.12)'; }}
                                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                                  ✕ Retract
                                </button>
                              </div>
                              <div className="h-px w-full" style={{ background: 'hsl(var(--portal-status-amber) / 0.2)' }} />
                              <ol className="flex flex-col gap-2.5">
                                {workspace.guideInstructions.map((item) => (
                                  <li key={item.id} className="text-xs font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                    {item.text}
                                  </li>
                                ))}
                              </ol>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <div className="p-4 flex flex-col gap-2 flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <div className="w-0.5 h-3 rounded-full" style={{ background: 'hsl(var(--primary))' }} />
                          <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                            Reports
                          </p>
                        </div>
                        {/* Report shortcuts — 3-col grid keeps height minimal */}
                        <div className="grid grid-cols-3 gap-2 mt-1">
                          {([
                            { Icon: BarChart2,     label: 'All Reports',     id: 'all-reports' },
                            { Icon: Zap,          label: 'Task Timesheet',  id: 'task-timesheet' },
                            { Icon: Timer,        label: 'WO Timesheet',    id: 'wo-tracker-hours' },
                            { Icon: ShieldCheck,  label: 'QA Task Report',  id: 'qa-task' },
                            { Icon: ClipboardList,label: 'QA NCR Report',   id: 'qa-ncr' },
                            { Icon: FileWarning,  label: 'NCR Log',         id: 'ncr-log' },
                            { Icon: Truck,        label: 'Rec NCR Log',     id: 'rec-ncr' },
                            { Icon: Clock,        label: 'Actual Hours',    id: 'actual-hours' },
                            { Icon: CheckSquare,  label: 'QA Live Data',    id: 'qa-activities' },
                            { Icon: Package,      label: 'Rec Inspection',  id: 'rec-inspection' },
                            { Icon: LayoutDashboard, label: 'MRO Report',   id: 'mro-report' },
                          ] as { Icon: React.ElementType; label: string; id: string }[]).map(({ Icon, label, id }) => (
                            <motion.button
                              key={id}
                              type="button"
                              onClick={() => {
                                if (id === 'all-reports') { navigate('/reports'); return; }
                                if (id === 'mro-report') { navigate('/mro-demo'); return; }
                                if (id === 'rec-inspection') { window.location.href = '/reports/rec-inspection'; return; }
                                navigate(`/reports?report=${id}`);
                              }}
                              className="rounded-sm font-mono flex items-center gap-2 py-2 px-3 text-left"
                              style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--primary) / 0.65)' }}
                              whileHover={{ borderColor: 'hsl(var(--primary))', color: 'hsl(var(--primary))', background: 'hsl(var(--primary) / 0.08)' }}
                              whileTap={{ scale: 0.98 }}
                              transition={{ duration: 0.15 }}>
                              <Icon size={12} strokeWidth={2} className="shrink-0" />
                              <span className="text-[9px] tracking-[0.1em] uppercase font-semibold truncate">{label}</span>
                            </motion.button>
                          ))}
                        </div>
                      </div>
                    </motion.div>

                    {/* Dashboards — 1 col; 3 items stack cleanly */}
                    <motion.div
                      className="md:col-span-1 rounded-sm p-4 flex flex-col gap-2"
                      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)' }}
                      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.32, delay: 0.52, ease: 'easeOut' as const }}>
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-0.5 h-3 rounded-full" style={{ background: 'hsl(var(--primary))' }} />
                        <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          Dashboards
                        </p>
                      </div>
                      <div className="flex flex-col gap-2">
                        {([
                          { Icon: MonitorDot,     label: 'G-Dash',     desc: 'Live overhead monitor',       onClick: () => navigate('/gdash') },
                          { Icon: Activity,       label: 'Pulse Dash', desc: 'Hours & schedule attainment', onClick: () => navigate('/metrics') },
                          { Icon: TrendingUp,     label: 'KPIs Dash',  desc: 'Key performance indicators',  onClick: () => navigate('/kpis-dash') },
                        ] as { Icon: React.ElementType; label: string; desc: string; onClick: () => void }[]).map(({ Icon, label, desc, onClick }) => (
                          <WorkspaceGroupBtn key={label} Icon={Icon} label={label} desc={desc} onClick={onClick} />
                        ))}
                      </div>
                    </motion.div>
                  </div>
                </div>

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


              </WorkspaceView>
            </motion.div>)
          }
        </AnimatePresence>
      </main>
    </>);

}