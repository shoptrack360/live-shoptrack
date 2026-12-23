import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import WoLibraryReadModal from '../components/wo-library/WoLibraryReadModal';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Kpis {
  open: number;
  inProgress: number;
  qaPending: number;
  closedThisMonth: number;
  total: number;
  clientTotal: number;
}

interface WoRow {
  id: number;
  _source?: 'mro' | 'client';
  woNumber: string;
  workOrderNumber?: string | null;
  woStatus: string;
  aircraftSN: string | null;
  assemblyNumber: string | null;
  assemblyRevLevel?: string | null;
  taskNumber: string | null;
  woDescription: string | null;
  initiatedBy: string;
  mroManager: string | null;
  plannedDate: string | null;
  targetCompletionDate: string | null;
  estimatedHours: string | null;
  actualHours: string | null;
  currentStep: number;
  step1SignedBy: string | null;
  step2SignedBy: string | null;
  step3SignedBy: string | null;
  step4SignedBy: string | null;
  step5SignedBy: string | null;
  step6SignedBy: string | null;
  step7SignedBy: string | null;
  qa1Result: string | null;
  qaFinalResult: string | null;
  createdAt: string | null;
}

interface TsRow {
  id: number;
  woNumber?: string | null;
  woType?: string | null;
  logId?: string | null;
  name: string;
  stampNumber: string;
  workOrder: string;
  stepNumber: string;
  rework: boolean;
  dateTimeIn: string;
  dateTimeOut: string | null;
  totalHours: string | null;
  status: string;
  woStatus: string | null;
  aircraftSN: string | null;
  woDescription: string | null;
}

interface StepRow {
  id: number;
  woId: number;
  woType?: string | null;
  stepNumber: number;
  title: string;
  description: string | null;
  team: string | null;
  estimatedHours: number | null;
  status: string;
  assignedTo: string | null;
  notes: string | null;
  woNumber: string;
  woStatus: string | null;
  aircraftSN: string | null;
  woDescription: string | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function statusColor(s: string): string {
  if (s === 'CLOSED') return 'hsl(var(--portal-status-green))';
  if (s === 'RELEASED') return 'hsl(var(--secondary))';
  if (s === 'CLIENT') return 'hsl(var(--accent))';
  if (s === 'CLIENT-INACTIVE') return 'hsl(var(--muted-foreground))';
  if (s === 'PLANNING') return 'hsl(var(--warning))';
  return 'hsl(var(--muted-foreground))';
}

function statusBg(s: string): string {
  if (s === 'CLOSED') return 'hsl(var(--portal-status-green) / 0.1)';
  if (s === 'RELEASED') return 'hsl(var(--secondary) / 0.1)';
  if (s === 'PLANNING') return 'hsl(var(--warning) / 0.1)';
  if (s === 'CLIENT') return 'hsl(var(--accent) / 0.1)';
  return 'hsl(var(--muted) / 0.5)';
}

function fmtDate(d: string | null): string {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  catch { return d; }
}

function fmtDateTime(d: string | null): string {
  if (!d) return '—';
  try { return new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return d; }
}

function sigProgress(wo: WoRow): string {
  const steps = [wo.step1SignedBy, wo.step2SignedBy, wo.step3SignedBy, wo.step4SignedBy,
                 wo.step5SignedBy, wo.step6SignedBy, wo.step7SignedBy];
  const done = steps.filter(Boolean).length;
  return `${done}/7`;
}

// ── Reticle corner ────────────────────────────────────────────────────────────

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const base = 'absolute w-3 h-3 pointer-events-none';
  const pos = corner === 'tl' ? 'top-0 left-0 border-t border-l'
    : corner === 'tr' ? 'top-0 right-0 border-t border-r'
    : corner === 'bl' ? 'bottom-0 left-0 border-b border-l'
    : 'bottom-0 right-0 border-b border-r';
  return <div className={`${base} ${pos}`} style={{ borderColor: 'hsl(var(--primary) / 0.4)' }} />;
}

