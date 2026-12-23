import { system_status } from 'virtual:content';
/**
 * /system-status — Owner-gated technical architecture overview.
 * Requires owner credentials to view.
 */
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';

// ── Types ─────────────────────────────────────────────────────────────────────
interface FlowStep {
  icon: string;
  label: string;
  sub: string;
}

// Two separate data flow chains — internal ops vs. client reporting
const FLOW_STEPS_OPS: FlowStep[] = [
  { icon: '👷', label: 'Shop Floor',        sub: 'Technicians, QA, Receiving' },
  { icon: '🖥️', label: 'Portal',            sub: 'ShopTrack 360 web app' },
  { icon: '🗄️', label: 'MySQL Database',    sub: 'Source of truth' },
  { icon: '📊', label: 'Native Dashboards', sub: 'G-Dash · Pulse Dash · KPIs' },
];

const FLOW_STEPS_CLIENT: FlowStep[] = [
  { icon: '🗄️', label: 'MySQL Database',   sub: 'Source of truth' },
  { icon: '☁️', label: 'BigQuery',         sub: 'GCP analytics warehouse' },
  { icon: '📈', label: 'Looker Studio',    sub: 'Client reporting' },
];

// ── Animation variants ────────────────────────────────────────────────────────
const fadeUp = {
  hidden:  { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' as const } },
};

const stagger = {
  hidden:  {},
  visible: { transition: { staggerChildren: 0.08 } },
};

// ── Components ────────────────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-xs font-bold tracking-widest mb-2"
      style={{ color: 'hsl(var(--primary))', textTransform: 'uppercase', letterSpacing: '0.12em' }}>
      {children}
    </div>
  );
}

interface SectionHeaderProps {
  label: string;
  title: string;
  body?: string;
  accentColor?: string;
}
function SectionHeader({ label, title, body, accentColor = 'hsl(var(--primary))' }: SectionHeaderProps) {
  return (
    <div className="flex gap-4 items-stretch mb-8">
      <div className="w-1 rounded-full shrink-0" style={{ background: accentColor }} />
      <div>
        <div className="text-xs font-bold tracking-widest mb-2"
          style={{ color: 'hsl(var(--primary))', textTransform: 'uppercase', letterSpacing: '0.12em' }}>
          {label}
        </div>
        <h2 className="text-2xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>{title}</h2>
        {body && <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>{body}</p>}
      </div>
    </div>
  );
}

