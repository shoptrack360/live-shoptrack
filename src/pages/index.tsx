import React from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Zap, AlertTriangle, ShieldCheck, ClipboardCheck, FileWarning, Wrench, GraduationCap, ClipboardList, Package, Truck, Clock, CheckSquare, FilePen, Timer, QrCode, KeyRound, RefreshCw, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';

import WorkspaceView from '@/components/WorkspaceView';
import ReportsSection, { EVT_REPORTS_STATE, type FilterState } from '@/components/ReportsSection';
import { useLiveKpis } from '@/hooks/useLiveKpis';
import { useRedTaggedTools } from '@/hooks/useRedTaggedTools';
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
const SESSION_TOKEN_KEY = 'lst_portal_token';

export default function HomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [authorized, setAuthorized] = useState(false);
  const [loginTab, setLoginTab] = useState<'passcode' | 'qr'>('passcode');

  // QR code state
  const [qrDataUrl, setQrDataUrl]         = useState('');
  const [qrLoading, setQrLoading]         = useState(false);
  const [qrError, setQrError]             = useState('');
  const [qrExpiry, setQrExpiry]           = useState<number | null>(null);
  const [qrSecondsLeft, setQrSecondsLeft] = useState(0);
  const [isMobile, setIsMobile]           = useState(false);
  const qrTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Detect mobile on mount — QR tab is desktop-only (can't scan your own screen)
  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    setIsMobile(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Restore session from sessionStorage on client mount (safe — no SSR access).
  useEffect(() => {
    const stored = sessionStorage.getItem(SESSION_KEY);
    const storedToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (stored && storedToken) {
      setUsername(stored);
      setAuthorized(true);
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
      return;
    }
    // Pre-fill username from ?user= query param (e.g. from a username-only QR code)
    const userParam = searchParams.get('user');
    if (userParam) setUsername(userParam);
  }, [searchParams]);
  const [authError, setAuthError] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const [reportFilters, setReportFilters] = useState<FilterState>({ sn: [], task: [], wo: [], po: [], date: '' });
  const [reportActiveLabel, setReportActiveLabel] = useState('Task Timesheet');

  // Feature flags
  const [woTemplateEnabled, setWoTemplateEnabled] = useState(true);
  useEffect(() => {
    fetch('/api/feature-flags')
      .then((r) => r.json())
      .then((d) => { if (typeof d.woTemplateEnabled === 'boolean') setWoTemplateEnabled(d.woTemplateEnabled); })
      .catch(() => { /* default true on error */ });
  }, []);

  // Live KPI polling — only active once the user is authorized
  const { data: liveKpis, lastUpdated: kpiUpdatedAt } = useLiveKpis(authorized);

  // Red-tagged tool polling — only active once authorized
  const { tools: redTaggedTools } = useRedTaggedTools(authorized);



  // Listen for the header's Visitor Guide toggle button
  useEffect(() => {
    function onGuideToggle() {setGuideOpen((o) => !o);}
    window.addEventListener(EVT_GUIDE_TOGGLE, onGuideToggle);
    return () => window.removeEventListener(EVT_GUIDE_TOGGLE, onGuideToggle);
  }, []);

  // Mirror reports panel state for KPI crossfade
  useEffect(() => {
    function onReportsState(e: Event) {
      const d = (e as CustomEvent<{ open: boolean; filters: FilterState; activeReport: string; activePeriod: string }>).detail;
      setReportsOpen(d.open);
      setReportFilters(d.filters);
      setReportActiveLabel(d.activeReport.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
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
      if (data.token) sessionStorage.setItem(SESSION_TOKEN_KEY, data.token);
      setAuthorized(true);
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
    } catch {
      setAuthError('Connection error — please try again.');
    }
  }

  function handleLock() {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_ROLE_KEY);
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    setAuthorized(false);
    setUsername('');
    setPasscode('');
    setAuthError('');
    window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
  }

  // ── QR code generation ────────────────────────────────────────────────────
  const generateQr = useCallback(async (user: string) => {
    if (!user.trim()) { setQrError('Enter a username first.'); return; }
    setQrLoading(true);
    setQrError('');
    setQrDataUrl('');
    try {
      const portalToken = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? '';
      const res = await fetch('/api/portal/qr-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Portal-Token': portalToken },
        body: JSON.stringify({ username: user.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        // If not authed yet, generate a guest QR using the public endpoint
        if (res.status === 401) {
          // Fall back: encode the login URL with username pre-filled only
          const url = `${window.location.origin}/?user=${encodeURIComponent(user.trim())}`;
          const dataUrl = await QRCode.toDataURL(url, { width: 220, margin: 1, color: { dark: '#0ea5e9', light: '#00000000' } });
          setQrDataUrl(dataUrl);
          setQrExpiry(null);
          setQrSecondsLeft(0);
        } else {
          setQrError(data.message ?? 'Failed to generate QR code.');
        }
        return;
      }
      const dataUrl = await QRCode.toDataURL(data.url, { width: 220, margin: 1, color: { dark: '#0ea5e9', light: '#00000000' } });
      setQrDataUrl(dataUrl);
      const expiry = Date.now() + data.expiresInSeconds * 1000;
      setQrExpiry(expiry);
      setQrSecondsLeft(data.expiresInSeconds);
    } catch {
      setQrError('Connection error. Please try again.');
    } finally {
      setQrLoading(false);
    }
  }, []);

  // Countdown timer for QR expiry
  useEffect(() => {
    if (qrTimerRef.current) clearInterval(qrTimerRef.current);
    if (!qrExpiry) return;
    qrTimerRef.current = setInterval(() => {
      const left = Math.max(0, Math.round((qrExpiry - Date.now()) / 1000));
      setQrSecondsLeft(left);
      if (left === 0) {
        clearInterval(qrTimerRef.current!);
        setQrDataUrl('');
        setQrError('QR code expired. Click refresh to generate a new one.');
      }
    }, 1000);
    return () => { if (qrTimerRef.current) clearInterval(qrTimerRef.current); };
  }, [qrExpiry]);

  // Auto-generate QR when switching to QR tab (if username is filled)
  useEffect(() => {
    if (loginTab === 'qr' && username.trim() && !qrDataUrl && !qrLoading) {
      generateQr(username);
    }
  }, [loginTab, username, qrDataUrl, qrLoading, generateQr]);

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

                  {/* ── Tab switcher ── */}
                  <div className="flex rounded-sm overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.3)' }}>
                    {(['passcode', 'qr'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => { setLoginTab(tab); setAuthError(''); setQrError(''); }}
                        className="flex-1 flex items-center justify-center gap-2 py-2 text-[10px] tracking-[0.2em] uppercase font-mono transition-all duration-150"
                        style={{
                          background: loginTab === tab ? 'hsl(var(--primary))' : 'transparent',
                          color: loginTab === tab ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                        }}>
                        {tab === 'passcode' ? <KeyRound size={11} /> : <QrCode size={11} />}
                        {tab === 'passcode' ? 'Passcode' : 'QR Code'}
                      </button>
                    ))}
                  </div>

                  {/* ── Username field — shared across both tabs ── */}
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
                      onChange={(e) => { setUsername(e.target.value); setQrDataUrl(''); setQrError(''); }}
                      onKeyDown={(e) => e.key === 'Enter' && loginTab === 'passcode' && handleAuthorize()}
                      className="w-full rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150"
                      style={{
                        background: 'hsl(var(--background))',
                        border: '1px solid hsl(var(--primary) / 0.3)',
                        color: 'hsl(var(--foreground))'
                      }}
                      onFocus={(e) => { e.currentTarget.style.border = '1px solid hsl(var(--primary))'; e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)'; }}
                      onBlur={(e) => { e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)'; e.currentTarget.style.boxShadow = 'none'; }}
                      placeholder={home.usernamePlaceholder} />
                  </div>

                  <AnimatePresence mode="wait">
                    {loginTab === 'passcode' ? (
                      /* ── Passcode tab ── */
                      <motion.div
                        key="passcode-tab"
                        className="flex flex-col gap-6"
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -10 }}
                        transition={{ duration: 0.18, ease: 'easeOut' as const }}>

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
                            onFocus={(e) => { e.currentTarget.style.border = '1px solid hsl(var(--primary))'; e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)'; }}
                            onBlur={(e) => { e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)'; e.currentTarget.style.boxShadow = 'none'; }}
                            placeholder={home.passcodePlaceholder} />
                        </div>

                        <motion.button
                          type="button"
                          onClick={handleAuthorize}
                          className="w-full py-3 rounded-sm text-sm font-bold tracking-[0.15em] uppercase font-mono transition-all duration-150"
                          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--portal-btn-text))' }}
                          whileHover={{ filter: 'brightness(1.15)' }}
                          whileTap={{ scale: 0.98 }}>
                          {home.authorizeButton}
                        </motion.button>

                        {authError && (
                          <p className="text-xs text-center font-mono" style={{ color: 'hsl(var(--destructive))' }}>
                            ⚠ {authError}
                          </p>
                        )}
                      </motion.div>
                    ) : (
                      /* ── QR tab ── */
                      <motion.div
                        key="qr-tab"
                        className="flex flex-col items-center gap-4"
                        initial={{ opacity: 0, x: 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 10 }}
                        transition={{ duration: 0.18, ease: 'easeOut' as const }}>

                        {isMobile ? (
                          /* ── Mobile: can't scan your own screen ── */
                          <div
                            className="w-full rounded-sm p-6 flex flex-col items-center gap-3 text-center"
                            style={{
                              background: 'hsl(var(--background))',
                              border: '1px solid hsl(var(--primary) / 0.3)',
                            }}>
                            <Smartphone size={32} style={{ color: 'hsl(var(--primary) / 0.4)' }} />
                            <p className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
                              QR login is for desktop use only
                            </p>
                            <p className="text-[10px] font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              Open the portal on a desktop or laptop, generate a QR code there, then scan it with this device to log in.
                            </p>
                            <button
                              type="button"
                              onClick={() => setLoginTab('passcode')}
                              className="mt-1 text-[10px] font-mono px-4 py-2 rounded-sm tracking-[0.15em] uppercase"
                              style={{
                                background: 'hsl(var(--primary))',
                                color: 'hsl(var(--primary-foreground))',
                              }}>
                              Use Passcode Instead
                            </button>
                          </div>
                        ) : (
                          /* ── Desktop: show QR canvas ── */
                          <>
                            {/* QR canvas area */}
                            <div
                              className="relative flex items-center justify-center rounded-sm"
                              style={{
                                width: 220, height: 220,
                                background: 'hsl(var(--background))',
                                border: '1px solid hsl(var(--primary) / 0.3)',
                              }}>
                              {qrLoading && (
                                <motion.div
                                  animate={{ rotate: 360 }}
                                  transition={{ duration: 1, repeat: Infinity, ease: 'linear' as const }}>
                                  <RefreshCw size={28} style={{ color: 'hsl(var(--primary))' }} />
                                </motion.div>
                              )}
                              {!qrLoading && qrDataUrl && (
                                <img src={qrDataUrl} alt="QR login code" width={220} height={220} />
                              )}
                              {!qrLoading && !qrDataUrl && !qrError && (
                                <div className="flex flex-col items-center gap-2">
                                  <QrCode size={36} style={{ color: 'hsl(var(--primary) / 0.3)' }} />
                                  <p className="text-[10px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                    Enter username above<br />then click Generate
                                  </p>
                                </div>
                              )}
                              {!qrLoading && qrError && (
                                <p className="text-[10px] font-mono text-center px-4" style={{ color: 'hsl(var(--destructive))' }}>
                                  {qrError}
                                </p>
                              )}
                            </div>

                            {/* Expiry countdown */}
                            {qrDataUrl && qrExpiry && (
                              <p className="text-[10px] font-mono tracking-[0.15em]" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                Expires in{' '}
                                <span style={{ color: qrSecondsLeft < 60 ? 'hsl(var(--destructive))' : 'hsl(var(--primary))' }}>
                                  {Math.floor(qrSecondsLeft / 60)}:{String(qrSecondsLeft % 60).padStart(2, '0')}
                                </span>
                                {' '}· single use
                              </p>
                            )}

                            {/* Generate / Refresh button */}
                            <motion.button
                              type="button"
                              onClick={() => generateQr(username)}
                              disabled={qrLoading}
                              className="w-full py-3 rounded-sm text-sm font-bold tracking-[0.15em] uppercase font-mono flex items-center justify-center gap-2 transition-all duration-150"
                              style={{
                                background: 'hsl(var(--primary))',
                                color: 'hsl(var(--portal-btn-text))',
                                opacity: qrLoading ? 0.6 : 1,
                              }}
                              whileHover={{ filter: 'brightness(1.15)' }}
                              whileTap={{ scale: 0.98 }}>
                              <QrCode size={14} />
                              {qrDataUrl ? 'Refresh QR' : 'Generate QR'}
                            </motion.button>

                            <p className="text-[9px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                              Scan with your phone camera to log in
                            </p>
                          </>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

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
            
              <WorkspaceView onLock={handleLock} woTemplateEnabled={woTemplateEnabled} kpiSlot={
                /* KPI strip / Filter summary — crossfade when reports panel opens */
                <div className="relative flex flex-col gap-2" style={{ minHeight: '32px' }}>

                  {/* ── Red-tagged tool banner ── */}
                  <AnimatePresence>
                    {redTaggedTools.length > 0 && (
                      <motion.div
                        key="red-tag-banner"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.25 }}
                        className="rounded-sm px-3 py-2 flex flex-col gap-1"
                        style={{ background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.4)' }}>
                        <div className="flex items-center gap-2">
                          <span className="inline-block w-2 h-2 rounded-full flex-shrink-0" style={{ background: 'hsl(var(--portal-status-red))' }} />
                          <p className="text-[10px] font-mono font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--portal-status-red))' }}>
                            {redTaggedTools.length} Red-Tagged Tool{redTaggedTools.length > 1 ? 's' : ''} — Clock-In Blocked
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pl-4">
                          {redTaggedTools.map(t => (
                            <span key={t.toolId}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[10px] font-mono font-semibold"
                              style={{ background: 'hsl(var(--portal-status-red) / 0.12)', color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.3)' }}>
                              {t.toolId}
                              {t.expiryDate && <span className="font-normal opacity-70">exp {t.expiryDate}</span>}
                            </span>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <AnimatePresence mode="sync">
                    {!reportsOpen ? (
                      /* ── KPI metric cards ── */
                      <motion.div
                        key="kpi-cards"
                        className="flex flex-col gap-1"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, position: 'absolute', top: 0, left: 0, right: 0 } as never}
                        transition={{ duration: 1.8, ease: 'easeInOut' as const }}
                      >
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
                              {liveKpis ? `${liveKpis.reworkHours} hrs` : (workspace.metrics[0]?.value ?? '—')}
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
                              {liveKpis ? String(liveKpis.openNcrs) : (workspace.metrics[1]?.value ?? '—')}
                            </span>
                            {liveKpis && (
                              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                                active
                              </span>
                            )}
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
                              {liveKpis ? liveKpis.productivity : (workspace.metrics[2]?.value ?? '—')}
                            </span>
                            {liveKpis && (
                              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                                hrs logged
                              </span>
                            )}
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
                              {liveKpis?.firstPassPct != null ? `${liveKpis.firstPassPct}%` : (workspace.metrics[3]?.value ?? '—')}
                            </span>
                            {liveKpis?.firstPassPct != null && (
                              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                                {liveKpis.firstPassApproved}/{liveKpis.firstPassTotal}
                              </span>
                            )}
                          </motion.div>
                        </div>
                        {/* Last-updated timestamp — only shown when live data is loaded */}
                        {kpiUpdatedAt && (
                          <div className="flex items-center justify-end gap-1 pr-0.5">
                            <span
                              className="inline-block w-1.5 h-1.5 rounded-full"
                              style={{ background: 'hsl(var(--primary))' }} />
                            <span
                              className="text-[8px] font-mono tracking-[0.12em]"
                              style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
                              LIVE · UPDATED {kpiUpdatedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                            </span>
                          </div>
                        )}
                      </motion.div>
                    ) : (
                      /* ── Active filter summary bar ── */
                      <motion.div
                        key="filter-bar"
                        className="w-full rounded-sm px-4 flex items-center gap-2"
                        style={{
                          background: 'hsl(var(--background))',
                          border: '1px solid hsl(var(--primary) / 0.35)',
                          borderTop: '2px solid hsl(var(--primary) / 0.7)',
                          height: '56px',
                        }}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 1.8, ease: 'easeInOut' as const }}
                      >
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
                            ...(reportFilters.date ? [`Date: ${reportFilters.date}`] : []),
                          ];
                          if (chips.length === 0) {
                            return (
                              <span className="text-[9px] font-mono italic" style={{ color: 'hsl(var(--muted-foreground) / 0.45)' }}>
                                No filters active
                              </span>
                            );
                          }
                          const visible = chips.slice(0, 5);
                          const overflow = chips.length - visible.length;
                          return (
                            <>
                              {visible.map((lbl) => (
                                <span
                                  key={lbl}
                                  className="px-2 py-0.5 rounded-sm text-[9px] font-mono font-semibold shrink-0"
                                  style={{
                                    background: 'hsl(var(--primary) / 0.12)',
                                    border: '1px solid hsl(var(--primary) / 0.4)',
                                    color: 'hsl(var(--primary))',
                                  }}
                                >
                                  {lbl}
                                </span>
                              ))}
                              {overflow > 0 && (
                                <span className="text-[9px] font-mono shrink-0" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                                  +{overflow} more
                                </span>
                              )}
                            </>
                          );
                        })()}

                        {/* Spacer */}
                        <span className="flex-1" />

                        {/* Clear All — only when filters are active */}
                        {(reportFilters.sn.length + reportFilters.task.length + reportFilters.wo.length + reportFilters.po.length + (reportFilters.date ? 1 : 0)) > 0 && (
                          <button
                            type="button"
                            onClick={() => window.dispatchEvent(new CustomEvent('lst:reports-clear-filters'))}
                            className="shrink-0 text-[9px] font-mono px-2.5 py-1 rounded-sm tracking-[0.12em] uppercase"
                            style={{ color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.4)', background: 'transparent' }}
                          >
                            Clear All
                          </button>
                        )}

                        {/* Live indicator */}
                        <span className="flex items-center gap-1.5 shrink-0 ml-2">
                          <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--portal-status-green))' }} />
                          <span className="text-[9px] tracking-[0.18em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.45)' }}>
                            Live
                          </span>
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              }>

                {/* Two-column grid — fades when reports panel is open */}
                <motion.div
                  className="grid grid-cols-1 md:grid-cols-2 gap-6"
                  animate={{ opacity: reportsOpen ? 0.08 : 1 }}
                  transition={{ duration: 2.4, ease: 'easeInOut' as const }}
                  style={{ pointerEvents: reportsOpen ? 'none' : 'auto' }}
                >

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
                  { Icon: FilePen, label: 'WO TIMESHEET TRACKER', onClick: () => navigate('/wo-tracker') },
                  { Icon: ShieldCheck, label: 'QA TRACKER', onClick: () => navigate('/qa-tracker') },
                  { Icon: ClipboardCheck, label: 'RECEIVING INSPECTION', onClick: () => navigate('/receiving') },

                  { Icon: AlertTriangle, label: 'NCR PROCESS TRACKER', onClick: () => navigate('/ncr') },
                  { Icon: Wrench, label: 'TOOLING CERTIFICATION TRACKER', onClick: () => navigate('/tooling-cert') },
                  { Icon: GraduationCap, label: 'EMPLOYEE TRAINING TRACKER', onClick: () => navigate('/employee-training') },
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
                </motion.div>

                {/* Footer */}
                <p
                className="text-[10px] tracking-[0.15em] uppercase font-mono text-center"
                style={{ color: "#c0c4cb" }}>
                
                  All actions are audit-logged &nbsp;·&nbsp; ShopTrack Live v2.4.1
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