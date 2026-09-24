/**
 * WoWorkflow — 7-step WO Template workflow.
 *
 * Changes from original spec:
 *   Step 1 — WO Initiation: Task # removed. Fields: WO #, Aircraft S/N, Rev Level, Description.
 *   Step 2 — Planning Review: Material Certs removed. Fields: Scope Notes, Special Tooling,
 *             Estimated Hours, Planned Steps (up to 10).
 *   Step 3 — Parts & Materials: Fully optional — just a notes textarea, no required fields.
 *   Step 4 — Tech Execution: Renders each planned step from Step 2 as its own row.
 *             Each row: step description (read-only), tech notes (editable), tech stamp
 *             (auto from session), QA stamp (pulled live from wo_tracker + qa_inspections).
 *             No "Actual Hours" field.
 *   Step 5 — QA Inspection #1: Per-step results table pulled from qa_inspections for this WO.
 *             Each planned step shows its tracker QA result (APPROVED / REJECTED / PENDING).
 *             Overall result + notes + QA stamp still signed here.
 *   Steps 6 & 7 — unchanged.
 */
import { useState, useEffect, useCallback } from 'react';
import type { WoTemplate, WoSession, TrackerData, WoTrackerRow, QaInspRow } from './types';
import {
  WO_STEP_ROLE_GATES, WO_STEP_LABELS, WO_STEP_ROLE_LABELS,
  woStatusLabel, woStatusColor, formatDT,
} from './types';
import { openWoPrintView } from './WoTemplatePrintView';

interface Props {
  wo: WoTemplate;
  session: WoSession;
  onRefresh: (updated: WoTemplate) => void;
}

interface PlannedStep { seq: number; description: string; }
interface StepExecution { seq: number; description: string; techNotes: string; techStamp: string; qaStamp: string; }

// ── Colour helpers ────────────────────────────────────────────────────────────
function stepActiveColor(step: number): string {
  if (step === 1) return 'hsl(var(--portal-status-red, 0 72% 51%))';
  if (step <= 3)  return 'hsl(var(--portal-status-amber, 38 92% 50%))';
  if (step === 4) return 'hsl(var(--info, 210 100% 56%))';
  if (step <= 6)  return 'hsl(var(--primary))';
  return 'hsl(var(--success, 142 71% 45%))';
}

function stepSignedColor(step: number): string {
  if (step >= 6) return 'hsl(var(--success, 142 71% 45%))';
  if (step === 5) return 'hsl(var(--info, 210 100% 56%))';
  return 'hsl(var(--muted-foreground))';
}

// ── Stable sub-components ─────────────────────────────────────────────────────

