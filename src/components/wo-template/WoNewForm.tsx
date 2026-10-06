/**
 * WoNewForm — Step 1 creation form for WO Planners (WOT-XXXX).
 *
 * Section 1 required fields: WO # (auto-generated), Date, Initiated By.
 * All other fields are optional.
 */
import { useState, useEffect } from 'react';
import type { WoSession } from './types';

interface Props {
  session: WoSession;
  onCreated: (id: number) => void;
  onCancel: () => void;
}

const inp: React.CSSProperties = {
  background: 'hsl(var(--background))',
  border: '1px solid hsl(var(--border) / 0.4)',
  color: 'hsl(var(--foreground))',
  borderRadius: '4px',
  padding: '6px 10px',
  fontSize: '13px',
  width: '100%',
  outline: 'none',
};

function Field({
  label, required, hint, children,
}: {
  label: string; required?: boolean; hint?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {label}
        {required && <span style={{ color: 'hsl(var(--destructive))' }}> *</span>}
        {hint && (
          <span className="ml-1 font-normal" style={{ color: 'hsl(var(--muted-foreground))', opacity: 0.7 }}>
            — {hint}
          </span>
        )}
      </label>
      {children}
    </div>
  );
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function WoNewForm({ session, onCreated, onCancel }: Props) {
  const [nextNum, setNextNum] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Section 1 fields
  const [workOrderNumber, setWorkOrderNumber] = useState('');
  const [plannedDate, setPlannedDate] = useState(todayISO());
  const [targetCompletionDate, setTargetCompletionDate] = useState('');
  // initiatedBy comes from session — shown read-only, sent on submit

  // Optional fields
  const [woDescription, setWoDescription] = useState('');
  const [aircraftSN, setAircraftSN] = useState('');
  const [serialNumberEffectivity, setSerialNumberEffectivity] = useState('');
  const [revLevel, setRevLevel] = useState('');
  const [mroManager, setMroManager] = useState('');

  useEffect(() => {
    fetch('/api/wo-template/next-number')
      .then(r => r.json() as Promise<{ nextNumber: string }>)
      .then(d => { setNextNum(d.nextNumber); setLoading(false); })
      .catch(() => { setError('Failed to get next WO Planning number'); setLoading(false); });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!plannedDate) {
      setError('Date is required.');
      return;
    }
    if (!targetCompletionDate) {
      setError('Target Completion Date is required.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/wo-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          woNumber: nextNum,
          workOrderNumber: workOrderNumber.trim() || null,
          aircraftSN: aircraftSN.trim() || null,
          revLevel: revLevel.trim() || null,
          serialNumberEffectivity: serialNumberEffectivity.trim() || null,
          mroManager: mroManager.trim() || null,
          plannedDate: plannedDate || null,
          targetCompletionDate: targetCompletionDate.trim() || null,
          initiatedBy: session.username,
          woDescription: woDescription.trim() || null,
        }),
      });
      const data = await res.json() as { ok?: boolean; id?: number; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Failed to create WO Plan');
        return;
      }
      onCreated(data.id!);
    } catch {
      setError('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="p-4 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-5 gap-3">
        <div>
          <h2
            className="text-base font-bold"
            style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
          >
            Initiate Work Order Template
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Section 1 — Planning steps, references, tools, and parts are added in the workflow after creation.
          </p>
        </div>
        <button
          onClick={onCancel}
          className="shrink-0 text-xs px-3 py-1 rounded"
          style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
        >
          Cancel
        </button>
      </div>

      {loading ? (
        <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>Assigning WO Planning number…</p>
      ) : (
        <form onSubmit={e => void handleSubmit(e)} className="flex flex-col gap-4">

          {/* WOT number + Initiated By badge */}
          <div
            className="rounded-lg px-4 py-3 flex items-center gap-3 flex-wrap"
            style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border) / 0.2)' }}
          >
            <span className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>WOT #</span>
            <span className="text-lg font-bold font-mono" style={{ color: 'hsl(var(--primary))' }}>{nextNum}</span>
            <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Initiated by: <strong>{session.username}</strong>
            </span>
          </div>

          {/* ── Required fields ─────────────────────────────────────────── */}
          <div
            className="rounded-lg p-3 flex flex-col gap-3"
            style={{ border: '1px solid hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.03)' }}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'hsl(var(--primary))' }}>
              Required
            </p>

            {/* Date */}
            <Field label="Date" required>
              <input
                type="date"
                required
                value={plannedDate}
                onChange={e => setPlannedDate(e.target.value)}
                style={inp}
              />
            </Field>

            {/* Target Completion Date */}
            <Field label="Target Completion Date" required hint="when work must be done">
              <input
                type="date"
                required
                value={targetCompletionDate}
                onChange={e => setTargetCompletionDate(e.target.value)}
                style={inp}
              />
            </Field>
          </div>

          {/* ── Optional fields ─────────────────────────────────────────── */}
          <div
            className="rounded-lg p-3 flex flex-col gap-3"
            style={{ border: '1px solid hsl(var(--border) / 0.2)' }}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Optional
            </p>

            {/* WO # + Revision */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Work Order #" hint="optional">
                <input
                  value={workOrderNumber}
                  onChange={e => setWorkOrderNumber(e.target.value)}
                  placeholder="e.g. ST-009"
                  style={inp}
                />
              </Field>
              <Field label="Revision" hint="optional">
                <input
                  value={revLevel}
                  onChange={e => setRevLevel(e.target.value)}
                  placeholder="e.g. A"
                  style={inp}
                />
              </Field>
            </div>

            {/* Description */}
            <Field label="Description" hint="optional">
              <input
                value={woDescription}
                onChange={e => setWoDescription(e.target.value)}
                placeholder="e.g. Remove and replace the entry door."
                style={inp}
              />
            </Field>

            {/* Aircraft S/N + Serial Number Effectivity */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Aircraft S/N" hint="optional">
                <input
                  value={aircraftSN}
                  onChange={e => setAircraftSN(e.target.value)}
                  placeholder="e.g. 5544"
                  style={inp}
                />
              </Field>
              <Field label="Serial Number Effectivity" hint="optional">
                <input
                  value={serialNumberEffectivity}
                  onChange={e => setSerialNumberEffectivity(e.target.value)}
                  placeholder="e.g. N/A or 5544–5600"
                  style={inp}
                />
              </Field>
            </div>

            {/* MRO Manager */}
            <Field label="MRO Manager" hint="optional">
              <input
                value={mroManager}
                onChange={e => setMroManager(e.target.value)}
                placeholder="e.g. ES or MM"
                style={inp}
              />
            </Field>
          </div>

          {error && (
            <p className="text-sm" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded text-sm font-semibold"
              style={{
                background: 'hsl(var(--primary))',
                color: 'hsl(var(--primary-foreground))',
                opacity: submitting ? 0.6 : 1,
              }}
            >
              {submitting ? 'Creating…' : 'Create WO Plan'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded text-sm"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
