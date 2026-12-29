import { platform_guide } from 'virtual:content';
/**
 * /platform-guide — ShopTrack 360 Platform Guide
 * Plain-language guide: what every part of the platform is, what it does, and who uses it.
 * Design mirrors /system-status — same card/panel language, same animation system.
 * Public route — no auth required.
 */
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router';

// ── Animation variants ────────────────────────────────────────────────────────
const fadeUp = {
  hidden:  { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' as const } },
};

const stagger = {
  hidden:  {},
  visible: { transition: { staggerChildren: 0.08 } },
};

// ── Shared label component (matches system-status SectionLabel) ───────────────
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-xs font-bold mb-2"
      style={{ color: 'hsl(var(--primary))', textTransform: 'uppercase', letterSpacing: '0.12em' }}>
      {children}
    </div>
  );
}

// ── Role → CSS var map (chrome-only lookup, not content) ─────────────────────
const ROLE_VAR: Record<string, string> = {
  'Shop / Tech': '--role-tech',
  'QA':          '--role-qa',
  'Receiving':   '--role-receiving',
  'MRB / Eng':   '--role-mrb',
  'Management':  '--role-management',
  'HR / Admin':  '--role-hr',
  'Admin / Owner': '--portal-status-amber',
  'Helpdesk':    '--portal-status-cyan',
  'Stockroom':   '--portal-status-neon-green',
  'Visitor':     '--muted-foreground',
};

