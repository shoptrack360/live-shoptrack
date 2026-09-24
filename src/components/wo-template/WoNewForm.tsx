/**
 * WoNewForm — Step 1 creation form for WO Templates (WOT-XXXX).
 * Fields: Work Order #, Aircraft S/N, Task #, Rev Level, Description.
 * Only admin may reach this.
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

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {label}{required && <span style={{ color: 'hsl(var(--destructive))' }}> *</span>}
      </label>
      {children}
    </div>
  );
}

export default function WoNewForm({ session, onCreated, onCancel }: Props) {
  const [nextNum, setNextNum] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [workOrderNumber, setWorkOrderNumber] = useState('');
  const [aircraftSN, setAircraftSN] = useState('');
  const [taskNumber, setTaskNumber] = useState('');
  const [revLevel, setRevLevel] = useState('');
  const [woDescription, setWoDescription] = useState('');

  useEffect(() => {
    fetch('/api/wo-template/next-number')
      .then(r => r.json() as Promise<{ nextNumber: string }>)
      .then(d => { setNextNum(d.nextNumber); setLoading(false); })
      .catch(() => { setError('Failed to get next WO Template number'); setLoading(false); });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!workOrderNumber.trim() || !aircraftSN.trim() || !taskNumber.trim()) {
      setError('Work Order #, Aircraft S/N, and Task # are required.');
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
          workOrderNumber: workOrderNumber.trim(),
          aircraftSN: aircraftSN.trim(),
          taskNumber: taskNumber.trim(),
          revLevel: revLevel.trim() || null,
          initiatedBy: session.username,
          woDescription: woDescription.trim() || null,
        }),
      });
      const data = await res.json() as { ok?: boolean; id?: number; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Failed to create WO Template');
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
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2
            className="text-base font-bold"
            style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
          >
            Initiate WO Template — Step 1
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Planning, parts, execution, and QA steps are completed in the workflow after creation.
          </p>
        </div>
        <button
          onClick={onCancel}
          className="text-xs px-3 py-1 rounded"
          style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
        >
          Cancel
        </button>
      </div>

      {loading ? (
        <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>Assigning WO Template number…</p>
      ) : (
        <form onSubmit={e => void handleSubmit(e)} className="flex flex-col gap-4">
          {/* WOT number badge */}
          <div
            className="rounded-lg px-4 py-3 flex items-center gap-3"
            style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border) / 0.2)' }}
          >
            <span className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>WOT #</span>
            <span className="text-lg font-bold font-mono" style={{ color: 'hsl(var(--primary))' }}>{nextNum}</span>
            <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Initiated by: <strong>{session.username}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Work Order #" required>
              <input
                required
                autoFocus
                value={workOrderNumber}
                onChange={e => setWorkOrderNumber(e.target.value)}
                placeholder="e.g. WO-2024-001"
                style={inp}
              />
            </Field>
            <Field label="Aircraft S/N" required>
              <input
                required
                value={aircraftSN}
                onChange={e => setAircraftSN(e.target.value)}
                placeholder="e.g. SN-12345"
                style={inp}
              />
            </Field>
            <Field label="Task #" required>
              <input
                required
                value={taskNumber}
                onChange={e => setTaskNumber(e.target.value)}
                placeholder="e.g. T-101"
                style={inp}
              />
            </Field>
            <Field label="Rev Level">
              <input
                value={revLevel}
                onChange={e => setRevLevel(e.target.value)}
                placeholder="e.g. Rev A"
                style={inp}
              />
            </Field>
          </div>

          <Field label="Work Order Description">
            <textarea
              value={woDescription}
              onChange={e => setWoDescription(e.target.value)}
              placeholder="Brief description of the work order scope…"
              style={{ ...inp, minHeight: '72px', resize: 'vertical' as const }}
            />
          </Field>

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
              {submitting ? 'Creating…' : 'Create WO Template'}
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
