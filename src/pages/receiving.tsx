import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import { receiving } from 'virtual:content';
import ModuleLoginGate, { clearModuleSession } from '../components/ModuleLoginGate';

// ── Types ─────────────────────────────────────────────────────────────────────

interface ReceivingRow {
  id: number;
  logId: string;
  riNumber: string | null;
  inspectorName: string;
  inspectorStamp: string;
  poNumber: string;
  kitNumber: string | null;
  partNumber: string;
  partDescription: string | null;
  quantity: number;
  lotNumber: string | null;
  serialNumber: string | null;
  conditionNotes: string | null;
  result: 'APPROVED' | 'REJECTED' | 'QUARANTINE';
  rncrNumber: string | null;
  stockedAt: string | null;
  createdAt: string;
}

// ── Shared style helpers ──────────────────────────────────────────────────────

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const pos: Record<string, string> = {
    tl: 'top-0 left-0 border-t border-l',
    tr: 'top-0 right-0 border-t border-r',
    bl: 'bottom-0 left-0 border-b border-l',
    br: 'bottom-0 right-0 border-b border-r',
  };
  return <span className={`absolute w-4 h-4 ${pos[corner]}`} style={{ borderColor: 'hsl(var(--primary))' }} />;
}

function onInputFocus(e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary))';
  e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
}
function onInputBlur(e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
  e.currentTarget.style.boxShadow = 'none';
}
function onSelectFocus(e: React.FocusEvent<HTMLSelectElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary))';
  e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
}
function onSelectBlur(e: React.FocusEvent<HTMLSelectElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
  e.currentTarget.style.boxShadow = 'none';
}

function inputStyle(): React.CSSProperties {
  return { background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' };
}
function selectStyle(): React.CSSProperties {
  return {
    background: 'hsl(var(--background))',
    border: '1px solid hsl(var(--primary) / 0.3)',
    color: 'hsl(var(--foreground))',
    appearance: 'none', WebkitAppearance: 'none',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%230ea5e9' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center', paddingRight: '28px',
  };
}

const labelClass = 'text-[10px] tracking-[0.25em] uppercase font-mono';
const fieldClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';

function resultColor(result: string): { bg: string; text: string; border: string } {
  if (result === 'APPROVED' || result === 'PASS' || result === 'Approved') return {
    bg: 'hsl(var(--portal-status-green) / 0.12)',
    text: 'hsl(var(--portal-status-green))',
    border: 'hsl(var(--portal-status-green) / 0.3)',
  };
  if (result === 'REJECTED' || result === 'FAIL' || result === 'Rejected — Need NCR') return {
    bg: 'hsl(var(--portal-status-red) / 0.12)',
    text: 'hsl(var(--portal-status-red))',
    border: 'hsl(var(--portal-status-red) / 0.3)',
  };
  // QUARANTINE / HOLD
  return {
    bg: 'hsl(var(--portal-status-amber) / 0.12)',
    text: 'hsl(var(--portal-status-amber))',
    border: 'hsl(var(--portal-status-amber) / 0.3)',
  };
}

// Normalize legacy DB values to new display labels
function normalizeResult(result: string): string {
  if (result === 'PASS' || result === 'APPROVED') return 'Approved';
  if (result === 'FAIL' || result === 'REJECTED') return 'Rejected — Need NCR';
  if (result === 'HOLD' || result === 'QUARANTINE') return 'Rejected — Quarantine';
  return result;
}

function resultLabel(result: string): string {
  // Short label for badges/chips
  if (result === 'PASS' || result === 'APPROVED') return 'Approved';
  if (result === 'FAIL' || result === 'REJECTED') return 'NCR';
  if (result === 'HOLD' || result === 'QUARANTINE') return 'Quarantine';
  return result;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: '2-digit', day: '2-digit', year: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

// ── RNCR Panel (inline, shown after FAIL/HOLD submit) ─────────────────────────

interface RncrPanelProps {
  row: ReceivingRow;
  inspectorName: string;
  onDone: (rncrNumber: string) => void;
  onSkip: () => void;
  isReadOnly?: boolean;
}

function RncrPanel({ row, inspectorName, onDone, onSkip, isReadOnly = false }: RncrPanelProps) {
  const [ncDescription, setNcDescription] = useState(row.conditionNotes ?? '');
  const [ncType, setNcType] = useState('');
  const [severity, setSeverity] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleOpen(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const res = await fetch('/api/receiving/rncr', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Portal-Token': token
        },
        body: JSON.stringify({ receivingLogId: row.id, ncDescription, ncType, severity, initiatedBy: inspectorName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'RNCR creation failed');
      onDone(data.recNcrNumber as string);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setLoading(false);
    }
  }

  const rc = resultColor(row.result);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.25 }}
      className="relative rounded-sm p-5 mt-4"
      style={{ background: 'hsl(var(--portal-status-red) / 0.05)', border: '1px solid hsl(var(--portal-status-red) / 0.25)' }}
    >
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>Open Receiving NCR</p>
          <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            PO {row.poNumber}{row.kitNumber ? ` · Kit ${row.kitNumber}` : ''} · Part {row.partNumber}
          </p>
        </div>
        <span className="text-[10px] font-mono px-2 py-1 rounded-sm" style={{ background: rc.bg, color: rc.text, border: `1px solid ${rc.border}` }}>
          {normalizeResult(row.result)}
        </span>
      </div>

      <form onSubmit={handleOpen} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--portal-status-red))' }}>NC Type</label>
            <select value={ncType} onChange={e => setNcType(e.target.value)} className={fieldClass} style={selectStyle()} onFocus={onSelectFocus} onBlur={onSelectBlur}>
              <option value="">— Select —</option>
              <option value="Wrong Part">Wrong Part</option>
              <option value="Wrong Quantity">Wrong Quantity</option>
              <option value="Damaged">Damaged</option>
              <option value="Expired / Out of Date">Expired / Out of Date</option>
              <option value="Missing Documentation">Missing Documentation</option>
              <option value="Counterfeit Suspect">Counterfeit Suspect</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--portal-status-red))' }}>Severity</label>
            <select value={severity} onChange={e => setSeverity(e.target.value)} className={fieldClass} style={selectStyle()} onFocus={onSelectFocus} onBlur={onSelectBlur}>
              <option value="">— Select —</option>
              <option value="Critical">Critical</option>
              <option value="Major">Major</option>
              <option value="Minor">Minor</option>
            </select>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--portal-status-red))' }}>NC Description</label>
          <textarea value={ncDescription} onChange={e => setNcDescription(e.target.value)} rows={3} placeholder="Describe the non-conformance…" className={`${fieldClass} resize-none`} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
        </div>
        {error && <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onSkip} className="flex-1 py-2.5 rounded-sm text-sm font-mono transition-all duration-150" style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
            Skip for Now
          </button>
          <button type="submit" disabled={loading || isReadOnly} className="flex-1 py-2.5 rounded-sm text-sm font-semibold tracking-wider uppercase transition-all duration-150" style={{ background: loading || isReadOnly ? 'hsl(var(--portal-status-red) / 0.5)' : 'hsl(var(--portal-status-red))', color: 'hsl(var(--pure-white))' }}>
            {isReadOnly ? 'View Only' : loading ? 'Opening…' : 'Open RNCR'}
          </button>
        </div>
      </form>
    </motion.div>
  );
}

