/**
 * WoNewForm — Section 1 creation form for WO Planners.
 *
 * Step 0: User selects WO type — MRO (MRO-XXXX) or Manufacturing (MFG-XXXX).
 * Step 1: Type-specific Section 1 fields are shown.
 *
 * MRO fields  : Aircraft N#, Aircraft Model, Rev, MRO Manager,
 *               Planned Date (req), Target Completion Date (req), Description
 * Mfg fields  : Aircraft S/N (opt), Assembly Number (opt), Assembly Rev (opt),
 *               Planned Date (req), Description (opt)
 */
import { useState, useEffect } from 'react';
import type { WoSession, WoType } from './types';

interface Props {
  session: WoSession;
  onCreated: (id: number | null) => void;
  onCancel: () => void;
}

const inp: React.CSSProperties = {
  background: 'hsl(var(--background))',
  border: '1px solid hsl(var(--border) / 0.35)',
  color: 'hsl(var(--foreground))',
  borderRadius: '4px',
  padding: '7px 10px',
  fontSize: '13px',
  width: '100%',
  outline: 'none',
  fontFamily: 'inherit',
};

function Field({
  label, required, hint, children,
}: {
  label: string; required?: boolean; hint?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label
        className="text-[10px] font-bold tracking-widest uppercase"
        style={{ color: 'hsl(var(--primary))' }}
      >
        {label}
        {required && <span style={{ color: 'hsl(var(--destructive))' }}> *</span>}
        {hint && (
          <span className="ml-1 font-normal normal-case tracking-normal" style={{ color: 'hsl(var(--muted-foreground))', opacity: 0.7 }}>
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
  // ── Type selection ──────────────────────────────────────────────────────────
  const [woType, setWoType] = useState<WoType | null>(null);

  // ── WO number ──────────────────────────────────────────────────────────────
  const [nextNum, setNextNum] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // ── Shared fields ──────────────────────────────────────────────────────────
  const [plannedDate, setPlannedDate] = useState(todayISO());
  const [woDescription, setWoDescription] = useState('');
  const [aircraftSN, setAircraftSN] = useState('');
  const [revLevel, setRevLevel] = useState('');

  // ── MRO-only fields ────────────────────────────────────────────────────────
  const [targetCompletionDate, setTargetCompletionDate] = useState('');
  const [serialNumberEffectivity, setSerialNumberEffectivity] = useState('');
  const [mroManager, setMroManager] = useState('');

  // ── Mfg-only fields ────────────────────────────────────────────────────────
  const [assemblyNumber, setAssemblyNumber] = useState('');
  const [assemblyRevLevel, setAssemblyRevLevel] = useState('');

  // Fetch next WO number whenever type is selected
  useEffect(() => {
    if (!woType) return;
    setLoading(true);
    setNextNum('');
    setError('');
    fetch(`/api/wo-template/next-number?type=${woType}`)
      .then(r => r.json() as Promise<{ nextNumber: string }>)
      .then(d => { setNextNum(d.nextNumber); setLoading(false); })
      .catch(() => { setError('Failed to get next WO number'); setLoading(false); });
  }, [woType]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!plannedDate) { setError('Planned Date is required.'); return; }
    if (woType === 'mro' && !targetCompletionDate) {
      setError('Target Completion Date is required.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const body: Record<string, unknown> = {
        woNumber: nextNum,
        woType,
        aircraftSN: aircraftSN.trim() || null,
        revLevel: revLevel.trim() || null,
        plannedDate: plannedDate || null,
        initiatedBy: session.username,
        woDescription: woDescription.trim() || null,
      };
      if (woType === 'mro') {
        body.serialNumberEffectivity = serialNumberEffectivity.trim() || null;
        body.mroManager = mroManager.trim() || null;
        body.targetCompletionDate = targetCompletionDate.trim() || null;
      } else {
        body.assemblyNumber = assemblyNumber.trim() || null;
        body.assemblyRevLevel = assemblyRevLevel.trim() || null;
      }

      const res = await fetch('/api/wo-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json() as { ok?: boolean; id?: number; woNumber?: string; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Failed to create WO Plan');
        return;
      }
      onCreated(data.id ?? null);
    } catch {
      setError('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  // ── Type selector screen ────────────────────────────────────────────────────
  if (!woType) {
    return (
      <div className="p-4 max-w-2xl mx-auto">
        <div className="flex items-start justify-between mb-6 gap-3">
          <div>
            <h2
              className="text-base font-bold"
              style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
            >
              Initiate Work Order Planning
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Select the work order type to begin.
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* MRO */}
          <button
            type="button"
            onClick={() => setWoType('mro')}
            className="rounded-xl p-5 text-left flex flex-col gap-2 transition-all"
            style={{
              border: '2px solid hsl(var(--primary) / 0.4)',
              background: 'hsl(var(--primary) / 0.04)',
            }}
          >
            <span
              className="text-xs font-bold font-mono px-2 py-0.5 rounded self-start"
              style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}
            >
              MRO-XXXX
            </span>
            <span className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>
              MRO Work Order
            </span>
            <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Maintenance, Repair &amp; Overhaul — 7 sections including Supervisor Close-Out.
            </span>
          </button>

          {/* Manufacturing */}
          <button
            type="button"
            onClick={() => setWoType('mfg')}
            className="rounded-xl p-5 text-left flex flex-col gap-2 transition-all"
            style={{
              border: '2px solid hsl(var(--secondary) / 0.4)',
              background: 'hsl(var(--secondary) / 0.04)',
            }}
          >
            <span
              className="text-xs font-bold font-mono px-2 py-0.5 rounded self-start"
              style={{ background: 'hsl(var(--secondary) / 0.15)', color: 'hsl(var(--secondary))' }}
            >
              MFG-XXXX
            </span>
            <span className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>
              Manufacturing Work Order
            </span>
            <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Production &amp; fabrication — 6 sections, no Supervisor Close-Out.
            </span>
          </button>
        </div>
      </div>
    );
  }

  const isMfg = woType === 'mfg';
  const typeColor = isMfg ? 'hsl(var(--secondary))' : 'hsl(var(--primary))';
  const typeBg   = isMfg ? 'hsl(var(--secondary) / 0.15)' : 'hsl(var(--primary) / 0.15)';

  return (
    <div className="p-4 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-5 gap-3">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <h2
              className="text-base font-bold"
              style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
            >
              Initiate Work Order Planning
            </h2>
            <span
              className="text-[11px] font-bold font-mono px-2 py-0.5 rounded"
              style={{ background: typeBg, color: typeColor }}
            >
              {isMfg ? 'Manufacturing' : 'MRO'}
            </span>
          </div>
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Section 1 — Planning steps, references, tools, and parts are added in the workflow after creation.{' '}
            <button
              type="button"
              onClick={() => { setWoType(null); setNextNum(''); setError(''); }}
              className="underline"
              style={{ color: typeColor }}
            >
              Change type
            </button>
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
        <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>Assigning WO number…</p>
      ) : (
        <form onSubmit={e => void handleSubmit(e)} className="flex flex-col gap-4">

          {/* WO number + Initiated By badge */}
          <div
            className="rounded-lg px-4 py-3 flex items-center gap-3 flex-wrap"
            style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border) / 0.2)' }}
          >
            <span className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>WO #</span>
            <span className="text-lg font-bold font-mono" style={{ color: typeColor }}>{nextNum}</span>
            <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Initiated by: <strong>{session.username.toLowerCase()}</strong>
            </span>
          </div>

          {/* ── MFG Section 1 layout ─────────────────────────────────────────── */}
          {isMfg ? (
            <>
              {/* Required */}
              <div
                className="rounded-lg p-3 flex flex-col gap-3"
                style={{ border: '1px solid hsl(var(--secondary) / 0.25)', background: 'hsl(var(--secondary) / 0.03)' }}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: typeColor }}>
                  Required
                </p>
                <Field label="Planned Date" required hint="when work is scheduled to begin">
                  <input
                    type="date"
                    required
                    value={plannedDate}
                    onChange={e => setPlannedDate(e.target.value)}
                    style={inp}
                  />
                </Field>
              </div>

              {/* Optional */}
              <div
                className="rounded-lg p-3 flex flex-col gap-3"
                style={{ border: '1px solid hsl(var(--border) / 0.2)' }}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Optional
                </p>

                {/* Aircraft S/N (top-left) + Planned Date already above */}
                <Field label="Aircraft S/N" hint="optional">
                  <input
                    value={aircraftSN}
                    onChange={e => setAircraftSN(e.target.value)}
                    placeholder="e.g. N2332"
                    style={inp}
                  />
                </Field>

                {/* Assembly Number + Assembly Rev Level (left col, below Aircraft S/N) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Assembly Number" hint="optional">
                    <input
                      value={assemblyNumber}
                      onChange={e => setAssemblyNumber(e.target.value)}
                      placeholder="e.g. ASM-4421"
                      style={inp}
                    />
                  </Field>
                  <Field label="Assembly Rev Level" hint="optional">
                    <input
                      value={assemblyRevLevel}
                      onChange={e => setAssemblyRevLevel(e.target.value)}
                      placeholder="e.g. B"
                      style={inp}
                    />
                  </Field>
                </div>

                {/* Revision (WO revision) */}
                <Field label="Revision" hint="optional">
                  <input
                    value={revLevel}
                    onChange={e => setRevLevel(e.target.value)}
                    placeholder="e.g. A"
                    style={inp}
                  />
                </Field>

                {/* Description */}
                <Field label="Description" hint="optional">
                  <input
                    value={woDescription}
                    onChange={e => setWoDescription(e.target.value)}
                    placeholder="Brief description of this work order"
                    style={inp}
                  />
                </Field>
              </div>
            </>
          ) : (
            /* ── MRO Section 1 layout ─────────────────────────────────────── */
            <>
              {/* Required */}
              <div
                className="rounded-lg p-3 flex flex-col gap-3"
                style={{ border: '1px solid hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.03)' }}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'hsl(var(--primary))' }}>
                  Required
                </p>
                <Field label="Planned Date" required hint="when work is scheduled to begin">
                  <input
                    type="date"
                    required
                    value={plannedDate}
                    onChange={e => setPlannedDate(e.target.value)}
                    style={inp}
                  />
                </Field>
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

              {/* Optional */}
              <div
                className="rounded-lg p-3 flex flex-col gap-3"
                style={{ border: '1px solid hsl(var(--border) / 0.2)' }}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Optional
                </p>
                <Field label="Revision" hint="optional">
                  <input
                    value={revLevel}
                    onChange={e => setRevLevel(e.target.value)}
                    placeholder="e.g. A"
                    style={inp}
                  />
                </Field>
                <Field label="Description" hint="optional">
                  <input
                    value={woDescription}
                    onChange={e => setWoDescription(e.target.value)}
                    placeholder="e.g. Remove and replace the entry door."
                    style={inp}
                  />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Aircraft N#" hint="optional">
                    <input
                      value={aircraftSN}
                      onChange={e => setAircraftSN(e.target.value)}
                      placeholder="e.g. N2332"
                      style={inp}
                    />
                  </Field>
                  <Field label="Aircraft Model" hint="optional">
                    <input
                      value={serialNumberEffectivity}
                      onChange={e => setSerialNumberEffectivity(e.target.value)}
                      placeholder="e.g. Boeing 737-800"
                      style={inp}
                    />
                  </Field>
                </div>
                <Field label="MRO Manager" hint="optional">
                  <input
                    value={mroManager}
                    onChange={e => setMroManager(e.target.value)}
                    placeholder="e.g. ES or MM"
                    style={inp}
                  />
                </Field>
              </div>
            </>
          )}

          {error && (
            <p className="text-sm" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded text-sm font-semibold"
              style={{
                background: typeColor,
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
