/**
 * NcrNewFormRec — Step 1 creation form for Receiving NCRs (RNCR-XXXX).
 *
 * Flow:
 *   1. PO # (always required)
 *   2. Path selector: Kit-based | Part-based
 *      Kit path  → Kit #* + Part Description (opt) + Quantity* + Serial # (opt)
 *      Part path → Part #* + Part Description (opt) + Quantity* + Lot # (opt) + Serial # (opt)
 *
 * Only inspector | admin may reach this.
 */
import { useState, useEffect } from 'react';
import type { NcrSession } from './types';

type RecPath = 'kit' | 'part';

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

export default function NcrNewFormRec({ session, onCreated, onCancel }: Props) {
  const [nextNum, setNextNum]       = useState('');
  const [loading, setLoading]       = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]           = useState('');

  // Always-present
  const [poNumber, setPoNumber]               = useState('');
  const [recPath, setRecPath]                 = useState<RecPath>('kit');

  // Kit path
  const [kitNumber, setKitNumber]             = useState('');

  // Part path
  const [partNumber, setPartNumber]           = useState('');
  const [lotNumber, setLotNumber]             = useState('');

  // Shared
  const [partDescription, setPartDescription] = useState('');
  const [quantity, setQuantity]               = useState('1');
  const [serialNumber, setSerialNumber]       = useState('');

  const isKit  = recPath === 'kit';
  const isPart = recPath === 'part';

  useEffect(() => {
    fetch('/api/ncr/next-number?type=rec')
      .then(r => r.json() as Promise<{ number: string }>)
      .then(d => { setNextNum(d.number); setLoading(false); })
      .catch(() => { setError('Failed to get next RNCR number'); setLoading(false); });
  }, []);

  // Clear path-specific fields when switching paths
  function switchPath(p: RecPath) {
    setRecPath(p);
    if (p === 'kit') { setPartNumber(''); setLotNumber(''); }
    else             { setKitNumber(''); }
    setPartDescription('');
    setQuantity('1');
    setSerialNumber('');
    setError('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!poNumber.trim()) { setError('PO # is required.'); return; }
    if (isKit  && !kitNumber.trim())  { setError('Kit # is required.'); return; }
    if (isPart && !partNumber.trim()) { setError('Part # is required.'); return; }
    if (!quantity || Number(quantity) < 1) { setError('Quantity must be at least 1.'); return; }

    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/ncr/workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'rec',
          recNcrNumber:    nextNum,
          poNumber:        poNumber.trim(),
          recPath,
          kitNumber:       isKit  ? kitNumber.trim()  : null,
          partNumber:      isPart ? partNumber.trim() : null,
          partDescription: partDescription.trim() || null,
          lotNumber:       isPart ? (lotNumber.trim() || null) : null,
          serialNumber:    serialNumber.trim() || null,
          quantity:        Number(quantity) || 1,
          initiatedBy:     session.username,
        }),
      });
      const data = await res.json() as { ok?: boolean; id?: number; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? 'Failed to create RNCR'); return; }
      onCreated(data.id!);
    } catch {
      setError('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  const pathOpts: { value: RecPath; label: string; desc: string }[] = [
    { value: 'kit',  label: 'Kit-based',  desc: 'Kit # required — e.g. 4 of the same kit' },
    { value: 'part', label: 'Part-based', desc: 'Part # + Qty required; Lot # optional' },
  ];

  return (
    <div className="p-4 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2
            className="text-base font-bold"
            style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
          >
            Initiate Receiving NCR — Step 1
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
        <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>Assigning RNCR number…</p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">

          {/* RNCR number badge */}
          <div
            className="rounded-lg px-4 py-3 flex items-center gap-3"
            style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border) / 0.2)' }}
          >
            <span className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>RNCR #</span>
            <span className="text-lg font-bold font-mono" style={{ color: 'hsl(var(--primary))' }}>{nextNum}</span>
            <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Initiated by: <strong>{session.username}</strong>
            </span>
          </div>

          {/* PO # — always first */}
          <Field label="PO #" required>
            <input
              required
              autoFocus
              value={poNumber}
              onChange={e => setPoNumber(e.target.value)}
              placeholder="e.g. PO-20045"
              style={inp}
            />
          </Field>

          {/* Path selector */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Receiving Type <span style={{ color: 'hsl(var(--destructive))' }}>*</span>
            </label>
            <div className="flex gap-2 flex-wrap">
              {pathOpts.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => switchPath(opt.value)}
                  className="flex flex-col items-start px-3 py-2 rounded-lg text-left flex-1 min-w-[140px]"
                  style={{
                    border:     recPath === opt.value ? '1.5px solid hsl(var(--primary))' : '1px solid hsl(var(--border) / 0.4)',
                    background: recPath === opt.value ? 'hsl(var(--primary) / 0.08)'      : 'hsl(var(--muted) / 0.4)',
                  }}
                >
                  <span
                    className="text-xs font-semibold"
                    style={{ color: recPath === opt.value ? 'hsl(var(--primary))' : 'hsl(var(--foreground))' }}
                  >
                    {opt.label}
                  </span>
                  <span className="text-[10px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {opt.desc}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Path-specific fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

            {/* Kit path */}
            {isKit && (
              <Field label="Kit #" required>
                <input
                  required
                  value={kitNumber}
                  onChange={e => setKitNumber(e.target.value)}
                  placeholder="e.g. KIT-7712"
                  style={inp}
                />
              </Field>
            )}

            {/* Part path */}
            {isPart && (
              <Field label="Part #" required>
                <input
                  required
                  value={partNumber}
                  onChange={e => setPartNumber(e.target.value)}
                  placeholder="e.g. PN-4490-A"
                  style={inp}
                />
              </Field>
            )}

            {/* Shared: Part Description */}
            <Field label="Part Description">
              <input
                value={partDescription}
                onChange={e => setPartDescription(e.target.value)}
                placeholder="e.g. Hydraulic fitting"
                style={inp}
              />
            </Field>

            {/* Shared: Quantity — required on both paths */}
            <Field label="Quantity" required>
              <input
                required
                type="number"
                min="1"
                value={quantity}
                onChange={e => setQuantity(e.target.value)}
                style={inp}
              />
            </Field>

            {/* Part path only: Lot # (optional — batch material) */}
            {isPart && (
              <Field label="Lot # (optional)">
                <input
                  value={lotNumber}
                  onChange={e => setLotNumber(e.target.value)}
                  placeholder="e.g. LOT-2024-0042"
                  style={inp}
                />
              </Field>
            )}

            {/* Shared: Serial # (optional on both paths) */}
            <Field label="Serial # (optional)">
              <input
                value={serialNumber}
                onChange={e => setSerialNumber(e.target.value)}
                placeholder="Serial number"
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
              {submitting ? 'Creating…' : 'Create RNCR'}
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
