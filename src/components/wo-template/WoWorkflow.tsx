/**
 * WoWorkflow — 7-step WO Planner workflow.
 *
 * Step 1 — WO Initiation: WO #, Aircraft N# + Aircraft Model (MRO) / Aircraft S/N (MFG), Rev, MRO Manager,
 *           Planned Date, Description. Sign locks header.
 * Step 2 — Planning Review: Scope Notes, Estimated Hours, Planned Work Steps (up to 10),
 *           Maintenance Manual + Manual # + Chapters (up to 10), Drawings (up to 10),
 *           Tools Required (up to 10).
 * Step 3 — Parts & Materials: Structured parts table (Part #, Description, Qty × up to 10)
 *           + optional free-text notes. Fully optional — no required fields.
 * Step 4 — Tech Execution: Per-step rows from Step 2 planned steps. Each row has
 *           tech notes, tech stamp (from tracker or session), QA stamp (from qa_inspections).
 * Step 5 — QA Inspection #1: Per-step results table + overall APPROVED/REJECTED + notes + stamp.
 * Step 6 — QA Final Sign-Off: APPROVED/REJECTED + notes + stamp.
 * Step 7 — Supervisor Close-Out: Notes + stamp → CLOSED + compliance email.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import type { WoTemplate, WoSession, TrackerData, WoTrackerRow, QaInspRow, MfgDrawingItem, MfgToolingItem } from './types';
import {
  WO_STEP_ROLE_GATES, WO_STEP_LABELS, WO_STEP_ROLE_LABELS, MFG_STEP_LABELS,
  woStatusLabel, woStatusColor, formatDT, formatDateMMDDYYYY,
} from './types';
import { openWoPrintView } from './WoTemplatePrintView';

interface Props {
  wo: WoTemplate;
  session: WoSession;
  onRefresh: (updated: WoTemplate) => void;
}

interface PlannedStep   { seq: number; description: string; }
interface ListItem      { seq: number; description: string; }
interface PartItem      { seq: number; partNumber: string; description: string; quantity: string; }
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

// ── Shared input styles ───────────────────────────────────────────────────────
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
  return { ...inputStyle(locked), minHeight: '72px', resize: 'vertical' as const };
}

// ── Sub-components (defined at module scope — never inside render) ─────────────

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
        <span className="text-white font-bold text-sm shrink-0">Section {step}</span>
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
        whiteSpace: 'pre-wrap',
      }}
    >
      {value ?? '—'}
    </div>
  );
}

function SignButton({
  step, canSign, confirmStep, signing, signError,
  onRequestConfirm, onConfirm, onCancel, username, isMfg,
}: {
  step: number; canSign: boolean; confirmStep: number | null;
  signing: boolean; signError: string;
  onRequestConfirm: (s: number) => void;
  onConfirm: (s: number) => void;
  onCancel: () => void;
  username: string;
  isMfg?: boolean;
}) {
  const isClosureStep = step === 7 || (isMfg && step === 6);
  if (!canSign) return null;
  if (confirmStep === step) {
    return (
      <div
        className="mt-4 rounded-lg p-4 flex flex-col gap-3"
        style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border) / 0.3)' }}
      >
        <p className="text-sm font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
          Sign Section {step} as <span style={{ color: 'hsl(var(--primary))' }}>{username}</span>?
          {' '}This action is permanent and cannot be undone.
          {isClosureStep && (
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
      Sign Section {step}
    </button>
  );
}

// ── N/A quick-fill button ─────────────────────────────────────────────────────
function NaButton({ onNa, locked }: { onNa: () => void; locked: boolean }) {
  if (locked) return null;
  return (
    <button
      type="button"
      onClick={onNa}
      className="text-[10px] px-2 py-0.5 rounded font-semibold shrink-0"
      style={{
        background: 'hsl(var(--muted))',
        color: 'hsl(var(--muted-foreground))',
        border: '1px solid hsl(var(--border) / 0.3)',
      }}
    >
      N/A
    </button>
  );
}

// ── Generic list editor (steps, chapters, drawings, tools) ────────────────────
function parseItems(value: string): ListItem[] {
  let items: ListItem[] = [];
  try { items = JSON.parse(value) as ListItem[]; } catch { items = []; }
  if (!items.length) items = [{ seq: 1, description: '' }];
  return items;
}

function ListEditor({
  label, value, onChange, locked, placeholder, maxItems = 10, multiline = false,
}: {
  label: string; value: string; onChange: (v: string) => void;
  locked: boolean; placeholder?: string; maxItems?: number; multiline?: boolean;
}) {
  // Local state so keystrokes don't bubble up to the parent on every character.
  // onChange (which triggers a parent setDraft re-render) is called only on blur,
  // add, remove, and N/A — never on every keystroke.
  const [items, setItems] = useState<ListItem[]>(() => parseItems(value));

  // Sync if the parent value changes from outside (e.g. after a sign/refresh).
  const prevValue = useRef(value);
  useEffect(() => {
    if (value !== prevValue.current) {
      prevValue.current = value;
      setItems(parseItems(value));
    }
  }, [value]);

  const isNa = items.length === 1 && items[0].description === 'N/A';

  function updateLocal(idx: number, desc: string) {
    setItems(prev => prev.map((s, i) => i === idx ? { ...s, description: desc } : s));
  }
  function commitBlur(currentItems: ListItem[]) {
    onChange(JSON.stringify(currentItems));
  }
  function add() {
    if (items.length >= maxItems) return;
    const next = [...items, { seq: items.length + 1, description: '' }];
    setItems(next);
    onChange(JSON.stringify(next));
  }
  function remove(idx: number) {
    const next = items.filter((_, i) => i !== idx).map((s, i) => ({ ...s, seq: i + 1 }));
    setItems(next);
    onChange(JSON.stringify(next));
  }
  function setNa() {
    const next = [{ seq: 1, description: 'N/A' }];
    setItems(next);
    onChange(JSON.stringify(next));
  }

  if (locked) {
    return (
      <FieldRow label={label}>
        <div className="flex flex-col gap-1">
          {items.map(s => (
            <div key={s.seq} className="flex gap-2 text-sm" style={{ color: 'hsl(var(--foreground))' }}>
              <span className="shrink-0 font-mono text-xs pt-0.5 w-5 text-right" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.seq}.</span>
              <span style={{ whiteSpace: 'pre-wrap' }}>{s.description || '—'}</span>
            </div>
          ))}
        </div>
      </FieldRow>
    );
  }

  return (
    <FieldRow label={label}>
      <div className="flex flex-col gap-2">
        {isNa ? (
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>N/A</span>
            <button
              type="button"
              onClick={() => { const next = [{ seq: 1, description: '' }]; setItems(next); onChange(JSON.stringify(next)); }}
              className="text-[10px] px-2 py-0.5 rounded"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
            >Clear</button>
          </div>
        ) : (
          <>
            {items.map((s, idx) => (
              <div key={s.seq} className="flex items-start gap-2">
                <span className="text-xs font-mono shrink-0 w-5 text-right mt-2" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.seq}.</span>
                {multiline ? (
                  <textarea
                    value={s.description}
                    onChange={e => updateLocal(idx, e.target.value)}
                    onBlur={e => { const next = items.map((si, i) => i === idx ? { ...si, description: e.target.value } : si); commitBlur(next); }}
                    placeholder={placeholder ?? `Step ${s.seq} instructions…`}
                    style={{ ...textareaStyle(false), minHeight: '80px', flex: 1 }}
                  />
                ) : (
                  <input
                    value={s.description}
                    onChange={e => updateLocal(idx, e.target.value)}
                    onBlur={e => { const next = items.map((si, i) => i === idx ? { ...si, description: e.target.value } : si); commitBlur(next); }}
                    placeholder={placeholder ?? `Item ${s.seq}`}
                    style={{ ...inputStyle(false), flex: 1 }}
                  />
                )}
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => remove(idx)}
                    className="shrink-0 text-xs px-2 py-1 rounded mt-1"
                    style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' }}
                  >✕</button>
                )}
              </div>
            ))}
            <div className="flex gap-2 mt-1">
              {items.length < maxItems && (
                <button
                  type="button"
                  onClick={add}
                  className="self-start text-xs px-3 py-1 rounded"
                  style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
                >+ Add</button>
              )}
              <NaButton onNa={setNa} locked={false} />
            </div>
          </>
        )}
      </div>
    </FieldRow>
  );
}

// ── Blur-commit input/textarea wrappers ───────────────────────────────────────
// These hold local state so keystrokes never bubble up to the parent WoWorkflow.
// The parent draft is updated only on blur (focus-leave), keeping the page still.
function DraftTextarea({
  value, onCommit, disabled, style, placeholder,
}: {
  value: string; onCommit: (v: string) => void;
  disabled?: boolean; style?: React.CSSProperties; placeholder?: string;
}) {
  const [local, setLocal] = useState(value);
  const prevValue = useRef(value);
  useEffect(() => {
    if (value !== prevValue.current) { prevValue.current = value; setLocal(value); }
  }, [value]);
  return (
    <textarea
      value={local}
      onChange={e => setLocal(e.target.value)}
      onBlur={e => onCommit(e.target.value)}
      disabled={disabled}
      style={style}
      placeholder={placeholder}
    />
  );
}

function DraftInput({
  value, onCommit, disabled, style, placeholder,
}: {
  value: string; onCommit: (v: string) => void;
  disabled?: boolean; style?: React.CSSProperties; placeholder?: string;
}) {
  const [local, setLocal] = useState(value);
  const prevValue = useRef(value);
  useEffect(() => {
    if (value !== prevValue.current) { prevValue.current = value; setLocal(value); }
  }, [value]);
  return (
    <input
      value={local}
      onChange={e => setLocal(e.target.value)}
      onBlur={e => onCommit(e.target.value)}
      disabled={disabled}
      style={style}
      placeholder={placeholder}
    />
  );
}

// ── Mfg two-column Drawing editor ─────────────────────────────────────────────
function MfgDrawingEditor({
  value, onChange, locked, maxItems = 10,
}: {
  value: string; onChange: (v: string) => void; locked: boolean; maxItems?: number;
}) {
  const parseDrawings = (v: string): MfgDrawingItem[] => {
    let it: MfgDrawingItem[] = [];
    try { it = JSON.parse(v) as MfgDrawingItem[]; } catch { it = []; }
    return it.length ? it : [{ seq: 1, drawingNumber: '', revLevel: '' }];
  };
  const [items, setItems] = useState<MfgDrawingItem[]>(() => parseDrawings(value));
  const prevVal = useRef(value);
  useEffect(() => { if (value !== prevVal.current) { prevVal.current = value; setItems(parseDrawings(value)); } }, [value]);

  const isNa = items.length === 1 && items[0].drawingNumber === 'N/A';

  function updateLocal(idx: number, patch: Partial<MfgDrawingItem>) {
    setItems(prev => prev.map((s, i) => i === idx ? { ...s, ...patch } : s));
  }
  function commitBlur(current: MfgDrawingItem[]) { onChange(JSON.stringify(current)); }
  function add() {
    if (items.length >= maxItems) return;
    const next = [...items, { seq: items.length + 1, drawingNumber: '', revLevel: '' }];
    setItems(next); onChange(JSON.stringify(next));
  }
  function remove(idx: number) {
    const next = items.filter((_, i) => i !== idx).map((s, i) => ({ ...s, seq: i + 1 }));
    setItems(next); onChange(JSON.stringify(next));
  }
  function setNa() {
    const next = [{ seq: 1, drawingNumber: 'N/A', revLevel: '' }];
    setItems(next); onChange(JSON.stringify(next));
  }

  if (locked) {
    return (
      <div className="rounded-lg overflow-hidden" style={{ border: '1px solid hsl(var(--border) / 0.3)' }}>
        <div
          className="grid text-xs font-semibold px-3 py-2"
          style={{ gridTemplateColumns: '2rem 1fr 8rem', gap: '8px', background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
        >
          <span>#</span><span>Drawing Number</span><span>Rev Level</span>
        </div>
        {items.map((d, idx) => (
          <div
            key={d.seq}
            className="grid px-3 py-2 text-sm"
            style={{
              gridTemplateColumns: '2rem 1fr 8rem', gap: '8px',
              background: idx % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted) / 0.2)',
              borderTop: '1px solid hsl(var(--border) / 0.15)',
              color: 'hsl(var(--foreground))',
            }}
          >
            <span className="font-mono text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{d.seq}</span>
            <span>{d.drawingNumber || '—'}</span>
            <span>{d.revLevel || '—'}</span>
          </div>
        ))}
      </div>
    );
  }

  if (isNa) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>N/A</span>
        <button
          type="button"
          onClick={() => onChange(JSON.stringify([{ seq: 1, drawingNumber: '', revLevel: '' }]))}
          className="text-[10px] px-2 py-0.5 rounded"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
        >Clear</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        className="grid text-xs font-semibold px-1"
        style={{ gridTemplateColumns: '2rem 1fr 8rem 2rem', gap: '6px', color: 'hsl(var(--muted-foreground))' }}
      >
        <span>#</span><span>Drawing Number</span><span>Rev Level</span><span></span>
      </div>
      {items.map((d, idx) => (
        <div key={d.seq} className="grid items-center" style={{ gridTemplateColumns: '2rem 1fr 8rem 2rem', gap: '6px' }}>
          <span className="text-xs font-mono text-right" style={{ color: 'hsl(var(--muted-foreground))' }}>{d.seq}.</span>
          <input
            value={d.drawingNumber}
            onChange={e => updateLocal(idx, { drawingNumber: e.target.value })}
            onBlur={() => commitBlur(items)}
            placeholder="Drawing #"
            style={inputStyle(false)}
          />
          <input
            value={d.revLevel}
            onChange={e => updateLocal(idx, { revLevel: e.target.value })}
            onBlur={() => commitBlur(items)}
            placeholder="Rev"
            style={inputStyle(false)}
          />
          {items.length > 1 ? (
            <button
              onClick={() => remove(idx)}
              className="text-xs px-1 py-1 rounded"
              style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' }}
            >✕</button>
          ) : <span />}
        </div>
      ))}
      <div className="flex gap-2 mt-1">
        {items.length < maxItems && (
          <button
            type="button"
            onClick={add}
            className="self-start text-xs px-3 py-1 rounded"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
          >+ Add</button>
        )}
        <NaButton onNa={setNa} locked={false} />
      </div>
    </div>
  );
}

// ── Mfg two-column Tooling editor ─────────────────────────────────────────────
function MfgToolingEditor({
  value, onChange, locked, maxItems = 10,
}: {
  value: string; onChange: (v: string) => void; locked: boolean; maxItems?: number;
}) {
  const parseTooling = (v: string): MfgToolingItem[] => {
    let it: MfgToolingItem[] = [];
    try { it = JSON.parse(v) as MfgToolingItem[]; } catch { it = []; }
    return it.length ? it : [{ seq: 1, toolingNumber: '', description: '' }];
  };
  const [items, setItems] = useState<MfgToolingItem[]>(() => parseTooling(value));
  const prevVal = useRef(value);
  useEffect(() => { if (value !== prevVal.current) { prevVal.current = value; setItems(parseTooling(value)); } }, [value]);

  const isNa = items.length === 1 && items[0].toolingNumber === 'N/A';

  function updateLocal(idx: number, patch: Partial<MfgToolingItem>) {
    setItems(prev => prev.map((s, i) => i === idx ? { ...s, ...patch } : s));
  }
  function commitBlur(current: MfgToolingItem[]) { onChange(JSON.stringify(current)); }
  function add() {
    if (items.length >= maxItems) return;
    const next = [...items, { seq: items.length + 1, toolingNumber: '', description: '' }];
    setItems(next); onChange(JSON.stringify(next));
  }
  function remove(idx: number) {
    const next = items.filter((_, i) => i !== idx).map((s, i) => ({ ...s, seq: i + 1 }));
    setItems(next); onChange(JSON.stringify(next));
  }
  function setNa() {
    const next = [{ seq: 1, toolingNumber: 'N/A', description: '' }];
    setItems(next); onChange(JSON.stringify(next));
  }

  if (locked) {
    return (
      <div className="rounded-lg overflow-hidden" style={{ border: '1px solid hsl(var(--border) / 0.3)' }}>
        <div
          className="grid text-xs font-semibold px-3 py-2"
          style={{ gridTemplateColumns: '2rem 8rem 1fr', gap: '8px', background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
        >
          <span>#</span><span>Tooling Number</span><span>Description</span>
        </div>
        {items.map((t, idx) => (
          <div
            key={t.seq}
            className="grid px-3 py-2 text-sm"
            style={{
              gridTemplateColumns: '2rem 8rem 1fr', gap: '8px',
              background: idx % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted) / 0.2)',
              borderTop: '1px solid hsl(var(--border) / 0.15)',
              color: 'hsl(var(--foreground))',
            }}
          >
            <span className="font-mono text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{t.seq}</span>
            <span>{t.toolingNumber || '—'}</span>
            <span>{t.description || '—'}</span>
          </div>
        ))}
      </div>
    );
  }

  if (isNa) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>N/A</span>
        <button
          type="button"
          onClick={() => onChange(JSON.stringify([{ seq: 1, toolingNumber: '', description: '' }]))}
          className="text-[10px] px-2 py-0.5 rounded"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
        >Clear</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        className="grid text-xs font-semibold px-1"
        style={{ gridTemplateColumns: '2rem 8rem 1fr 2rem', gap: '6px', color: 'hsl(var(--muted-foreground))' }}
      >
        <span>#</span><span>Tooling Number</span><span>Description</span><span></span>
      </div>
      {items.map((t, idx) => (
        <div key={t.seq} className="grid items-center" style={{ gridTemplateColumns: '2rem 8rem 1fr 2rem', gap: '6px' }}>
          <span className="text-xs font-mono text-right" style={{ color: 'hsl(var(--muted-foreground))' }}>{t.seq}.</span>
          <input
            value={t.toolingNumber}
            onChange={e => updateLocal(idx, { toolingNumber: e.target.value })}
            onBlur={() => commitBlur(items)}
            placeholder="Tool #"
            style={inputStyle(false)}
          />
          <input
            value={t.description}
            onChange={e => updateLocal(idx, { description: e.target.value })}
            onBlur={() => commitBlur(items)}
            placeholder="Short description"
            style={inputStyle(false)}
          />
          {items.length > 1 ? (
            <button
              onClick={() => remove(idx)}
              className="text-xs px-1 py-1 rounded"
              style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' }}
            >✕</button>
          ) : <span />}
        </div>
      ))}
      <div className="flex gap-2 mt-1">
        {items.length < maxItems && (
          <button
            type="button"
            onClick={add}
            className="self-start text-xs px-3 py-1 rounded"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
          >+ Add</button>
        )}
        <NaButton onNa={setNa} locked={false} />
      </div>
    </div>
  );
}

// ── Parts table editor (Step 3) ───────────────────────────────────────────────
function PartsEditor({
  value, onChange, locked, maxItems = 25,
}: {
  value: string; onChange: (v: string) => void; locked: boolean; maxItems?: number;
}) {
  const parseParts = (v: string): PartItem[] => {
    let it: PartItem[] = [];
    try { it = JSON.parse(v) as PartItem[]; } catch { it = []; }
    return it.length ? it : [{ seq: 1, partNumber: '', description: '', quantity: '' }];
  };
  const [parts, setParts] = useState<PartItem[]>(() => parseParts(value));
  const prevVal = useRef(value);
  useEffect(() => { if (value !== prevVal.current) { prevVal.current = value; setParts(parseParts(value)); } }, [value]);

  function updateLocal(idx: number, patch: Partial<PartItem>) {
    setParts(prev => prev.map((p, i) => i === idx ? { ...p, ...patch } : p));
  }
  function commitBlur(current: PartItem[]) { onChange(JSON.stringify(current)); }
  function add() {
    if (parts.length >= maxItems) return;
    const next = [...parts, { seq: parts.length + 1, partNumber: '', description: '', quantity: '' }];
    setParts(next); onChange(JSON.stringify(next));
  }
  function remove(idx: number) {
    const next = parts.filter((_, i) => i !== idx).map((p, i) => ({ ...p, seq: i + 1 }));
    setParts(next); onChange(JSON.stringify(next));
  }

  if (locked) {
    return (
      <div className="rounded-lg overflow-hidden" style={{ border: '1px solid hsl(var(--border) / 0.3)' }}>
        <div
          className="grid text-xs font-semibold px-3 py-2"
          style={{ gridTemplateColumns: '2rem 1fr 2fr 5rem', gap: '8px', background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
        >
          <span>#</span><span>Part Number</span><span>Description</span><span>Qty</span>
        </div>
        {parts.map((p, idx) => (
          <div
            key={p.seq}
            className="grid px-3 py-2 text-sm"
            style={{
              gridTemplateColumns: '2rem 1fr 2fr 5rem', gap: '8px',
              background: idx % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted) / 0.2)',
              borderTop: '1px solid hsl(var(--border) / 0.15)',
              color: 'hsl(var(--foreground))',
            }}
          >
            <span className="font-mono text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{p.seq}</span>
            <span>{p.partNumber || '—'}</span>
            <span>{p.description || '—'}</span>
            <span>{p.quantity || '—'}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        className="grid text-xs font-semibold px-1"
        style={{ gridTemplateColumns: '2rem 1fr 2fr 5rem 2rem', gap: '6px', color: 'hsl(var(--muted-foreground))' }}
      >
        <span>#</span><span>Part Number</span><span>Description</span><span>Qty</span><span></span>
      </div>
      {parts.map((p, idx) => (
        <div key={p.seq} className="grid items-center" style={{ gridTemplateColumns: '2rem 1fr 2fr 5rem 2rem', gap: '6px' }}>
          <span className="text-xs font-mono text-right" style={{ color: 'hsl(var(--muted-foreground))' }}>{p.seq}.</span>
          <input
            value={p.partNumber}
            onChange={e => updateLocal(idx, { partNumber: e.target.value })}
            onBlur={() => commitBlur(parts)}
            placeholder="Part #"
            style={inputStyle(false)}
          />
          <input
            value={p.description}
            onChange={e => updateLocal(idx, { description: e.target.value })}
            onBlur={() => commitBlur(parts)}
            placeholder="Description"
            style={inputStyle(false)}
          />
          <input
            value={p.quantity}
            onChange={e => updateLocal(idx, { quantity: e.target.value })}
            onBlur={() => commitBlur(parts)}
            placeholder="Qty"
            style={inputStyle(false)}
          />
          {parts.length > 1 ? (
            <button
              onClick={() => remove(idx)}
              className="text-xs px-1 py-1 rounded"
              style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' }}
            >✕</button>
          ) : <span />}
        </div>
      ))}
      {parts.length < maxItems && (
        <button
          onClick={add}
          className="self-start text-xs px-3 py-1 rounded mt-1"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
        >+ Add Part</button>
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
  function trackerForStep(seq: number): WoTrackerRow | undefined {
    return trackerRows.find(r => r.stepNumber === String(seq) || r.stepNumber === `Step ${seq}`);
  }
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
          <div key={ps.seq} className="rounded-lg overflow-hidden" style={{ border: '1px solid hsl(var(--border) / 0.3)' }}>
            <div className="px-3 py-2 flex items-center gap-2" style={{ background: 'hsl(var(--muted) / 0.5)' }}>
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
            <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <FieldRow label="Tech Notes / Work Performed">
                  {locked ? (
                    <ReadonlyField value={exec.techNotes} />
                  ) : (
                    <DraftTextarea
                      value={exec.techNotes}
                      onCommit={v => updateExec(ps.seq, { techNotes: v })}
                      placeholder="Describe work performed for this step…"
                      style={{ ...textareaStyle(false), minHeight: '60px' }}
                    />
                  )}
                </FieldRow>
              </div>
              <FieldRow label="Tech Stamp #">
                <div
                  className="rounded px-3 py-2 text-sm flex items-center gap-2"
                  style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border) / 0.2)', color: 'hsl(var(--foreground))', minHeight: '36px' }}
                >
                  <span>{techStampVal || '—'}</span>
                  {tracker && (
                    <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      from tracker · {tracker.name}
                    </span>
                  )}
                </div>
              </FieldRow>
              <FieldRow label="QA Stamp #">
                <div
                  className="rounded px-3 py-2 text-sm flex items-center gap-2"
                  style={{
                    background: qaResult === 'APPROVED' ? 'hsl(var(--success, 142 71% 45%) / 0.1)' : qaResult === 'REJECTED' ? 'hsl(var(--destructive) / 0.08)' : 'hsl(var(--muted) / 0.5)',
                    border: `1px solid ${qaResult === 'APPROVED' ? 'hsl(var(--success, 142 71% 45%) / 0.3)' : qaResult === 'REJECTED' ? 'hsl(var(--destructive) / 0.3)' : 'hsl(var(--border) / 0.2)'}`,
                    color: 'hsl(var(--foreground))',
                    minHeight: '36px',
                  }}
                >
                  <span>{qaStampVal || '—'}</span>
                  {qaResult ? (
                    <span className="ml-auto text-xs font-bold" style={{ color: qaResult === 'APPROVED' ? 'hsl(var(--success, 142 71% 45%))' : 'hsl(var(--destructive))' }}>
                      {qaResult}
                    </span>
                  ) : (
                    <span className="ml-auto text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Pending QA</span>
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
function QaResultsTable({ plannedSteps, trackerRows, qaRows }: {
  plannedSteps: PlannedStep[]; trackerRows: WoTrackerRow[]; qaRows: QaInspRow[];
}) {
  if (!plannedSteps.length) {
    return <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>No planned steps defined in Section 2.</p>;
  }
  return (
    <div className="rounded-lg overflow-hidden mb-4" style={{ border: '1px solid hsl(var(--border) / 0.3)' }}>
      <div
        className="grid text-xs font-semibold px-3 py-2"
        style={{ gridTemplateColumns: '2rem 1fr 6rem 6rem 1fr', gap: '8px', background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
      >
        <span>#</span><span>Planned Step</span><span>Tech Stamp</span><span>QA Stamp</span><span>Result</span>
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
              gridTemplateColumns: '2rem 1fr 6rem 6rem 1fr', gap: '8px',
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
              style={{ color: result === 'APPROVED' ? 'hsl(var(--success, 142 71% 45%))' : result === 'REJECTED' ? 'hsl(var(--destructive))' : 'hsl(var(--muted-foreground))' }}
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
// ── WoSection — top-level so React never re-creates it on parent re-render ────
// Defined outside WoWorkflow to keep a stable component identity across renders.
// If defined inside WoWorkflow, React sees a new function reference every render
// and unmounts/remounts the entire section, resetting scroll position.
function WoSection({
  step, wo, stepLabels, stepSigned, children,
}: {
  step: number;
  wo: WoTemplate;
  stepLabels: Record<number, string>;
  stepSigned: (s: number) => boolean;
  children: React.ReactNode;
}) {
  const signed = stepSigned(step);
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
        // eslint-disable-next-line security/detect-object-injection
        label={stepLabels[step] ?? `Section ${step}`}
        // eslint-disable-next-line security/detect-object-injection
        roleLabel={WO_STEP_ROLE_LABELS[step] ?? ''}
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

export default function WoWorkflow({ wo, session, onRefresh }: Props) {
  const isClosed = wo.woStatus === 'CLOSED';
  const isMfg = wo.woType === 'mfg';
  const stepLabels = isMfg ? MFG_STEP_LABELS : WO_STEP_LABELS;
  const totalSections = isMfg ? 6 : 7;

  const [draft, setDraft] = useState<Record<string, string>>({});
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState('');
  const [confirmStep, setConfirmStep] = useState<number | null>(null);
  const [trackerData, setTrackerData] = useState<TrackerData>({ trackerRows: [], qaRows: [] });

  const plannedSteps: PlannedStep[] = (() => {
    try { return JSON.parse(wo.plannedSteps ?? '[]') as PlannedStep[]; } catch { return []; }
  })();
  const stepExecutions: StepExecution[] = (() => {
    try { return JSON.parse(wo.stepExecutions ?? '[]') as StepExecution[]; } catch { return []; }
  })();

  const loadTrackerData = useCallback(async () => {
    try {
      const res = await fetch(`/api/wo-template/${wo.id}/tracker-data`);
      if (res.ok) setTrackerData(await res.json() as TrackerData);
    } catch { /* non-blocking */ }
  }, [wo.id]);

  useEffect(() => { void loadTrackerData(); }, [loadTrackerData]);

  function d(key: string, fallback?: string | null): string {
    // eslint-disable-next-line security/detect-object-injection
    return draft[key] ?? (wo as unknown as Record<string, string>)[key] ?? fallback ?? '';
  }
  function set(key: string, val: string) { setDraft(prev => ({ ...prev, [key]: val })); }

  function canSign(step: number): boolean {
    if (wo.currentStep !== step) return false;
    // eslint-disable-next-line security/detect-object-injection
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
      // eslint-disable-next-line security/detect-object-injection
      Object.entries(draft).forEach(([k, v]) => { if (v !== undefined) fields[k] = v; });

      const res = await fetch(`/api/wo-template/${wo.id}/sign`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step, signedBy: session.username, stampNumber: session.stampNumber, role: session.role, fields }),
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
    isMfg,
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
            <span className="font-bold font-mono text-base" style={{ color: isMfg ? 'hsl(var(--secondary))' : 'hsl(var(--primary))' }}>
              {wo.woNumber}
            </span>
            <span
              className="text-[10px] font-bold px-1.5 py-0.5 rounded"
              style={{
                background: isMfg ? 'hsl(var(--secondary) / 0.15)' : 'hsl(var(--primary) / 0.15)',
                color: isMfg ? 'hsl(var(--secondary))' : 'hsl(var(--primary))',
              }}
            >
              {isMfg ? 'MFG' : 'MRO'}
            </span>
            <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {wo.aircraftSN ? `${wo.aircraftSN}` : ''}
              {isMfg && wo.assemblyNumber ? ` · Asm ${wo.assemblyNumber}` : ''}
              {wo.revLevel ? ` · Rev ${wo.revLevel}` : ''}
              {!isMfg && wo.mroManager ? ` · ${wo.mroManager}` : ''}
            </span>
          </div>
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Initiated by {wo.initiatedBy}
            {wo.plannedDate ? ` · Planned: ${formatDateMMDDYYYY(wo.plannedDate)}` : ''}
            {!isMfg && wo.targetCompletionDate ? ` · Target: ${formatDateMMDDYYYY(wo.targetCompletionDate)}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {wo.currentStep <= totalSections ? `Section ${wo.currentStep} of ${totalSections}` : 'Complete'}
          </span>
          <span
            className="px-3 py-1 rounded-full text-xs font-semibold"
            style={{
              background: `${woStatusColor(wo.woStatus)}22`,
              color: woStatusColor(wo.woStatus),
              border: `1px solid ${woStatusColor(wo.woStatus)}44`,
            }}
          >
            {woStatusLabel(wo.woStatus)}
          </span>
        </div>
      </div>

      {/* ── Section 1 — WO Initiation ──────────────────────────────────────── */}
      <WoSection step={1} wo={wo} stepLabels={stepLabels} stepSigned={stepSigned}>
        {isMfg ? (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-3">
                <FieldRow label="Aircraft S/N"><ReadonlyField value={wo.aircraftSN} /></FieldRow>
                <FieldRow label="Assembly Number"><ReadonlyField value={wo.assemblyNumber} /></FieldRow>
                <FieldRow label="Assembly Rev Level"><ReadonlyField value={wo.assemblyRevLevel} /></FieldRow>
              </div>
              <div className="flex flex-col gap-3">
                <FieldRow label="Planned Date"><ReadonlyField value={formatDateMMDDYYYY(wo.plannedDate)} /></FieldRow>
                <FieldRow label="Revision"><ReadonlyField value={wo.revLevel} /></FieldRow>
                <FieldRow label="Initiated By"><ReadonlyField value={wo.initiatedBy} /></FieldRow>
              </div>
            </div>
            <FieldRow label="Description">
              {stepSigned(1) ? (
                <ReadonlyField value={wo.woDescription} />
              ) : (
                <DraftTextarea
                  value={d('woDescription', wo.woDescription)}
                  onCommit={v => set('woDescription', v)}
                  disabled={!canSign(1)}
                  style={textareaStyle(!canSign(1))}
                  placeholder="Brief description of this manufacturing work order…"
                />
              )}
            </FieldRow>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <FieldRow label="Revision"><ReadonlyField value={wo.revLevel} /></FieldRow>
              <FieldRow label="Aircraft N#"><ReadonlyField value={wo.aircraftSN} /></FieldRow>
              <FieldRow label="Aircraft Model"><ReadonlyField value={wo.serialNumberEffectivity} /></FieldRow>
              <FieldRow label="MRO Manager"><ReadonlyField value={wo.mroManager} /></FieldRow>
              <FieldRow label="Planned Date"><ReadonlyField value={formatDateMMDDYYYY(wo.plannedDate)} /></FieldRow>
              <FieldRow label="Target Completion Date"><ReadonlyField value={formatDateMMDDYYYY(wo.targetCompletionDate)} /></FieldRow>
              <FieldRow label="Initiated By"><ReadonlyField value={wo.initiatedBy} /></FieldRow>
            </div>
            <FieldRow label="Description">
              {stepSigned(1) ? (
                <ReadonlyField value={wo.woDescription} />
              ) : (
                <DraftTextarea
                  value={d('woDescription', wo.woDescription)}
                  onCommit={v => set('woDescription', v)}
                  disabled={!canSign(1)}
                  style={textareaStyle(!canSign(1))}
                  placeholder="Describe the scope of this work order…"
                />
              )}
            </FieldRow>
          </>
        )}
        <SignButton step={1} canSign={canSign(1)} {...signProps} />
      </WoSection>

      {/* ── Section 2 — Planning Review ────────────────────────────────────── */}
      <WoSection step={2} wo={wo} stepLabels={stepLabels} stepSigned={stepSigned}>
        <div className="flex flex-col gap-4">

          <FieldRow label="Estimated Hours">
            {stepSigned(2) ? (
              <ReadonlyField value={wo.estimatedHours} />
            ) : (
              <div className="flex flex-col gap-1">
                <DraftInput
                  value={d('estimatedHours', wo.estimatedHours)}
                  onCommit={v => set('estimatedHours', v)}
                  disabled={!canSign(2)}
                  style={{ ...inputStyle(!canSign(2)), maxWidth: '180px' }}
                  placeholder="e.g. 12.5"
                />
                <NaButton onNa={() => set('estimatedHours', 'N/A')} locked={!canSign(2)} />
              </div>
            )}
          </FieldRow>

          <ListEditor
            label="Planned Work Steps (up to 10)"
            value={d('plannedSteps', wo.plannedSteps)}
            onChange={v => set('plannedSteps', v)}
            locked={stepSigned(2) || !canSign(2)}
            placeholder="Step instructions…"
            maxItems={10}
            multiline={true}
          />

          {isMfg ? (
            <>
              <FieldRow label="Engineering Drawings (up to 10)">
                <MfgDrawingEditor
                  value={d('drawings', wo.drawings)}
                  onChange={v => set('drawings', v)}
                  locked={stepSigned(2) || !canSign(2)}
                  maxItems={10}
                />
              </FieldRow>
              <FieldRow label="Tooling (up to 10)">
                <MfgToolingEditor
                  value={d('specialTooling', wo.specialTooling)}
                  onChange={v => set('specialTooling', v)}
                  locked={stepSigned(2) || !canSign(2)}
                  maxItems={10}
                />
              </FieldRow>
            </>
          ) : (
            <>
              <FieldRow label="Scope Notes">
                {stepSigned(2) ? (
                  <ReadonlyField value={wo.scopeNotes} />
                ) : (
                  <div className="flex flex-col gap-1">
                    <DraftTextarea
                      value={d('scopeNotes', wo.scopeNotes)}
                      onCommit={v => set('scopeNotes', v)}
                      disabled={!canSign(2)}
                      style={textareaStyle(!canSign(2))}
                      placeholder="Define the scope of work…"
                    />
                    <NaButton onNa={() => set('scopeNotes', 'N/A')} locked={!canSign(2)} />
                  </div>
                )}
              </FieldRow>

              <div
                className="rounded-lg p-3 flex flex-col gap-3"
                style={{ background: 'hsl(var(--muted) / 0.3)', border: '1px solid hsl(var(--border) / 0.2)' }}
              >
                <p className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Reference — Maintenance Manual
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FieldRow label="Maintenance Manual">
                    {stepSigned(2) ? (
                      <ReadonlyField value={wo.maintenanceManual} />
                    ) : (
                      <div className="flex flex-col gap-1">
                        <DraftInput
                          value={d('maintenanceManual', wo.maintenanceManual)}
                          onCommit={v => set('maintenanceManual', v)}
                          disabled={!canSign(2)}
                          style={inputStyle(!canSign(2))}
                          placeholder="e.g. Cessna 750 Maintenance Manual Rev B"
                        />
                        <NaButton onNa={() => set('maintenanceManual', 'N/A')} locked={!canSign(2)} />
                      </div>
                    )}
                  </FieldRow>
                  <FieldRow label="Manual Number">
                    {stepSigned(2) ? (
                      <ReadonlyField value={wo.maintenanceManualNumber} />
                    ) : (
                      <div className="flex flex-col gap-1">
                        <DraftInput
                          value={d('maintenanceManualNumber', wo.maintenanceManualNumber)}
                          onCommit={v => set('maintenanceManualNumber', v)}
                          disabled={!canSign(2)}
                          style={inputStyle(!canSign(2))}
                          placeholder="e.g. #22"
                        />
                        <NaButton onNa={() => set('maintenanceManualNumber', 'N/A')} locked={!canSign(2)} />
                      </div>
                    )}
                  </FieldRow>
                </div>
                <ListEditor
                  label="Chapters Referenced (up to 10)"
                  value={d('chapters', wo.chapters)}
                  onChange={v => set('chapters', v)}
                  locked={stepSigned(2) || !canSign(2)}
                  placeholder="e.g. Chapter #8 — Propulsion"
                  maxItems={10}
                />
              </div>

              <ListEditor
                label="Drawing List (up to 10)"
                value={d('drawings', wo.drawings)}
                onChange={v => set('drawings', v)}
                locked={stepSigned(2) || !canSign(2)}
                placeholder="Drawing number or description"
                maxItems={10}
              />

              <ListEditor
                label="Tools Required (up to 10)"
                value={d('specialTooling', wo.specialTooling)}
                onChange={v => set('specialTooling', v)}
                locked={stepSigned(2) || !canSign(2)}
                placeholder="Tool name or part number"
                maxItems={10}
              />
            </>
          )}
        </div>
        <SignButton step={2} canSign={canSign(2)} {...signProps} />
      </WoSection>

      {/* ── Section 3 — Parts & Materials ─────────────────────────────────── */}
      <WoSection step={3} wo={wo} stepLabels={stepLabels} stepSigned={stepSigned}>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Optional — list parts, part numbers, and quantities. All fields are optional.
        </p>
        <div className="flex flex-col gap-4">
          <FieldRow label={`List of Materials (up to ${isMfg ? 50 : 25} parts)`}>
            <PartsEditor
              value={d('parts', wo.parts)}
              onChange={v => set('parts', v)}
              locked={stepSigned(3)}
              maxItems={isMfg ? 50 : 25}
            />
          </FieldRow>
          <FieldRow label="Additional Notes">
            {stepSigned(3) ? (
              <ReadonlyField value={wo.partsNotes} />
            ) : (
              <div className="flex flex-col gap-1">
                <DraftTextarea
                  value={d('partsNotes', wo.partsNotes)}
                  onCommit={v => set('partsNotes', v)}
                  disabled={!canSign(3)}
                  style={{ ...textareaStyle(!canSign(3)), minHeight: '56px' }}
                  placeholder="Optional notes on parts sourcing, substitutions, etc."
                />
                <NaButton onNa={() => set('partsNotes', 'N/A')} locked={!canSign(3)} />
              </div>
            )}
          </FieldRow>
        </div>
        <SignButton step={3} canSign={canSign(3)} {...signProps} />
        {stepSigned(3) && (
          <button
            onClick={() => openWoPrintView(wo, 'step3')}
            className="mt-3 text-xs px-4 py-1.5 rounded font-semibold flex items-center gap-1.5"
            style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border) / 0.4)', color: 'hsl(var(--foreground))' }}
          >
            🖨 Print Planning Package (Sections 1–3)
          </button>
        )}
      </WoSection>

      {/* ── Section 4 — Tech Execution (shared) ───────────────────────────── */}
      <WoSection step={4} wo={wo} stepLabels={stepLabels} stepSigned={stepSigned}>
        {plannedSteps.length === 0 ? (
          <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
            No planned steps defined in Section 2. Complete Section 2 first.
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
      </WoSection>

      {/* ── Section 5 — QA Inspection #1 (shared) ─────────────────────────── */}
      <WoSection step={5} wo={wo} stepLabels={stepLabels} stepSigned={stepSigned}>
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
                value={d('qa1Result', wo.qa1Result) || 'APPROVED'}
                onChange={e => set('qa1Result', e.target.value)}
                disabled={!canSign(5)}
                style={{ ...inputStyle(!canSign(5)), cursor: !canSign(5) ? 'default' : 'pointer' }}
              >
                <option value="APPROVED">APPROVED</option>
                <option value="REJECTED">REJECTED</option>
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
            <DraftTextarea
              value={d('qa1Notes', wo.qa1Notes)}
              onCommit={v => set('qa1Notes', v)}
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
      </WoSection>

      {/* ── Section 6 — QA Final Sign-Off (shared) ────────────────────────── */}
      <WoSection step={6} wo={wo} stepLabels={stepLabels} stepSigned={stepSigned}>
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
            <DraftTextarea
              value={d('qaFinalNotes', wo.qaFinalNotes)}
              onCommit={v => set('qaFinalNotes', v)}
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
        {isMfg && isClosed && (
          <div className="flex flex-col gap-2 mt-3">
            <div
              className="rounded px-3 py-2 text-xs font-semibold"
              style={{ background: 'hsl(var(--success, 142 71% 45%) / 0.12)', color: 'hsl(var(--success, 142 71% 45%))', border: '1px solid hsl(var(--success, 142 71% 45%) / 0.3)' }}
            >
              ✓ Manufacturing WO CLOSED — compliance email sent automatically
            </div>
            <button
              onClick={() => openWoPrintView(wo, 'step6')}
              className="self-start text-xs px-4 py-1.5 rounded font-semibold flex items-center gap-1.5"
              style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border) / 0.4)', color: 'hsl(var(--foreground))' }}
            >
              🖨 Print / View Full Document
            </button>
          </div>
        )}
      </WoSection>

      {/* ── Section 7 — Supervisor Close-Out (MRO only) ───────────────────── */}
      {!isMfg && (
        <WoSection step={7} wo={wo} stepLabels={stepLabels} stepSigned={stepSigned}>
          <div className="mb-3">
            <FieldRow label="Supervisor Stamp #">
              <ReadonlyField value={stepSigned(7) ? wo.supervisorStamp : (session.stampNumber ?? null)} />
            </FieldRow>
          </div>
          <FieldRow label="Close-Out Notes">
            {stepSigned(7) ? (
              <ReadonlyField value={wo.closeOutNotes} />
            ) : (
              <DraftTextarea
                value={d('closeOutNotes', wo.closeOutNotes)}
                onCommit={v => set('closeOutNotes', v)}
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
                ✓ WO Planning CLOSED — compliance email sent automatically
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
        </WoSection>
      )}
    </div>
  );
}

