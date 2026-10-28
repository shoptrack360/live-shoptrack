/**
 * NcrNewForm — Step 1 creation form.
 * Fetches the next NCR number, collects header fields, and POSTs to create.
 * Only inspector | admin may reach this.
 */
import { useState, useEffect } from 'react';
import type { NcrSession, NcrType, NcrOrigin } from './types';

interface Props {
  session: NcrSession;
  ncrType: NcrType;
  onCreated: (id: number) => void;
  onCancel: () => void;
}

export default function NcrNewForm({ session, ncrType, onCreated, onCancel }: Props) {
  const isRec = ncrType === 'rec';
  const [nextNum, setNextNum] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Shop fields
  const [ncrOrigin, setNcrOrigin] = useState<NcrOrigin>('aircraft_work');
  const [aircraftSN, setAircraftSN] = useState('');
  const [taskNumber, setTaskNumber] = useState('');
  const [workOrder, setWorkOrder] = useState('');
  const isMfg = ncrOrigin === 'component_mfg';

  // Rec fields
  const [poNumber, setPoNumber] = useState('');
  const [kitNumber, setKitNumber] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [partDescription, setPartDescription] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [quantity, setQuantity] = useState('1');

  useEffect(() => {
    fetch(`/api/ncr/next-number?type=${ncrType}`)
      .then(r => r.json() as Promise<{ number: string }>)
      .then(d => { setNextNum(d.number); setLoading(false); })
      .catch(() => { setError('Failed to get next NCR number'); setLoading(false); });
  }, [ncrType]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const body = isRec
        ? {
            type: 'rec',
            recNcrNumber: nextNum,
            poNumber: poNumber.trim(),
            kitNumber: kitNumber.trim(),
            partNumber: partNumber.trim(),
            partDescription: partDescription.trim() || null,
            lotNumber: lotNumber.trim() || null,
            serialNumber: serialNumber.trim() || null,
            quantity: Number(quantity) || 1,
            initiatedBy: session.username,
          }
        : {
            type: 'shop',
            ncrNumber: nextNum,
            ncrOrigin,
            aircraftSN: aircraftSN.trim() || (isMfg ? 'STOCK' : ''),
            taskNumber: taskNumber.trim() || null,
            workOrder: workOrder.trim() || null,
            initiatedBy: session.username,
          };

      const res = await fetch('/api/ncr/workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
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

  function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
      <div className="flex flex-col gap-1">
        <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {label}
        </label>
        {children}
      </div>
    );
  }

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <h2
          className="text-base font-bold"
          style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
        >
          Initiate {isRec ? 'Receiving NCR' : 'NCR'} — Step 1
        </h2>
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
          {/* NCR number (read-only) */}
          <div
            className="rounded-lg px-4 py-3 flex items-center gap-3"
            style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border) / 0.2)' }}
          >
            <span className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {isRec ? 'RNCR #' : 'NCR #'}
            </span>
            <span
              className="text-lg font-bold font-mono"
              style={{ color: 'hsl(var(--primary))' }}
            >
              {nextNum}
            </span>
            <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Initiated by: <strong>{session.username}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {isRec ? (
              <>
                <Field label="PO # *">
                  <input required value={poNumber} onChange={e => setPoNumber(e.target.value)} style={inp} />
                </Field>
                <Field label="Kit # *">
                  <input required value={kitNumber} onChange={e => setKitNumber(e.target.value)} style={inp} />
                </Field>
                <Field label="Part # *">
                  <input required value={partNumber} onChange={e => setPartNumber(e.target.value)} style={inp} />
                </Field>
                <Field label="Part Description">
                  <input value={partDescription} onChange={e => setPartDescription(e.target.value)} style={inp} />
                </Field>
                <Field label="Lot # (optional)">
                  <input value={lotNumber} onChange={e => setLotNumber(e.target.value)} style={inp} />
                </Field>
                <Field label="Serial # (optional)">
                  <input value={serialNumber} onChange={e => setSerialNumber(e.target.value)} style={inp} />
                </Field>
                <Field label="Quantity *">
                  <input required type="number" min="1" value={quantity} onChange={e => setQuantity(e.target.value)} style={inp} />
                </Field>
              </>
            ) : (
              <>
                {/* NCR Origin selector */}
                <div className="col-span-full flex flex-col gap-1.5">
                  <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    NCR Origin <span style={{ color: 'hsl(var(--destructive))' }}>*</span>
                  </label>
                  <div className="flex gap-2 flex-wrap">
                    {([
                      { value: 'aircraft_work' as const, label: 'Aircraft Work', desc: 'S/N + Task # required' },
                      { value: 'component_mfg' as const, label: 'Component MFG / Build-to-Stock', desc: 'WO # required' },
                    ]).map(opt => (
                      <button key={opt.value} type="button" onClick={() => setNcrOrigin(opt.value)}
                        className="flex flex-col items-start px-3 py-2 rounded-lg text-left flex-1 min-w-[140px]"
                        style={{
                          border: ncrOrigin === opt.value ? '1.5px solid hsl(var(--primary))' : '1px solid hsl(var(--border) / 0.4)',
                          background: ncrOrigin === opt.value ? 'hsl(var(--primary) / 0.08)' : 'hsl(var(--muted) / 0.4)',
                        }}>
                        <span className="text-xs font-semibold" style={{ color: ncrOrigin === opt.value ? 'hsl(var(--primary))' : 'hsl(var(--foreground))' }}>{opt.label}</span>
                        <span className="text-[10px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <Field label={isMfg ? 'Aircraft S/N (optional)' : 'Aircraft S/N *'}>
                  <input required={!isMfg} value={aircraftSN} onChange={e => setAircraftSN(e.target.value)} style={inp} />
                </Field>
                <Field label={isMfg ? 'Task # (optional)' : 'Task # *'}>
                  <input required={!isMfg} value={taskNumber} onChange={e => setTaskNumber(e.target.value)} style={inp} />
                </Field>
                <Field label={isMfg ? 'Work Order # *' : 'Work Order # (optional)'}>
                  <input required={isMfg} value={workOrder} onChange={e => setWorkOrder(e.target.value)} style={inp} />
                </Field>
              </>
            )}
          </div>

          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            NC Type, Severity, and Description are filled in Step 1 of the workflow after creation.
          </p>

          {error && (
            <p className="text-sm" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>
          )}

          <div className="flex gap-2">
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
              {submitting ? 'Creating…' : `Create ${isRec ? 'RNCR' : 'NCR'}`}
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