// ── Log New Receipt Form ──────────────────────────────────────────────────────

interface LogFormProps {
  inspectorName: string;
  sessionRole: string;
  isReadOnly?: boolean;
}

function LogForm({ inspectorName, sessionRole, isReadOnly = false }: LogFormProps) {
  const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole.toLowerCase());
  const [inspectorStamp, setInspectorStamp] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_stamp') ?? '') : ''
  );
  const [poNumber, setPoNumber] = useState('');
  const [kitNumber, setKitNumber] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [partDescription, setPartDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [lotNumber, setLotNumber] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [conditionNotes, setConditionNotes] = useState('');
  const [result, setResult] = useState<'APPROVED' | 'REJECTED' | 'QUARANTINE' | ''>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submittedRow, setSubmittedRow] = useState<ReceivingRow | null>(null);
  const [rncrOpened, setRncrOpened] = useState<string | null>(null);
  const [showRncr, setShowRncr] = useState(false);
  const [autoRncrNumber, setAutoRncrNumber] = useState<string | null>(null);
  const [stockroomLoading, setStockroomLoading] = useState(false);
  const [stockroomDone, setStockroomDone] = useState<{ qtyOnHand: number } | null>(null);
  const [stockroomError, setStockroomError] = useState('');

  // PO autocomplete
  const [poSuggestions, setPoSuggestions] = useState<{ kits: string[]; parts: Array<{ partNumber: string; partDescription: string | null }> }>({ kits: [], parts: [] });
  const poDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handlePoChange(val: string) {
    setPoNumber(val);
    if (poDebounce.current) clearTimeout(poDebounce.current);
    if (val.trim().length >= 2) {
      poDebounce.current = setTimeout(async () => {
        try {
          const res = await fetch(`/api/receiving/po-lookup?po=${encodeURIComponent(val.trim())}`);
          if (res.ok) setPoSuggestions(await res.json());
        } catch { /* ignore */ }
      }, 400);
    } else {
      setPoSuggestions({ kits: [], parts: [] });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if ((!isAdminRole && !inspectorStamp) || !poNumber || (!partNumber && !kitNumber) || !result) {
      const stampMsg = !isAdminRole && !inspectorStamp ? 'Inspector stamp, ' : '';
      const partMsg = !partNumber && !kitNumber ? 'Part # or Kit # (at least one required), ' : '';
      const poMsg = !poNumber ? 'PO #, ' : '';
      const resultMsg = !result ? 'Inspection result' : '';
      setError(`Required: ${stampMsg}${poMsg}${partMsg}${resultMsg}`.replace(/,\s*$/, '.'));
      return;
    }
    setLoading(true);
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const res = await fetch('/api/receiving/log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Portal-Token': token
        },
        body: JSON.stringify({ inspectorName, inspectorStamp, sessionRole, poNumber, kitNumber: kitNumber || undefined, partNumber: partNumber || undefined, partDescription: partDescription || undefined, quantity: Number(quantity) || 1, lotNumber: lotNumber || undefined, serialNumber: serialNumber || undefined, conditionNotes: conditionNotes || undefined, result }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submit failed');
      // New response shape: { record, autoNcr? }
      const row: ReceivingRow = data.record ?? data;
      setSubmittedRow(row);
      setAutoRncrNumber(data.autoNcr?.ncrNumber ?? null);
      setStockroomDone(null);
      setStockroomError('');
      // Auto-RNCR was created for REJECTED — show banner, not manual panel
      // Manual RNCR panel still shown for QUARANTINE
      setShowRncr(result === 'QUARANTINE');
      setRncrOpened(null);
      // Reset form
      setInspectorStamp(''); setPoNumber(''); setKitNumber(''); setPartNumber('');
      setPartDescription(''); setQuantity('1'); setLotNumber(''); setSerialNumber('');
      setConditionNotes(''); setResult('');
      setPoSuggestions({ kits: [], parts: [] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submit failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {/* Inspector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Inspector Name</label>
            <input type="text" value={inspectorName} readOnly className={fieldClass} style={{ ...inputStyle(), opacity: 0.6, cursor: 'not-allowed' }} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
              Inspector Stamp #{!isAdminRole && <span style={{ color: 'hsl(var(--portal-status-red))' }}> *</span>}
            </label>
            {isAdminRole ? (
              <p className="text-sm font-mono italic px-3 py-2.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                N/A — admin role
              </p>
            ) : (
              <input type="text" value={inspectorStamp} onChange={e => setInspectorStamp(e.target.value)} placeholder="Stamp number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
            )}
          </div>
        </div>

        {/* PO + Kit */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>PO # <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span></label>
            <input type="text" value={poNumber} onChange={e => handlePoChange(e.target.value)} placeholder="Purchase Order number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} list="po-kits-datalist" />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Kit #</label>
              <button type="button" onClick={() => setKitNumber(kitNumber === 'N/A' ? '' : 'N/A')} className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm transition-all duration-100" style={{ color: kitNumber === 'N/A' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))', background: kitNumber === 'N/A' ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.08)', border: '1px solid hsl(var(--primary) / 0.2)' }}>N/A</button>
            </div>
            <input type="text" value={kitNumber} onChange={e => setKitNumber(e.target.value)} placeholder="Kit number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} list="po-kits-datalist" />
            {poSuggestions.kits.length > 0 && (
              <datalist id="po-kits-datalist">
                {poSuggestions.kits.map(k => <option key={k} value={k} />)}
              </datalist>
            )}
          </div>
        </div>

        {/* Part # + Description */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Part #</label>
              <button type="button" onClick={() => setPartNumber(partNumber === 'N/A' ? '' : 'N/A')} className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm transition-all duration-100" style={{ color: partNumber === 'N/A' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))', background: partNumber === 'N/A' ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.08)', border: '1px solid hsl(var(--primary) / 0.2)' }}>N/A</button>
            </div>
            <input type="text" value={partNumber} onChange={e => setPartNumber(e.target.value)} placeholder="Part number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} list="po-parts-datalist" />
            {poSuggestions.parts.length > 0 && (
              <datalist id="po-parts-datalist">
                {poSuggestions.parts.map(p => <option key={p.partNumber} value={p.partNumber} label={p.partDescription ?? ''} />)}
              </datalist>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Part Description</label>
              <button type="button" onClick={() => setPartDescription('N/A')} className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm transition-all duration-100" style={{ color: partDescription === 'N/A' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))', background: partDescription === 'N/A' ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.08)', border: '1px solid hsl(var(--primary) / 0.2)' }}>N/A</button>
            </div>
            <input type="text" value={partDescription} onChange={e => setPartDescription(e.target.value)} placeholder="Description" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
        </div>

        {/* Qty + Lot + Serial */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Quantity</label>
            <input type="number" min="1" value={quantity} onChange={e => setQuantity(e.target.value)} className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Lot #</label>
              <button type="button" onClick={() => setLotNumber(lotNumber === 'N/A' ? '' : 'N/A')} className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm transition-all duration-100" style={{ color: lotNumber === 'N/A' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))', background: lotNumber === 'N/A' ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.08)', border: '1px solid hsl(var(--primary) / 0.2)' }}>N/A</button>
            </div>
            <input type="text" value={lotNumber} onChange={e => setLotNumber(e.target.value)} placeholder="Lot number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Serial #</label>
              <button type="button" onClick={() => setSerialNumber(serialNumber === 'N/A' ? '' : 'N/A')} className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm transition-all duration-100" style={{ color: serialNumber === 'N/A' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))', background: serialNumber === 'N/A' ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.08)', border: '1px solid hsl(var(--primary) / 0.2)' }}>N/A</button>
            </div>
            <input type="text" value={serialNumber} onChange={e => setSerialNumber(e.target.value)} placeholder="Serial number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
        </div>

        {/* Condition Notes */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Condition Notes</label>
            <button type="button" onClick={() => setConditionNotes('N/A')} className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm transition-all duration-100" style={{ color: conditionNotes === 'N/A' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))', background: conditionNotes === 'N/A' ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.08)', border: '1px solid hsl(var(--primary) / 0.2)' }}>N/A</button>
          </div>
          <textarea value={conditionNotes} onChange={e => setConditionNotes(e.target.value)} rows={2} placeholder="Visual inspection notes, damage, discrepancies…" className={`${fieldClass} resize-none`} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
        </div>

        {/* Result */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Inspection Result <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span></label>
          <div className="grid grid-cols-3 gap-3">
            {([
              { value: 'APPROVED' as const, label: 'Approved' },
              { value: 'REJECTED' as const, label: 'Rejected — Need NCR' },
              { value: 'QUARANTINE' as const, label: 'Rejected — Quarantine' },
            ]).map(({ value: r, label }) => {
              const rc = resultColor(r);
              const active = result === r;
              return (
                <button key={r} type="button" onClick={() => setResult(r)}
                  className="py-2.5 rounded-sm text-xs font-semibold tracking-wide transition-all duration-150 leading-tight"
                  style={{
                    background: active ? rc.text : rc.bg,
                    color: active ? 'hsl(var(--pure-white))' : rc.text,
                    border: `1px solid ${active ? rc.text : rc.border}`,
                  }}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {error && <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>{error}</p>}

        <button type="submit" disabled={loading || !result || isReadOnly}
          className="py-3 rounded-sm text-sm font-semibold tracking-widest uppercase transition-all duration-150"
          style={{ background: !result || loading || isReadOnly ? 'hsl(var(--primary) / 0.4)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          {isReadOnly ? 'View Only' : loading ? 'Logging…' : 'Log Receipt'}
        </button>
      </form>

      {/* Post-submit: success + optional RNCR */}
      <AnimatePresence>
        {submittedRow && (
          <motion.div
            key={submittedRow.logId}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="mt-5"
          >
            <div className="flex items-center gap-3 p-3 rounded-sm" style={{ background: 'hsl(var(--portal-status-green) / 0.08)', border: '1px solid hsl(var(--portal-status-green) / 0.25)' }}>
              <span style={{ color: 'hsl(var(--portal-status-green))' }}>✓</span>
              <div className="flex-1">
                <p className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--portal-status-green))' }}>Receipt logged — {submittedRow.logId}</p>
                <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  PO {submittedRow.poNumber}{submittedRow.kitNumber ? ` · Kit ${submittedRow.kitNumber}` : ''} · Part {submittedRow.partNumber} · Qty {submittedRow.quantity}
                  {rncrOpened && <span className="ml-2" style={{ color: 'hsl(var(--portal-status-red))' }}>→ {rncrOpened} opened</span>}
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-1 rounded-sm" style={{ background: resultColor(submittedRow.result).bg, color: resultColor(submittedRow.result).text, border: `1px solid ${resultColor(submittedRow.result).border}` }}>
                {normalizeResult(submittedRow.result)}
              </span>
            </div>

            {/* Move to Stockroom — only for APPROVED, not yet stocked */}
            {normalizeResult(submittedRow.result) === 'Approved' && !stockroomDone && (
              <div className="mt-2 flex flex-col gap-2">
                <button
                  type="button"
                  disabled={stockroomLoading || isReadOnly}
                  onClick={async () => {
                    setStockroomLoading(true);
                    setStockroomError('');
                    try {
                      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
                      const res = await fetch('/api/stockroom/receive', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'X-Portal-Token': token },
                        body: JSON.stringify({
                          riId: submittedRow.id,
                          partNumber: submittedRow.partNumber,
                          kitNumber: submittedRow.kitNumber ?? undefined,
                          partDescription: submittedRow.partDescription ?? undefined,
                          quantity: submittedRow.quantity,
                          poNumber: submittedRow.poNumber,
                          performedBy: inspectorName,
                        }),
                      });
                      const data = await res.json() as { inventory?: { quantityOnHand: number }; error?: string };
                      if (!res.ok) throw new Error(data.error || 'Failed to move to stockroom');
                      setStockroomDone({ qtyOnHand: data.inventory?.quantityOnHand ?? submittedRow.quantity });
                    } catch (err) {
                      setStockroomError(err instanceof Error ? err.message : 'Failed');
                    } finally {
                      setStockroomLoading(false);
                    }
                  }}
                  className="self-start flex items-center gap-2 px-3 py-2 rounded-sm text-xs font-mono font-semibold transition-all duration-150"
                  style={{
                    background: stockroomLoading ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))',
                    color: 'hsl(var(--primary-foreground))',
                    opacity: isReadOnly ? 0.4 : 1,
                    cursor: isReadOnly ? 'not-allowed' : 'pointer',
                  }}
                >
                  {stockroomLoading ? (
                    <>
                      <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10" strokeOpacity="0.25" /><path d="M12 2a10 10 0 0 1 10 10" /></svg>
                      Moving…
                    </>
                  ) : (
                    <>Move to Stockroom →</>
                  )}
                </button>
                {stockroomError && (
                  <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>{stockroomError}</p>
                )}
              </div>
            )}

            {/* Stockroom confirm */}
            {stockroomDone && (
              <div className="flex items-center gap-3 p-3 rounded-sm mt-2" style={{ background: 'hsl(var(--primary) / 0.07)', border: '1px solid hsl(var(--primary) / 0.25)' }}>
                <span style={{ color: 'hsl(var(--primary))' }}>✓</span>
                <p className="text-xs font-mono" style={{ color: 'hsl(var(--primary))' }}>
                  Moved to stockroom — <span className="font-semibold">{submittedRow.kitNumber ? `Kit ${submittedRow.kitNumber}` : submittedRow.partNumber}</span> · on-hand now <span className="font-semibold">{stockroomDone.qtyOnHand}</span>
                </p>
              </div>
            )}

            {/* Auto-RNCR banner — shown when a FAIL auto-created an RNCR */}
            {autoRncrNumber && (
              <div className="flex items-center gap-3 p-3 rounded-sm mt-2"
                style={{ background: 'hsl(var(--portal-status-red) / 0.07)', border: '1px solid hsl(var(--portal-status-red) / 0.25)' }}>
                <span style={{ color: 'hsl(var(--portal-status-red))' }}>⚠</span>
                <p className="text-xs font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>
                  <span className="font-semibold">{autoRncrNumber}</span> auto-created — part moved to quarantine, receiving rejection NCR is now open.
                </p>
              </div>
            )}

            {showRncr && !rncrOpened && (
              <RncrPanel
                row={submittedRow}
                inspectorName={inspectorName}
                onDone={(num) => { setRncrOpened(num); setShowRncr(false); }}
                onSkip={() => setShowRncr(false)}
                isReadOnly={isReadOnly}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Inspection Log Tab ────────────────────────────────────────────────────────

// ── Re-Inspection Panel ──────────────────────────────────────────────────────
// Shown when inspector clicks a QUARANTINE badge in the log.
// Pre-fills original RI data for context; inspector submits a new result.
// The original QUARANTINE row is preserved as audit trail.

interface ReInspectPanelProps {
  row: ReceivingRow;
  inspectorName: string;
  sessionRole: string;
  onDone: () => void;
  onCancel: () => void;
}

function ReInspectPanel({ row, inspectorName, sessionRole, onDone, onCancel }: ReInspectPanelProps) {
  const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole.toLowerCase());
  const [inspectorStamp, setInspectorStamp] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_stamp') ?? '') : ''
  );
  const [conditionNotes, setConditionNotes] = useState('');
  const [result, setResult] = useState<'APPROVED' | 'REJECTED' | ''>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!result) { setError('Select a result.'); return; }
    if (!isAdminRole && !inspectorStamp.trim()) { setError('Stamp number required.'); return; }
    setError('');
    setLoading(true);
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const res = await fetch('/api/receiving/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Portal-Token': token },
        body: JSON.stringify({
          inspectorName,
          inspectorStamp: isAdminRole ? (inspectorStamp.trim() || 'N/A') : inspectorStamp.trim(),
          sessionRole,
          poNumber: row.poNumber,
          kitNumber: row.kitNumber ?? undefined,
          partNumber: row.partNumber,
          partDescription: row.partDescription ?? undefined,
          quantity: row.quantity,
          lotNumber: row.lotNumber ?? undefined,
          serialNumber: row.serialNumber ?? undefined,
          conditionNotes: conditionNotes.trim() || row.conditionNotes,
          result,
        }),
      });
      const data = await res.json() as { record?: ReceivingRow; error?: string };
      if (!res.ok) throw new Error(data.error || 'Submission failed');
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.25 }}
      className="relative rounded-sm p-5 mb-4"
      style={{ background: 'hsl(var(--portal-status-amber) / 0.05)', border: '1px solid hsl(var(--portal-status-amber) / 0.3)' }}
    >
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />

      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <p className="text-[10px] tracking-[0.25em] uppercase font-mono mb-0.5" style={{ color: 'hsl(var(--portal-status-amber))' }}>Re-Inspection</p>
          <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
            {row.riNumber ?? row.logId} · PO {row.poNumber}{row.kitNumber ? ` · Kit ${row.kitNumber}` : ''} · Part {row.partNumber}
          </p>
          <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Original result: <span style={{ color: 'hsl(var(--portal-status-amber))' }}>Quarantine</span>
            {row.conditionNotes ? ` · "${row.conditionNotes}"` : ''}
          </p>
        </div>
        <button type="button" onClick={onCancel} className="text-xs font-mono px-2 py-1 rounded-sm transition-opacity hover:opacity-70" style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
          ✕ Cancel
        </button>
      </div>

      {/* Context fields — read-only */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 p-3 rounded-sm" style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--primary) / 0.1)' }}>
        {[
          ['Qty', String(row.quantity)],
          ['Lot #', row.lotNumber ?? '—'],
          ['Serial #', row.serialNumber ?? '—'],
          ['Description', row.partDescription ?? '—'],
        ].map(([label, val]) => (
          <div key={label}>
            <p className="text-[9px] uppercase tracking-wider font-mono mb-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</p>
            <p className="text-xs font-mono" style={{ color: 'hsl(var(--foreground))' }}>{val}</p>
          </div>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* Stamp (non-admin only) */}
        {!isAdminRole && (
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Inspector Stamp</label>
            <input
              type="text"
              value={inspectorStamp}
              onChange={e => setInspectorStamp(e.target.value)}
              placeholder="Your stamp number"
              className={fieldClass}
              style={{ border: '1px solid hsl(var(--primary) / 0.3)', background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}
              onFocus={onInputFocus}
              onBlur={onInputBlur}
            />
          </div>
        )}

        {/* Updated condition notes */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Updated Condition Notes</label>
          <textarea
            value={conditionNotes}
            onChange={e => setConditionNotes(e.target.value)}
            placeholder="Describe findings after re-inspection…"
            rows={3}
            className={fieldClass}
            style={{ border: '1px solid hsl(var(--primary) / 0.3)', background: 'hsl(var(--background))', color: 'hsl(var(--foreground))', resize: 'vertical' }}
            onFocus={onInputFocus}
            onBlur={onInputBlur}
          />
        </div>

        {/* New result */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>New Result</label>
          <div className="flex gap-2">
            {(['APPROVED', 'REJECTED'] as const).map(r => (
              <button
                key={r}
                type="button"
                onClick={() => setResult(r)}
                className="flex-1 py-2.5 rounded-sm text-sm tracking-widest font-semibold uppercase transition-all duration-100"
                style={{
                  background: result === r
                    ? (r === 'APPROVED' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-red))')
                    : 'hsl(var(--muted) / 0.5)',
                  color: result === r ? '#fff' : 'hsl(var(--muted-foreground))',
                  border: result === r
                    ? (r === 'APPROVED' ? '1px solid hsl(var(--portal-status-green))' : '1px solid hsl(var(--portal-status-red))')
                    : '1px solid hsl(var(--primary) / 0.2)',
                }}
              >
                {r === 'APPROVED' ? 'Approved' : 'Rejected — Need NCR'}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-sm" style={{ background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.25)' }}>
            <span className="text-xs font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !result}
          className="py-2.5 rounded-sm text-sm tracking-widest font-semibold uppercase transition-all duration-150"
          style={{
            background: loading || !result ? 'hsl(var(--muted))' : 'hsl(var(--primary))',
            color: loading || !result ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary-foreground))',
            border: '1px solid transparent',
            opacity: loading ? 0.6 : 1,
          }}
        >
          {loading ? 'Submitting…' : 'Submit Re-Inspection'}
        </button>
      </form>
    </motion.div>
  );
}

function InspectionLog({ inspectorName, sessionRole }: { inspectorName: string; sessionRole: string }) {
  const [rows, setRows] = useState<ReceivingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterPo, setFilterPo] = useState('');
  const [filterKit, setFilterKit] = useState('');
  const [filterPart, setFilterPart] = useState('');
  const [filterResult, setFilterResult] = useState('');
  const [stockingId, setStockingId] = useState<number | null>(null);
  const [stockingError, setStockingError] = useState<Record<number, string>>({});
  const [reInspectRow, setReInspectRow] = useState<ReceivingRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterPo) params.set('po', filterPo);
      if (filterKit) params.set('kit', filterKit);
      if (filterPart) params.set('part', filterPart);
      if (filterResult) params.set('result', filterResult);
      const res = await fetch(`/api/receiving/log?${params}`);
      if (res.ok) setRows(await res.json());
    } finally {
      setLoading(false);
    }
  }, [filterPo, filterKit, filterPart, filterResult]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="flex flex-col gap-4">
      {/* Filters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="flex flex-col gap-1">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>PO #</label>
          <input type="text" value={filterPo} onChange={e => setFilterPo(e.target.value)} placeholder="Filter PO" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
        </div>
        <div className="flex flex-col gap-1">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Kit #</label>
          <input type="text" value={filterKit} onChange={e => setFilterKit(e.target.value)} placeholder="Filter Kit" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
        </div>
        <div className="flex flex-col gap-1">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Part #</label>
          <input type="text" value={filterPart} onChange={e => setFilterPart(e.target.value)} placeholder="Filter Part" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
        </div>
        <div className="flex flex-col gap-1">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Result</label>
          <select value={filterResult} onChange={e => setFilterResult(e.target.value)} className={fieldClass} style={selectStyle()} onFocus={onSelectFocus} onBlur={onSelectBlur}>
            <option value="">All</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
            <option value="QUARANTINE">QUARANTINE</option>
          </select>
        </div>
      </div>

      {loading && <p className="text-xs font-mono text-center py-8" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>}

      {!loading && rows.length === 0 && (
        <div className="text-center py-16 rounded-sm" style={{ border: '1px dashed hsl(var(--primary) / 0.2)' }}>
          <p className="text-sm font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>No records found</p>
        </div>
      )}

      {!loading && rows.length > 0 && (
        <div className="hidden md:block rounded-sm overflow-x-auto" style={{ border: '1px solid hsl(var(--primary) / 0.15)' }}>
          <table className="text-xs font-mono" style={{ minWidth: 'max-content', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'hsl(var(--primary) / 0.08)', borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}>
                {['RI #', 'Date', 'Inspector', 'PO #', 'Kit # / Part #', 'Qty', 'Lot #', 'S/N', 'Result', 'RNCR', 'Stockroom'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left text-[9px] tracking-widest uppercase whitespace-nowrap" style={{ color: 'hsl(var(--primary))' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const rc = resultColor(row.result);
                return (
                  <tr key={row.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)', borderBottom: '1px solid hsl(var(--primary) / 0.08)' }}>
                    <td className="px-3 py-2.5 whitespace-nowrap font-semibold" style={{ color: 'hsl(var(--primary))' }}>{row.riNumber ?? '—'}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{formatDate(row.createdAt)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>{row.inspectorName} · {row.inspectorStamp}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{row.poNumber}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col gap-0.5">
                        {row.kitNumber && row.kitNumber !== 'N/A' && (
                          <span className="flex items-center gap-1">
                            <span className="text-[9px] tracking-widest uppercase px-1.5 py-0.5 rounded-sm font-semibold" style={{ background: 'hsl(var(--secondary) / 0.12)', color: 'hsl(var(--secondary))' }}>Kit</span>
                            <span style={{ color: 'hsl(var(--foreground))' }}>{row.kitNumber}</span>
                          </span>
                        )}
                        {row.partNumber && row.partNumber !== 'N/A' && (
                          <span className="flex items-center gap-1">
                            <span className="text-[9px] tracking-widest uppercase px-1.5 py-0.5 rounded-sm font-semibold" style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>Part</span>
                            <span style={{ color: 'hsl(var(--foreground))' }}>{row.partNumber}</span>
                          </span>
                        )}
                        {(!row.kitNumber || row.kitNumber === 'N/A') && (!row.partNumber || row.partNumber === 'N/A') && (
                          <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center" style={{ color: 'hsl(var(--foreground))' }}>{row.quantity}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: row.lotNumber && row.lotNumber !== 'N/A' ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))' }}>{row.lotNumber ?? '—'}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: row.serialNumber && row.serialNumber !== 'N/A' ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))' }}>{row.serialNumber ?? '—'}</td>
                    <td className="px-3 py-2.5">
                      {normalizeResult(row.result) === 'Rejected — Quarantine' ? (
                        <button
                          type="button"
                          onClick={() => setReInspectRow(row)}
                          title="Click to re-inspect this quarantine item"
                          className="px-2 py-0.5 rounded-sm text-[9px] tracking-wider uppercase transition-opacity hover:opacity-70 cursor-pointer"
                          style={{ background: rc.bg, color: rc.text, border: `1px solid ${rc.border}` }}
                        >
                          {resultLabel(row.result)} ↩
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 rounded-sm text-[9px] tracking-wider uppercase" style={{ background: rc.bg, color: rc.text, border: `1px solid ${rc.border}` }}>
                          {resultLabel(row.result)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {row.rncrNumber
                        ? <a href="/ncr" className="text-[10px] underline underline-offset-2 transition-opacity hover:opacity-70" style={{ color: 'hsl(var(--portal-status-red))' }}>{row.rncrNumber}</a>
                        : <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {normalizeResult(row.result) === 'Approved' && !row.stockedAt && (
                        <button
                          type="button"
                          disabled={stockingId === row.id}
                          onClick={async () => {
                            setStockingId(row.id);
                            setStockingError(prev => ({ ...prev, [row.id]: '' }));
                            try {
                              const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
                              const res = await fetch('/api/stockroom/receive', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json', 'X-Portal-Token': token },
                                body: JSON.stringify({
                                  riId: row.id,
                                  // Identity rule: send only one — kitNumber takes precedence
                                  ...(row.kitNumber ? { kitNumber: row.kitNumber } : { partNumber: row.partNumber }),
                                  partDescription: row.partDescription ?? undefined,
                                  quantity: row.quantity,
                                  poNumber: row.poNumber,
                                  performedBy: inspectorName,
                                }),
                              });
                              const data = await res.json() as { inventory?: { quantityOnHand: number }; error?: string };
                              if (!res.ok) throw new Error(data.error || 'Failed');
                              // Mark row as stocked locally so button disappears
                              setRows(prev => prev.map(r => r.id === row.id ? { ...r, stockedAt: new Date().toISOString() } : r));
                            } catch (err) {
                              setStockingError(prev => ({ ...prev, [row.id]: err instanceof Error ? err.message : 'Failed' }));
                            } finally {
                              setStockingId(null);
                            }
                          }}
                          className="px-2 py-1 rounded-sm text-[9px] tracking-widest uppercase font-semibold transition-all duration-100"
                          style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)', opacity: stockingId === row.id ? 0.5 : 1 }}
                        >
                          {stockingId === row.id ? '…' : '→ Stock'}
                        </button>
                      )}
                      {normalizeResult(row.result) === 'Approved' && row.stockedAt && (
                        <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>✓ Stocked</span>
                      )}
                      {(normalizeResult(row.result) === 'Rejected — Quarantine' || normalizeResult(row.result) === 'Rejected — Need NCR') && (
                        <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>
                      )}
                      {stockingError[row.id] && (
                        <p className="text-[9px] font-mono mt-0.5" style={{ color: 'hsl(var(--portal-status-red))' }}>{stockingError[row.id]}</p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {/* Re-inspection panel — shown when inspector clicks a QUARANTINE badge */}
      <AnimatePresence>
        {reInspectRow && (
          <ReInspectPanel
            row={reInspectRow}
            inspectorName={inspectorName}
            sessionRole={sessionRole}
            onDone={() => { setReInspectRow(null); void load(); }}
            onCancel={() => setReInspectRow(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function ReceivingPage() {
  const navigate = useNavigate();
  const [isReadOnly, setIsReadOnly] = useState(() =>
    ['visitor'].includes((sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase())
  );
  const [inspectorName, setInspectorName] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_user') ?? '') : ''
  );
  const [sessionRole, setSessionRole] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_role') ?? '') : ''
  );
  const [activeTab, setActiveTab] = useState<'log' | 'history'>('log');

  return (
    <ModuleLoginGate module="receiving" onAuth={(_username, role, _stamp) => {
      const portalUser = (sessionStorage.getItem('lst_portal_user') ?? _username).toLowerCase();
      setInspectorName(portalUser);
      setSessionRole(role);
      sessionStorage.setItem('lst_portal_role', role);
      setIsReadOnly(['visitor'].includes(role));
    }}>
      <>
      <Helmet>
        <title>{receiving.meta.pageTitle} — {receiving.meta.brandLabel}</title>
        <meta name="description" content="Receiving inspection log for ShopTrack 360. Log incoming parts by PO, kit, and part number. Record pass, fail, or hold results and open Receiving NCRs for non-conformances." />
        <meta name="robots" content="noindex" />
      </Helmet>

      <div className="min-h-screen px-4 py-8" style={{ background: 'hsl(var(--background))' }}>
        <div className="max-w-7xl mx-auto min-w-0">

          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="flex items-center justify-between mb-8"
          >
            <div>
              <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1">
                <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
                <span style={{ color: 'hsl(var(--accent))' }}>360</span>
              </p>
              <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>
                <span>{receiving.meta.pageTitle}</span>
              </h1>
              <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span style={{ color: 'hsl(var(--primary))' }}>{inspectorName}</span>
              </p>
            </div>
            <button onClick={() => { clearModuleSession('receiving'); sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }} className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150" style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
              ← Workspace
            </button>
          </motion.div>

          {/* Tabs */}
          <div className="flex gap-1 mb-6 p-1 rounded-sm" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
            {([['log', 'Log New Receipt'], ['history', 'Inspection Log']] as const).map(([tab, label]) => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                className="flex-1 py-2 rounded-sm text-xs font-semibold tracking-wider uppercase transition-all duration-150"
                style={{ background: activeTab === tab ? 'hsl(var(--primary))' : 'transparent', color: activeTab === tab ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))' }}>
                {label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <AnimatePresence mode="wait">
            {activeTab === 'log' ? (
              <motion.div key="log" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                className="relative rounded-sm p-6" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
                <p className="text-[10px] tracking-[0.25em] uppercase font-mono mb-5" style={{ color: 'hsl(var(--primary))' }}>New Receipt Entry</p>
                <LogForm inspectorName={inspectorName} sessionRole={sessionRole} isReadOnly={isReadOnly} />
              </motion.div>
            ) : (
              <motion.div key="history" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                className="relative rounded-sm p-6" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
                <p className="text-[10px] tracking-[0.25em] uppercase font-mono mb-5" style={{ color: 'hsl(var(--primary))' }}>Inspection Log</p>
                <InspectionLog inspectorName={inspectorName} sessionRole={sessionRole} />
              </motion.div>
            )}
          </AnimatePresence>

        </div>
      </div>
      </>
    </ModuleLoginGate>
  );
}
