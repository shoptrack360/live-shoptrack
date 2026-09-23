/**
 * NcrNewFormShop — Step 1 creation form for Shop NCRs (NCR-XXXX).
 * Fields: Aircraft S/N, Task #, Work Order #
 * Only inspector | admin may reach this.
 */
import { useState, useEffect } from 'react';
import type { NcrSession } from './types';

interface Props {
  session: NcrSession;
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

export default function NcrNewFormShop({ session, onCreated, onCancel }: Props) {
  const [nextNum, setNextNum] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [aircraftSN, setAircraftSN] = useState('');
  const [taskNumber, setTaskNumber] = useState('');
  const [workOrder, setWorkOrder] = useState('');

  useEffect(() => {
    fetch('/api/ncr/next-number?type=shop')
      .then(r => r.json() as Promise<{ number: string }>)
      .then(d => { setNextNum(d.number); setLoading(false); })
      .catch(() => { setError('Failed to get next NCR number'); setLoading(false); });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!aircraftSN.trim() || !taskNumber.trim()) {
      setError('Aircraft S/N and Task # are required.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/ncr/workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'shop',
          ncrNumber: nextNum,
          aircraftSN: aircraftSN.trim(),
          taskNumber: taskNumber.trim(),
          workOrder: workOrder.trim() || null,
          initiatedBy: session.username,
        }),
      });
      const data = await res.json() as { ok?: boolean; id?: number; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Failed to create NCR');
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
            Initiate Shop NCR — Step 1
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            NC Type, Severity, and Description are completed in the workflow after creation.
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
        <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>Assigning NCR number…</p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* NCR number badge */}
          <div
            className="rounded-lg px-4 py-3 flex items-center gap-3"
            style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border) / 0.2)' }}
          >
            <span className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>NCR #</span>
            <span className="text-lg font-bold font-mono" style={{ color: 'hsl(var(--primary))' }}>{nextNum}</span>
            <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Initiated by: <strong>{session.username}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Aircraft S/N" required>
              <input
                required
                autoFocus
                value={aircraftSN}
                onChange={e => setAircraftSN(e.target.value)}
                placeholder="e.g. 12345"
                style={inp}
              />
            </Field>
            <Field label="Task #" required>
              <input
                required
                value={taskNumber}
                onChange={e => setTaskNumber(e.target.value)}
                placeholder="e.g. T-4421"
                style={inp}
              />
            </Field>
            <Field label="Work Order # (optional)">
              <input
                value={workOrder}
                onChange={e => setWorkOrder(e.target.value)}
                placeholder="e.g. WO-8801"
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
              {submitting ? 'Creating…' : 'Create NCR'}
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