// ── KPI Card ──────────────────────────────────────────────────────────────────

function KpiCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="relative rounded-sm p-4 flex flex-col gap-1"
      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
      <span className="text-2xl font-bold font-mono" style={{ color }}>{value}</span>
      <span className="text-[10px] uppercase tracking-widest font-semibold"
        style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
    </div>
  );
}

// ── Status badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const label = status === 'CLIENT' || status === 'CLIENT-INACTIVE' ? 'MRP' : status;
  return (
    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider"
      style={{ background: statusBg(status), color: statusColor(status), border: `1px solid ${statusColor(status)}33` }}>
      {label}
    </span>
  );
}

// ── Work Orders tab ───────────────────────────────────────────────────────────

function WorkOrdersTab({ rows, loading }: { rows: WoRow[]; loading: boolean }) {
  const [statusFilter, setStatusFilter] = useState<string>('OPEN');
  const [readModal, setReadModal] = useState<{ id: number; woNumber: string } | null>(null);
  const statuses = ['OPEN', 'PLANNING', 'CLOSED'];

  const filtered = statusFilter === 'PLANNING'
    ? rows.filter(r => r.woStatus === 'PLANNING' || r.woStatus === 'RELEASED')
    : statusFilter === 'MRP'
      ? rows.filter(r => r._source === 'client')
      : rows.filter(r => r.woStatus === statusFilter);

  if (loading) return <LoadingMsg />;

  return (
    <div className="flex flex-col gap-4">
      {/* Status filter chips */}
      <div className="flex gap-1.5 flex-wrap">
        {statuses.map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className="px-3 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider transition-all"
            style={{
              background: statusFilter === s ? 'hsl(var(--primary))' : 'hsl(var(--muted) / 0.5)',
              color: statusFilter === s ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
              border: '1px solid hsl(var(--border) / 0.3)',
            }}>
            {s}
          </button>
        ))}
        <span className="ml-auto text-xs font-mono self-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {filtered.length} WO{filtered.length !== 1 ? 's' : ''}
        </span>
      </div>

      {filtered.length === 0 && <EmptyMsg msg="No work orders match this filter" />}

      {readModal && (
        <WoLibraryReadModal
          woId={readModal.id}
          woNumber={readModal.woNumber}
          onClose={() => setReadModal(null)}
        />
      )}

      {filtered.map(wo => (
        <div key={wo.id} className="relative rounded-sm p-4"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
          <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
          <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold font-mono text-sm"
                style={{ color: wo._source === 'client' ? 'hsl(var(--accent))' : 'hsl(var(--secondary))' }}>
                {wo.woNumber}
              </span>
              {wo._source === 'client' && (
                <span className="text-[9px] font-semibold uppercase tracking-widest px-1.5 py-0.5 rounded"
                  style={{ background: 'hsl(var(--accent) / 0.15)', color: 'hsl(var(--accent))' }}>
                  MRP
                </span>
              )}
              {wo.aircraftSN && <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>A/C {wo.aircraftSN}</span>}
              {wo.taskNumber && <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Task {wo.taskNumber}</span>}
            </div>
            <StatusBadge status={wo.woStatus ?? 'OPEN'} />
          </div>
          {wo.woDescription && (
            <p className="text-xs mb-3" style={{ color: 'hsl(var(--foreground))' }}>{wo.woDescription}</p>
          )}
          {wo._source === 'client' ? (
            /* Client MRP WO — no steps, no signatures */
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono">
              <span style={{ color: 'hsl(var(--muted-foreground))' }}>WO Number</span>
              <span style={{ color: 'hsl(var(--foreground))' }}>{wo.woNumber}</span>
              <span style={{ color: 'hsl(var(--muted-foreground))' }}>MRP Source</span>
              <span style={{ color: 'hsl(var(--foreground))' }}>{wo.initiatedBy}</span>
              <span style={{ color: 'hsl(var(--muted-foreground))' }}>Rev Level</span>
              <span style={{ color: 'hsl(var(--foreground))' }}>{wo.assemblyRevLevel ?? '—'}</span>
              <span style={{ color: 'hsl(var(--muted-foreground))' }}>Imported</span>
              <span style={{ color: 'hsl(var(--foreground))' }}>{fmtDate(wo.createdAt)}</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-1 text-xs font-mono mb-3">
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>Initiated By</span>
                <span style={{ color: 'hsl(var(--foreground))' }}>{wo.initiatedBy}</span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>MRO Manager</span>
                <span style={{ color: 'hsl(var(--foreground))' }}>{wo.mroManager ?? '—'}</span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>Planned Date</span>
                <span style={{ color: 'hsl(var(--foreground))' }}>{fmtDate(wo.plannedDate)}</span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>Target Completion</span>
                <span style={{ color: 'hsl(var(--foreground))' }}>{fmtDate(wo.targetCompletionDate)}</span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>Est. Hours</span>
                <span style={{ color: 'hsl(var(--foreground))' }}>{wo.estimatedHours ?? '—'}</span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>Actual Hours</span>
                <span style={{ color: 'hsl(var(--foreground))' }}>{wo.actualHours ?? '—'}</span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>Signatures</span>
                <span style={{ color: 'hsl(var(--foreground))' }}>{sigProgress(wo)}</span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>QA Inspection</span>
                <span style={{ color: wo.qa1Result === 'APPROVED' ? 'hsl(var(--portal-status-green))' : wo.qa1Result === 'REJECTED' ? 'hsl(var(--destructive))' : 'hsl(var(--muted-foreground))' }}>
                  {wo.qa1Result ?? 'Pending'}
                </span>
              </div>
              {/* Read WO button — only for RELEASED/CLOSED WOs that have a full WO form */}
              {(wo.woStatus === 'RELEASED' || wo.woStatus === 'CLOSED') && (
                <button
                  type="button"
                  onClick={() => setReadModal({ id: wo.id, woNumber: wo.woNumber })}
                  className="text-[10px] font-mono font-semibold px-3 py-1 rounded transition-opacity hover:opacity-80"
                  style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
                >
                  📄 Read / Print WO
                </button>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Timesheet tab ─────────────────────────────────────────────────────────────

function TimesheetTab({ rows, loading }: { rows: TsRow[]; loading: boolean }) {
  if (loading) return <LoadingMsg />;
  if (rows.length === 0) return <EmptyMsg msg="No timesheet entries found for MRO work orders" />;

  return (
    <div className="overflow-x-auto rounded-sm" style={{ border: '1px solid hsl(var(--primary) / 0.15)' }}>
      <table className="w-full text-xs font-mono border-collapse">
        <thead>
          <tr style={{ background: 'hsl(var(--muted) / 0.5)', borderBottom: '1px solid hsl(var(--border) / 0.3)' }}>
            {['Type', 'WO # (360)', 'WO # (Client)', 'Tech', 'Stamp', 'Step', 'Date In', 'Date Out', 'Hours', 'Rework', 'Status'].map((h, i, arr) => (
              <th key={h} className={['px-3 py-2 text-left text-[10px] uppercase tracking-wider', i === arr.length - 1 ? 'pr-6' : ''].join(' ')}
                style={{ color: 'hsl(var(--muted-foreground))' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} style={{
              background: i % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted) / 0.2)',
              borderBottom: '1px solid hsl(var(--border) / 0.1)',
            }}>
              <td className="px-3 py-2">
                <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded"
                  style={{ background: r.woType === 'mro' ? 'hsl(var(--accent) / 0.15)' : 'hsl(var(--secondary) / 0.15)', color: r.woType === 'mro' ? 'hsl(var(--accent))' : 'hsl(var(--secondary))' }}>
                  {r.woType?.toUpperCase() ?? '—'}
                </span>
              </td>
              <td className="px-3 py-2" style={{ color: 'hsl(var(--primary))' }}>{r.woNumber ?? '—'}</td>
              <td className="px-3 py-2" style={{ color: 'hsl(var(--secondary))' }}>{r.workOrder}</td>
              <td className="px-3 py-2" style={{ color: 'hsl(var(--foreground))' }}>{r.name}</td>
              <td className="px-3 py-2" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.stampNumber}</td>
              <td className="px-3 py-2" style={{ color: 'hsl(var(--foreground))' }}>{r.stepNumber}</td>
              <td className="px-3 py-2" style={{ color: 'hsl(var(--foreground))' }}>{fmtDateTime(r.dateTimeIn)}</td>
              <td className="px-3 py-2" style={{ color: 'hsl(var(--muted-foreground))' }}>{fmtDateTime(r.dateTimeOut)}</td>
              <td className="px-3 py-2 font-bold" style={{ color: 'hsl(var(--primary))' }}>
                {r.totalHours ? parseFloat(r.totalHours).toFixed(2) : '—'}
              </td>
              <td className="px-3 py-2" style={{ color: r.rework ? 'hsl(var(--warning))' : 'hsl(var(--muted-foreground))' }}>
                {r.rework ? 'Yes' : 'No'}
              </td>
              <td className="px-3 py-2 pr-6">
                <StatusBadge status={r.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── QA Approvals tab ──────────────────────────────────────────────────────────

function QaApprovalsTab({ rows, loading }: { rows: WoRow[]; loading: boolean }) {
  if (loading) return <LoadingMsg />;

  const qaRows = rows.filter(r => r.step5SignedBy || r.step6SignedBy || r.qa1Result || r.qaFinalResult);
  if (qaRows.length === 0) return <EmptyMsg msg="No QA sign-offs recorded yet" />;

  return (
    <div className="flex flex-col gap-3">
      {qaRows.map(wo => (
        <div key={wo.id} className="relative rounded-sm p-4"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--role-qa) / 0.25)' }}>
          <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
          <div className="flex items-center gap-3 flex-wrap mb-3">
            <span className="font-bold font-mono text-sm" style={{ color: 'hsl(var(--secondary))' }}>{wo.woNumber}</span>
            {wo.aircraftSN && <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>A/C {wo.aircraftSN}</span>}
            <StatusBadge status={wo.woStatus ?? 'OPEN'} />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-1 text-xs font-mono">
            <span style={{ color: 'hsl(var(--muted-foreground))' }}>Sec 5 — QA Inspection</span>
            <span style={{ color: wo.qa1Result === 'APPROVED' ? 'hsl(var(--portal-status-green))' : wo.qa1Result === 'REJECTED' ? 'hsl(var(--destructive))' : 'hsl(var(--muted-foreground))' }}>
              {wo.qa1Result ?? 'Pending'}
            </span>
            <span style={{ color: 'hsl(var(--muted-foreground))' }}>Signed By</span>
            <span style={{ color: 'hsl(var(--foreground))' }}>{wo.step5SignedBy ?? '—'}</span>
            <span style={{ color: 'hsl(var(--muted-foreground))' }}>Sec 6 — Final Sign-Off</span>
            <span style={{ color: wo.qaFinalResult === 'APPROVED' ? 'hsl(var(--portal-status-green))' : wo.qaFinalResult === 'REJECTED' ? 'hsl(var(--destructive))' : 'hsl(var(--muted-foreground))' }}>
              {wo.qaFinalResult ?? 'Pending'}
            </span>
            <span style={{ color: 'hsl(var(--muted-foreground))' }}>Signed By</span>
            <span style={{ color: 'hsl(var(--foreground))' }}>{wo.step6SignedBy ?? '—'}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Steps tab ─────────────────────────────────────────────────────────────────

function StepsTab({ rows, loading }: { rows: StepRow[]; loading: boolean }) {
  if (loading) return <LoadingMsg />;
  if (rows.length === 0) return <EmptyMsg msg="No planned steps found — steps are authored in the WO Planning Package" />;

  // Group by WO
  const grouped: Record<string, StepRow[]> = {};
  for (const r of rows) {
    if (!grouped[r.woNumber]) grouped[r.woNumber] = [];
    grouped[r.woNumber].push(r);
  }

  return (
    <div className="flex flex-col gap-4">
      {Object.entries(grouped).map(([woNum, steps]) => (
        <div key={woNum} className="relative rounded-sm overflow-hidden"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
          <div className="px-4 py-2 flex items-center gap-3"
            style={{ background: 'hsl(var(--muted) / 0.4)', borderBottom: '1px solid hsl(var(--border) / 0.2)' }}>
            <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded shrink-0"
              style={{ background: steps[0].woType === 'mro' ? 'hsl(var(--accent) / 0.15)' : 'hsl(var(--secondary) / 0.15)', color: steps[0].woType === 'mro' ? 'hsl(var(--accent))' : 'hsl(var(--secondary))' }}>
              {steps[0].woType?.toUpperCase() ?? '—'}
            </span>
            <span className="font-bold font-mono text-xs" style={{ color: 'hsl(var(--secondary))' }}>{woNum}</span>
            {steps[0].aircraftSN && <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>A/C {steps[0].aircraftSN}</span>}
            <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{steps.length} step{steps.length !== 1 ? 's' : ''}</span>
            {steps[0].woStatus && <StatusBadge status={steps[0].woStatus} />}
          </div>
          <div className="divide-y" style={{ borderColor: 'hsl(var(--border) / 0.1)' }}>
            {steps.map(s => (
              <div key={s.id} className="px-4 py-3 flex items-start gap-3">
                <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded shrink-0 mt-0.5"
                  style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                  {s.stepNumber}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-0.5">
                    <span className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{s.title}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded"
                      style={{
                        background: s.status === 'completed' ? 'hsl(var(--portal-status-green) / 0.1)' : 'hsl(var(--muted) / 0.5)',
                        color: s.status === 'completed' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))',
                      }}>
                      {s.status}
                    </span>
                    {s.estimatedHours !== null && (
                      <span className="text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.estimatedHours}h est.</span>
                    )}
                  </div>
                  {s.description && (
                    <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.description}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Utility components ────────────────────────────────────────────────────────

function LoadingMsg() {
  return (
    <p className="text-xs font-mono text-center py-12" style={{ color: 'hsl(var(--muted-foreground))' }}>
      Loading…
    </p>
  );
}

function EmptyMsg({ msg }: { msg: string }) {
  return (
    <div className="text-center py-16 rounded-sm" style={{ border: '1px dashed hsl(var(--primary) / 0.2)' }}>
      <p className="text-sm font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{msg}</p>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

// ── WO Library tab ────────────────────────────────────────────────────────────

interface WoLibRow {
  id: number;
  woNumber: string;
  woType: string;
  woStatus: string;
  aircraftSN: string | null;
  assemblyNumber: string | null;
  woDescription: string | null;
  initiatedBy: string;
  plannedDate: string | null;
  targetCompletionDate: string | null;
  estimatedHours: string | null;
  step1SignedBy: string | null;
  step2SignedBy: string | null;
  step3SignedBy: string | null;
  step6SignedBy: string | null;
  step7SignedBy: string | null;
  createdAt: string | null;
}

function libStatusColor(s: string): string {
  if (s === 'CLOSED')   return 'hsl(var(--portal-status-green))';
  if (s === 'RELEASED') return 'hsl(var(--secondary))';
  return 'hsl(var(--muted-foreground))';
}

function WoLibraryTab() {
  const [wos, setWos] = useState<WoLibRow[]>([]);
  const [libLoading, setLibLoading] = useState(false);
  const [libError, setLibError] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'mfg' | 'mro'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'RELEASED' | 'CLOSED'>('all');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [readModal, setReadModal] = useState<{ id: number; woNumber: string } | null>(null);

  useEffect(() => {
    setLibLoading(true);
    fetch('/api/wo-library')
      .then(r => r.json() as Promise<{ wos: WoLibRow[] }>)
      .then(d => setWos(d.wos ?? []))
      .catch((e: unknown) => setLibError(String(e)))
      .finally(() => setLibLoading(false));
  }, []);

  const filtered = wos.filter(w => {
    if (typeFilter === 'mfg' && !w.woNumber.toUpperCase().startsWith('MFG-')) return false;
    if (typeFilter === 'mro' && !w.woNumber.toUpperCase().startsWith('MRO-')) return false;
    if (statusFilter !== 'all' && w.woStatus !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        w.woNumber.toLowerCase().includes(q) ||
        (w.aircraftSN ?? '').toLowerCase().includes(q) ||
        (w.assemblyNumber ?? '').toLowerCase().includes(q) ||
        (w.woDescription ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const lbl = 'text-[9px] font-mono font-semibold uppercase tracking-[0.1em]';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search WO #, S/N, description…"
          className="text-xs font-mono px-3 py-1.5 rounded flex-1 min-w-[160px]"
          style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--border) / 0.3)', color: 'hsl(var(--foreground))' }}
        />
        <div className="flex items-center gap-0.5 p-0.5 rounded" style={{ background: 'hsl(var(--muted) / 0.4)' }}>
          {(['all', 'mfg', 'mro'] as const).map(t => (
            <button key={t} onClick={() => setTypeFilter(t)}
              className="px-2 py-1 rounded text-[9px] font-mono font-semibold uppercase tracking-wide transition-all"
              style={{ background: typeFilter === t ? 'hsl(var(--primary))' : 'transparent', color: typeFilter === t ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))' }}
            >{t === 'all' ? 'All' : t.toUpperCase()}</button>
          ))}
        </div>
        <div className="flex items-center gap-0.5 p-0.5 rounded" style={{ background: 'hsl(var(--muted) / 0.4)' }}>
          {(['all', 'RELEASED', 'CLOSED'] as const).map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className="px-2 py-1 rounded text-[9px] font-mono font-semibold uppercase tracking-wide transition-all"
              style={{ background: statusFilter === s ? 'hsl(var(--primary))' : 'transparent', color: statusFilter === s ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))' }}
            >{s === 'all' ? 'All Status' : s}</button>
          ))}
        </div>
        <span className="text-[9px] font-mono ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>{filtered.length} WOs</span>
      </div>

      {libLoading && <p className="text-xs font-mono py-4 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>}
      {libError  && <p className="text-xs font-mono py-4 text-center" style={{ color: 'hsl(var(--destructive))' }}>{libError}</p>}
      {!libLoading && !libError && filtered.length === 0 && (
        <p className="text-xs font-mono py-4 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No work orders found.</p>
      )}

      {readModal && (
        <WoLibraryReadModal
          woId={readModal.id}
          woNumber={readModal.woNumber}
          onClose={() => setReadModal(null)}
        />
      )}

      {!libLoading && !libError && filtered.map(wo => {
        const isOpen = expanded === wo.id;
        const isMfg = wo.woNumber.toUpperCase().startsWith('MFG-');
        return (
          <div key={wo.id} className="rounded overflow-hidden" style={{ border: '1px solid hsl(var(--border) / 0.2)', background: 'hsl(var(--background))' }}>
            <button type="button" onClick={() => setExpanded(isOpen ? null : wo.id)}
              className="w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-white/5 transition-colors">
              <span className="font-mono font-bold text-xs min-w-[80px]" style={{ color: 'hsl(var(--primary))' }}>{wo.woNumber}</span>
              <span className="text-[8px] font-mono font-semibold px-1 py-0.5 rounded uppercase"
                style={{ background: isMfg ? 'hsl(var(--secondary) / 0.15)' : 'hsl(var(--accent) / 0.15)', color: isMfg ? 'hsl(var(--secondary))' : 'hsl(var(--accent))' }}>
                {isMfg ? 'MFG' : 'MRO'}
              </span>
              <span className="text-[8px] font-mono font-semibold px-1 py-0.5 rounded uppercase"
                style={{ background: `${libStatusColor(wo.woStatus)}22`, color: libStatusColor(wo.woStatus), border: `1px solid ${libStatusColor(wo.woStatus)}44` }}>
                {wo.woStatus}
              </span>
              <span className="flex-1 text-xs font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {wo.woDescription ?? (wo.assemblyNumber ?? wo.aircraftSN ?? '—')}
              </span>
              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{isOpen ? '▲' : '▼'}</span>
            </button>
            {isOpen && (
              <div className="px-3 pb-3 pt-1 border-t" style={{ borderColor: 'hsl(var(--border) / 0.15)' }}>
                <div className="flex gap-2 mb-2">
                  <button
                    type="button"
                    onClick={() => setReadModal({ id: wo.id, woNumber: wo.woNumber })}
                    className="text-[10px] font-mono font-semibold px-3 py-1 rounded"
                    style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
                  >
                    📄 Read WO
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-2">
                  <div><p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>Initiated By</p><p className="text-xs font-mono mt-0.5">{wo.initiatedBy}</p></div>
                  <div><p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>{isMfg ? 'Assembly #' : 'Aircraft S/N'}</p><p className="text-xs font-mono mt-0.5">{isMfg ? (wo.assemblyNumber ?? '—') : (wo.aircraftSN ?? '—')}</p></div>
                  <div><p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>Planned Date</p><p className="text-xs font-mono mt-0.5">{fmtDate(wo.plannedDate)}</p></div>
                  <div><p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>Target Completion</p><p className="text-xs font-mono mt-0.5">{fmtDate(wo.targetCompletionDate)}</p></div>
                  <div><p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>Est. Hours</p><p className="text-xs font-mono mt-0.5">{wo.estimatedHours ?? '—'}</p></div>
                  <div className="col-span-2 sm:col-span-3"><p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>Description</p><p className="text-xs font-mono mt-0.5 whitespace-pre-wrap">{wo.woDescription ?? '—'}</p></div>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-2 border-t" style={{ borderColor: 'hsl(var(--border) / 0.15)' }}>
                  {[
                    { label: 'Sec 1', val: wo.step1SignedBy },
                    { label: 'Sec 2', val: wo.step2SignedBy },
                    { label: 'Sec 3', val: wo.step3SignedBy },
                    { label: 'Sec 6', val: wo.step6SignedBy },
                    { label: 'Sec 7', val: wo.step7SignedBy },
                  ].map(({ label, val }) => (
                    <div key={label} className="flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-mono"
                      style={{ background: val ? 'hsl(var(--success) / 0.1)' : 'hsl(var(--muted) / 0.3)', border: `1px solid ${val ? 'hsl(var(--success) / 0.3)' : 'hsl(var(--border) / 0.2)'}` }}>
                      <span style={{ color: val ? 'hsl(var(--success))' : 'hsl(var(--muted-foreground))' }}>{val ? '✓' : '○'}</span>
                      <span style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
                      {val && <span className="font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{val}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

type Tab = 'work-orders' | 'timesheet' | 'qa' | 'steps' | 'wo-library';

export default function MroDashboardPage() {
  const navigate = useNavigate();
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [woRows, setWoRows] = useState<WoRow[]>([]);
  const [tsRows, setTsRows] = useState<TsRow[]>([]);
  const [stepRows, setStepRows] = useState<StepRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('work-orders');
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [kRes, woRes, tsRes, stRes] = await Promise.all([
        fetch('/api/mro/kpis'),
        fetch('/api/mro/work-orders'),
        fetch('/api/mro/timesheets'),
        fetch('/api/mro/steps'),
      ]);
      if (kRes.ok)  setKpis(await kRes.json() as Kpis);
      if (woRes.ok) setWoRows(await woRes.json() as WoRow[]);
      if (tsRes.ok) setTsRows(await tsRes.json() as TsRow[]);
      if (stRes.ok) setStepRows(await stRes.json() as StepRow[]);
      setLastRefresh(new Date());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'work-orders', label: 'Work Orders', count: woRows.length },
    { id: 'timesheet',   label: 'Timesheet',   count: tsRows.length },
    { id: 'qa',          label: 'QA Approvals', count: woRows.filter(r => r.step5SignedBy || r.step6SignedBy).length },
    { id: 'steps',       label: 'Steps',        count: stepRows.length },
    { id: 'wo-library',  label: 'WO Library' },
  ];

  return (
    <>
      <Helmet>
        <title>MRO WO Dashboard — ShopTrack 360</title>
        <meta name="description" content="MFG/MRO Work Order Dashboard — live status, timesheets, QA approvals, and step tracking." />
        <meta name="robots" content="noindex" />
      </Helmet>

      <main className="min-h-screen" style={{ background: 'hsl(var(--background))' }}>
        <div className="max-w-6xl mx-auto px-4 py-8">

          {/* Header */}
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}
            className="mb-8">
            <div className="flex items-center justify-between flex-wrap gap-3 mb-1">
              <div>
                <p className="text-[10px] tracking-[0.25em] uppercase font-mono mb-1">
                  <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
                  <span style={{ color: 'hsl(var(--accent))' }}>360</span>
                </p>
                <h1 className="text-2xl font-bold" style={{ color: 'hsl(var(--foreground))' }}>
                  MFG/MRO Work Order Dashboard
                </h1>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
                  className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all"
                  style={{ background: 'hsl(var(--muted) / 0.4)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.2)' }}>
                  ← Workspace
                </button>
                <button onClick={() => void load()}
                  className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all"
                  style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
                  ↻ Refresh
                </button>
              </div>
            </div>
            <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Last updated {lastRefresh.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              {kpis && <> · {kpis.total} MRO WOs</>}
            </p>
          </motion.div>

          {/* KPI Cards */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.05 }}
            className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
            <KpiCard label="Open" value={kpis?.open ?? 0} color="hsl(var(--muted-foreground))" />
            <KpiCard label="In Progress" value={kpis?.inProgress ?? 0} color="hsl(var(--secondary))" />
            <KpiCard label="QA Pending" value={kpis?.qaPending ?? 0} color="hsl(var(--warning))" />
            <KpiCard label="Closed This Month" value={kpis?.closedThisMonth ?? 0} color="hsl(var(--portal-status-green))" />
          </motion.div>

          {/* Tabs */}
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, delay: 0.1 }}>
            <div className="flex gap-1 mb-6 p-1 rounded-sm flex-wrap"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
              {tabs.map(t => (
                <button key={t.id} onClick={() => setActiveTab(t.id)}
                  className="flex-1 py-2 rounded-sm text-xs font-semibold tracking-wider uppercase transition-all duration-150 min-w-[80px]"
                  style={{
                    background: activeTab === t.id ? 'hsl(var(--primary))' : 'transparent',
                    color: activeTab === t.id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                  }}>
                  {t.label}{t.count !== undefined && t.count > 0 ? ` (${t.count})` : ''}
                </button>
              ))}
            </div>

            <AnimatePresence mode="wait">
              <motion.div key={activeTab}
                initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.18 }}>
                {activeTab === 'work-orders' && <WorkOrdersTab rows={woRows} loading={loading} />}
                {activeTab === 'timesheet'   && <TimesheetTab rows={tsRows} loading={loading} />}
                {activeTab === 'qa'          && <QaApprovalsTab rows={woRows} loading={loading} />}
                {activeTab === 'steps'       && <StepsTab rows={stepRows} loading={loading} />}
                {activeTab === 'wo-library' && <WoLibraryTab />}
              </motion.div>
            </AnimatePresence>
          </motion.div>

        </div>
      </main>
    </>
  );
}