// ── Owner Gate ───────────────────────────────────────────────────────────────
function SystemStatusGate({ onUnlock }: { onUnlock: () => void }) {
  const navigate  = useNavigate();
  const [username, setUsername] = useState('');
  const [pass, setPass]         = useState('');
  const [err, setErr]           = useState('');
  const [loading, setLoading]   = useState(false);
  const [shaking, setShaking]   = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/admin-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: pass.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.message ?? 'Invalid credentials');
        setPass('');
        setShaking(true);
        setTimeout(() => setShaking(false), 500);
      } else {
        onUnlock();
      }
    } catch {
      setErr('Network error — please try again');
      setShaking(true);
      setTimeout(() => setShaking(false), 500);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'hsl(var(--background))' }}>
      <style>{`@keyframes shake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}`}</style>
      <Helmet>
        <title>System Architecture — ShopTrack 360</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' as const }}
        className="w-full max-w-sm"
      >
        <div
          className="relative rounded-sm p-8"
          style={{
            background: 'hsl(var(--card))',
            border: '1px solid hsl(var(--primary) / 0.2)',
            animation: shaking ? 'shake 0.4s ease' : 'none',
          }}
        >
          <span className="absolute top-0 left-0 w-4 h-4 border-t border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
          <span className="absolute top-0 right-0 w-4 h-4 border-t border-r" style={{ borderColor: 'hsl(var(--primary))' }} />
          <span className="absolute bottom-0 left-0 w-4 h-4 border-b border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
          <span className="absolute bottom-0 right-0 w-4 h-4 border-b border-r" style={{ borderColor: 'hsl(var(--primary))' }} />

          <button
            type="button"
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="flex items-center gap-1.5 mb-5 text-[10px] font-mono tracking-[0.15em] uppercase transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
            Workspace
          </button>

          <div className="mb-6">
            <div className="text-[9px] font-mono tracking-[0.25em] uppercase mb-1" style={{ color: 'hsl(var(--primary))' }}>System Architecture</div>
            <div className="text-lg font-bold" style={{ color: 'hsl(var(--foreground))' }}>Owner Access Required</div>
            <div className="text-xs mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>This page is restricted to authorized owners.</div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div>
              <label className="block text-[10px] font-mono tracking-[0.15em] uppercase mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Username</label>
              <input
                type="text"
                autoComplete="username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-sm text-sm font-mono"
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))', outline: 'none' }}
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono tracking-[0.15em] uppercase mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Passcode</label>
              <input
                type="password"
                autoComplete="current-password"
                value={pass}
                onChange={e => setPass(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-sm text-sm font-mono"
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))', outline: 'none' }}
              />
            </div>
            {err && <div className="text-xs font-mono" style={{ color: 'hsl(var(--destructive))' }}>{err}</div>}
            <button
              type="submit"
              disabled={loading}
              className="mt-1 w-full py-2 rounded-sm text-sm font-mono font-semibold tracking-widest uppercase transition-opacity"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: loading ? 0.6 : 1 }}
            >
              {loading ? 'Verifying…' : 'Unlock'}
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function SystemStatusPage() {
  const navigate     = useNavigate();
  const [unlocked, setUnlocked] = useState(false);
  const siteUrl     = 'https://shoptrack360.com';

  if (!unlocked) return <SystemStatusGate onUnlock={() => setUnlocked(true)} />;
  const pageUrl     = `${siteUrl}/system-status`;
  const title       = 'System Architecture — ShopTrack 360';
  const description = 'Technical overview of the ShopTrack 360 platform: cloud infrastructure, GCP BigQuery integration, multi-tenant SaaS architecture, security posture, and operational modules.';

  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={pageUrl} />
        <meta property="og:title"       content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url"         content={pageUrl} />
        <meta property="og:type"        content="website" />
        <meta name="twitter:card"       content="summary_large_image" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <main style={{ background: 'hsl(var(--background))', minHeight: '100vh' }}>

        {/* ── Hero ── */}
        <div style={{ background: 'hsl(var(--primary) / 0.06)', borderBottom: '1px solid hsl(var(--primary) / 0.12)' }}>
          <div className="max-w-5xl mx-auto px-4 py-14 md:py-20">
            <motion.div initial="hidden" animate="visible" variants={stagger}>
              <motion.div variants={fadeUp}>
                <div className="flex items-center gap-2 mb-4">
                  <button
                    type="button"
                    onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
                    className="text-[11px] font-mono px-2 py-1 rounded transition-colors"
                    style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--border))'; e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'hsl(var(--muted))'; e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}>
                    ← Workspace
                  </button>
                  <span className="text-[11px]" style={{ color: 'hsl(var(--muted-foreground))' }}>/ System Architecture</span>
                </div>
              </motion.div>
              <motion.div variants={fadeUp}>
                <div className="text-[11px] font-bold tracking-widest uppercase mb-3"
                  style={{ color: 'hsl(var(--primary))' }}>
                  <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> · Technical Overview
                </div>
                <h1 className="text-3xl md:text-4xl font-bold mb-4 leading-tight"
                  style={{ color: 'hsl(var(--foreground))' }}>
                  Built for the shop floor.<br />
                  <span style={{ color: 'hsl(var(--primary))' }}>Engineered for the cloud.</span>
                </h1>
                <p className="text-base max-w-2xl" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> is a custom-built, cloud-native operations portal designed specifically
                  for aviation MRO and manufacturing environments. This document outlines the technical
                  architecture, integrations, and security design of the platform.
                </p>
              </motion.div>

              {/* Stat strip */}
              <motion.div variants={fadeUp}
                className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-8">
                {[
                  { value: '46',    label: 'Database Tables',      sub: 'MySQL source of truth' },
                  { value: '257',   label: 'API Endpoints',        sub: 'Fully typed & validated' },
                  { value: '29',    label: 'Reports & Exports',    sub: 'On-demand & scheduled' },
                  { value: '20',    label: 'Tables Synced to BigQuery', sub: 'Compliance archive' },
                  { value: '60s',   label: 'BigQuery Sync Cadence', sub: 'Delta-only pipeline' },
                ].map(s => (
                  <div key={s.label} className="rounded-xl px-4 py-4 flex flex-col gap-0.5"
                    style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.18)' }}>
                    <div className="text-2xl font-bold leading-none" style={{ color: 'hsl(var(--primary))' }}>{s.value}</div>
                    <div className="text-[11px] font-semibold mt-1" style={{ color: 'hsl(var(--foreground))' }}>{s.label}</div>
                    <div className="text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.sub}</div>
                  </div>
                ))}
              </motion.div>
            </motion.div>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 py-12 flex flex-col gap-16">

          {/* ── Data Flow ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp}>
              <SectionHeader
                label="Data Flow"
                title="Two pipelines, one platform"
                body="Internal shop floor operations flow directly from MySQL to native dashboards — no sync lag, no external dependency. Company-wide client reporting flows through BigQuery to Looker Studio on a separate 60-second sync cadence."
                accentColor="hsl(var(--accent))"
              />
            </motion.div>

            {/* Lane 1 — Internal ops */}
            <motion.div variants={fadeUp} className="mb-6">
              <div className="text-[10px] font-bold tracking-widest uppercase mb-3 font-mono"
                style={{ color: 'hsl(var(--primary))' }}>
                Internal Operations — Real-Time
              </div>
              <div className="flex flex-wrap items-center gap-0">
                {FLOW_STEPS_OPS.map((step, i) => (
                  <div key={step.label} className="flex items-center">
                    <div className="flex flex-col items-center text-center px-3 py-4 rounded-xl"
                      style={{ minWidth: 100, background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                      <span className="text-2xl mb-1">{step.icon}</span>
                      <div className="text-xs font-bold" style={{ color: 'hsl(var(--foreground))' }}>{step.label}</div>
                      <div className="text-[10px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{step.sub}</div>
                    </div>
                    {i < FLOW_STEPS_OPS.length - 1 && (
                      <div className="px-1 text-lg font-bold" style={{ color: 'hsl(var(--primary) / 0.4)' }}>→</div>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-3 px-4 py-2.5 rounded-lg text-xs"
                style={{ background: 'hsl(var(--primary) / 0.06)', border: '1px solid hsl(var(--primary) / 0.15)', color: 'hsl(var(--muted-foreground))' }}>
                <strong style={{ color: 'hsl(var(--primary))' }}>G-Dash & Pulse Dash</strong> query MySQL directly — no BigQuery hop.
                G-Dash polls every 50–70 seconds with per-monitor random jitter, designed for 10+ simultaneous overhead screens.
                Pulse Dash is fully mobile and portrait-responsive.
              </div>
            </motion.div>

            {/* Lane 2 — Client reporting */}
            <motion.div variants={fadeUp}>
              <div className="text-[10px] font-bold tracking-widest uppercase mb-3 font-mono"
                style={{ color: 'hsl(var(--accent))' }}>
                Client Reporting — Looker Studio
              </div>
              <div className="flex flex-wrap items-center gap-0">
                {FLOW_STEPS_CLIENT.map((step, i) => (
                  <div key={step.label} className="flex items-center">
                    <div className="flex flex-col items-center text-center px-3 py-4 rounded-xl"
                      style={{ minWidth: 100, background: 'hsl(var(--card))', border: '1px solid hsl(var(--accent) / 0.2)' }}>
                      <span className="text-2xl mb-1">{step.icon}</span>
                      <div className="text-xs font-bold" style={{ color: 'hsl(var(--foreground))' }}>{step.label}</div>
                      <div className="text-[10px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{step.sub}</div>
                    </div>
                    {i < FLOW_STEPS_CLIENT.length - 1 && (
                      <div className="px-1 text-lg font-bold" style={{ color: 'hsl(var(--accent) / 0.4)' }}>→</div>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-3 px-4 py-2.5 rounded-lg text-xs"
                style={{ background: 'hsl(var(--accent) / 0.06)', border: '1px solid hsl(var(--accent) / 0.15)', color: 'hsl(var(--muted-foreground))' }}>
                <strong style={{ color: 'hsl(var(--accent))' }}>Sync cadence:</strong> MySQL → BigQuery delta sync runs every 60 seconds automatically.
                Only new or updated records are transferred — no full table reloads. Looker Studio dashboards
                reflect data that is at most 60–90 seconds old at any given time.
              </div>
            </motion.div>
          </motion.section>

          {/* ── Stack Cards ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp}>
              <SectionHeader
                label="Technology Stack"
                title="Purpose-built, not off-the-shelf"
                body="Every layer of the stack was chosen for reliability, performance, and long-term maintainability. No bloated SaaS middleware — just clean, direct integrations."
                accentColor="hsl(var(--secondary))"
              />
            </motion.div>
            <motion.div variants={stagger}
              className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {system_status.STACK_CARDS.map(card => (
                <motion.div key={card.title} variants={fadeUp}
                  className="rounded-xl p-5 flex flex-col gap-3"
                  style={{
                    background: 'hsl(var(--card))',
                    border: `1px solid hsl(var(${card.accentVar}) / 0.2)`,
                  }}>
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{card.icon}</span>
                    <div>
                      <div className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>{card.title}</div>
                      <div className="text-[11px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{card.subtitle}</div>
                    </div>
                  </div>
                  <div className="h-px" style={{ background: `hsl(var(${card.accentVar}) / 0.15)` }} />
                  <ul className="flex flex-col gap-1.5">
                    {card.points.map((p, i) => (
                      <li key={i} className="flex items-start gap-2 text-[12px]" style={{ color: 'hsl(var(--foreground) / 0.85)' }}>
                        <span className="mt-0.5 shrink-0" style={{ color: `hsl(var(${card.accentVar}))` }}>▸</span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── Modules ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp} className="flex gap-4 items-stretch mb-8">
              <div className="w-1 rounded-full shrink-0" style={{ background: 'hsl(var(--portal-status-purple, 270 70% 60%))' }} />
              <div>
                <SectionLabel>Operational Modules</SectionLabel>
                <h2 className="text-2xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                  19 integrated modules, one portal
                </h2>
                <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Each module is role-gated, fully audited, and feeds data into the BigQuery analytics pipeline.
                </p>
              </div>
            </motion.div>
            <motion.div variants={stagger}
              className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {system_status.MODULES.map(m => (
                <motion.div key={m.name} variants={fadeUp}
                  className="flex items-start gap-3 px-4 py-3 rounded-lg"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
                  <span className="text-xl shrink-0 mt-0.5">{m.icon}</span>
                  <div>
                    <div className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>{m.name}</div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{m.desc}</div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── SaaS Architecture ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp}>
              <SectionHeader
                label="SaaS Architecture"
                title="Multi-tenant by design"
                body="The platform is architected as a true multi-tenant SaaS product. Each client organization is a fully isolated tenant — their data, users, and configuration are completely separate from every other account on the platform."
                accentColor="hsl(var(--accent))"
              />
            </motion.div>
            <motion.div variants={stagger} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  icon: '🔒',
                  title: 'Data Isolation',
                  body: 'Every database record is scoped to a tenant ID. A query from one tenant can never return data belonging to another — enforced at the query layer, not just the UI.',
                },
                {
                  icon: '🏭',
                  title: 'Multi-Location Support',
                  body: 'A single client organization can run ShopTrack 360 across multiple manufacturing or MRO locations — each as its own fully isolated tenant. Users, timesheets, WOs, NCRs, and reports are completely separate per site. Owner-level accounts retain cross-tenant visibility for corporate oversight.',
                },
                {
                  icon: '🌐',
                  title: 'Custom Domains',
                  body: 'Each tenant can operate on their own subdomain (client.shoptrack360.com) or a fully custom domain (portal.client.com). DNS routing is handled automatically — no configuration required from the client.',
                },
                {
                  icon: '📦',
                  title: 'Plan Tiers',
                  body: 'Starter, Professional, and Enterprise plans gate access to features at the API level — not just the UI. Upgrading a tenant\'s plan instantly unlocks the corresponding capabilities.',
                },
              ].map(item => (
                <motion.div key={item.title} variants={fadeUp}
                  className="rounded-xl p-5"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--secondary) / 0.2)' }}>
                  <div className="text-2xl mb-2">{item.icon}</div>
                  <div className="text-sm font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>{item.title}</div>
                  <div className="text-[12px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{item.body}</div>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── Scalability & Performance ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp}>
              <SectionHeader
                label="Scalability & Performance"
                title="Built to grow with your operation"
                body="The database layer is engineered to maintain consistent query performance as data volume grows across multiple tenants and locations. Compound indexes on the highest-volume tables ensure reports and dashboards stay fast whether you have one site or ten."
                accentColor="hsl(var(--secondary))"
              />
            </motion.div>
            <motion.div variants={stagger} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  icon: '⚡',
                  title: 'Compound Query Indexes',
                  body: 'The four highest-volume tables — task timesheets, audit log, and receiving log — carry compound (tenantId + date/stamp) indexes. Report queries that filter by location and date range hit an index instead of scanning the full table, keeping response times consistent as row counts grow.',
                },
                {
                  icon: '🏗️',
                  title: 'Idempotent Schema Migrations',
                  body: 'All database changes — including index additions — run automatically at server startup and check for existence before executing. Adding a new location or upgrading the schema never requires manual intervention or a maintenance window.',
                },
                {
                  icon: '🔌',
                  title: 'Configurable Connection Pool',
                  body: 'The MySQL connection pool size is controlled by a single secret (DB_POOL_SIZE) with no code deploy required. For a single-location deployment the default of 25 connections is sufficient. Multi-location deployments can scale to 50–75 connections to handle concurrent users across all sites simultaneously.',
                },
                {
                  icon: '📡',
                  title: 'G-Dash Jitter Design',
                  body: 'The overhead dashboard poll interval is randomized ±10 seconds around a 50–70 second base. When multiple locations run G-Dash simultaneously, their queries are naturally staggered — preventing synchronized database spikes and keeping overhead screen latency smooth across all sites.',
                },
                {
                  icon: '🗂️',
                  title: 'Delta-Only BigQuery Sync',
                  body: 'The MySQL → BigQuery pipeline transfers only new or changed records on each 60-second cycle — never a full table reload. As data volume grows across tenants, sync overhead stays proportional to activity, not total row count.',
                },
                {
                  icon: '📦',
                  title: 'Tenant-Scoped Everything',
                  body: 'Every query in the system is scoped to a tenantId at the ORM layer before it reaches the database. Adding a new location adds rows to existing tables — no new tables, no schema changes, no redeployment. The platform scales horizontally to new tenants with zero infrastructure changes.',
                },
              ].map(item => (
                <motion.div key={item.title} variants={fadeUp}
                  className="flex gap-3 px-4 py-4 rounded-lg"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
                  <span className="text-xl shrink-0 mt-0.5">{item.icon}</span>
                  <div>
                    <div className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>{item.title}</div>
                    <div className="text-[12px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{item.body}</div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── Audit & Compliance ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>

            {/* Section header with accent bar */}
            <motion.div variants={fadeUp} className="flex gap-4 items-stretch mb-8">
              <div className="w-1 rounded-full shrink-0" style={{ background: 'hsl(var(--primary))' }} />
              <div>
                <SectionLabel>Audit &amp; Compliance</SectionLabel>
                <h2 className="text-2xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                  Every action is recorded. Every record is preserved.
                </h2>
                <p className="text-sm max-w-3xl" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  The platform maintains an immutable audit log of every write operation — who did what,
                  when, from which IP address, and what changed. All production records are retained
                  per regulatory requirements and delivered automatically to designated compliance recipients.
                </p>
              </div>
            </motion.div>

            {/* Regulatory framework badge strip */}
            <motion.div variants={fadeUp}
              className="rounded-xl px-6 py-5 mb-8 flex flex-wrap gap-3 items-center"
              style={{ background: 'hsl(var(--primary) / 0.05)', border: '1px solid hsl(var(--primary) / 0.18)' }}>
              <div className="text-[11px] font-bold tracking-widest uppercase mr-2"
                style={{ color: 'hsl(var(--primary))', letterSpacing: '0.1em' }}>
                Regulatory Alignment
              </div>
              {[
                { label: 'FAA Part 145',   sub: 'Repair Station Records' },
                { label: 'FAA Part 21',    sub: 'Production Approval' },
                { label: 'AS9100 Rev D',   sub: 'Clause 7.5 — Documented Information' },
                { label: 'ITAR',           sub: 'Access Control & Data Protection' },
                { label: 'Client QA Manual', sub: 'Traceability & NCR Workflow' },
              ].map(b => (
                <div key={b.label}
                  className="flex flex-col px-3 py-2 rounded-lg"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                  <span className="text-[11px] font-bold" style={{ color: 'hsl(var(--primary))' }}>{b.label}</span>
                  <span className="text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{b.sub}</span>
                </div>
              ))}
            </motion.div>

            {/* Nightly Records Retention — featured callout */}
            <motion.div variants={fadeUp}
              className="rounded-xl p-6 mb-6"
              style={{ background: 'hsl(var(--card))', border: '2px solid hsl(var(--primary) / 0.25)' }}>
              <div className="flex items-start gap-4">
                <div className="shrink-0 w-12 h-12 rounded-xl flex items-center justify-center text-2xl"
                  style={{ background: 'hsl(var(--primary) / 0.1)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                  🗄️
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <div className="text-base font-bold" style={{ color: 'hsl(var(--foreground))' }}>
                      Nightly Compliance Export &amp; Records Retention
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded font-mono"
                      style={{ background: 'hsl(var(--portal-status-green) / 0.12)', color: 'hsl(var(--portal-status-green))', border: '1px solid hsl(var(--portal-status-green) / 0.3)' }}>
                      AUTOMATED · NIGHTLY
                    </span>
                  </div>
                  <p className="text-[12px] mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    Every night at midnight UTC, the platform automatically exports the complete dataset for every active tenant —
                    all 13 operational tables — to individual CSV files and a single multi-sheet Excel workbook.
                    The workbook is emailed to the designated compliance inbox and the client QA lead.
                    A 90-day rolling archive is maintained on-platform in encrypted persistent storage.
                    This process requires no manual intervention and runs continuously in the background.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {[
                      {
                        label: 'Tables Exported Nightly',
                        value: '13',
                        detail: 'Task Timesheets · Work Orders · QA Inspections · QA Task Approvals · NCR Log · NCR Workflow · Rec NCR Forms · Receiving Inspection · Tooling Certifications · Employee Training · Task Planning · Stockroom Movement · Inventory Tracker',
                      },
                      {
                        label: 'Delivery',
                        value: '2 Recipients',
                        detail: 'Compliance inbox (primary archive) + Client QA lead (secondary). Multi-sheet .xlsx workbook attached. Delivered by 12:05 AM UTC every night.',
                      },
                      {
                        label: 'On-Platform Retention',
                        value: '90 Days',
                        detail: 'Daily snapshots stored at /private/exports/{tenantId}/YYYY-MM-DD/. Folders older than 90 days are pruned automatically. BigQuery provides unlimited long-term analytical retention.',
                      },
                    ].map(stat => (
                      <div key={stat.label} className="rounded-lg px-4 py-3"
                        style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))' }}>
                        <div className="text-[10px] font-bold tracking-widest uppercase mb-1"
                          style={{ color: 'hsl(var(--primary))', letterSpacing: '0.08em' }}>
                          {stat.label}
                        </div>
                        <div className="text-lg font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>{stat.value}</div>
                        <div className="text-[11px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{stat.detail}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 pt-4 flex flex-wrap gap-2" style={{ borderTop: '1px solid hsl(var(--border))' }}>
                    <div className="text-[10px] font-bold tracking-widest uppercase mr-1"
                      style={{ color: 'hsl(var(--muted-foreground))', letterSpacing: '0.08em' }}>
                      Designed for:
                    </div>
                    {[
                      'FAA Part 145 — Repair Station Records Retention',
                      'FAA Part 21 — Production Approval Records',
                      'AS9100 Rev D Clause 7.5 — Documented Information Protection',
                    ].map(tag => (
                      <span key={tag} className="text-[10px] px-2 py-0.5 rounded font-mono"
                        style={{ background: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Standard compliance cards */}
            <motion.div variants={stagger} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { icon: '📝', title: 'Immutable Audit Log', body: 'All create, update, and delete operations are logged with user identity, timestamp, IP address, and before/after values. Logs cannot be edited or deleted by any role — including system and owner.' },
                { icon: '📧', title: 'Compliance Email Notifications', body: 'NCR closures, Rec-NCR completions, and WO Planning sign-offs automatically trigger compliance email notifications to designated recipients — in addition to the nightly full-dataset export.' },
                { icon: '🔑', title: 'Role-Based Access Control', body: 'Eight distinct roles — Tech, QA, Receiving, Stockroom, Helpdesk, Admin, System, and Owner — with strict module gating. Users can only access the modules their role and the Module Access Matrix permit.' },
                { icon: '⏱️', title: 'Session Management', body: 'Portal sessions expire after 8 hours. A 10-minute inactivity timeout locks the session automatically with a visible 60-second countdown warning. Module-level secondary authentication adds an additional layer for sensitive operations.' },
                { icon: '✈️', title: 'FAA Traceability Chain', body: 'Every time entry, inspection, NCR, and WO action is tied to a technician stamp number, aircraft serial number, and work order — providing the complete traceability chain required for FAA Part 145 and Part 21 regulated operations.' },
                { icon: '📋', title: 'AS9100 Rev D Quality System', body: 'The NCR 6-step workflow, WO sign-off chain, employee training records, and tooling certification tracking are designed to support AS9100 Rev D quality management system requirements and client QA manual procedures.' },
                { icon: '🛡️', title: 'ITAR Access Controls', body: 'Role and module gating prevents unauthorized access to controlled technical data. Visitor accounts are enforced read-only at the API layer — not just the UI — ensuring no controlled data can be written or exported by unauthorized users.' },
                { icon: '👁️', title: 'Visitor Read-Only Enforcement', body: 'The visitor role is blocked from all write operations at the server level. Clock-in, WO start, and all state-changing endpoints validate the portal token and return 403 for this role regardless of UI state.' },
              ].map(item => (
                <motion.div key={item.title} variants={fadeUp}
                  className="flex gap-3 px-4 py-4 rounded-lg"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
                  <div className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-base mt-0.5"
                    style={{ background: 'hsl(var(--primary) / 0.08)', border: '1px solid hsl(var(--primary) / 0.15)' }}>
                    {item.icon}
                  </div>
                  <div>
                    <div className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>{item.title}</div>
                    <div className="text-[12px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{item.body}</div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── Deployment ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp} className="flex gap-4 items-stretch mb-8">
              <div className="w-1 rounded-full shrink-0" style={{ background: 'hsl(var(--primary))' }} />
              <div>
                <SectionLabel>Deployment &amp; Reliability</SectionLabel>
                <h2 className="text-2xl font-bold" style={{ color: 'hsl(var(--foreground))' }}>
                  Always on, always current
                </h2>
              </div>
            </motion.div>
            <motion.div variants={stagger} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { icon: '🚀', title: 'Zero-Downtime Deployments', body: 'Schema migrations run automatically on startup and are fully idempotent — safe to run repeatedly with no data loss or service interruption.' },
                { icon: '🔄', title: 'Automatic Data Sync', body: 'The BigQuery sync scheduler runs continuously in the background. No manual exports, no scheduled jobs to manage — data flows automatically.' },
                { icon: '🛡️', title: 'Fail-Safe Design', body: 'The tenant resolution middleware fails open to the primary tenant if the database is temporarily unavailable — the portal stays accessible even during brief DB hiccups.' },
                { icon: '📱', title: 'Mobile Responsive', body: 'The portal is fully responsive and accessible from any device — desktop workstations, tablets on the shop floor, or mobile phones for QR-based login.' },
              ].map(item => (
                <motion.div key={item.title} variants={fadeUp}
                  className="flex gap-3 px-4 py-4 rounded-lg"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
                  <span className="text-xl shrink-0 mt-0.5">{item.icon}</span>
                  <div>
                    <div className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>{item.title}</div>
                    <div className="text-[12px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{item.body}</div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── Client Onboarding Roadmap ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp} className="flex gap-4 items-stretch mb-8">
              <div className="w-1 rounded-full shrink-0" style={{ background: 'hsl(var(--accent))' }} />
              <div>
                <SectionLabel>Client Onboarding Roadmap</SectionLabel>
                <h2 className="text-2xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                  From signed agreement to fully operational
                </h2>
                <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  A new client can be provisioned, trained, and live on the platform in a single session.
                  The following seven steps cover everything from tenant creation through go-live handoff.
                </p>
              </div>
            </motion.div>
            <motion.div variants={stagger} className="flex flex-col gap-4">
              {system_status.ONBOARDING_STEPS.map(step => (
                <motion.div key={step.id} variants={fadeUp}
                  className="rounded-xl p-5 flex flex-col gap-3"
                  style={{ background: 'hsl(var(--card))', border: `1px solid hsl(var(${step.accentVar}) / 0.2)` }}>
                  <div className="flex items-start gap-4">
                    <div className="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center font-bold text-sm font-mono"
                      style={{ background: `hsl(var(${step.accentVar}) / 0.12)`, color: `hsl(var(${step.accentVar}))`, border: `1px solid hsl(var(${step.accentVar}) / 0.25)` }}>
                      {step.number}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[10px] font-bold tracking-widest uppercase font-mono mb-0.5"
                        style={{ color: `hsl(var(${step.accentVar}))` }}>
                        {step.phase}
                      </div>
                      <div className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>
                        {step.title}
                      </div>
                    </div>
                  </div>
                  <div className="h-px ml-14" style={{ background: `hsl(var(${step.accentVar}) / 0.12)` }} />
                  <ul className="flex flex-col gap-1.5 ml-14">
                    {step.tasks.map((task, i) => (
                      <li key={i} className="flex items-start gap-2 text-[12px]"
                        style={{ color: 'hsl(var(--foreground) / 0.85)' }}>
                        <span className="shrink-0 mt-0.5" style={{ color: `hsl(var(${step.accentVar}))` }}>▸</span>
                        <span>{task}</span>
                      </li>
                    ))}
                  </ul>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── Product Line Architecture ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp} className="flex gap-4 items-stretch mb-8">
              <div className="w-1 rounded-full shrink-0" style={{ background: 'hsl(var(--secondary))' }} />
              <div>
                <SectionLabel>Product Line Architecture</SectionLabel>
                <h2 className="text-2xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                  Multi-program operations from a single tenant
                </h2>
                <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Product lines segment a tenant's operation by aircraft program (e.g. TF-200, TF-500).
                  Each aircraft, task, work order, and user can be assigned to a product line — enabling
                  program-level filtering across modules, dashboards, and reports without requiring
                  separate tenant accounts.
                </p>
              </div>
            </motion.div>
            <motion.div variants={stagger} className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
              {[
                { icon: '🏭', title: 'tenant_product_lines', body: 'Canonical product line config per tenant. Drives all dropdowns across the platform — Users tab chip picker, import templates, and module filters. Managed by owners via the System Status tab in the Admin Panel.' },
                { icon: '✈️', title: 'product_line on aircraft, task_planning, work_orders, task_timesheets', body: 'VARCHAR(50) NULL column on four tables. Null = unassigned (visible to all users). Non-null = scoped to that program. Non-breaking migration — existing records default to null.' },
                { icon: '👤', title: 'product_lines on users', body: 'VARCHAR(200) NULL column on the users table. Stores a comma-separated list of assigned product lines. Null = all lines (cross-program roles: QA, admin, owner). Managed via the Users tab chip picker.' },
                { icon: '📥', title: 'Import template enrichment', body: 'Aircraft (Mode 1), Task Planning (Mode 5), and WO & Rev (Mode 6) import templates include an optional productLine column. Workforce Baseline (Mode 10) and Safety Baseline (Mode 11) are new import modes for KPI data load.' },
              ].map(item => (
                <motion.div key={item.title} variants={fadeUp}
                  className="flex gap-3 px-4 py-4 rounded-lg"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
                  <span className="text-xl shrink-0 mt-0.5">{item.icon}</span>
                  <div>
                    <div className="text-sm font-bold mb-1 font-mono" style={{ color: 'hsl(var(--primary))' }}>{item.title}</div>
                    <div className="text-[12px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{item.body}</div>
                  </div>
                </motion.div>
              ))}
            </motion.div>

            {/* 7-phase rollout */}
            <motion.div variants={fadeUp}>
              <div className="text-[10px] font-bold tracking-widest uppercase mb-3 font-mono"
                style={{ color: 'hsl(var(--primary))' }}>
                7-Phase Rollout
              </div>
              <div className="flex flex-col gap-2">
                {[
                  { phase: 1, label: 'Schema migration',           status: 'live',    note: 'product_line on 4 tables · product_lines on users · tenant_product_lines table' },
                  { phase: 2, label: 'Admin infrastructure',       status: 'live',    note: 'Product Lines config panel · Users tab chip picker · 3 API endpoints' },
                  { phase: 3, label: 'Import template enrichment', status: 'live',    note: 'Optional productLine column on task-planning, wo-rev, aircraft · 2 new import modes' },
                  { phase: 4, label: 'Admin KPI Data tab',         status: 'live',    note: 'Workforce + Safety event logs · Performance metrics · 9th admin tab' },
                  { phase: 5, label: 'KPI dashboard live wiring',  status: 'live',    note: 'All 3 tabs live · Performance + Workforce + Safety · 60s poll' },
                  { phase: 6, label: 'Module filtering',           status: 'live',    note: 'Clock-in dropdowns · Planning + Reports filters · ?line= param on monitors' },
                  { phase: 7, label: 'GCP Datastream stream update', status: 'live',    note: 'workforce_events + safety_events added to stream · Manually configured in GCP console · Nov 26 2026' },
                ].map(p => (
                  <div key={p.phase} className="flex items-start gap-3 px-3 py-2.5 rounded-lg"
                    style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
                    <div className="text-[10px] font-bold font-mono px-2 py-0.5 rounded shrink-0 mt-0.5"
                      style={{
                        background: p.status === 'live' ? 'hsl(var(--portal-status-green) / 0.12)' : 'hsl(var(--portal-status-amber, 38 92% 50%) / 0.12)',
                        color: p.status === 'live' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-amber, 38 92% 50%))',
                        border: `1px solid ${p.status === 'live' ? 'hsl(var(--portal-status-green) / 0.3)' : 'hsl(var(--portal-status-amber, 38 92% 50%) / 0.3)'}`,
                      }}>
                      {p.status === 'live' ? 'LIVE' : 'PENDING'}
                    </div>
                    <div>
                      <div className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
                        Phase {p.phase} — {p.label}
                      </div>
                      <div className="text-[11px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{p.note}</div>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.section>

          {/* ── Footer CTA ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeUp}>
            <div className="rounded-2xl p-8 text-center"
              style={{ background: 'hsl(var(--primary) / 0.07)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
              <div className="text-2xl mb-3">🛠️</div>
              <h2 className="text-lg font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Built by ShopTrack Soft
              </h2>
              <p className="text-sm max-w-xl mx-auto mb-5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> is a custom-developed platform by ShopTrack Soft, designed from the ground up
                for aviation MRO and precision manufacturing operations. Every feature was built to solve
                real problems on the shop floor — not adapted from a generic template.
              </p>
              <button
                type="button"
                onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
                className="inline-block px-6 py-2.5 rounded-lg text-sm font-bold transition-opacity"
                style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
                onMouseEnter={e => { e.currentTarget.style.opacity = '0.88'; }}
                onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}>
                Access the Portal
              </button>
            </div>
          </motion.section>

        </div>

        {/* Page footer */}
        <div className="border-t py-1 text-center text-[10px] shrink-0 whitespace-nowrap overflow-hidden text-ellipsis"
          style={{ borderColor: 'hsl(var(--border))', color: 'hsl(var(--muted-foreground))' }}>
          All actions are audit-logged &nbsp;·&nbsp; <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> v3.4.0 &nbsp;·&nbsp; Dec 15, 2026 &nbsp;·&nbsp; Engineered by ShopTrack Soft &nbsp;·&nbsp; Confidential &nbsp;·&nbsp;{' '}
          <a
            href="https://cloud.google.com/security"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'hsl(var(--muted-foreground))', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '3px', opacity: 1 }}
            onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.opacity = '0.75'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.opacity = '1'; }}
          >
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ display: 'inline', verticalAlign: 'middle' }}>
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="#4285F4"/>
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="url(#gcp-grad-ss)" opacity="0.6"/>
              <path d="M12 6.5l1.5 3h3l-2.5 2 1 3L12 13l-3 1.5 1-3L7.5 9.5h3z" fill="white" opacity="0.9"/>
              <defs>
                <linearGradient id="gcp-grad-ss" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#4285F4"/>
                  <stop offset="33%" stopColor="#34A853"/>
                  <stop offset="66%" stopColor="#FBBC04"/>
                  <stop offset="100%" stopColor="#EA4335"/>
                </linearGradient>
              </defs>
            </svg>
            <span style={{ fontSize: '10px', fontFamily: 'monospace', letterSpacing: '0.12em', textTransform: 'uppercase' }}>Secured by Google Cloud</span>
          </a>
        </div>
      </main>
    </>
  );
}
