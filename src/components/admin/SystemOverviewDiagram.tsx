import { useState, useEffect, useRef } from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';

// ── Types ──────────────────────────────────────────────────────────────────────
interface Module {
  id: string;
  label: string;
  sublabel: string;
  tier: number;       // 0 = foundation, 1 = databases, 2 = planning, 3 = operations, 4 = quality, 5 = reporting
  color: string;      // CSS variable name e.g. '--primary'
  desc: string;
  feeds: string[];    // ids this module feeds into
}

// ── Module definitions ─────────────────────────────────────────────────────────
// Tiers: 0=Foundation  1=Product Planning  2=Operations  3=Quality  4=Reporting
const MODULES: Module[] = [
  // ── Foundation ──────────────────────────────────────────────────────────────
  {
    id: 'gateway',
    label: 'Gateway',
    sublabel: 'Foundation',
    tier: 0,
    color: '--portal-status-amber',
    desc: 'Authentication and session management. All roles authenticate here before accessing any module. Drives role-based access control across the platform.',
    feeds: ['timesheet', 'wo', 'planning', 'product-structure', 'wo-template', 'receiving', 'inventory', 'stockroom', 'training', 'tooling', 'qa', 'ncr', 'delivery'],
  },
  {
    id: 'timesheet',
    label: 'Timesheet',
    sublabel: 'Foundation',
    tier: 0,
    color: '--portal-status-amber',
    desc: 'Floor workers clock in and out by aircraft serial number and task. Primary source of labor hours data for all reports and KPIs.',
    feeds: ['qa', 'gdash', 'pulse', 'reports', 'kpis', 'team-hours'],
  },
  {
    id: 'wo',
    label: 'WO Tracker',
    sublabel: 'Foundation',
    tier: 0,
    color: '--portal-status-amber',
    desc: 'Work order hour tracking at the WO level. Parallel to Timesheet — captures hours by work order and step rather than individual task.',
    feeds: ['gdash', 'reports', 'kpis'],
  },
  // ── Product Planning ────────────────────────────────────────────────────────
  {
    id: 'planning',
    label: 'Product Planning',
    sublabel: 'Product Planning',
    tier: 1,
    color: '--portal-status-purple',
    desc: 'Aircraft, task, and work order master data. Manages the Aircraft registry, Task catalog, WO definitions, and Records. Must be populated before any operational module can run.',
    feeds: ['timesheet', 'wo', 'qa', 'ncr', 'delivery', 'gdash', 'reports', 'kpis'],
  },
  {
    id: 'product-structure',
    label: 'Product Structure',
    sublabel: 'Product Planning',
    tier: 1,
    color: '--portal-status-purple',
    desc: 'S/N assignment, Rev control, and baseline records per product line (TF-200, QD-400). Client-dependent — only provisioned for product lines in scope.',
    feeds: ['planning'],
  },
  {
    id: 'wo-template',
    label: 'WO Planning',
    sublabel: 'Product Planning',
    tier: 1,
    color: '--portal-status-purple',
    desc: 'Work order template builder. Defines planned hours, team assignments, and step sequences. Templates drive WO Tracker baselines.',
    feeds: ['wo'],
  },
  // ── Operations ──────────────────────────────────────────────────────────────
  {
    id: 'receiving',
    label: 'Receiving',
    sublabel: 'Operations',
    tier: 2,
    color: '--portal-status-green',
    desc: 'Incoming parts inspection and receiving log. Verified parts feed into Inventory. Discrepant parts trigger Receiving NCRs.',
    feeds: ['inventory', 'ncr', 'reports'],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    sublabel: 'Operations',
    tier: 2,
    color: '--portal-status-green',
    desc: 'Parts and materials inventory tracker. Populated by Admin import and Receiving. Referenced by Stockroom for parts issuance.',
    feeds: ['stockroom', 'reports'],
  },
  {
    id: 'stockroom',
    label: 'Stockroom',
    sublabel: 'Operations',
    tier: 2,
    color: '--portal-status-green',
    desc: 'Stockroom parts issuance and movement log. Reads from Inventory. Issues parts to open work orders on the floor.',
    feeds: ['reports'],
  },
  {
    id: 'training',
    label: 'Employee Training',
    sublabel: 'Operations',
    tier: 2,
    color: '--portal-status-green',
    desc: 'Employee training records and certifications. Populated via Admin import. Used by Planning to verify workforce qualifications before task assignment.',
    feeds: ['planning', 'reports'],
  },
  {
    id: 'tooling',
    label: 'Tooling Cert',
    sublabel: 'Operations',
    tier: 2,
    color: '--portal-status-green',
    desc: 'Tool certifications and calibration records. Populated via Admin import. Referenced by QA Tracker when tool compliance is required for an inspection.',
    feeds: ['qa'],
  },
  // ── Quality ─────────────────────────────────────────────────────────────────
  {
    id: 'qa',
    label: 'QA Tracker',
    sublabel: 'Quality',
    tier: 3,
    color: '--portal-status-rose',
    desc: 'Inspection records and results. Reads from Timesheet and Tooling Cert. Approved inspections close tasks; rejections trigger rework or NCR.',
    feeds: ['ncr', 'gdash', 'pulse', 'reports', 'kpis'],
  },
  {
    id: 'ncr',
    label: 'NCR Workflow',
    sublabel: 'Quality',
    tier: 3,
    color: '--portal-status-rose',
    desc: '7-step non-conformance workflow. Triggered by QA rejections or Receiving discrepancies. Tracks disposition, corrective action, MRB review, and closure. NCR data feeds compliance reports.',
    feeds: ['gdash', 'pulse', 'reports', 'kpis'],
  },
  {
    id: 'delivery',
    label: 'Delivery Readiness',
    sublabel: 'Quality',
    tier: 3,
    color: '--portal-status-rose',
    desc: 'Contracted delivery date tracking per aircraft S/N. Compares planned vs actual delivery status. Feeds delivery readiness reports.',
    feeds: ['reports'],
  },
  // ── Reporting ───────────────────────────────────────────────────────────────
  {
    id: 'reports',
    label: 'Reports Hub',
    sublabel: 'Reporting',
    tier: 4,
    color: '--portal-status-neon-green',
    desc: 'Aggregated operational reports — labor distribution, QA activity, NCR log, Receiving inspection, Stockroom movement, Inventory, and Delivery dates. Auto-refreshes every 30 seconds.',
    feeds: [],
  },
  {
    id: 'gdash',
    label: 'G-Dash',
    sublabel: 'Reporting',
    tier: 4,
    color: '--portal-status-neon-green',
    desc: 'Overhead operations dashboard. Displays Productivity, Schedule Attainment, Task Status by S/N, QA Status by S/N, Team Hours Actual vs Planned, and NCR Workflow charts.',
    feeds: [],
  },
  {
    id: 'pulse',
    label: 'Pulse Dash',
    sublabel: 'Reporting',
    tier: 4,
    color: '--portal-status-neon-green',
    desc: 'Live KPI pulse dashboard — Rework %, NCR count, Productivity, and QA Pass Rate KPI blocks with grouped bar charts and Hours per S/N with IQR outlier exclusion.',
    feeds: [],
  },
  {
    id: 'kpis',
    label: 'KPIs Dash',
    sublabel: 'Reporting',
    tier: 4,
    color: '--portal-status-neon-green',
    desc: 'Strategic KPI dashboard — first-pass yield, rework hours, open NCRs, workforce attrition (workforce_events), and safety & OSHA metrics (safety_events). Workforce and Safety tabs fed by Admin KPI Data imports.',
    feeds: [],
  },
  {
    id: 'team-hours',
    label: 'Team Hours',
    sublabel: 'Reporting',
    tier: 4,
    color: '--portal-status-neon-green',
    desc: 'Team-level hours report. Breaks down actual vs planned hours by team across all active work orders. Sourced from Timesheet data.',
    feeds: [],
  },
];

