import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import { receiving } from 'virtual:content';

// ── Types ─────────────────────────────────────────────────────────────────────

interface ReceivingRow {
  id: number;
  logId: string;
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
  result: 'PASS' | 'FAIL' | 'HOLD';
  rncrNumber: string | null;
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
  if (result === 'PASS') return {
    bg: 'hsl(var(--portal-status-green) / 0.12)',
    text: 'hsl(var(--portal-status-green))',
    border: 'hsl(var(--portal-status-green) / 0.3)',
  };
  if (result === 'FAIL') return {
    bg: 'hsl(var(--portal-status-red) / 0.12)',
    text: 'hsl(var(--portal-status-red))',
    border: 'hsl(var(--portal-status-red) / 0.3)',
  };
  return {
    bg: 'hsl(var(--portal-status-amber) / 0.12)',
    text: 'hsl(var(--portal-status-amber))',
    border: 'hsl(var(--portal-status-amber) / 0.3)',
  };
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: '2-digit', day: '2-digit', year: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

// ── Login Gate ────────────────────────────────────────────────────────────────

function LoginGate({ onAuth }: { onAuth: (name: string) => void }) {
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!username || !passcode) { setError('Username and passcode required.'); return; }
    setLoading(true);
    try {
      const res = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, passcode }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Invalid credentials');
      if (data.role !== 'receiving' && data.role !== 'qa' && data.role !== 'admin') {
        throw new Error('Receiving Inspector role required.');
      }
      onAuth(data.username);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'hsl(var(--background))' }}>
      <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: 'easeOut' as const }} className="w-full max-w-sm">
        <div className="relative rounded-sm p-8" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
          <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
          <div className="flex flex-col items-center gap-2 mb-8">
            <div className="w-10 h-10 rounded-sm flex items-center justify-center mb-1" style={{ background: 'hsl(var(--primary) / 0.12)', border: '1px solid hsl(var(--primary) / 0.3)' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z" />
                <path d="M16 3H8a2 2 0 00-2 2v2h12V5a2 2 0 00-2-2z" />
              </svg>
            </div>
            <h1 className="text-lg font-semibold tracking-wide" style={{ color: 'hsl(var(--foreground))' }}>
              <span>{receiving.meta.pageTitle.toUpperCase()}</span>
            </h1>
            <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              <span>{receiving.meta.roleNote}</span>
            </p>
          </div>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Username</label>
              <input type="text" value={username} onChange={e => setUsername(e.target.value)} placeholder="inspector.name" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} autoComplete="username" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Passcode</label>
              <input type="password" value={passcode} onChange={e => setPasscode(e.target.value)} placeholder="••••••" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} autoComplete="current-password" />
            </div>
            {error && <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>{error}</p>}
            <button type="submit" disabled={loading} className="mt-2 py-2.5 rounded-sm text-sm font-semibold tracking-widest uppercase transition-all duration-150" style={{ background: loading ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
              {loading ? 'Authenticating…' : 'Login'}
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}

// ── RNCR Panel (inline, shown after FAIL/HOLD submit) ─────────────────────────

interface RncrPanelProps {
  row: ReceivingRow;
  inspectorName: string;
  onDone: (rncrNumber: string) => void;
  onSkip: () => void;
}

function RncrPanel({ row, inspectorName, onDone, onSkip }: RncrPanelProps) {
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
      const res = await fetch('/api/receiving/rncr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
          {row.result}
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
          <button type="submit" disabled={loading} className="flex-1 py-2.5 rounded-sm text-sm font-semibold tracking-wider uppercase transition-all duration-150" style={{ background: loading ? 'hsl(var(--portal-status-red) / 0.5)' : 'hsl(var(--portal-status-red))', color: 'hsl(var(--pure-white))' }}>
            {loading ? 'Opening…' : 'Open RNCR'}
          </button>
        </div>
      </form>
    </motion.div>
  );
}

// ── Log New Receipt Form ──────────────────────────────────────────────────────

interface LogFormProps {
  inspectorName: string;
}

function LogForm({ inspectorName }: LogFormProps) {
  const [inspectorStamp, setInspectorStamp] = useState('');
  const [poNumber, setPoNumber] = useState('');
  const [kitNumber, setKitNumber] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [partDescription, setPartDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [lotNumber, setLotNumber] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [conditionNotes, setConditionNotes] = useState('');
  const [result, setResult] = useState<'PASS' | 'FAIL' | 'HOLD' | ''>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submittedRow, setSubmittedRow] = useState<ReceivingRow | null>(null);
  const [rncrOpened, setRncrOpened] = useState<string | null>(null);
  const [showRncr, setShowRncr] = useState(false);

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
    if (!inspectorStamp || !poNumber || !partNumber || !result) {
      setError('Inspector stamp, PO #, Part #, and result are required.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/receiving/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inspectorName, inspectorStamp, poNumber, kitNumber: kitNumber || undefined, partNumber, partDescription: partDescription || undefined, quantity: Number(quantity) || 1, lotNumber: lotNumber || undefined, serialNumber: serialNumber || undefined, conditionNotes: conditionNotes || undefined, result }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submit failed');
      setSubmittedRow(data as ReceivingRow);
      setShowRncr(result === 'FAIL' || result === 'HOLD');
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
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Inspector Stamp # <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span></label>
            <input type="text" value={inspectorStamp} onChange={e => setInspectorStamp(e.target.value)} placeholder="Stamp number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
        </div>

        {/* PO + Kit */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>PO # <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span></label>
            <input type="text" value={poNumber} onChange={e => handlePoChange(e.target.value)} placeholder="Purchase Order number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} list="po-kits-datalist" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Kit # <span className="opacity-50">(optional)</span></label>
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
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Part # <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span></label>
            <input type="text" value={partNumber} onChange={e => setPartNumber(e.target.value)} placeholder="Part number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} list="po-parts-datalist" />
            {poSuggestions.parts.length > 0 && (
              <datalist id="po-parts-datalist">
                {poSuggestions.parts.map(p => <option key={p.partNumber} value={p.partNumber} label={p.partDescription ?? ''} />)}
              </datalist>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Part Description</label>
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
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Lot #</label>
            <input type="text" value={lotNumber} onChange={e => setLotNumber(e.target.value)} placeholder="Lot number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Serial #</label>
            <input type="text" value={serialNumber} onChange={e => setSerialNumber(e.target.value)} placeholder="Serial number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
        </div>

        {/* Condition Notes */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Condition Notes</label>
          <textarea value={conditionNotes} onChange={e => setConditionNotes(e.target.value)} rows={2} placeholder="Visual inspection notes, damage, discrepancies…" className={`${fieldClass} resize-none`} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
        </div>

        {/* Result */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Inspection Result <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span></label>
          <div className="grid grid-cols-3 gap-3">
            {(['PASS', 'FAIL', 'HOLD'] as const).map((r) => {
              const rc = resultColor(r);
              const active = result === r;
              return (
                <button key={r} type="button" onClick={() => setResult(r)}
                  className="py-3 rounded-sm text-sm font-semibold tracking-wider uppercase transition-all duration-150"
                  style={{
                    background: active ? rc.text : rc.bg,
                    color: active ? 'hsl(var(--pure-white))' : rc.text,
                    border: `1px solid ${active ? rc.text : rc.border}`,
                  }}>
                  {r}
                </button>
              );
            })}
          </div>
        </div>

        {error && <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>{error}</p>}

        <button type="submit" disabled={loading || !result}
          className="py-3 rounded-sm text-sm font-semibold tracking-widest uppercase transition-all duration-150"
          style={{ background: !result || loading ? 'hsl(var(--primary) / 0.4)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          {loading ? 'Logging…' : 'Log Receipt'}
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
                {submittedRow.result}
              </span>
            </div>

            {showRncr && !rncrOpened && (
              <RncrPanel
                row={submittedRow}
                inspectorName={inspectorName}
                onDone={(num) => { setRncrOpened(num); setShowRncr(false); }}
                onSkip={() => setShowRncr(false)}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Inspection Log Tab ────────────────────────────────────────────────────────

function InspectionLog() {
  const [rows, setRows] = useState<ReceivingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterPo, setFilterPo] = useState('');
  const [filterKit, setFilterKit] = useState('');
  const [filterPart, setFilterPart] = useState('');
  const [filterResult, setFilterResult] = useState('');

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
            <option value="PASS">PASS</option>
            <option value="FAIL">FAIL</option>
            <option value="HOLD">HOLD</option>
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
        <div className="overflow-x-auto rounded-sm" style={{ border: '1px solid hsl(var(--primary) / 0.15)' }}>
          <table className="w-full text-xs font-mono">
            <thead>
              <tr style={{ background: 'hsl(var(--primary) / 0.08)', borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}>
                {['Log ID', 'Date', 'Inspector', 'PO #', 'Kit #', 'Part #', 'Qty', 'Lot #', 'Serial #', 'Result', 'RNCR'].map(h => (
                  <th key={h} className="px-3 py-2.5 text-left text-[9px] tracking-widest uppercase whitespace-nowrap" style={{ color: 'hsl(var(--primary))' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const rc = resultColor(row.result);
                return (
                  <tr key={row.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)', borderBottom: '1px solid hsl(var(--primary) / 0.08)' }}>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.logId}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{formatDate(row.createdAt)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>{row.inspectorName} · {row.inspectorStamp}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{row.poNumber}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.kitNumber ?? '—'}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>{row.partNumber}</td>
                    <td className="px-3 py-2.5 text-center" style={{ color: 'hsl(var(--foreground))' }}>{row.quantity}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.lotNumber ?? '—'}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.serialNumber ?? '—'}</td>
                    <td className="px-3 py-2.5">
                      <span className="px-2 py-0.5 rounded-sm text-[9px] tracking-wider uppercase" style={{ background: rc.bg, color: rc.text, border: `1px solid ${rc.border}` }}>
                        {row.result}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {row.rncrNumber
                        ? <span className="text-[10px]" style={{ color: 'hsl(var(--portal-status-red))' }}>{row.rncrNumber}</span>
                        : <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function ReceivingPage() {
  const navigate = useNavigate();
  const [authed, setAuthed] = useState(false);
  const [inspectorName, setInspectorName] = useState('');
  const [activeTab, setActiveTab] = useState<'log' | 'history'>('log');

  if (!authed) {
    return (
      <>
        <Helmet>
          <title>{receiving.meta.pageTitle} — {receiving.meta.brandLabel}</title>
          <meta name="description" content="Receiving inspection log for Live-ShopTrack. Log incoming parts by PO, kit, and part number. Record pass, fail, or hold results and open Receiving NCRs for non-conformances." />
          <meta name="robots" content="noindex" />
        </Helmet>
        <LoginGate onAuth={(name) => { setInspectorName(name); setAuthed(true); }} />
      </>
    );
  }

  return (
    <>
      <Helmet>
        <title>{receiving.meta.pageTitle} — {receiving.meta.brandLabel}</title>
        <meta name="description" content="Receiving inspection log for Live-ShopTrack. Log incoming parts by PO, kit, and part number. Record pass, fail, or hold results and open Receiving NCRs for non-conformances." />
        <meta name="robots" content="noindex" />
      </Helmet>

      <div className="min-h-screen px-4 py-8" style={{ background: 'hsl(var(--background))' }}>
        <div className="max-w-4xl mx-auto">

          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="flex items-center justify-between mb-8"
          >
            <div>
              <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1" style={{ color: 'hsl(var(--primary))' }}>
                <span>{receiving.meta.brandLabel}</span>
              </p>
              <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>
                <span>{receiving.meta.pageTitle}</span>
              </h1>
              <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Inspector: <span style={{ color: 'hsl(var(--primary))' }}>{inspectorName}</span>
              </p>
            </div>
            <button onClick={() => navigate('/')} className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150" style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
              ← Portal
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
                <LogForm inspectorName={inspectorName} />
              </motion.div>
            ) : (
              <motion.div key="history" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                className="relative rounded-sm p-6" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
                <p className="text-[10px] tracking-[0.25em] uppercase font-mono mb-5" style={{ color: 'hsl(var(--primary))' }}>Inspection Log</p>
                <InspectionLog />
              </motion.div>
            )}
          </AnimatePresence>

        </div>
      </div>
    </>
  );
}
