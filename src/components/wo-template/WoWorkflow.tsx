/**
 * WoWorkflow — 7-step WO Template form for a single WO record.
 *
 * Section locking: once a step is signed it is permanently locked.
 * Role gates:
 *   Step 1 — inspector | admin
 *   Step 2 — manufacturing_engineer | admin
 *   Step 3 — manufacturing_engineer | admin
 *   Step 4 — tech | admin
 *   Step 5 — qa | admin
 *   Step 6 — qa | admin
 *   Step 7 — admin
 *
 * Print unlocks at steps 5, 6, and 7 (QA milestones).
 * Compliance email fires automatically on step 7 sign (server-side).
 */
import { useState } from 'react';
import type { WoTemplate, WoSession } from './types';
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

// ── Colour helpers (mirrors NcrWorkflow exactly) ──────────────────────────────
function stepActiveColor(step: number): string {
  if (step === 1) return 'hsl(var(--portal-status-red))';
  if (step <= 3)  return 'hsl(var(--portal-status-amber))';
  if (step === 4) return 'hsl(var(--info))';
  if (step <= 6)  return 'hsl(var(--primary))';
  return 'hsl(var(--success))';
}

function stepSignedColor(step: number): string {
  if (step >= 6) return 'hsl(var(--success))';
  if (step === 5) return 'hsl(var(--info))';
  return 'hsl(var(--muted-foreground))';
}

// ── Stable sub-components (defined OUTSIDE the main component) ────────────────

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

function selectStyle(locked: boolean): React.CSSProperties {
  return { ...inputStyle(locked), cursor: locked ? 'default' : 'pointer' };
}

function textareaStyle(locked: boolean): React.CSSProperties {
  return { ...inputStyle(locked), minHeight: '80px', resize: 'vertical' as const };
}