function SectionHeader({
  step, label, roleLabel, signed, signedBy, signedAt, color,
}: {
  step: number; label: string; roleLabel: string;
  signed: boolean; signedBy: string | null; signedAt: string | null; color: string;
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 rounded-t-lg"
      style={{ background: color }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-white font-bold text-sm shrink-0">Step {step}</span>
        <span className="text-white text-sm opacity-90 truncate">— {label}</span>
        <span className="text-white text-xs opacity-70 hidden sm:inline shrink-0">({roleLabel})</span>
      </div>
      {signed && (
        <div className="text-white text-xs opacity-90 flex items-center gap-1.5 shrink-0">
          <span className="font-semibold">✓ {signedBy}</span>
          <span className="opacity-70 hidden sm:inline">{formatDT(signedAt)}</span>
        </div>
      )}
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {label}
      </label>
      {children}
    </div>
  );
}

function ReadonlyField({ value }: { value: string | null | undefined }) {
  return (
    <div
      className="rounded px-3 py-2 text-sm"
      style={{
        background: 'hsl(var(--muted) / 0.5)',
        color: 'hsl(var(--foreground))',
        border: '1px solid hsl(var(--border) / 0.2)',
        minHeight: '36px',
      }}
    >
      {value ?? '—'}
    </div>
  );
}

function inputStyle(locked: boolean): React.CSSProperties {
  return {
    background: locked ? 'hsl(var(--muted) / 0.5)' : 'hsl(var(--background))',
    border: '1px solid hsl(var(--border) / 0.4)',
    color: 'hsl(var(--foreground))',
    borderRadius: '4px',
    padding: '6px 10px',
    fontSize: '13px',
    width: '100%',
    outline: 'none',
  };
}

function textareaStyle(locked: boolean): React.CSSProperties {
  return { ...inputStyle(locked), minHeight: '80px', resize: 'vertical' as const };
}

// ── Section wrapper ───────────────────────────────────────────────────────────
function Section({ step, wo, children }: { step: number; wo: WoTemplate; children: React.ReactNode }) {
  const signed = !!(wo as unknown as Record<string, unknown>)[`step${step}SignedBy`];
  const active = wo.currentStep === step;
  let color: string;
  if (signed) color = stepSignedColor(step);
  else if (active) color = stepActiveColor(step);
  else color = 'hsl(var(--muted))';

  const signedBy = (wo as unknown as Record<string, string | null>)[`step${step}SignedBy`];
  const signedAt = (wo as unknown as Record<string, string | null>)[`step${step}SignedAt`];

  return (
    <div
      className="rounded-lg mb-4 overflow-hidden"
      style={{
        border: active ? `1px solid ${color}` : '1px solid hsl(var(--border) / 0.2)',
        opacity: !signed && !active ? 0.55 : 1,
      }}
    >
      <SectionHeader
        step={step}
        label={WO_STEP_LABELS[step]}
        roleLabel={WO_STEP_ROLE_LABELS[step]}
        signed={signed}
        signedBy={signedBy ?? null}
        signedAt={signedAt ?? null}
        color={signed ? stepSignedColor(step) : color}
      />
      <div className="p-4" style={{ background: 'hsl(var(--card))' }}>
        {children}
      </div>
    </div>
  );
}

// ── Sign button ───────────────────────────────────────────────────────────────
function SignButton({
  step, canSign, confirmStep, signing, signError,
  onRequestConfirm, onConfirm, onCancel, username,
}: {
  step: number; canSign: boolean; confirmStep: number | null;
  signing: boolean; signError: string;
  onRequestConfirm: (s: number) => void;
  onConfirm: (s: number) => void;
  onCancel: () => void;
  username: string;
}) {
  if (!canSign) return null;
  if (confirmStep === step) {
    return (
      <div
        className="mt-4 rounded-lg p-4 flex flex-col gap-3"
        style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border) / 0.3)' }}
      >
        <p className="text-sm font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
          Sign Step {step} as <span style={{ color: 'hsl(var(--primary))' }}>{username}</span>?
          {' '}This action is permanent and cannot be undone.
          {step === 7 && (
            <span className="block mt-1 text-xs font-normal" style={{ color: 'hsl(var(--muted-foreground))' }}>
              A compliance email will be sent automatically on close-out.
            </span>
          )}
        </p>
        {signError && <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>{signError}</p>}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onConfirm(step)}
            disabled={signing}
            className="px-4 py-2 rounded text-sm font-semibold"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: signing ? 0.6 : 1 }}
          >
            {signing ? 'Signing…' : 'Confirm & Sign'}
          </button>
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded text-sm"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }
  return (
    <button
      onClick={() => onRequestConfirm(step)}
      className="mt-4 px-5 py-2 rounded text-sm font-semibold"
      style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
    >
      Sign Step {step}
    </button>
  );
}

