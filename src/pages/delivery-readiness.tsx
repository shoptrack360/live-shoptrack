/**
 * /delivery-readiness — Delivery Readiness page
 *
 * Shows open QA items (tasks, WOs, NCRs) per aircraft S/N that must be
 * cleared before delivery. Live-polled every 60s.
 *
 * Auth: portal token (same as kpis-dash / gdash).
 * Sticky header: yes (intentional exception per module header standard).
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft, RefreshCw, Send, CheckCircle2, AlertTriangle,
  ChevronDown, ChevronRight, Truck, ClipboardCheck, Filter,
} from 'lucide-react';
import { delivery_readiness } from 'virtual:content';
import { Helmet } from '@dr.pogodin/react-helmet';

interface DrItem {
  aircraftSn:         string;
  scheduledDate:      string | null;
  actualDeliveryDate: string | null;
  missedDelivery:     boolean;
  missedDate:         string | null;
  openTasks:          string[];
  openWOs:            string[];
  openNCRs:           string[];
  totalOpen:          number;
}

// DR uses the main portal token (set by workspace login) for all API calls.
// A separate DR_SESSION_KEY is used only when the user navigates directly to /delivery-readiness
// without going through the workspace first — in that case a fresh token is issued and stored
// in the DR key only, so the main portal token is never overwritten.
const MAIN_TOKEN_KEY = 'lst_portal_token';
const DR_SESSION_KEY = 'lst_dr_token';

function getToken(): string {
  // Prefer the main portal token (workspace login); fall back to DR-specific token
  return sessionStorage.getItem(MAIN_TOKEN_KEY)
    ?? localStorage.getItem(MAIN_TOKEN_KEY)
    ?? sessionStorage.getItem(DR_SESSION_KEY)
    ?? '';
}

function portalFetch(url: string, init?: RequestInit): Promise<Response> {
  const token = getToken();
  return fetch(url, { ...init, headers: { ...(init?.headers ?? {}), 'X-Portal-Token': token } });
}



function LoginGate({ onAuth }: { onAuth: (username: string) => void }) {
  // Kiosk sessions: the gateway was opened with a kiosk-role credential.
  // Kiosk users have no stamp number — switch field label and auth payload to username.
  const isKiosk = sessionStorage.getItem('lst_portal_kiosk') === '1';

  const [stamp, setStamp]       = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError]       = useState('');
  const [busy, setBusy]         = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!stamp.trim() || !passcode.trim()) {
      setError(isKiosk ? 'Username and passcode required.' : 'Stamp number and passcode required.');
      return;
    }
    setBusy(true); setError('');
    try {
      // Kiosk: send username. Named user: send stampNumber (existing behaviour).
      const authBody = isKiosk
        ? { username: stamp.trim(), passcode: passcode.trim() }
        : { stampNumber: stamp.trim(), passcode: passcode.trim() };
      const res  = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authBody),
      });
      const data = await res.json() as { ok?: boolean; token?: string; username?: string; error?: string };
      if (!res.ok || !data.ok || !data.token) { setError(data.error ?? 'Invalid credentials'); return; }
      // Write to DR-specific key only — never overwrite the main portal token
      // (which may belong to a kiosk session that must remain intact for workspace auto-return)
      sessionStorage.setItem(DR_SESSION_KEY, data.token);
      onAuth(data.username ?? stamp.trim());
    } catch { setError('Network error'); }
    finally { setBusy(false); }
  }

  const rose = 'hsl(var(--portal-status-rose))';
  const amber = 'hsl(var(--portal-status-amber))';
  const corners = ['top-0 left-0 border-t border-l', 'top-0 right-0 border-t border-r', 'bottom-0 left-0 border-b border-l', 'bottom-0 right-0 border-b border-r'];

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
      <motion.div
        initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' as const }}
        className="relative w-full max-w-sm mx-4 rounded-xl p-8"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.3)' }}
      >
        {corners.map((cls) => (
          <span key={cls} className={`absolute ${cls} w-4 h-4 rounded-sm`} style={{ borderColor: rose, opacity: 0.6 }} />
        ))}
        <div className="flex flex-col items-center gap-1 mb-6">
          <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-1"
            style={{ background: 'hsl(var(--portal-status-rose) / 0.12)', border: '1px solid hsl(var(--portal-status-rose) / 0.3)' }}>
            <Truck size={18} style={{ color: rose }} />
          </div>
          <p className="text-[9px] font-mono tracking-[0.25em] uppercase" style={{ color: rose }}>
            ShopTrack <span style={{ color: amber }}>360</span>
          </p>
          <h1 className="text-base font-semibold text-center" style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}>
            {delivery_readiness.loginTitle}
          </h1>
          <p className="text-[10px] text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {delivery_readiness.loginSubtitle}
          </p>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold" style={{ color: 'hsl(var(--primary))' }}>
              {isKiosk ? 'Username' : 'Stamp Number'}
              {isKiosk && <span className="ml-1 text-[9px] tracking-widest" style={{ color: amber }}>KIOSK — ENTER YOUR USERNAME</span>}
            </label>
            <input autoFocus autoComplete="off" value={stamp} onChange={e => setStamp(e.target.value)}
              placeholder={isKiosk ? 'Your username' : 'e.g. 1042'}
              style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--border) / 0.4)', color: 'hsl(var(--foreground))', borderRadius: '4px', padding: '10px 12px', fontSize: '13px', width: '100%', outline: 'none', boxShadow: '0 0 0 0px hsl(var(--primary))', transition: 'box-shadow 150ms ease' }}
              onFocus={e => { e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.35)'; }}
              onBlur={e => { e.currentTarget.style.boxShadow = '0 0 0 0px hsl(var(--primary))'; }} />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold" style={{ color: 'hsl(var(--primary))' }}>Passcode</label>
            <input type="password" autoComplete="new-password" value={passcode} onChange={e => setPasscode(e.target.value)} placeholder="••••••" style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--border) / 0.4)', color: 'hsl(var(--foreground))', borderRadius: '4px', padding: '10px 12px', fontSize: '13px', width: '100%', outline: 'none', boxShadow: '0 0 0 0px hsl(var(--primary))', transition: 'box-shadow 150ms ease' }}
              onFocus={e => { e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.35)'; }}
              onBlur={e => { e.currentTarget.style.boxShadow = '0 0 0 0px hsl(var(--primary))'; }} />
          </div>
          {error && (
            <div className="rounded px-3 py-2 text-xs font-mono"
              style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.3)' }}>
              {error}
            </div>
          )}
          <button type="submit" disabled={busy}
            className="mt-1 py-2.5 rounded text-sm tracking-widest font-semibold"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: busy ? 0.6 : 1 }}>
            {busy ? 'Authenticating…' : delivery_readiness.enterButton}
          </button>
        </form>
      </motion.div>
    </div>
  );
}

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  const parts = d.split('-');
  if (parts.length === 3) return parts[1] + '/' + parts[2] + '/' + parts[0];
  return d;
}

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function urgencyColor(days: number | null, totalOpen: number): string {
  if (totalOpen === 0) return 'hsl(var(--portal-status-green))';
  if (days === null) return 'hsl(var(--muted-foreground))';
  if (days < 0 || days <= 2) return 'hsl(var(--destructive))';
  if (days <= 5) return 'hsl(var(--portal-status-amber))';
  return 'hsl(var(--portal-status-green))';
}

function AircraftCard({ item, onSendQa }: { item: DrItem; onSendQa: (sn: string) => void }) {
  const [expanded, setExpanded] = useState(item.totalOpen > 0);
  const days    = daysUntil(item.scheduledDate);
  const uc      = urgencyColor(days, item.totalOpen);
  const isClean = item.totalOpen === 0;

  return (
    <div className="rounded-lg overflow-hidden"
      style={{
        border: '1px solid ' + (isClean ? 'hsl(var(--portal-status-green) / 0.3)' : item.missedDelivery ? 'hsl(var(--destructive) / 0.4)' : 'hsl(var(--border) / 0.3)'),
        background: 'hsl(var(--card))',
      }}>
      <button type="button" onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left"
        style={{ background: isClean ? 'hsl(var(--portal-status-green) / 0.05)' : 'transparent' }}>
        <span className="text-sm font-bold font-mono" style={{ color: 'hsl(var(--foreground))', minWidth: '80px' }}>{item.aircraftSn}</span>
        <div className="flex items-center gap-1.5 flex-1 flex-wrap">
          {isClean ? (
            <span className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded"
              style={{ background: 'hsl(var(--portal-status-green) / 0.12)', color: 'hsl(var(--portal-status-green))', border: '1px solid hsl(var(--portal-status-green) / 0.3)' }}>
              <CheckCircle2 size={10} /> CLEAR
            </span>
          ) : (
            <>
              {item.openTasks.length > 0 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded"
                  style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
                  {item.openTasks.length} Task{item.openTasks.length !== 1 ? 's' : ''}
                </span>
              )}
              {item.openWOs.length > 0 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded"
                  style={{ background: 'hsl(var(--portal-status-purple) / 0.1)', color: 'hsl(var(--portal-status-purple))', border: '1px solid hsl(var(--portal-status-purple) / 0.25)' }}>
                  {item.openWOs.length} WO{item.openWOs.length !== 1 ? 's' : ''}
                </span>
              )}
              {item.openNCRs.length > 0 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded"
                  style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.25)' }}>
                  {item.openNCRs.length} NCR{item.openNCRs.length !== 1 ? 's' : ''}
                </span>
              )}
              {item.missedDelivery && (
                <span className="flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded"
                  style={{ background: 'hsl(var(--destructive) / 0.12)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.4)' }}>
                  <AlertTriangle size={9} /> MISSED
                </span>
              )}
            </>
          )}
        </div>
        <div className="flex flex-col items-end shrink-0">
          <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>DELIVERY</span>
          <span className="text-xs font-semibold font-mono" style={{ color: uc }}>{fmtDate(item.scheduledDate)}</span>
          {days !== null && !isClean && (
            <span className="text-[9px] font-mono" style={{ color: uc }}>
              {days < 0 ? Math.abs(days) + 'd overdue' : days === 0 ? 'Today' : days + 'd'}
            </span>
          )}
          {item.actualDeliveryDate && (
            <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>
              Delivered {fmtDate(item.actualDeliveryDate)}
            </span>
          )}
        </div>
        <span style={{ color: 'hsl(var(--muted-foreground))' }}>
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeInOut' as const }} className="overflow-hidden">
            <div className="px-4 pb-4 flex flex-col gap-3" style={{ borderTop: '1px solid hsl(var(--border) / 0.15)' }}>
              {isClean ? (
                <p className="text-xs pt-3" style={{ color: 'hsl(var(--portal-status-green))' }}>No open QA items — aircraft is clear for delivery.</p>
              ) : (
                <div className="pt-3 flex flex-col gap-2">
                  {item.openTasks.length > 0 && (
                    <div>
                      <p className="text-[9px] font-mono tracking-[0.15em] uppercase mb-1" style={{ color: 'hsl(var(--primary))' }}>Open Tasks</p>
                      <div className="flex flex-wrap gap-1">
                        {item.openTasks.map(t => (
                          <span key={t} className="text-[10px] font-mono px-2 py-0.5 rounded"
                            style={{ background: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.2)' }}>{t}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {item.openWOs.length > 0 && (
                    <div>
                      <p className="text-[9px] font-mono tracking-[0.15em] uppercase mb-1" style={{ color: 'hsl(var(--portal-status-purple))' }}>Open Work Orders</p>
                      <div className="flex flex-wrap gap-1">
                        {item.openWOs.map(w => (
                          <span key={w} className="text-[10px] font-mono px-2 py-0.5 rounded"
                            style={{ background: 'hsl(var(--portal-status-purple) / 0.08)', color: 'hsl(var(--portal-status-purple))', border: '1px solid hsl(var(--portal-status-purple) / 0.2)' }}>{w}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {item.openNCRs.length > 0 && (
                    <div>
                      <p className="text-[9px] font-mono tracking-[0.15em] uppercase mb-1" style={{ color: 'hsl(var(--destructive))' }}>Open NCRs</p>
                      <div className="flex flex-wrap gap-1">
                        {item.openNCRs.map(n => (
                          <span key={n} className="text-[10px] font-mono px-2 py-0.5 rounded"
                            style={{ background: 'hsl(var(--destructive) / 0.08)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.2)' }}>{n}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex justify-end pt-1">
                    <button type="button" onClick={() => onSendQa(item.aircraftSn)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold"
                      style={{ background: 'hsl(var(--portal-status-rose) / 0.1)', color: 'hsl(var(--portal-status-rose))', border: '1px solid hsl(var(--portal-status-rose) / 0.35)' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--portal-status-rose) / 0.18)'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'hsl(var(--portal-status-rose) / 0.1)'; }}>
                      <Send size={11} /> Send to QA
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function DeliveryReadinessPage() {
  const navigate = useNavigate();
  const [username, setUsername]     = useState<string | null>(null);
  const [items, setItems]           = useState<DrItem[]>([]);
  const [loading, setLoading]       = useState(false);
  const [lastRefresh, setLast]      = useState<Date | null>(null);
  const [snFilter, setSnFilter]     = useState('');
  const [period, setPeriod]         = useState<'all' | 'weekly' | 'monthly'>('all');
  const [sendStatus, setSendStatus] = useState<Record<string, 'idle' | 'sending' | 'sent' | 'error'>>({});
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // If a portal token already exists (from workspace login), skip the LoginGate
    if (getToken()) setUsername('—');
  }, []);

  const fetchData = useCallback(async () => {
    if (!getToken()) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (snFilter.trim()) params.set('sn', snFilter.trim());
      if (period !== 'all') params.set('period', period);
      const res = await portalFetch('/api/portal/delivery-readiness?' + params.toString());
      if (res.status === 401) { setUsername(null); return; }
      const data = await res.json() as DrItem[];
      setItems(Array.isArray(data) ? data : []);
      setLast(new Date());
    } catch { /* keep stale data */ }
    finally { setLoading(false); }
  }, [snFilter, period]);

  useEffect(() => {
    if (!username) return;
    void fetchData();
    pollRef.current = setInterval(() => { void fetchData(); }, 60000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [username, fetchData]);

  async function handleSendQa(sn: string) {
    setSendStatus(s => ({ ...s, [sn]: 'sending' }));
    try {
      const res = await portalFetch('/api/portal/delivery-readiness/send-qa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aircraftSn: sn }),
      });
      setSendStatus(s => ({ ...s, [sn]: res.ok ? 'sent' : 'error' }));
      setTimeout(() => setSendStatus(s => ({ ...s, [sn]: 'idle' })), 4000);
    } catch {
      setSendStatus(s => ({ ...s, [sn]: 'error' }));
      setTimeout(() => setSendStatus(s => ({ ...s, [sn]: 'idle' })), 4000);
    }
  }

  if (!username) {
    return <LoginGate onAuth={(u) => setUsername(u)} />;
  }

  const totalAircraft = items.length;
  const clearCount    = items.filter(i => i.totalOpen === 0).length;
  const openCount     = items.filter(i => i.totalOpen > 0).length;
  const missedCount   = items.filter(i => i.missedDelivery).length;
  const criticalCount = items.filter(i => { const d = daysUntil(i.scheduledDate); return i.totalOpen > 0 && d !== null && d <= 2; }).length;
  const rose = 'hsl(var(--portal-status-rose))';

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--background))' }}>
      <Helmet>
        <title>Delivery Readiness — ShopTrack 360</title>
        <meta name="description" content="Open QA items per aircraft S/N that must be cleared before delivery. Live-updated task, work order, and NCR tracking." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <header className="sticky top-0 z-30 px-4 py-3 flex items-center gap-3"
        style={{ background: 'hsl(var(--background) / 0.95)', borderBottom: '1px solid hsl(var(--border) / 0.2)', backdropFilter: 'blur(8px)' }}>
        <button type="button" onClick={() => navigate('/')}
          className="flex items-center gap-1.5 text-xs font-mono shrink-0"
          style={{ color: 'hsl(var(--muted-foreground))' }}
          onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
          onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}>
          <ArrowLeft size={13} /> Workspace
        </button>
        <div className="h-4 w-px" style={{ background: 'hsl(var(--border) / 0.3)' }} />
        <div className="flex flex-col flex-1 min-w-0">
          <p className="text-[8px] font-mono tracking-[0.25em] uppercase leading-none" style={{ color: rose }}>
            ShopTrack <span style={{ color: 'hsl(var(--portal-status-amber))' }}>360</span>
          </p>
          <h1 className="text-lg font-bold leading-tight truncate" style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}>
            {delivery_readiness.pageTitle}
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[9px] font-mono hidden sm:block" style={{ color: 'hsl(var(--primary))' }}>{username}</span>
          <button type="button" onClick={() => { void fetchData(); }}
            className="flex items-center gap-1 text-[9px] font-mono px-2 py-1 rounded"
            style={{ border: '1px solid hsl(var(--border) / 0.3)', color: 'hsl(var(--muted-foreground))' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}>
            <RefreshCw size={10} className={loading ? 'animate-spin' : ''} />
            {lastRefresh ? lastRefresh.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Refresh'}
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 flex flex-col gap-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { label: 'Total Aircraft', value: totalAircraft, color: 'hsl(var(--foreground))' },
            { label: 'Clear',          value: clearCount,    color: 'hsl(var(--portal-status-green))' },
            { label: 'Open Items',     value: openCount,     color: openCount > 0 ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' },
            { label: 'Critical (≤2d)', value: criticalCount, color: criticalCount > 0 ? 'hsl(var(--destructive))' : 'hsl(var(--muted-foreground))' },
          ].map(k => (
            <div key={k.label} className="rounded-lg px-4 py-3 flex flex-col gap-0.5"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.2)' }}>
              <span className="text-[9px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{k.label}</span>
              <span className="text-2xl font-bold font-mono" style={{ color: k.color }}>{k.value}</span>
            </div>
          ))}
        </div>

        {missedCount > 0 && (
          <div className="rounded-lg px-4 py-3 flex items-center gap-2"
            style={{ background: 'hsl(var(--destructive) / 0.08)', border: '1px solid hsl(var(--destructive) / 0.35)' }}>
            <AlertTriangle size={14} style={{ color: 'hsl(var(--destructive))' }} />
            <p className="text-xs font-semibold" style={{ color: 'hsl(var(--destructive))' }}>
              {missedCount} aircraft missed scheduled delivery with open items remaining.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <Filter size={10} /> FILTER
          </div>
          <input value={snFilter} onChange={e => setSnFilter(e.target.value)} placeholder="Aircraft S/N…"
            className="text-xs font-mono rounded px-2 py-1"
            style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border) / 0.3)', color: 'hsl(var(--foreground))', outline: 'none', width: '140px' }} />
          {(['all', 'weekly', 'monthly'] as const).map(p => (
            <button key={p} type="button" onClick={() => setPeriod(p)}
              className="text-[9px] font-mono px-2 py-1 rounded tracking-[0.1em] uppercase"
              style={{
                background: period === p ? 'hsl(var(--primary) / 0.12)' : 'transparent',
                color:      period === p ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                border:     period === p ? '1px solid hsl(var(--primary) / 0.3)' : '1px solid hsl(var(--border) / 0.2)',
              }}>
              {p === 'all' ? 'All Time' : p === 'weekly' ? '7 Days' : '30 Days'}
            </button>
          ))}
        </div>

        {loading && items.length === 0 ? (
          <div className="flex flex-col gap-2">
            {[1, 2, 3].map(i => (
              <div key={i} className="rounded-lg h-14 animate-pulse" style={{ background: 'hsl(var(--muted) / 0.4)' }} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-lg px-6 py-10 flex flex-col items-center gap-2"
            style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.2)' }}>
            <ClipboardCheck size={28} style={{ color: 'hsl(var(--portal-status-green))' }} />
            <p className="text-sm font-semibold" style={{ color: 'hsl(var(--foreground))' }}>No open items found</p>
            <p className="text-xs text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {snFilter ? 'No results for "' + snFilter + '"' : 'All aircraft are clear for delivery.'}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {items.map(item => (
              <AircraftCard key={item.aircraftSn} item={item} onSendQa={(sn) => { void handleSendQa(sn); }} />
            ))}
          </div>
        )}

        <AnimatePresence>
          {Object.entries(sendStatus).filter(([, s]) => s !== 'idle').map(([sn, status]) => (
            <motion.div key={sn}
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
              className="fixed bottom-6 right-6 rounded-lg px-4 py-3 text-xs font-semibold shadow-lg z-50"
              style={{
                background: status === 'sent' ? 'hsl(var(--portal-status-green))' : status === 'error' ? 'hsl(var(--destructive))' : 'hsl(var(--primary))',
                color: 'white',
              }}>
              {status === 'sending' ? 'Sending QA alert for ' + sn + '…' : status === 'sent' ? 'QA alert sent for ' + sn + ' ✓' : 'Failed to send for ' + sn}
            </motion.div>
          ))}
        </AnimatePresence>

        <div className="flex items-center justify-between pt-2" style={{ borderTop: '1px solid hsl(var(--border) / 0.15)' }}>
          <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{delivery_readiness.footerText}</span>
          {lastRefresh && (
            <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Last refresh: {lastRefresh.toLocaleTimeString()}</span>
          )}
        </div>
      </main>
    </div>
  );
}