// Inline badge styles helper — returns style object for a role string
function roleBadgeStyle(role: string): React.CSSProperties {
  // eslint-disable-next-line security/detect-object-injection
  const v = ROLE_VAR[role] ?? '--muted-foreground';
  return {
    background: `hsl(var(${v}) / 0.12)`,
    border: `1px solid hsl(var(${v}) / 0.4)`,
    color: `hsl(var(${v}))`,
    letterSpacing: '0.1em',
    textTransform: 'uppercase' as const,
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function PlatformGuidePage() {
  const navigate = useNavigate();
  const siteUrl = 'https://shoptrack360.com';
  const pageUrl = `${siteUrl}/platform-guide`;
  const title   = 'Platform Guide — ShopTrack 360';
  const desc    = 'Plain-language guide to every part of the ShopTrack 360 portal — what each module does, who uses it, and why it matters.';

  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={desc} />
        <link rel="canonical" href={pageUrl} />
        <meta property="og:title"       content={title} />
        <meta property="og:description" content={desc} />
        <meta property="og:url"         content={pageUrl} />
        <meta property="og:type"        content="website" />
        <meta name="robots"             content="noindex, nofollow" />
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
                    onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
                    className="text-[11px] font-mono px-2 py-1 rounded transition-colors"
                    style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--border))'; e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'hsl(var(--muted))'; e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}>
                    ← Workspace
                  </button>
                  <span className="text-[11px]" style={{ color: 'hsl(var(--muted-foreground))' }}>/ Platform Guide</span>
                </div>
              </motion.div>
              <motion.div variants={fadeUp}>
                <div className="text-[11px] font-bold tracking-widest uppercase mb-3"
                  style={{ color: 'hsl(var(--primary))' }}>
                  <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> · Platform Guide
                </div>
                <h1 className="text-3xl md:text-4xl font-bold mb-4 leading-tight"
                  style={{ color: 'hsl(var(--foreground))' }}>
                  What is what.<br />
                  <span style={{ color: 'hsl(var(--primary))' }}>Who uses what. Why it matters.</span>
                </h1>
                <p className="text-base max-w-2xl" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  A plain-language walkthrough of every module, tracker, and report in the <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> portal.
                  No technical jargon — just what each part does, who it is for, and how it connects to the bigger picture.
                </p>
              </motion.div>

              {/* Stat strip */}
              <motion.div variants={fadeUp} className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-8">
                {[
                  { value: '10', label: 'Tracker Modules' },
                  { value: '11', label: 'Report Shortcuts' },
                  { value: '6',  label: 'User Roles' },
                  { value: '26', label: 'Aircraft Tracked' },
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

          {/* ── Who Uses This Portal ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp}>
              <SectionLabel>Who Uses This Portal</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Six roles, one portal
              </h2>
              <p className="text-sm mb-8" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Every person in the portal has a role. Your role determines which modules you can access,
                what actions you can take, and what data you can see. The color codes below are used
                throughout this guide to show who each module is built for.
              </p>
            </motion.div>
            <motion.div variants={stagger} className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {platform_guide.ROLES.map(r => (
                <motion.div key={r.id} variants={fadeUp}
                  className="flex items-start gap-3 px-4 py-3 rounded-lg"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
                  <div
                    className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                    style={{ background: `hsl(var(${r.cssVar}))` }} />
                  <div>
                    <div className="text-sm font-bold mb-0.5" style={{ color: 'hsl(var(--foreground))' }}>{r.label}</div>
                    <div className="text-[12px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.desc}</div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── Tracker Modules ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp}>
              <SectionLabel>Tracker Modules</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Where work gets recorded
              </h2>
              <p className="text-sm mb-8" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Tracker modules are the primary data-entry points in the portal. This is where technicians,
                QA inspectors, and receiving staff log what they did, when they did it, and on what aircraft or part.
                Every entry is permanent, audit-logged, and synced to BigQuery within 60 seconds.
              </p>
            </motion.div>
            <motion.div variants={stagger} className="flex flex-col gap-4">
              {platform_guide.TRACKERS.map(t => (
                <motion.div key={t.id} variants={fadeUp}
                  className="rounded-xl p-5 flex flex-col gap-3"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
                  <div className="flex items-start gap-3">
                    <span className="text-2xl shrink-0 mt-0.5">{t.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <div className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>{t.name}</div>
                        <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>{t.route}</span>
                      </div>
                      <div className="flex flex-wrap gap-1 mb-2">
                        {t.who.map(role => (
                          <span key={role}
                            className="inline-block text-[9px] font-mono font-bold px-2 py-0.5 rounded-sm"
                            style={roleBadgeStyle(role)}>
                            {role}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="h-px" style={{ background: 'hsl(var(--primary) / 0.08)' }} />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <div className="text-[10px] font-bold uppercase mb-1" style={{ color: 'hsl(var(--muted-foreground))', letterSpacing: '0.1em' }}>What it does</div>
                      <div className="text-[12px]" style={{ color: 'hsl(var(--foreground) / 0.85)' }}>{t.what}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase mb-1" style={{ color: 'hsl(var(--muted-foreground))', letterSpacing: '0.1em' }}>Why it matters</div>
                      <div className="text-[12px]" style={{ color: 'hsl(var(--foreground) / 0.85)' }}>{t.whyItMatters}</div>
                    </div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── Report Shortcuts ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp}>
              <SectionLabel>Report Shortcuts</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Where you read what happened
              </h2>
              <p className="text-sm mb-8" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Report shortcuts open pre-built data views directly from the workspace. No navigation required —
                click a shortcut and the report loads in the right panel with live data. Every report
                supports filters by serial number, task, work order, PO, and date range.
              </p>
            </motion.div>
            <motion.div variants={stagger} className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {platform_guide.REPORTS.map(r => (
                <motion.div key={r.id} variants={fadeUp}
                  className="flex items-start gap-3 px-4 py-4 rounded-lg"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
                  <span className="text-xl shrink-0 mt-0.5">{r.icon}</span>
                  <div>
                    <div className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>{r.name}</div>
                    <div className="text-[12px] mb-2" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.what}</div>
                    <div className="flex flex-wrap gap-1">
                      {r.who.map(role => (
                        <span key={role}
                          className="inline-block text-[9px] font-mono font-bold px-2 py-0.5 rounded-sm"
                          style={roleBadgeStyle(role)}>
                          {role}
                        </span>
                      ))}
                    </div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── Other Areas ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp}>
              <SectionLabel>Other Areas of the Portal</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                Beyond the workspace
              </h2>
              <p className="text-sm mb-8" style={{ color: 'hsl(var(--muted-foreground))' }}>
                These areas are accessed separately from the main workspace — each has its own purpose,
                its own audience, and in some cases its own login gate.
              </p>
            </motion.div>
            <motion.div variants={stagger} className="flex flex-col gap-4">
              {platform_guide.OTHER_AREAS.map(a => (
                <motion.div key={a.id} variants={fadeUp}
                  className="rounded-xl p-5 flex flex-col gap-3"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--secondary) / 0.2)' }}>
                  <div className="flex items-start gap-3">
                    <span className="text-2xl shrink-0 mt-0.5">{a.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <div className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>{a.name}</div>
                        <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>{a.route}</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {a.who.map(role => (
                          <span key={role}
                            className="inline-block text-[9px] font-mono font-bold px-2 py-0.5 rounded-sm"
                            style={roleBadgeStyle(role)}>
                            {role}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="h-px" style={{ background: 'hsl(var(--secondary) / 0.12)' }} />
                  <div className="text-[12px]" style={{ color: 'hsl(var(--foreground) / 0.85)' }}>{a.what}</div>
                  <div
                    className="text-[11px] px-3 py-2 rounded-md"
                    style={{ background: 'hsl(var(--secondary) / 0.07)', border: '1px solid hsl(var(--secondary) / 0.15)', color: 'hsl(var(--muted-foreground))' }}>
                    <strong style={{ color: 'hsl(var(--secondary))' }}>Note: </strong>{a.note}
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── How It All Connects ── */}
          <motion.section initial="hidden" whileInView="visible" viewport={{ once: true }} variants={stagger}>
            <motion.div variants={fadeUp}>
              <SectionLabel>How It All Connects</SectionLabel>
              <h2 className="text-xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                One system, not nine separate tools
              </h2>
              <p className="text-sm mb-6" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Every tracker, report, and module in <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> feeds the same underlying database.
                That means a timesheet entry logged by a technician at 8 AM shows up in the management
                dashboard by 8:01 AM — no exports, no emails, no manual updates.
              </p>
            </motion.div>
            <motion.div variants={stagger} className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  icon: '⚡',
                  title: 'Real-Time Sync',
                  body: 'Every entry in every tracker syncs to BigQuery within 60 seconds. Management dashboards in Looker Studio and G-Dash reflect live data at all times.',
                },
                {
                  icon: '🔒',
                  title: 'Everything Is Audited',
                  body: 'Every action — every login, every entry, every edit — is recorded in an immutable audit log. Nothing can be changed or deleted without a trace.',
                },
                {
                  icon: '🎯',
                  title: 'Role-Gated Access',
                  body: "You only see what your role permits. A technician cannot access the Admin panel. A QA inspector cannot edit another inspector's sign-off. Access is enforced at the API level.",
                },
              ].map(item => (
                <motion.div key={item.title} variants={fadeUp}
                  className="rounded-xl p-5"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
                  <div className="text-2xl mb-2">{item.icon}</div>
                  <div className="text-sm font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>{item.title}</div>
                  <div className="text-[12px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{item.body}</div>
                </motion.div>
              ))}
            </motion.div>
          </motion.section>

          {/* ── Footer CTA ── */}
          <motion.div
            initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeUp}
            className="rounded-xl px-6 py-8 text-center flex flex-col items-center gap-4"
            style={{ background: 'hsl(var(--primary) / 0.06)', border: '1px solid hsl(var(--primary) / 0.15)' }}>
            <div className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              Ready to get started?
            </div>
            <p className="text-sm max-w-md" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Log in to the workspace with your Workspace ID and passcode. If you need access, contact your system administrator.
            </p>
            <button
              type="button"
              onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-bold font-mono tracking-widest uppercase transition-all"
              style={{
                background: 'hsl(var(--primary))',
                color: 'hsl(var(--primary-foreground))',
                border: '1px solid hsl(var(--primary))',
              }}
              onMouseEnter={e => { e.currentTarget.style.opacity = '0.88'; }}
              onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}>
              ← Back to Workspace
            </button>
          </motion.div>

        </div>
      </main>
    </>
  );
}