// ── Planned steps editor (Step 2) ─────────────────────────────────────────────
function PlannedStepsEditor({ value, onChange, locked }: { value: string; onChange: (v: string) => void; locked: boolean }) {
  let steps: PlannedStep[] = [];
  try { steps = JSON.parse(value) as PlannedStep[]; } catch { steps = []; }
  if (!steps.length) steps = [{ seq: 1, description: '' }];

  function update(idx: number, desc: string) {
    const next = steps.map((s, i) => i === idx ? { ...s, description: desc } : s);
    onChange(JSON.stringify(next));
  }
  function addStep() {
    if (steps.length >= 10) return;
    onChange(JSON.stringify([...steps, { seq: steps.length + 1, description: '' }]));
  }
  function removeStep(idx: number) {
    const next = steps.filter((_, i) => i !== idx).map((s, i) => ({ ...s, seq: i + 1 }));
    onChange(JSON.stringify(next));
  }

  if (locked) {
    return (
      <div className="flex flex-col gap-1">
        {steps.map(s => (
          <div key={s.seq} className="flex gap-2 text-sm" style={{ color: 'hsl(var(--foreground))' }}>
            <span className="shrink-0 font-mono text-xs pt-0.5 w-5 text-right" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.seq}.</span>
            <span>{s.description || '—'}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {steps.map((s, idx) => (
        <div key={s.seq} className="flex items-center gap-2">
          <span className="text-xs font-mono shrink-0 w-5 text-right" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.seq}.</span>
          <input
            value={s.description}
            onChange={e => update(idx, e.target.value)}
            placeholder={`Step ${s.seq} description`}
            style={inputStyle(false)}
          />
          {steps.length > 1 && (
            <button
              onClick={() => removeStep(idx)}
              className="shrink-0 text-xs px-2 py-1 rounded"
              style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' }}
            >✕</button>
          )}
        </div>
      ))}
      {steps.length < 10 && (
        <button
          onClick={addStep}
          className="self-start text-xs px-3 py-1 rounded mt-1"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
        >+ Add Step</button>
      )}
    </div>
  );
}

// ── Step 4: per-step execution rows ──────────────────────────────────────────
function StepExecutionRows({
  plannedSteps, executions, onChange, locked, trackerRows, qaRows, sessionStamp,
}: {
  plannedSteps: PlannedStep[];
  executions: StepExecution[];
  onChange: (execs: StepExecution[]) => void;
  locked: boolean;
  trackerRows: WoTrackerRow[];
  qaRows: QaInspRow[];
  sessionStamp: string;
}) {
  function getExec(seq: number): StepExecution {
    return executions.find(e => e.seq === seq) ?? {
      seq,
      description: plannedSteps.find(p => p.seq === seq)?.description ?? '',
      techNotes: '',
      techStamp: sessionStamp,
      qaStamp: '',
    };
  }

  function updateExec(seq: number, patch: Partial<StepExecution>) {
    const existing = getExec(seq);
    const updated = { ...existing, ...patch };
    const rest = executions.filter(e => e.seq !== seq);
    onChange([...rest, updated].sort((a, b) => a.seq - b.seq));
  }

  // Find tracker row for a given step number
  function trackerForStep(seq: number): WoTrackerRow | undefined {
    return trackerRows.find(r => r.stepNumber === String(seq) || r.stepNumber === `Step ${seq}`);
  }

  // Find QA inspection for a given step number
  function qaForStep(seq: number): QaInspRow | undefined {
    return qaRows.find(r => r.stepNumber === String(seq) || r.stepNumber === `Step ${seq}`);
  }

  return (
    <div className="flex flex-col gap-4">
      {plannedSteps.map(ps => {
        const exec = getExec(ps.seq);
        const tracker = trackerForStep(ps.seq);
        const qa = qaForStep(ps.seq);
        const qaResult = qa?.result ?? (tracker?.qaStatus === 'APPROVED' ? 'APPROVED' : tracker?.qaStatus === 'REJECTED' ? 'REJECTED' : null);
        const qaStampVal = qa?.inspectorStamp ?? exec.qaStamp ?? '';
        const techStampVal = tracker?.stampNumber ?? exec.techStamp ?? sessionStamp;

        return (
          <div
            key={ps.seq}
            className="rounded-lg overflow-hidden"
            style={{ border: '1px solid hsl(var(--border) / 0.3)' }}
          >
            {/* Step header */}
            <div
              className="px-3 py-2 flex items-center gap-2"
              style={{ background: 'hsl(var(--muted) / 0.5)' }}
            >
              <span
                className="text-xs font-bold font-mono px-2 py-0.5 rounded"
                style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}
              >
                Step {ps.seq}
              </span>
              <span className="text-sm font-medium" style={{ color: 'hsl(var(--foreground))' }}>
                {ps.description || '—'}
              </span>
              {tracker && (
                <span
                  className="ml-auto text-xs px-2 py-0.5 rounded-full font-semibold shrink-0"
                  style={{
                    background: tracker.status === 'COMPLETED' ? 'hsl(var(--success, 142 71% 45%) / 0.15)' : 'hsl(var(--muted))',
                    color: tracker.status === 'COMPLETED' ? 'hsl(var(--success, 142 71% 45%))' : 'hsl(var(--muted-foreground))',
                  }}
                >
                  {tracker.status}
                </span>
              )}
            </div>

            {/* Body */}
            <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Tech notes */}
              <div className="sm:col-span-2">
                <FieldRow label="Tech Notes / Work Performed">
                  {locked ? (
                    <ReadonlyField value={exec.techNotes} />
                  ) : (
                    <textarea
                      value={exec.techNotes}
                      onChange={e => updateExec(ps.seq, { techNotes: e.target.value })}
                      placeholder="Describe work performed for this step…"
                      style={{ ...textareaStyle(false), minHeight: '60px' }}
                    />
                  )}
                </FieldRow>
              </div>

              {/* Tech stamp — from tracker if available, else session */}
              <FieldRow label="Tech Stamp #">
                <div
                  className="rounded px-3 py-2 text-sm flex items-center gap-2"
                  style={{
                    background: 'hsl(var(--muted) / 0.5)',
                    border: '1px solid hsl(var(--border) / 0.2)',
                    color: 'hsl(var(--foreground))',
                    minHeight: '36px',
                  }}
                >
                  <span>{techStampVal || '—'}</span>
                  {tracker && (
                    <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      from tracker · {tracker.name}
                    </span>
                  )}
                </div>
              </FieldRow>

              {/* QA stamp — from qa_inspections if available */}
              <FieldRow label="QA Stamp #">
                <div
                  className="rounded px-3 py-2 text-sm flex items-center gap-2"
                  style={{
                    background: qaResult === 'APPROVED'
                      ? 'hsl(var(--success, 142 71% 45%) / 0.1)'
                      : qaResult === 'REJECTED'
                        ? 'hsl(var(--destructive) / 0.08)'
                        : 'hsl(var(--muted) / 0.5)',
                    border: `1px solid ${qaResult === 'APPROVED' ? 'hsl(var(--success, 142 71% 45%) / 0.3)' : qaResult === 'REJECTED' ? 'hsl(var(--destructive) / 0.3)' : 'hsl(var(--border) / 0.2)'}`,
                    color: 'hsl(var(--foreground))',
                    minHeight: '36px',
                  }}
                >
                  <span>{qaStampVal || '—'}</span>
                  {qaResult && (
                    <span
                      className="ml-auto text-xs font-bold"
                      style={{ color: qaResult === 'APPROVED' ? 'hsl(var(--success, 142 71% 45%))' : 'hsl(var(--destructive))' }}
                    >
                      {qaResult}
                    </span>
                  )}
                  {!qaResult && (
                    <span className="ml-auto text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Pending QA
                    </span>
                  )}
                </div>
              </FieldRow>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Step 5: QA results table per planned step ─────────────────────────────────
function QaResultsTable({
  plannedSteps, trackerRows, qaRows,
}: {
  plannedSteps: PlannedStep[];
  trackerRows: WoTrackerRow[];
  qaRows: QaInspRow[];
}) {
  if (!plannedSteps.length) {
    return <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No planned steps defined in Step 2.</p>;
  }

  return (
    <div className="rounded-lg overflow-hidden mb-3" style={{ border: '1px solid hsl(var(--border) / 0.3)' }}>
      {/* Header row */}
      <div
        className="grid text-xs font-semibold px-3 py-2"
        style={{
          gridTemplateColumns: '2rem 1fr 6rem 6rem 1fr',
          background: 'hsl(var(--muted))',
          color: 'hsl(var(--muted-foreground))',
          gap: '8px',
        }}
      >
        <span>#</span>
        <span>Planned Step</span>
        <span>Tech Stamp</span>
        <span>QA Stamp</span>
        <span>Result</span>
      </div>

      {plannedSteps.map((ps, idx) => {
        const tracker = trackerRows.find(r => r.stepNumber === String(ps.seq) || r.stepNumber === `Step ${ps.seq}`);
        const qa = qaRows.find(r => r.stepNumber === String(ps.seq) || r.stepNumber === `Step ${ps.seq}`);
        const result = qa?.result ?? (tracker?.qaStatus === 'APPROVED' ? 'APPROVED' : tracker?.qaStatus === 'REJECTED' ? 'REJECTED' : 'PENDING');
        const techStamp = tracker?.stampNumber ?? '—';
        const qaStamp = qa?.inspectorStamp ?? '—';

        return (
          <div
            key={ps.seq}
            className="grid px-3 py-2 text-sm items-center"
            style={{
              gridTemplateColumns: '2rem 1fr 6rem 6rem 1fr',
              gap: '8px',
              background: idx % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted) / 0.2)',
              borderTop: '1px solid hsl(var(--border) / 0.15)',
            }}
          >
            <span className="font-mono text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{ps.seq}</span>
            <span style={{ color: 'hsl(var(--foreground))' }}>{ps.description || '—'}</span>
            <span className="font-mono text-xs" style={{ color: 'hsl(var(--foreground))' }}>{techStamp}</span>
            <span className="font-mono text-xs" style={{ color: 'hsl(var(--foreground))' }}>{qaStamp}</span>
            <span
              className="text-xs font-bold"
              style={{
                color: result === 'APPROVED' ? 'hsl(var(--success, 142 71% 45%))' :
                       result === 'REJECTED' ? 'hsl(var(--destructive))' :
                       'hsl(var(--muted-foreground))',
              }}
            >
              {result}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function WoWorkflow({ wo, session, onRefresh }: Props) {
  const isClosed = wo.woStatus === 'CLOSED';

  const [draft, setDraft] = useState<Record<string, string>>({});
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState('');
  const [confirmStep, setConfirmStep] = useState<number | null>(null);
  const [trackerData, setTrackerData] = useState<TrackerData>({ trackerRows: [], qaRows: [] });

  // Parse planned steps from Step 2
  const plannedSteps: PlannedStep[] = (() => {
    try { return JSON.parse(wo.plannedSteps ?? '[]') as PlannedStep[]; } catch { return []; }
  })();

  // Parse step executions from Step 4
  const stepExecutions: StepExecution[] = (() => {
    try { return JSON.parse(wo.stepExecutions ?? '[]') as StepExecution[]; } catch { return []; }
  })();

  // Load tracker data for this WO
  const loadTrackerData = useCallback(async () => {
    try {
      const res = await fetch(`/api/wo-template/${wo.id}/tracker-data`);
      if (res.ok) setTrackerData(await res.json() as TrackerData);
    } catch { /* non-blocking */ }
  }, [wo.id]);

  useEffect(() => { void loadTrackerData(); }, [loadTrackerData]);

  function d(key: string, fallback?: string | null): string {
    return draft[key] ?? (wo as unknown as Record<string, string>)[key] ?? fallback ?? '';
  }
  function set(key: string, val: string) { setDraft(prev => ({ ...prev, [key]: val })); }

  function canSign(step: number): boolean {
    if (wo.currentStep !== step) return false;
    return (WO_STEP_ROLE_GATES[step] ?? []).includes(session.role);
  }
  function stepSigned(step: number): boolean {
    return !!(wo as unknown as Record<string, unknown>)[`step${step}SignedBy`];
  }

  async function handleSign(step: number) {
    setSigning(true);
    setSignError('');
    try {
      const fields: Record<string, unknown> = {};
      Object.entries(draft).forEach(([k, v]) => { if (v !== undefined) fields[k] = v; });

      const res = await fetch(`/api/wo-template/${wo.id}/sign`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step, signedBy: session.username, stampNumber: session.stampNumber, fields }),
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        setSignError(data.error ?? 'Sign failed');
        return;
      }
      const refreshRes = await fetch(`/api/wo-template?id=${wo.id}`);
      const updated = await refreshRes.json() as WoTemplate;
      setDraft({});
      setConfirmStep(null);
      onRefresh(updated);
    } catch {
      setSignError('Network error');
    } finally {
      setSigning(false);
    }
  }

  const signProps = {
    confirmStep,
    signing,
    signError,
    onRequestConfirm: (s: number) => { setConfirmStep(s); setSignError(''); },
    onConfirm: (s: number) => void handleSign(s),
    onCancel: () => setConfirmStep(null),
    username: session.username,
  };

  return (
    <div className="p-4 max-w-3xl mx-auto">

      {/* WO identity bar */}
      <div
        className="rounded-lg px-4 py-3 mb-5 flex items-center justify-between gap-3 flex-wrap"
        style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border) / 0.2)' }}
      >
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold font-mono text-base" style={{ color: 'hsl(var(--primary))' }}>
              {wo.woNumber}
            </span>
            <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              WO #{wo.workOrderNumber} · {wo.aircraftSN}
              {wo.revLevel ? ` · ${wo.revLevel}` : ''}
            </span>
          </div>
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Initiated by {wo.initiatedBy}
          </p>
        </div>
        <span
          className="px-3 py-1 rounded-full text-xs font-semibold shrink-0"
          style={{
            background: `${woStatusColor(wo.woStatus)}22`,
            color: woStatusColor(wo.woStatus),
            border: `1px solid ${woStatusColor(wo.woStatus)}44`,
          }}
        >
          {woStatusLabel(wo.woStatus)}
        </span>
      </div>

      {/* ── Step 1 — WO Initiation ─────────────────────────────────────────── */}
      <Section step={1} wo={wo}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <FieldRow label="Work Order #"><ReadonlyField value={wo.workOrderNumber} /></FieldRow>
          <FieldRow label="Aircraft S/N"><ReadonlyField value={wo.aircraftSN} /></FieldRow>
          <FieldRow label="Rev Level"><ReadonlyField value={wo.revLevel} /></FieldRow>
          <FieldRow label="Initiated By"><ReadonlyField value={wo.initiatedBy} /></FieldRow>
        </div>
        <FieldRow label="Work Order Description">
          {stepSigned(1) ? (
            <ReadonlyField value={wo.woDescription} />
          ) : (
            <textarea
              value={d('woDescription', wo.woDescription)}
              onChange={e => set('woDescription', e.target.value)}
              disabled={!canSign(1)}
              style={textareaStyle(!canSign(1))}
              placeholder="Describe the scope of this work order…"
            />
          )}
        </FieldRow>
        <SignButton step={1} canSign={canSign(1)} {...signProps} />
      </Section>

      {/* ── Step 2 — Planning Review ───────────────────────────────────────── */}
      <Section step={2} wo={wo}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <FieldRow label="Estimated Hours">
            {stepSigned(2) ? (
              <ReadonlyField value={wo.estimatedHours} />
            ) : (
              <input
                value={d('estimatedHours', wo.estimatedHours)}
                onChange={e => set('estimatedHours', e.target.value)}
                disabled={!canSign(2)}
                style={inputStyle(!canSign(2))}
                placeholder="e.g. 12.5"
              />
            )}
          </FieldRow>
        </div>
        <div className="flex flex-col gap-3">
          <FieldRow label="Scope Notes">
            {stepSigned(2) ? (
              <ReadonlyField value={wo.scopeNotes} />
            ) : (
              <textarea
                value={d('scopeNotes', wo.scopeNotes)}
                onChange={e => set('scopeNotes', e.target.value)}
                disabled={!canSign(2)}
                style={textareaStyle(!canSign(2))}
                placeholder="Define the scope of work…"
              />
            )}
          </FieldRow>
          <FieldRow label="Special Tooling Required">
            {stepSigned(2) ? (
              <ReadonlyField value={wo.specialTooling} />
            ) : (
              <textarea
                value={d('specialTooling', wo.specialTooling)}
                onChange={e => set('specialTooling', e.target.value)}
                disabled={!canSign(2)}
                style={{ ...textareaStyle(!canSign(2)), minHeight: '56px' }}
                placeholder="List any special tools or equipment needed…"
              />
            )}
          </FieldRow>
          <FieldRow label="Planned Work Steps (max 10)">
            <PlannedStepsEditor
              value={d('plannedSteps', wo.plannedSteps)}
              onChange={v => set('plannedSteps', v)}
              locked={stepSigned(2) || !canSign(2)}
            />
          </FieldRow>
        </div>
        <SignButton step={2} canSign={canSign(2)} {...signProps} />
      </Section>

      {/* ── Step 3 — Parts & Materials (optional) ─────────────────────────── */}
      <Section step={3} wo={wo}>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Optional — list parts, part numbers, and quantities if applicable.
        </p>
        <FieldRow label="Parts List">
          {stepSigned(3) ? (
            <ReadonlyField value={wo.partsNotes} />
          ) : (
            <textarea
              value={d('partsNotes', wo.partsNotes)}
              onChange={e => set('partsNotes', e.target.value)}
              disabled={!canSign(3)}
              style={{ ...textareaStyle(!canSign(3)), minHeight: '100px' }}
              placeholder="Optional — list parts, part numbers, and quantities…"
            />
          )}
        </FieldRow>
        <SignButton step={3} canSign={canSign(3)} {...signProps} />
      </Section>

      {/* ── Step 4 — Tech Execution (per planned step) ────────────────────── */}
      <Section step={4} wo={wo}>
        {plannedSteps.length === 0 ? (
          <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
            No planned steps defined in Step 2. Complete Step 2 first.
          </p>
        ) : (
          <>
            <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Complete each planned work step. Tech and QA stamps are pulled from the WO Tracker automatically when available.
            </p>
            <StepExecutionRows
              plannedSteps={plannedSteps}
              executions={stepExecutions}
              onChange={execs => set('stepExecutions', JSON.stringify(execs))}
              locked={stepSigned(4)}
              trackerRows={trackerData.trackerRows}
              qaRows={trackerData.qaRows}
              sessionStamp={session.stampNumber ?? ''}
            />
          </>
        )}
        <SignButton step={4} canSign={canSign(4)} {...signProps} />
      </Section>

      {/* ── Step 5 — QA Inspection #1 ─────────────────────────────────────── */}
      <Section step={5} wo={wo}>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
          QA results per planned step are pulled from the WO Tracker. Review each step result before signing.
        </p>
        <QaResultsTable
          plannedSteps={plannedSteps}
          trackerRows={trackerData.trackerRows}
          qaRows={trackerData.qaRows}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <FieldRow label="Overall Inspection Result">
            {stepSigned(5) ? (
              <ReadonlyField value={wo.qa1Result} />
            ) : (
              <select
                value={d('qa1Result', wo.qa1Result) || 'PASS'}
                onChange={e => set('qa1Result', e.target.value)}
                disabled={!canSign(5)}
                style={{ ...inputStyle(!canSign(5)), cursor: !canSign(5) ? 'default' : 'pointer' }}
              >
                <option value="PASS">PASS</option>
                <option value="FAIL">FAIL</option>
              </select>
            )}
          </FieldRow>
          <FieldRow label="QA Stamp #">
            <ReadonlyField value={stepSigned(5) ? wo.qa1Stamp : (session.stampNumber ?? null)} />
          </FieldRow>
        </div>
        <FieldRow label="Inspection Notes">
          {stepSigned(5) ? (
            <ReadonlyField value={wo.qa1Notes} />
          ) : (
            <textarea
              value={d('qa1Notes', wo.qa1Notes)}
              onChange={e => set('qa1Notes', e.target.value)}
              disabled={!canSign(5)}
              style={textareaStyle(!canSign(5))}
              placeholder="Overall inspection findings and observations…"
            />
          )}
        </FieldRow>
        <SignButton step={5} canSign={canSign(5)} {...signProps} />
        {stepSigned(5) && (
          <button
            onClick={() => openWoPrintView(wo, 'step5')}
            className="mt-3 text-xs px-4 py-1.5 rounded font-semibold flex items-center gap-1.5"
            style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border) / 0.4)', color: 'hsl(var(--foreground))' }}
          >
            🖨 Print / View (QA1 Signed)
          </button>
        )}
      </Section>

      {/* ── Step 6 — QA Final Sign-Off ────────────────────────────────────── */}
      <Section step={6} wo={wo}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <FieldRow label="Final Result">
            {stepSigned(6) ? (
              <ReadonlyField value={wo.qaFinalResult} />
            ) : (
              <select
                value={d('qaFinalResult', wo.qaFinalResult) || 'APPROVED'}
                onChange={e => set('qaFinalResult', e.target.value)}
                disabled={!canSign(6)}
                style={{ ...inputStyle(!canSign(6)), cursor: !canSign(6) ? 'default' : 'pointer' }}
              >
                <option value="APPROVED">APPROVED</option>
                <option value="REJECTED">REJECTED</option>
              </select>
            )}
          </FieldRow>
          <FieldRow label="QA Final Stamp #">
            <ReadonlyField value={stepSigned(6) ? wo.qaFinalStamp : (session.stampNumber ?? null)} />
          </FieldRow>
        </div>
        <FieldRow label="Final QA Notes">
          {stepSigned(6) ? (
            <ReadonlyField value={wo.qaFinalNotes} />
          ) : (
            <textarea
              value={d('qaFinalNotes', wo.qaFinalNotes)}
              onChange={e => set('qaFinalNotes', e.target.value)}
              disabled={!canSign(6)}
              style={textareaStyle(!canSign(6))}
              placeholder="Final QA observations and approval notes…"
            />
          )}
        </FieldRow>
        <SignButton step={6} canSign={canSign(6)} {...signProps} />
        {stepSigned(6) && (
          <button
            onClick={() => openWoPrintView(wo, 'step6')}
            className="mt-3 text-xs px-4 py-1.5 rounded font-semibold flex items-center gap-1.5"
            style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border) / 0.4)', color: 'hsl(var(--foreground))' }}
          >
            🖨 Print / View (QA Final Signed)
          </button>
        )}
      </Section>

      {/* ── Step 7 — Supervisor Close-Out ─────────────────────────────────── */}
      <Section step={7} wo={wo}>
        <div className="mb-3">
          <FieldRow label="Supervisor Stamp #">
            <ReadonlyField value={stepSigned(7) ? wo.supervisorStamp : (session.stampNumber ?? null)} />
          </FieldRow>
        </div>
        <FieldRow label="Close-Out Notes">
          {stepSigned(7) ? (
            <ReadonlyField value={wo.closeOutNotes} />
          ) : (
            <textarea
              value={d('closeOutNotes', wo.closeOutNotes)}
              onChange={e => set('closeOutNotes', e.target.value)}
              disabled={!canSign(7)}
              style={textareaStyle(!canSign(7))}
              placeholder="Final supervisor remarks…"
            />
          )}
        </FieldRow>
        {!isClosed && <SignButton step={7} canSign={canSign(7)} {...signProps} />}
        {isClosed && (
          <div className="flex flex-col gap-2 mt-3">
            <div
              className="rounded px-3 py-2 text-xs font-semibold"
              style={{ background: 'hsl(var(--success, 142 71% 45%) / 0.12)', color: 'hsl(var(--success, 142 71% 45%))', border: '1px solid hsl(var(--success, 142 71% 45%) / 0.3)' }}
            >
              ✓ WO Template CLOSED — compliance email sent automatically
            </div>
            <button
              onClick={() => openWoPrintView(wo, 'step7')}
              className="self-start text-xs px-4 py-1.5 rounded font-semibold flex items-center gap-1.5"
              style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border) / 0.4)', color: 'hsl(var(--foreground))' }}
            >
              🖨 Print / View Full Document
            </button>
          </div>
        )}
      </Section>
    </div>
  );
}
