import { system_status } from 'virtual:content';
/**
 * /system-status — Client-facing technical architecture overview
 * Public route — no auth required.
 * Shareable with prospective clients and stakeholders.
 */
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';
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

// ── Page ──────────────────────────────────────────────────────────────────────
export default function SystemStatusPage() {
  const navigate     = useNavigate();
  const siteUrl     = 'https://shoptrack360.com';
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
                    onClick={() => navigate('/')}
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
                className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-8">
                {[
                  { value: '36',    label: 'Database Tables' },
                  { value: '50–70s', label: 'G-Dash Poll Interval' },
                  { value: '25+',   label: 'Reports & Exports' },
                  { value: '190+',  label: 'API Endpoints' },
                ].map(s => (
                  <div key={s.label} className="rounded-lg px-4 py-3 text-center"
                    style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
                    <div className="text-xl font-bold" style={{ color: 'hsl(var(--primary))' }}>{s.value}</div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.label}</div>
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
              <SectionLabel>Data Flow</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Two pipelines, one platform
              </h2>
              <p className="text-sm mb-8" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Internal shop floor operations flow directly from MySQL to native dashboards — no sync lag,
                no external dependency. Company-wide client reporting flows through BigQuery to Looker Studio
                on a separate 60-second sync cadence.
              </p>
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
              <SectionLabel>Technology Stack</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Purpose-built, not off-the-shelf
              </h2>
              <p className="text-sm mb-8" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Every layer of the stack was chosen for reliability, performance, and long-term maintainability.
                No bloated SaaS middleware — just clean, direct integrations.
              </p>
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
            <motion.div variants={fadeUp}>
              <SectionLabel>Operational Modules</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                11 integrated modules, one portal
              </h2>
              <p className="text-sm mb-8" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Each module is role-gated, fully audited, and feeds data into the BigQuery analytics pipeline.
              </p>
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
              <SectionLabel>SaaS Architecture</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Multi-tenant by design
              </h2>
              <p className="text-sm mb-6" style={{ color: 'hsl(var(--muted-foreground))' }}>
                The platform is architected as a true multi-tenant SaaS product. Each client organization
                is a fully isolated tenant — their data, users, and configuration are completely separate
                from every other account on the platform.
              </p>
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
              <SectionLabel>Scalability &amp; Performance</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Built to grow with your operation
              </h2>
              <p className="text-sm mb-6" style={{ color: 'hsl(var(--muted-foreground))' }}>
                The database layer is engineered to maintain consistent query performance as data volume
                grows across multiple tenants and locations. Compound indexes on the highest-volume tables
                ensure reports and dashboards stay fast whether you have one site or ten.
              </p>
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
            <motion.div variants={fadeUp}>
              <SectionLabel>Audit & Compliance</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Every action is recorded
              </h2>
              <p className="text-sm mb-6" style={{ color: 'hsl(var(--muted-foreground))' }}>
                The platform maintains an immutable audit log of every write operation — who did what,
                when, from which IP address, and what changed. This log is scoped per tenant and
                accessible to administrators in real time.
              </p>
            </motion.div>
            <motion.div variants={stagger} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { icon: '📝', title: 'Immutable Audit Log', body: 'All create, update, and delete operations are logged with user identity, timestamp, IP address, and before/after values. Logs cannot be edited or deleted.' },
                { icon: '📧', title: 'Compliance Email Notifications', body: 'NCR closures, Rec-NCR completions, and WO Planning sign-offs automatically trigger compliance email notifications to designated recipients.' },
                { icon: '🔑', title: 'Role-Based Access Control', body: 'Eight distinct roles — Tech, QA, Receiving, Stockroom, Helpdesk, Admin, System, and Owner — with strict module gating. Users can only access the modules their role and the Module Access Matrix permit.' },
                { icon: '⏱️', title: 'Session Management', body: 'Portal sessions expire after 8 hours. A 10-minute inactivity timeout locks the session automatically with a visible 60-second countdown warning. Module-level secondary authentication adds an additional layer for sensitive operations.' },
                { icon: '✈️', title: 'FAA Traceability', body: 'Every time entry, inspection, NCR, and WO action is tied to a technician stamp number, aircraft serial number, and work order — providing the full traceability chain required for FAA-regulated MRO operations.' },
                { icon: '📋', title: 'AS9100 Rev D Support', body: 'The NCR 6-step workflow, WO sign-off chain, employee training records, and tooling certification tracking are designed to support AS9100 Rev D quality management system requirements.' },
                { icon: '🛡️', title: 'ITAR Access Controls', body: 'Role and module gating prevents unauthorized access to controlled technical data. Visitor and demo accounts are enforced read-only at the API layer — not just the UI — ensuring no controlled data can be written or exported by unauthorized users.' },
                { icon: '👁️', title: 'Visitor / Demo Read-Only Enforcement', body: 'Visitor and demo roles are blocked from all write operations at the server level. Clock-in, WO start, and all state-changing endpoints validate the portal token and return 403 for these roles regardless of UI state.' },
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

          {/* ── Deployment ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp}>
              <SectionLabel>Deployment & Reliability</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Always on, always current
              </h2>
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
            <motion.div variants={fadeUp}>
              <SectionLabel>Client Onboarding Roadmap</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                From signed agreement to fully operational
              </h2>
              <p className="text-sm mb-8" style={{ color: 'hsl(var(--muted-foreground))' }}>
                A new client can be provisioned, trained, and live on the platform in a single session.
                The following seven steps cover everything from tenant creation through go-live handoff.
              </p>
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
            <motion.div variants={fadeUp}>
              <SectionLabel>Product Line Architecture</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Multi-program operations from a single tenant
              </h2>
              <p className="text-sm mb-6" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Product lines segment a tenant's operation by aircraft program (e.g. TF-200, TF-500).
                Each aircraft, task, work order, and user can be assigned to a product line — enabling
                program-level filtering across modules, dashboards, and reports without requiring
                separate tenant accounts.
              </p>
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
                  { phase: 7, label: 'GCP Datastream stream update', status: 'pending', note: 'Add workforce_events + safety_events to stream · 15-min GCP console step' },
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
                onClick={() => navigate('/')}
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
          All actions are audit-logged &nbsp;·&nbsp; <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> v3.2.0 &nbsp;·&nbsp; Oct 27, 2026 &nbsp;·&nbsp; Engineered by ShopTrack Soft &nbsp;·&nbsp; Confidential
        </div>
      </main>
    </>
  );
}