const TIER_LABELS: Record<number, string> = {
  0: 'Foundation',
  1: 'Product Planning',
  2: 'Operations',
  3: 'Quality',
  4: 'Reporting',
};

const TIER_COLORS: Record<number, string> = {
  0: '--portal-status-amber',
  1: '--portal-status-purple',
  2: '--portal-status-green',
  3: '--portal-status-rose',
  4: '--portal-status-neon-green',
};

// ── Connector SVG lines ────────────────────────────────────────────────────────
// Rendered as a static decorative layer; positions are approximate for the
// node-grid layout and are intentionally simplified for readability.

// ── Main component ─────────────────────────────────────────────────────────────
export default function SystemOverviewDiagram({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [activeId, setActiveId] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Scroll into view when navigated to via #system-overview hash
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.hash === '#system-overview' && wrapperRef.current) {
      setTimeout(() => {
        wrapperRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }
  }, []);

  const activeModule = activeId ? MODULES.find(m => m.id === activeId) ?? null : null;
  const activeFeedIds = activeModule?.feeds ?? [];
  const activeSourceIds = activeId
    ? MODULES.filter(m => m.feeds.includes(activeId)).map(m => m.id)
    : [];

  // Group modules by tier
  const tiers = [0, 1, 2, 3, 4];
  const byTier = (t: number) => MODULES.filter(m => m.tier === t);

  function nodeState(id: string): 'active' | 'feeds' | 'source' | 'dim' | 'idle' {
    if (!activeId) return 'idle';
    if (id === activeId) return 'active';
    if (activeFeedIds.includes(id)) return 'feeds';
    if (activeSourceIds.includes(id)) return 'source';
    return 'dim';
  }

  return (
    <div
      id="system-overview"
      ref={wrapperRef}
      className="rounded-xl overflow-hidden mb-4"
      style={{ border: '1px solid hsl(var(--primary) / 0.25)' }}>

      {/* ── Header / toggle ── */}
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left"
        style={{ background: 'hsl(var(--primary) / 0.07)' }}>
        <div className="w-[3px] h-4 rounded-full flex-shrink-0" style={{ background: 'hsl(var(--primary))' }} />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold tracking-[0.18em] uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            System Overview — Module Flow &amp; Data Dependencies
          </p>
          <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            19 modules · 5 tiers · v3.4.0 · click any node to trace data flow
          </p>
        </div>
        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm mr-1 flex-shrink-0"
          style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary) / 0.8)' }}>
          ALL USERS
        </span>
        <span style={{ color: 'hsl(var(--primary))' }}>
          {open
            ? <ChevronDown size={14} />
            : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9" /></svg>}
        </span>
      </button>

      {/* ── Body ── */}
      {open && (
        <div style={{ background: 'hsl(var(--card))' }}>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 pt-4 pb-3 border-b"
            style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
            {tiers.map(t => (
              <div key={t} className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-sm flex-shrink-0"
                  // eslint-disable-next-line security/detect-object-injection
                  style={{ background: `hsl(var(${TIER_COLORS[t]}))` }} />
                <span className="text-[9.5px] font-mono font-semibold tracking-wider uppercase"
                  // eslint-disable-next-line security/detect-object-injection
                  style={{ color: `hsl(var(${TIER_COLORS[t]}))` }}>
                  // eslint-disable-next-line security/detect-object-injection
                  {TIER_LABELS[t]}
                </span>
              </div>
            // eslint-disable-next-line security/detect-object-injection
            ))}
            <div className="ml-auto flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <div className="w-4 h-px" style={{ background: 'hsl(var(--portal-status-green))' }} />
                <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>feeds into</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-4 h-px border-t border-dashed" style={{ borderColor: 'hsl(var(--muted-foreground) / 0.4)' }} />
                <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>reads from</span>
              </div>
            </div>
          </div>

          {/* Diagram grid */}
          <div className="px-5 py-5 flex flex-col gap-3">
            {tiers.map(t => {
              const mods = byTier(t);
              if (mods.length === 0) return null;
              return (
                <div key={t} className="flex items-stretch gap-2">
                  {/* Tier label */}
                  <div className="flex-shrink-0 w-[72px] flex items-center justify-end pr-2">
                    <span
                      className="text-[8.5px] font-mono font-bold tracking-[0.15em] uppercase text-right leading-tight"
                      // eslint-disable-next-line security/detect-object-injection
                      style={{ color: `hsl(var(${TIER_COLORS[t]}) / 0.7)` }}>
                      // eslint-disable-next-line security/detect-object-injection
                      {TIER_LABELS[t]}
                    </span>
                  </div>

                  {/* Tier divider line */}
                  // eslint-disable-next-line security/detect-object-injection
                  <div className="flex-shrink-0 w-px self-stretch"
                    // eslint-disable-next-line security/detect-object-injection
                    style={{ background: `hsl(var(${TIER_COLORS[t]}) / 0.25)` }} />

                  {/* Nodes */}
                  <div className="flex flex-wrap gap-2 flex-1">
                    {mods.map(mod => {
                      const state = nodeState(mod.id);
                      const isActive = state === 'active';
                      const isFeed = state === 'feeds';
                      const isSource = state === 'source';
                      const isDim = state === 'dim';
                      const color = `hsl(var(${mod.color}))`;

                      return (
                        <button
                          key={mod.id}
                          onClick={() => setActiveId(id => id === mod.id ? null : mod.id)}
                          className="flex flex-col gap-0.5 px-3 py-2 rounded-lg text-left transition-all duration-150 min-w-[110px]"
                          style={{
                            background: isActive
                              ? `hsl(var(${mod.color}) / 0.18)`
                              : isFeed
                                ? `hsl(var(${mod.color}) / 0.1)`
                                : isSource
                                  ? `hsl(var(${mod.color}) / 0.08)`
                                  : isDim
                                    ? 'hsl(var(--muted) / 0.3)'
                                    : 'hsl(var(--muted) / 0.5)',
                            border: isActive
                              ? `1.5px solid ${color}`
                              : isFeed
                                ? `1px solid hsl(var(${mod.color}) / 0.6)`
                                : isSource
                                  ? `1px dashed hsl(var(${mod.color}) / 0.5)`
                                  : isDim
                                    ? '1px solid hsl(var(--border) / 0.3)'
                                    : `1px solid hsl(var(${mod.color}) / 0.3)`,
                            opacity: isDim ? 0.4 : 1,
                          }}>
                          {/* Feed/source indicator dot */}
                          <div className="flex items-center gap-1.5">
                            <div
                              className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                              style={{
                                background: isActive || isFeed || isSource ? color : `hsl(var(${mod.color}) / 0.5)`,
                                boxShadow: isActive ? `0 0 4px ${color}` : 'none',
                              }} />
                            <span
                              className="text-[10px] font-bold font-mono tracking-wide leading-tight"
                              style={{ color: isDim ? 'hsl(var(--muted-foreground) / 0.5)' : color }}>
                              {mod.label}
                            </span>
                          </div>
                          <span
                            className="text-[8.5px] font-mono tracking-widest uppercase pl-3"
                            style={{ color: isDim ? 'hsl(var(--muted-foreground) / 0.3)' : `hsl(var(${mod.color}) / 0.6)` }}>
                            {mod.sublabel}
                          </span>
                          {/* Feed arrow indicators */}
                          {isActive && mod.feeds.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1 pl-3">
                              {mod.feeds.map(fid => {
                                const fm = MODULES.find(m => m.id === fid);
                                return fm ? (
                                  <span key={fid} className="text-[7.5px] font-mono px-1 py-0.5 rounded-sm"
                                    style={{ background: `hsl(var(${fm.color}) / 0.15)`, color: `hsl(var(${fm.color}))` }}>
                                    → {fm.label}
                                  </span>
                                ) : null;
                              })}
                            </div>
                          )}
                          {isSource && (
                            <div className="mt-1 pl-3">
                              <span className="text-[7.5px] font-mono px-1 py-0.5 rounded-sm"
                                style={{ background: `hsl(var(${mod.color}) / 0.1)`, color: `hsl(var(${mod.color}) / 0.8)` }}>
                                feeds ↓
                              </span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Detail panel */}
          <div
            className="mx-5 mb-5 rounded-lg px-4 py-3 min-h-[64px] transition-all duration-200"
            style={{
              background: activeModule
                ? `hsl(var(${activeModule.color}) / 0.06)`
                : 'hsl(var(--muted) / 0.3)',
              border: activeModule
                ? `1px solid hsl(var(${activeModule.color}) / 0.3)`
                : '1px solid hsl(var(--border) / 0.4)',
            }}>
            {activeModule ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{ background: `hsl(var(${activeModule.color}))`, boxShadow: `0 0 5px hsl(var(${activeModule.color}))` }} />
                  <span className="text-[11px] font-bold font-mono" style={{ color: `hsl(var(${activeModule.color}))` }}>
                    {activeModule.label}
                  </span>
                  <span className="text-[8.5px] font-mono tracking-widest uppercase px-1.5 py-0.5 rounded-sm"
                    style={{ background: `hsl(var(${activeModule.color}) / 0.12)`, color: `hsl(var(${activeModule.color}) / 0.7)` }}>
                    {TIER_LABELS[activeModule.tier]}
                  </span>
                  {/* Reset button */}
                  <button
                    onClick={() => setActiveId(null)}
                    className="ml-auto flex items-center gap-1 px-2 py-0.5 rounded-sm text-[9px] font-mono tracking-wider transition-opacity hover:opacity-80"
                    style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
                    title="Clear selection">
                    <RotateCcw size={9} />
                    Reset
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed" style={{ color: 'hsl(var(--foreground))' }}>
                  {activeModule.desc}
                </p>
                {(activeFeedIds.length > 0 || activeSourceIds.length > 0) && (
                  <div className="flex flex-wrap gap-4 pt-1 border-t" style={{ borderColor: `hsl(var(${activeModule.color}) / 0.15)` }}>
                    {activeSourceIds.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[9px] font-mono uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          Receives from:
                        </span>
                        {activeSourceIds.map(sid => {
                          const sm = MODULES.find(m => m.id === sid);
                          return sm ? (
                            <span key={sid} className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm"
                              style={{ background: `hsl(var(${sm.color}) / 0.12)`, color: `hsl(var(${sm.color}))` }}>
                              {sm.label}
                            </span>
                          ) : null;
                        })}
                      </div>
                    )}
                    {activeFeedIds.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[9px] font-mono uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          Feeds into:
                        </span>
                        {activeFeedIds.map(fid => {
                          const fm = MODULES.find(m => m.id === fid);
                          return fm ? (
                            <span key={fid} className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm"
                              style={{ background: `hsl(var(${fm.color}) / 0.12)`, color: `hsl(var(${fm.color}))` }}>
                              {fm.label}
                            </span>
                          ) : null;
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[10.5px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Click any module node above to see its role, dependencies, and what it feeds into. Click the same node again or use Reset to clear the selection.
              </p>
            )}
          </div>

          {/* Setup sequence note */}
          <div className="mx-5 mb-5 rounded-lg px-4 py-3 flex items-start gap-3"
            style={{ background: 'hsl(var(--portal-status-amber) / 0.06)', border: '1px solid hsl(var(--portal-status-amber) / 0.25)' }}>
            <div className="w-1 h-1 rounded-full mt-1.5 flex-shrink-0"
              style={{ background: 'hsl(var(--portal-status-amber))' }} />
            <div className="flex flex-col gap-1">
              <p className="text-[9.5px] font-bold font-mono tracking-widest uppercase"
                style={{ color: 'hsl(var(--portal-status-amber))' }}>
                Setup Sequence
              </p>
              <p className="text-[10.5px] leading-relaxed" style={{ color: 'hsl(var(--foreground))' }}>
                Always start with <strong>Admin</strong> — import Aircraft, Tasks, and Users first. Then populate the three databases (Tooling, Training, Inventory). Once databases are loaded, configure <strong>WO Planning</strong>. Only after planning is in place should floor workers begin using the Operations modules. QA and NCR follow naturally from operations activity. Reports and KPIs aggregate everything automatically.
              </p>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
