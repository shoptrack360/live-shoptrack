/**
 * ReportsPanelContent
 * ───────────────────
 * The full reports UI — header bar, dashboard links, left sidebar nav, right
 * content column — rendered as a plain full-page layout (100vw × 100vh).
 * Used by src/pages/reports.tsx.
 */
import { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { motion, AnimatePresence } from 'motion/react';
import {
  X, ExternalLink, Mail,
} from 'lucide-react';

// openWoTrackerPrint and WoTrackerPivotData are not needed here — WoTrackerHoursReport
// manages its own print via the module-level ref in ReportsSection.
// ─── Types & report sub-components (from ReportsSection) ─────────────────────

import {
  TaskTimesheetReport,
  WoTimesheetReport,
  QaTaskApprovalsReport,
  NcrLogReport,
  NcrProcessDashboard,
  InventoryReport,
  StockroomMovementReport,
  RecNcrReport,
  ActualHoursReport,
  WoTrackerHoursReport,
  QaWoReport,
  QaActivitiesReport,
  RecInspectionReport,
  ToolingCertStatusReport,
  EmployeeTrainingLogReport,
  NcrFormReport,
  WoFormReport,
  TeamHoursRollupReport,
  PirBookLinkCard,
  REPORTS,
} from '@/components/ReportsSection';
import type { ReportId, PeriodId, FilterState, TaskTotals } from '@/components/ReportsSection';

// ─── Chip input ───────────────────────────────────────────────────────────────

function ChipInput({
  label, chips, onAdd, onRemove, onClear, placeholder, suggestions = [],
}: {
  label: string; chips: string[]; onAdd: (v: string) => void;
  onRemove: (v: string) => void; onClear: () => void; placeholder?: string;
  suggestions?: string[];
}) {
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);

  // Show all available suggestions on focus (empty draft), or filter by typed text
  const filtered = draft.trim().length >= 1
    ? suggestions.filter(s =>
        s.toUpperCase().includes(draft.trim().toUpperCase()) && !chips.includes(s)
      ).slice(0, 10)
    : suggestions.filter(s => !chips.includes(s)).slice(0, 10);

  const commit = (value?: string) => {
    const v = (value ?? draft).trim().toUpperCase();
    if (v && !chips.includes(v)) onAdd(v);
    setDraft('');
    setOpen(false);
  };

  return (
    <div className="flex flex-col gap-1 relative">
      <div className="flex items-center justify-between">
        <label className="text-[9px] font-mono uppercase tracking-[0.22em] font-semibold" style={{ color: 'hsl(var(--primary))' }}>{label}</label>
        {chips.length > 0 && (
          <button type="button" onClick={onClear} className="text-[8px] font-mono opacity-50 hover:opacity-100 transition-opacity" style={{ color: 'hsl(var(--portal-status-red))' }}>clear</button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1 rounded-sm px-2 py-1 min-h-[32px]"
        style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.35)' }}>
        {chips.map((c) => (
          <span key={c} className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm text-[9px] font-mono"
            style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
            {c}
            <button type="button" onClick={() => onRemove(c)} className="opacity-60 hover:opacity-100 ml-0.5" aria-label={`Remove ${c}`}>
              <X size={8} />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => { setDraft(e.target.value); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
            if (e.key === 'Escape') { setOpen(false); setDraft(''); }
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => { setOpen(false); commit(); }, 150)}
          placeholder={chips.length === 0 ? placeholder : ''}
          className="bg-transparent text-[10px] font-mono outline-none flex-1 min-w-[60px]"
          style={{ color: 'hsl(var(--foreground))' }}
        />
      </div>
      {open && filtered.length > 0 && (
        <div
          className="absolute left-0 right-0 z-50 rounded-sm overflow-hidden"
          style={{ top: '100%', marginTop: '2px', background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.35)', boxShadow: '0 4px 12px hsl(var(--background) / 0.8)' }}
        >
          {filtered.map((s) => (
            <button
              key={s}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); commit(s); }}
              className="w-full text-left px-3 py-1.5 text-[10px] font-mono transition-colors duration-100"
              style={{ color: 'hsl(var(--foreground))' }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--primary) / 0.12)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Placeholder ──────────────────────────────────────────────────────────────

function PlaceholderReport({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center py-16">
      <span className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{label} — coming soon</span>
    </div>
  );
}

// ─── Live today date badge (QA Live Data) ─────────────────────────────────────
// Ticks every second so the date/time stays current without any user interaction.

function TodayDateBadge() {
  const [now, setNow] = useState(() => new Date());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    timerRef.current = setInterval(() => setNow(new Date()), 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  const datePart = now.toLocaleDateString('en-US', {
    timeZone: 'America/Los_Angeles',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timePart = now.toLocaleTimeString('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  return (
    <div
      className="flex items-center gap-2 px-3 py-1 rounded-sm"
      style={{
        background: 'hsl(var(--primary) / 0.08)',
        border: '1px solid hsl(var(--primary) / 0.35)',
      }}
    >
      {/* pulsing live dot */}
      <span
        className="inline-block w-1.5 h-1.5 rounded-full shrink-0 animate-pulse"
        style={{ background: 'hsl(var(--portal-status-green))' }}
      />
      <span className="text-[9px] font-mono font-semibold tracking-[0.06em] uppercase" style={{ color: 'hsl(var(--portal-status-green))' }}>
        Live
      </span>
      <span className="text-[9px] font-mono tracking-[0.04em]" style={{ color: 'hsl(var(--primary))' }}>
        {datePart}
      </span>
      <span className="text-[9px] font-mono tabular-nums" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {timePart}
      </span>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ReportsPanelContent({
  initialReport,
  onClose,
  woTemplateEnabled = true,
}: {
  initialReport?: string;
  onClose?: () => void;
  woTemplateEnabled?: boolean;
}) {
  const navigate = useNavigate();
  // Aircraft model filter — loaded from aircraft registry (aircraft.model) once per mount.
  // API returns { model, productLine }[] so we can map model → product line for task filtering.
  const [productLines, setProductLines] = useState<string[]>([]);
  const [modelToProductLine, setModelToProductLine] = useState<Record<string, string>>({});
  const [lineFilter, setLineFilter] = useState('');

  useEffect(() => {
    const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
    fetch('/api/portal/aircraft-models', { headers: { 'x-portal-token': token } })
      .then(r => r.ok ? r.json() : [])
      .then((rows: { model: string; productLine: string }[]) => {
        setProductLines(rows.map(r => r.model));
        // Build model → productLine map for task-number prefix scoping
        const map: Record<string, string> = {};
        rows.forEach(r => { if (r.model) map[r.model] = r.productLine ?? ''; });
        setModelToProductLine(map);
      })
      .catch(() => { /* models are best-effort */ });
  }, []);

  const [activeReport, setActiveReport] = useState<ReportId>(() => {
    if (initialReport && REPORTS.some((r) => r.id === initialReport)) {
      return initialReport as ReportId;
    }
    return 'task-timesheet';
  });
  const [activePeriod, setActivePeriod] = useState<PeriodId>('last7');
  const [filters, setFilters] = useState<FilterState>({ sn: [], task: [], wo: [], po: [], date: '', line: '' });
  const [emailSending, setEmailSending] = useState(false);
  const [emailStatus, setEmailStatus] = useState<'idle' | 'sent' | 'error'>('idle');
  const [shortcutMode, setShortcutMode] = useState(false);
  const [woRefreshKey, setWoRefreshKey] = useState(0);
  const [woRefreshing, setWoRefreshing] = useState(false);
  const [taskTotals, setTaskTotals] = useState<TaskTotals | null>(null);
  const handleTaskTotals = useCallback((t: TaskTotals | null) => setTaskTotals(t), []);

  // Autocomplete suggestions for task-timesheet filters — loaded once per session
  const [snSuggestions, setSnSuggestions]     = useState<string[]>([]);
  const [taskSuggestions, setTaskSuggestions] = useState<string[]>([]);
  const [woSuggestions, setWoSuggestions]     = useState<string[]>([]);

  useEffect(() => {
    if (activeReport !== 'task-timesheet' && activeReport !== 'team-hours-rollup' && activeReport !== 'wo-timesheet' && activeReport !== 'wo-tracker-hours') return;
    const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
    if (activeReport === 'task-timesheet') {
      // S/Ns come from the aircraft registry (authoritative), filtered by active product line.
      // Task numbers come from the tasks registry (authoritative).
      // Never derive suggestions from timesheet history — it carries stale/deleted values.
      // The Model/MRO dropdown is populated from aircraft-models (model values like "QF-400"),
      // so scope S/N suggestions with ?model= — not ?pl= (product line).
      const modelParam = filters.line ? `?model=${encodeURIComponent(filters.line)}` : '';
      Promise.all([
        fetch(`/api/reports/sn-list${modelParam}`, { headers: token ? { 'X-Portal-Token': token } : {} })
          .then((r) => r.ok ? r.json() : { sns: [] })
          .then((data: { sns: string[] }) => setSnSuggestions(data.sns ?? [])),
        fetch('/api/admin/registry/tasks', { headers: token ? { 'X-Portal-Token': token } : {} })
          .then((r) => r.ok ? r.json() : [])
          .then((rows: { taskNumber?: string }[]) => {
            const all = [...new Set(rows.map((r) => r.taskNumber ?? '').filter(Boolean))].sort();
            // When a model is selected, resolve its product line via the map, then filter
            // task numbers by that product line prefix (task numbers are prefixed with
            // product line, not model — e.g. model "TRI-200" → product line "TF-200" →
            // tasks "TF-200-XXXX"). Fall back to the model name itself if no map entry.
            if (filters.line) {
              // Wait for the model→productLine map to be populated before filtering.
              // If the map is still empty (async race), the effect re-runs when it arrives.
              const mappedPl = modelToProductLine[filters.line];
              if (mappedPl !== undefined) {
                const pl = (mappedPl || filters.line).toUpperCase();
                setTaskSuggestions(all.filter((tn) => tn.toUpperCase().startsWith(pl)));
              }
              // else: map not ready yet — do nothing; effect will re-run when map populates
            } else {
              setTaskSuggestions(all);
            }
          }),
      ]).catch(() => { /* suggestions are best-effort */ });
    } else if (activeReport === 'wo-timesheet') {
      // wo-timesheet: load WO numbers from the work_orders registry (authoritative source).
      // The dropdowns endpoint returns the full deduped, sorted WO list for the tenant.
      // Product line does not filter WOs (WOs span product lines), but passing it keeps
      // the call consistent and future-proof.
      const lineParam = filters.line
        ? `?line=${encodeURIComponent(filters.line)}`
        : '';
      fetch(`/api/wo-tracker/dropdowns${lineParam}`, {
        headers: token ? { 'X-Portal-Token': token } : {},
      })
        .then((r) => r.ok ? r.json() : { workOrders: [] })
        .then((data: { workOrders: string[] }) => {
          setWoSuggestions(data.workOrders ?? []);
        })
        .catch(() => { /* suggestions are best-effort */ });
    } else if (activeReport === 'wo-tracker-hours') {
      // wo-tracker-hours: load WO suggestions from the dropdowns endpoint, filtered by
      // woType so MRO selection shows only MRO WOs and product line shows only task WOs.
      // 'MRO' is a synthetic line value — map it to ?type=mro; any real PL → ?type=task.
      const typeParam = filters.line === 'MRO' ? 'mro' : filters.line ? 'task' : '';
      const qs = typeParam ? `?type=${typeParam}` : '';
      fetch(`/api/wo-tracker/dropdowns${qs}`, {
        headers: token ? { 'X-Portal-Token': token } : {},
      })
        .then((r) => r.ok ? r.json() : { workOrders: [] })
        .then((data: { workOrders: string[] }) => {
          setWoSuggestions(data.workOrders ?? []);
        })
        .catch(() => { /* suggestions are best-effort */ });
    } else {
      // team-hours-rollup: load S/Ns from the aircraft registry (authoritative source).
      // Pass active product line as `pl` so the list is pre-filtered by program.
      // team-hours-rollup: same model-based scoping as task-timesheet
      const plParam = filters.line
        ? `?model=${encodeURIComponent(filters.line)}`
        : '';
      fetch(`/api/reports/sn-list${plParam}`, {
        headers: token ? { 'X-Portal-Token': token } : {},
      })
        .then((r) => r.ok ? r.json() : { sns: [] })
        .then((data: { sns: string[] }) => {
          setSnSuggestions(data.sns);
        })
        .catch(() => { /* suggestions are best-effort */ });
    }
  }, [activeReport, filters.line, modelToProductLine]);

  const handleWoRefresh = useCallback(() => {
    setWoRefreshing(true);
    setWoRefreshKey((k) => k + 1);
    setTimeout(() => setWoRefreshing(false), 800);
  }, []);

  const activeReportDef = REPORTS.find((r) => r.id === activeReport) ?? REPORTS[0];
  const hasAnyFilter =
    filters.sn.length + filters.task.length + filters.wo.length + filters.po.length + (filters.date ? 1 : 0) + (lineFilter ? 1 : 0) > 0;

  function addChip(key: keyof Omit<FilterState, 'date'>, value: string) {
    // eslint-disable-next-line security/detect-object-injection
    setFilters((f) => ({ ...f, [key]: [...(f[key] as string[]), value] }));
  }
  function removeChip(key: keyof Omit<FilterState, 'date'>, value: string) {
    // eslint-disable-next-line security/detect-object-injection
    setFilters((f) => ({ ...f, [key]: (f[key] as string[]).filter((v) => v !== value) }));
  }
  function clearField(key: keyof Omit<FilterState, 'date'>) {
    setFilters((f) => ({ ...f, [key]: [] }));
  }
  function clearAll() {
    setFilters({ sn: [], task: [], wo: [], po: [], date: '', line: '' });
    setLineFilter('');
  }

  async function sendComplianceReport() {
    const reportKey = activeReport === 'tooling-cert-status' ? 'tooling-certs' : 'employee-training';
    setEmailSending(true);
    setEmailStatus('idle');
    try {
      const res = await fetch('/api/admin/compliance-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ report: reportKey }),
      });
      if (!res.ok) throw new Error(await res.text());
      setEmailStatus('sent');
    } catch {
      setEmailStatus('error');
    } finally {
      setEmailSending(false);
      setTimeout(() => setEmailStatus('idle'), 4000);
    }
  }

  const isComplianceReport =
    activeReport === 'tooling-cert-status' || activeReport === 'employee-training-log';

  function renderReport() {
    switch (activeReport) {
      case 'task-timesheet': return <TaskTimesheetReport filters={filters} period={activePeriod} onTotals={handleTaskTotals} />;
      case 'wo-timesheet': return <WoTimesheetReport filters={filters} period={activePeriod} />;
      case 'qa-task': return <QaTaskApprovalsReport filters={filters} period={activePeriod} />;
      case 'qa-wo': return <QaWoReport filters={filters} period={activePeriod} />;
      case 'ncr-log': return <NcrLogReport filters={filters} period={activePeriod} />;
      case 'ncr-dashboard': return <NcrProcessDashboard />;
      case 'inventory': return <InventoryReport filters={filters} period={activePeriod} />;
      case 'rec-ncr': return <RecNcrReport filters={filters} period={activePeriod} />;
      case 'actual-hours': return <ActualHoursReport filters={filters} period={activePeriod} />;
      case 'wo-tracker-hours': return <WoTrackerHoursReport filters={filters} period={activePeriod} refreshKey={woRefreshKey} />;
      case 'qa-approvals': return <QaTaskApprovalsReport filters={filters} period={activePeriod} />;
      case 'rec-inspection': return <RecInspectionReport filters={filters} period={activePeriod} />;
      case 'stockroom-movement': return <StockroomMovementReport filters={filters} period={activePeriod} />;
      case 'qa-activities': return <QaActivitiesReport filters={filters} period="daily" />;
      case 'tooling-cert-status': return <ToolingCertStatusReport />;
      case 'employee-training-log': return <EmployeeTrainingLogReport />;
      case 'ncr-form': return <NcrFormReport />;
      case 'wo-form': return <WoFormReport />;
      case 'team-hours-rollup': return <TeamHoursRollupReport filters={filters} period={activePeriod} />;
      case 'pir-book': return <PirBookLinkCard />;
      default: return <PlaceholderReport label={activeReportDef.label} />;
    }
  }

  const PERIODS: { id: PeriodId; label: string }[] = [
    { id: 'daily', label: 'Daily' },
    { id: 'last7', label: 'Last 7 Days' },
    { id: 'weekly', label: 'This Week' },
    { id: 'cum-monthly', label: 'Cum Monthly' },
    { id: 'cum-yearly', label: 'Cum Yearly' },
  ];

  const NAV_GROUPS = [
    { group: 'Timesheet', ids: ['task-timesheet', 'wo-timesheet', 'actual-hours', 'team-hours-rollup', ...(woTemplateEnabled ? ['wo-tracker-hours'] : [])] },
    { group: 'QA', ids: ['qa-task', 'ncr-log', 'ncr-dashboard', 'qa-activities'] },
    { group: 'Receiving', ids: ['rec-ncr', 'rec-inspection', 'inventory', 'stockroom-movement'] },
    { group: 'Compliance', ids: ['tooling-cert-status', 'employee-training-log'] },
    { group: 'Forms', ids: ['ncr-form', 'wo-form'] },
    { group: 'Build Records', ids: ['pir-book'] },
  ] as { group: string; ids: string[] }[];

  const DASH_LINKS = [
    { label: 'Looker G-Dash', href: 'https://datastudio.google.com/embed/reporting/bac9b50d-7638-4113-abdc-05bec4d9d9a9/page/dQAuF?rm=minimal', color: 'hsl(var(--primary))', external: true },
    { label: 'Pulse Dash', href: '/metrics', color: 'hsl(var(--portal-status-amber))', external: false },
    { label: 'G-Dash Monitor', href: '/gdash', color: 'hsl(var(--portal-status-green))', external: false },
    { label: 'KPIs-Dash', href: '/kpis-dash', color: 'hsl(var(--portal-status-blue))', external: false },
    { label: 'Looker Metrics', href: 'https://datastudio.google.com/reporting/4a5924f7-1294-4c35-8e24-64409b17a977', color: 'hsl(var(--portal-status-amber))', external: true },
  ] as { label: string; href: string; color: string; external: boolean }[];

  return (
    <div
      className="flex flex-col min-h-screen pt-3"
      style={{
        background: 'hsl(var(--background))',
        overflow: 'hidden',
      }}
    >
      {/* ── Header bar ── */}
      <div
        className="flex items-center justify-between pl-4 pr-3 shrink-0"
        style={{
          height: '46px',
          background: 'hsl(var(--card))',
          borderBottom: '1px solid hsl(var(--primary) / 0.25)',
        }}
      >
        {/* Left: logo + label */}
        <span className="flex items-center gap-3 shrink-0">
          <img src="/airo-assets/images/logo/horizontal" alt="ShopTrack 360" className="h-5 w-auto object-contain" />
          <span className="text-[9px] tracking-[0.3em] uppercase font-mono" style={{ color: 'hsl(var(--primary) / 0.5)' }}>|</span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'hsl(var(--portal-status-green))' }} />
            <span className="text-[10px] tracking-[0.28em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--primary))' }}>Reports</span>
          </span>
        </span>
        {/* Right: ← Workspace */}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'hsl(var(--foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)'; }}
          >
            ← Workspace
          </button>
        )}
      </div>

      {/* ── Dashboard links sub-bar ── */}
      <div
        className="flex items-center gap-4 px-5 shrink-0 flex-wrap"
        style={{
          height: '36px',
          background: 'hsl(var(--card) / 0.6)',
          borderBottom: '1px solid hsl(var(--primary) / 0.12)',
        }}
      >
        {DASH_LINKS.map(({ label, href, color, external }) => (
          external ? (
            <a key={label} href={href} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1 text-[9px] font-mono font-semibold tracking-[0.1em] uppercase whitespace-nowrap transition-opacity hover:opacity-100 opacity-70"
              style={{ color }}>
              <ExternalLink size={9} />{label}
            </a>
          ) : (
            <button key={label} type="button" onClick={() => navigate(href)}
              className="flex items-center gap-1 text-[9px] font-mono font-semibold tracking-[0.1em] uppercase whitespace-nowrap transition-opacity hover:opacity-100 opacity-70"
              style={{ color }}>
              <ExternalLink size={9} />{label}
            </button>
          )
        ))}
      </div>

      {/* ── Body: left nav sidebar + right content ── */}
      <div className="flex flex-1 overflow-hidden" style={{ minHeight: 0, height: 'calc(100vh - 82px)' }}>

        {/* ── Left nav sidebar ── */}
        <div
          className="flex flex-col shrink-0 overflow-y-auto"
          style={{ width: '196px', background: 'hsl(var(--card))', borderRight: '1px solid hsl(var(--primary) / 0.15)' }}
        >
          {shortcutMode && (
            <button type="button" onClick={() => setShortcutMode(false)}
              className="flex items-center gap-1.5 mx-3 mt-3 mb-1 px-2 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-colors"
              style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)'; e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}>
              ← All Reports
            </button>
          )}
          {NAV_GROUPS.map(({ group, ids }) => (
            <div key={group} className="px-3 pt-4 pb-1">
              <p className="text-[8px] tracking-[0.25em] uppercase font-mono mb-1.5 px-1" style={{ color: 'hsl(var(--portal-status-amber))' }}>{group}</p>
              {ids.map((id) => {
                const def = REPORTS.find((r) => r.id === id);
                if (!def) return null;
                const { label, Icon } = def;
                const isActive = activeReport === id;
                return (
                  <button key={id} type="button"
                    onClick={() => { setActiveReport(id as ReportId); setShortcutMode(false); if (id !== 'task-timesheet') setTaskTotals(null); }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-sm text-left mb-0.5 transition-colors"
                    style={{
                      background: isActive ? 'hsl(var(--primary) / 0.15)' : 'transparent',
                      border: isActive ? '1px solid hsl(var(--primary) / 0.5)' : '1px solid transparent',
                      color: isActive ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                    }}
                    onMouseEnter={(e) => { if (!isActive) { e.currentTarget.style.background = 'hsl(var(--primary) / 0.07)'; e.currentTarget.style.color = 'hsl(var(--foreground))'; } }}
                    onMouseLeave={(e) => { if (!isActive) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; } }}>
                    <Icon size={10} strokeWidth={2} className="shrink-0" />
                    <span className="text-[9px] font-mono font-semibold tracking-[0.04em] uppercase leading-tight">{label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* ── Right content column ── */}
        <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden">

          {/* Filters */}
          <div className="pl-4 pr-5 py-3 border-b shrink-0"
            style={{ background: 'hsl(var(--card) / 0.5)', borderColor: 'hsl(var(--primary) / 0.15)' }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[9px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--foreground))' }}>Filters</span>
              {hasAnyFilter && (
                <button type="button" onClick={clearAll}
                  className="text-[9px] font-mono px-2 py-0.5 rounded-sm"
                  style={{ color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.4)' }}>
                  Clear All
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {activeReportDef.filters.includes('date') && (
                <div className="col-span-3 flex items-center gap-3">
                  <label className="text-[9px] font-mono uppercase tracking-[0.22em] font-semibold shrink-0" style={{ color: 'hsl(var(--primary))' }}>Date</label>
                  <div className="flex items-center gap-2 rounded-sm px-2 py-1"
                    style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.35)', minHeight: '32px' }}>
                    <input type="date" value={filters.date}
                      onChange={(e) => setFilters((f) => ({ ...f, date: e.target.value }))}
                      className="bg-transparent text-[10px] font-mono outline-none"
                      style={{ color: 'hsl(var(--foreground))' }} />
                    {filters.date && (
                      <button type="button" onClick={() => setFilters((f) => ({ ...f, date: '' }))}
                        className="opacity-60 hover:opacity-100 transition-opacity" aria-label="Clear date">
                        <X size={9} style={{ color: 'hsl(var(--portal-status-red))' }} />
                      </button>
                    )}
                  </div>
                </div>
              )}
              {activeReportDef.filters.includes('sn') && <ChipInput label="Aircraft S/N" chips={filters.sn} onAdd={(v) => addChip('sn', v)} onRemove={(v) => removeChip('sn', v)} onClear={() => clearField('sn')} placeholder="e.g. QF-2001" suggestions={snSuggestions} />}
              {activeReportDef.filters.includes('task') && <ChipInput label="Task #" chips={filters.task} onAdd={(v) => addChip('task', v)} onRemove={(v) => removeChip('task', v)} onClear={() => clearField('task')} placeholder="e.g. QD-400-0001" suggestions={taskSuggestions} />}
              {activeReportDef.filters.includes('wo') && <ChipInput label="Work Order #" chips={filters.wo} onAdd={(v) => addChip('wo', v)} onRemove={(v) => removeChip('wo', v)} onClear={() => clearField('wo')} placeholder="e.g. WO-2201" suggestions={woSuggestions} />}
              {activeReportDef.filters.includes('po') && <ChipInput label="PO / Kits" chips={filters.po} onAdd={(v) => addChip('po', v)} onRemove={(v) => removeChip('po', v)} onClear={() => clearField('po')} placeholder="e.g. PO-8801" />}
              {productLines.length > 0 && (activeReportDef.filters.includes('sn') || activeReportDef.filters.includes('wo')) && (
                <div className="flex flex-col gap-1">
                  <label className="text-[9px] font-mono uppercase tracking-[0.22em] font-semibold" style={{ color: 'hsl(var(--primary))' }}>Model / MRO</label>
                  <div className="relative rounded-sm" style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.35)', minHeight: '32px' }}>
                    <select
                      value={lineFilter}
                      onChange={(e) => {
                        setLineFilter(e.target.value);
                        setFilters((f) => ({ ...f, line: e.target.value }));
                      }}
                      className="w-full h-full bg-transparent text-[10px] font-mono outline-none px-2 py-1 pr-6 appearance-none"
                      style={{ color: lineFilter ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))', cursor: 'pointer' }}
                    >
                      <option value="" disabled style={{ background: 'hsl(var(--background))', color: 'hsl(var(--muted-foreground))' }}>e.g. QF-400</option>
                      {activeReport === 'wo-tracker-hours' && (
                        <option value="MRO" style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>MRO</option>
                      )}
                      {productLines.map(pl => (
                        <option key={pl} value={pl} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>{pl}</option>
                      ))}
                    </select>
                    {lineFilter && (
                      <button type="button"
                        onClick={() => { setLineFilter(''); setFilters((f) => ({ ...f, line: '' })); }}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100 transition-opacity"
                        aria-label="Clear product line filter">
                        <X size={9} style={{ color: 'hsl(var(--portal-status-red))' }} />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            {hasAnyFilter && <span className="text-[9px] font-mono mt-1 block" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>Filtered</span>}
          </div>

          {/* Data panel header */}
          <div className="flex items-center justify-between pl-4 pr-5 py-2 border-b gap-3 shrink-0"
            style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.12)' }}>
            <span className="text-[10px] font-mono font-semibold tracking-[0.08em] uppercase shrink-0" style={{ color: 'hsl(var(--foreground))' }}>
              {activeReportDef.label}
            </span>
            {isComplianceReport && (
              <button type="button" onClick={sendComplianceReport} disabled={emailSending}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-[9px] font-mono font-semibold tracking-[0.08em] uppercase transition-all duration-150 shrink-0"
                style={{
                  background: emailStatus === 'sent' ? 'hsl(var(--portal-status-green) / 0.15)' : emailStatus === 'error' ? 'hsl(var(--destructive) / 0.12)' : 'hsl(var(--primary) / 0.08)',
                  border: emailStatus === 'sent' ? '1px solid hsl(var(--portal-status-green) / 0.5)' : emailStatus === 'error' ? '1px solid hsl(var(--destructive) / 0.5)' : '1px solid hsl(var(--primary) / 0.25)',
                  color: emailStatus === 'sent' ? 'hsl(var(--portal-status-green))' : emailStatus === 'error' ? 'hsl(var(--destructive))' : 'hsl(var(--primary) / 0.7)',
                  opacity: emailSending ? 0.6 : 1, cursor: emailSending ? 'not-allowed' : 'pointer',
                }}>
                <Mail size={10} strokeWidth={2} className="shrink-0" />
                {emailSending ? 'Sending…' : emailStatus === 'sent' ? 'Sent ✓' : emailStatus === 'error' ? 'Failed ✗' : 'Email Report'}
              </button>
            )}
            {activeReport === 'task-timesheet' && taskTotals && (
              <div className="flex items-center gap-4 text-[10px] font-mono shrink-0">
                <span className="font-bold tracking-[0.06em] uppercase" style={{ color: 'hsl(var(--primary))' }}>Total</span>
                <span className="tabular-nums" style={{ color: 'hsl(var(--portal-status-green))' }}>Std: <strong>{taskTotals.std.toFixed(2)}h</strong></span>
                {taskTotals.rwk > 0 && <span className="tabular-nums" style={{ color: 'hsl(var(--portal-status-amber))' }}>Rework: <strong>{taskTotals.rwk.toFixed(2)}h</strong></span>}
                <span className="tabular-nums font-bold" style={{ color: 'hsl(var(--foreground))' }}>Combined: {taskTotals.all.toFixed(2)}h</span>
                <span className="tabular-nums" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>{taskTotals.count} {taskTotals.count === 1 ? 'entry' : 'entries'}</span>
              </div>
            )}
            <div className="flex items-center gap-1 ml-auto">
              {activeReport === 'wo-tracker-hours' && (
                <button type="button" onClick={handleWoRefresh}
                  className="flex items-center gap-1 px-2 py-1 rounded-sm text-[9px] font-mono font-semibold tracking-[0.06em] uppercase transition-all duration-150 shrink-0"
                  style={{
                    background: 'hsl(var(--primary) / 0.08)',
                    border: '1px solid hsl(var(--primary) / 0.25)',
                    color: 'hsl(var(--primary) / 0.7)',
                    opacity: woRefreshing ? 0.5 : 1,
                  }}>
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={woRefreshing ? 'animate-spin' : ''}>
                    <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
                    <path d="M21 3v5h-5" />
                    <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
                    <path d="M8 16H3v5" />
                  </svg>
                  {woRefreshing ? 'Refreshing…' : 'Refresh'}
                </button>
              )}
              {activeReport === 'qa-activities' ? (
                <TodayDateBadge />
              ) : PERIODS.map(({ id, label }) => {
                const isActive = activePeriod === id;
                return (
                  <button key={id} type="button" onClick={() => setActivePeriod(id)}
                    className="px-2.5 py-1 rounded-sm text-[9px] font-mono font-semibold tracking-[0.08em] uppercase transition-all duration-150"
                    style={{
                      background: isActive ? 'hsl(var(--primary) / 0.18)' : 'transparent',
                      border: isActive ? '1px solid hsl(var(--primary) / 0.6)' : '1px solid hsl(var(--primary) / 0.18)',
                      color: isActive ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.45)',
                    }}>
                    {label}
                  </button>
                );
              })}
            </div>
            {hasAnyFilter && <span className="text-[9px] font-mono shrink-0" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>Filtered</span>}
          </div>

          {/* Data area — reports that have a totals bar manage their own internal scroll */}
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div className="flex-1 flex flex-col min-h-0 overflow-hidden" key={`${activeReport}-${activePeriod}-${filters.line}`}
                initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                transition={{ duration: 0.15, ease: 'easeOut' as const }}>
                {renderReport()}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between pl-4 pr-5 py-2 border-t shrink-0"
            style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--card))' }}>
            <span className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}>
              12 reports · auto-refresh 30s
            </span>
            <span className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}>
              Editing disabled
            </span>
          </div>

        </div>{/* end right content column */}
      </div>{/* end body row */}
    </div>
  );
}