// ── Section wrapper ───────────────────────────────────────────────────────────
function Section({
  step, wo, children,
}: { step: number; wo: WoTemplate; children: React.ReactNode }) {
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
  step: number;
  canSign: boolean;
  confirmStep: number | null;
  signing: boolean;
  signError: string;
  onRequestConfirm: (step: number) => void;
  onConfirm: (step: number) => void;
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
          Sign Step {step} as{' '}
          <span style={{ color: 'hsl(var(--primary))' }}>{username}</span>?
          {' '}This action is permanent and cannot be undone.
          {step === 7 && (
            <span className="block mt-1 text-xs font-normal" style={{ color: 'hsl(var(--muted-foreground))' }}>
              A compliance email will be sent automatically on close-out.
            </span>
          )}
        </p>
        {signError && (
          <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>{signError}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onConfirm(step)}
            disabled={signing}
            className="px-4 py-2 rounded text-sm font-semibold"
            style={{
              background: 'hsl(var(--primary))',
              color: 'hsl(var(--primary-foreground))',
              opacity: signing ? 0.6 : 1,
            }}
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

// ── Planned steps editor ──────────────────────────────────────────────────────
interface PlannedStep { seq: number; description: string; }

function PlannedStepsEditor({
  value, onChange, locked,
}: { value: string; onChange: (v: string) => void; locked: boolean }) {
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
            <span className="shrink-0 font-mono text-xs pt-0.5 w-5 text-right" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {s.seq}.
            </span>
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
          <span className="text-xs font-mono shrink-0 w-5 text-right" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {s.seq}.
          </span>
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
            >
              ✕
            </button>
          )}
        </div>
      ))}
      {steps.length < 10 && (
        <button
          onClick={addStep}
          className="self-start text-xs px-3 py-1 rounded mt-1"
          style={{
            background: 'hsl(var(--muted))',
            color: 'hsl(var(--muted-foreground))',
            border: '1px solid hsl(var(--border) / 0.3)',
          }}
        >
          + Add Step
        </button>
      )}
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

  function d(key: string, fallback?: string | null): string {
    return draft[key] ?? (wo as unknown as Record<string, string>)[key] ?? fallback ?? '';
  }

  function set(key: string, val: string) {
    setDraft(prev => ({ ...prev, [key]: val }));
  }

  function canSign(step: number): boolean {
    if (wo.currentStep !== step) return false;
    const allowed = WO_STEP_ROLE_GATES[step] ?? [];
    return allowed.includes(session.role);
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
        body: JSON.stringify({
          step,
          signedBy: session.username,
          stampNumber: session.stampNumber,
          fields,
        }),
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
              WO #{wo.workOrderNumber} · {wo.aircraftSN} · Task {wo.taskNumber}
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
          <FieldRow label="Task #"><ReadonlyField value={wo.taskNumber} /></FieldRow>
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
          <FieldRow label="Material Certs Required">
            {stepSigned(2) ? (
              <ReadonlyField value={wo.materialCertsRequired} />
            ) : (
              <select
                value={d('materialCertsRequired', wo.materialCertsRequired) || 'NO'}
                onChange={e => set('materialCertsRequired', e.target.value)}
                disabled={!canSign(2)}
                style={selectStyle(!canSign(2))}
              >
                <option value="NO">No</option>
                <option value="YES">Yes</option>
              </select>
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
          <FieldRow label="Planned Steps (max 10)">
            <PlannedStepsEditor
              value={d('plannedSteps', wo.plannedSteps)}
              onChange={v => set('plannedSteps', v)}
              locked={stepSigned(2) || !canSign(2)}
            />
          </FieldRow>
        </div>
        <SignButton step={2} canSign={canSign(2)} {...signProps} />
      </Section>

      {/* ── Step 3 — Parts & Materials ─────────────────────────────────────── */}
      <Section step={3} wo={wo}>
        <FieldRow label="Parts List (Part #, Description, Qty)">
          {stepSigned(3) ? (
            <ReadonlyField value={wo.partsNotes} />
          ) : (
            <textarea
              value={d('partsNotes', wo.partsNotes)}
              onChange={e => set('partsNotes', e.target.value)}
              disabled={!canSign(3)}
              style={{ ...textareaStyle(!canSign(3)), minHeight: '100px' }}
              placeholder="List parts, part numbers, and quantities…"
            />
          )}
        </FieldRow>
        <SignButton step={3} canSign={canSign(3)} {...signProps} />
      </Section>

      {/* ── Step 4 — Tech Execution ────────────────────────────────────────── */}
      <Section step={4} wo={wo}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <FieldRow label="Actual Hours">
            {stepSigned(4) ? (
              <ReadonlyField value={wo.actualHours} />
            ) : (
              <input
                value={d('actualHours', wo.actualHours)}
                onChange={e => set('actualHours', e.target.value)}
                disabled={!canSign(4)}
                style={inputStyle(!canSign(4))}
                placeholder="e.g. 11.0"
              />
            )}
          </FieldRow>
          <FieldRow label="Tech Stamp #">
            <ReadonlyField value={stepSigned(4) ? wo.techStamp : (session.stampNumber ?? null)} />
          </FieldRow>
        </div>
        <FieldRow label="Completion Notes">
          {stepSigned(4) ? (
            <ReadonlyField value={wo.completionNotes} />
          ) : (
            <textarea
              value={d('completionNotes', wo.completionNotes)}
              onChange={e => set('completionNotes', e.target.value)}
              disabled={!canSign(4)}
              style={textareaStyle(!canSign(4))}
              placeholder="Describe work performed and any deviations…"
            />
          )}
        </FieldRow>
        <SignButton step={4} canSign={canSign(4)} {...signProps} />
      </Section>

      {/* ── Step 5 — QA Inspection #1 ─────────────────────────────────────── */}
      <Section step={5} wo={wo}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <FieldRow label="Inspection Result">
            {stepSigned(5) ? (
              <ReadonlyField value={wo.qa1Result} />
            ) : (
              <select
                value={d('qa1Result', wo.qa1Result) || 'PASS'}
                onChange={e => set('qa1Result', e.target.value)}
                disabled={!canSign(5)}
                style={selectStyle(!canSign(5))}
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
              placeholder="Inspection findings, observations…"
            />
          )}
        </FieldRow>
        <SignButton step={5} canSign={canSign(5)} {...signProps} />
        {/* Print unlocks after step 5 is signed */}
        {stepSigned(5) && (
          <button
            onClick={() => openWoPrintView(wo, 'step5')}
            className="mt-3 text-xs px-4 py-1.5 rounded font-semibold flex items-center gap-1.5"
            style={{
              background: 'hsl(var(--muted) / 0.5)',
              border: '1px solid hsl(var(--border) / 0.4)',
              color: 'hsl(var(--foreground))',
            }}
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
                style={selectStyle(!canSign(6))}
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
        {/* Print unlocks after step 6 is signed */}
        {stepSigned(6) && (
          <button
            onClick={() => openWoPrintView(wo, 'step6')}
            className="mt-3 text-xs px-4 py-1.5 rounded font-semibold flex items-center gap-1.5"
            style={{
              background: 'hsl(var(--muted) / 0.5)',
              border: '1px solid hsl(var(--border) / 0.4)',
              color: 'hsl(var(--foreground))',
            }}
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
        {/* Print + closed banner after step 7 */}
        {isClosed && (
          <div className="flex flex-col gap-2 mt-3">
            <div
              className="rounded px-3 py-2 text-xs font-semibold"
              style={{
                background: 'hsl(var(--success) / 0.12)',
                color: 'hsl(var(--success))',
                border: '1px solid hsl(var(--success) / 0.3)',
              }}
            >
              ✓ WO Template CLOSED — compliance email sent automatically
            </div>
            <button
              onClick={() => openWoPrintView(wo, 'step7')}
              className="self-start text-xs px-4 py-1.5 rounded font-semibold flex items-center gap-1.5"
              style={{
                background: 'hsl(var(--muted) / 0.5)',
                border: '1px solid hsl(var(--border) / 0.4)',
                color: 'hsl(var(--foreground))',
              }}
            >
              🖨 Print / View Full Document
            </button>
          </div>
        )}
      </Section>
    </div>
  );
}
