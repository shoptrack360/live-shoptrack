/**
 * /stockroom — Stock Room Module
 *
 * Three tabs:
 *   Inventory   — current stock table; reorder flags; issue / count / adjust per row
 *   Issue       — pull a part to the shop (optional WO#, Task#, A/C S/N)
 *   Movements   — full movement history filterable by part, type, date range
 *
 * Auth: ModuleLoginGate module="stockroom"
 * Roles: receiving, qa, admin, helpdesk, visitor (read-only), demo (read-only)
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import ModuleLoginGate, { clearModuleSession } from '@/components/ModuleLoginGate';
import { stockroom } from 'virtual:content';

// ── Types ─────────────────────────────────────────────────────────────────────

interface InvRow {
  id: number;
  partNumber: string;
  kitNumber: string | null;
  partDescription: string | null;
  quantityOnHand: number;
  reorderThreshold: number;
  reorderFlag: boolean;
  location: string | null;
  updatedAt: string;
  createdAt: string;
}

interface MovRow {
  id: number;
  partNumber: string;
  kitNumber: string | null;
  movementType: string;
  quantity: number;
  quantityAfter: number;
  referencePo: string | null;
  referenceRiId: string | null;
  referenceWo: string | null;
  referenceTask: string | null;
  referenceAcSn: string | null;
  performedBy: string;
  notes: string | null;
  createdAt: string;
}

// ── Style helpers ─────────────────────────────────────────────────────────────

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

const inputStyle = (): React.CSSProperties => ({
  background: 'hsl(var(--background))',
  border: '1px solid hsl(var(--primary) / 0.3)',
  color: 'hsl(var(--foreground))',
});
const selectStyle = (): React.CSSProperties => ({
  background: 'hsl(var(--background))',
  border: '1px solid hsl(var(--primary) / 0.3)',
  color: 'hsl(var(--foreground))',
  appearance: 'none', WebkitAppearance: 'none',
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%230ea5e9' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
  backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center', paddingRight: '28px',
});

const labelClass = 'text-[10px] tracking-[0.25em] uppercase font-mono';
const fieldClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';

function movTypeColor(t: string): { bg: string; text: string; border: string } {
  switch (t) {
    case 'RECEIVE':    return { bg: 'hsl(var(--portal-status-green) / 0.1)', text: 'hsl(var(--portal-status-green))', border: 'hsl(var(--portal-status-green) / 0.3)' };
    case 'ISSUE':      return { bg: 'hsl(var(--primary) / 0.1)', text: 'hsl(var(--primary))', border: 'hsl(var(--primary) / 0.3)' };
    case 'COUNT':      return { bg: 'hsl(var(--portal-status-amber) / 0.1)', text: 'hsl(var(--portal-status-amber))', border: 'hsl(var(--portal-status-amber) / 0.3)' };
    case 'ADJUSTMENT': return { bg: 'hsl(var(--secondary) / 0.1)', text: 'hsl(var(--secondary))', border: 'hsl(var(--secondary) / 0.3)' };
    case 'RETURN':     return { bg: 'hsl(var(--portal-status-green) / 0.07)', text: 'hsl(var(--portal-status-green))', border: 'hsl(var(--portal-status-green) / 0.2)' };
    default:           return { bg: 'hsl(var(--muted))', text: 'hsl(var(--muted-foreground))', border: 'hsl(var(--border))' };
  }
}

function fmtDt(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true });
}

// ── Inventory Tab ─────────────────────────────────────────────────────────────

interface InventoryTabProps {
  performedBy: string;
  isReadOnly: boolean;
}

function InventoryTab({ performedBy, isReadOnly }: InventoryTabProps) {
  const [rows, setRows] = useState<InvRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterPart, setFilterPart] = useState('');
  const [actionRow, setActionRow] = useState<InvRow | null>(null);
  const [actionType, setActionType] = useState<'issue' | 'count' | 'adjust' | null>(null);
  const [actionQty, setActionQty] = useState('');
  const [actionNotes, setActionNotes] = useState('');
  const [actionWo, setActionWo] = useState('');
  const [actionTask, setActionTask] = useState('');
  const [actionAcSn, setActionAcSn] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionDone, setActionDone] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const res = await fetch('/api/stockroom/inventory', { headers: { 'X-Portal-Token': token } });
      if (res.ok) {
        const data = await res.json() as { inventory: InvRow[] };
        setRows(data.inventory);
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = rows.filter(r =>
    !filterPart ||
    (r.partNumber ?? '').toLowerCase().includes(filterPart.toLowerCase()) ||
    (r.kitNumber ?? '').toLowerCase().includes(filterPart.toLowerCase())
  );

  function openAction(row: InvRow, type: 'issue' | 'count' | 'adjust') {
    setActionRow(row);
    setActionType(type);
    setActionQty('');
    setActionNotes('');
    setActionWo('');
    setActionTask('');
    setActionAcSn('');
    setActionError('');
    setActionDone('');
  }

  async function submitAction() {
    if (!actionRow || !actionType) return;
    setActionError('');
    const qty = Number(actionQty);
    if (!actionQty || isNaN(qty)) { setActionError('Enter a valid quantity.'); return; }
    setActionLoading(true);
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      let url = '';
      let body: Record<string, unknown> = {};
      if (actionType === 'issue') {
        url = '/api/stockroom/issue';
        body = {
          ...(actionRow.kitNumber ? { kitNumber: actionRow.kitNumber } : { partNumber: actionRow.partNumber }),
          quantity: qty, performedBy, referenceWo: actionWo || undefined, referenceTask: actionTask || undefined, referenceAcSn: actionAcSn || undefined, notes: actionNotes || undefined,
        };
      } else if (actionType === 'count') {
        url = '/api/stockroom/count';
        body = {
          ...(actionRow.kitNumber ? { kitNumber: actionRow.kitNumber } : { partNumber: actionRow.partNumber }),
          actualCount: qty, performedBy, notes: actionNotes || undefined,
        };
      } else {
        url = '/api/stockroom/adjust';
        body = {
          ...(actionRow.kitNumber ? { kitNumber: actionRow.kitNumber } : { partNumber: actionRow.partNumber }),
          adjustment: qty, performedBy, notes: actionNotes || undefined,
        };
      }
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Portal-Token': token }, body: JSON.stringify(body) });
      const data = await res.json() as { inventory?: InvRow; error?: string };
      if (!res.ok) throw new Error(data.error || 'Action failed');
      setActionDone(`Done — ${actionRow.kitNumber ? `Kit ${actionRow.kitNumber}` : actionRow.partNumber} on-hand: ${data.inventory?.quantityOnHand ?? '?'}`);
      void load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed');
    } finally { setActionLoading(false); }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Filter + refresh */}
      <div className="flex items-center gap-3">
        <div className="flex-1 flex flex-col gap-1">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Part / Kit filter</label>
          <input type="text" value={filterPart} onChange={e => setFilterPart(e.target.value)} placeholder="Search part or kit #" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
        </div>
        <button onClick={() => void load()} disabled={loading} className="mt-5 px-3 py-2.5 rounded-sm text-xs font-mono transition-all duration-150 flex items-center gap-1.5" style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
          <svg className={loading ? 'animate-spin' : ''} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M23 4v6h-6" /><path d="M1 20v-6h6" /><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" /></svg>
          Refresh
        </button>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-sm" style={{ border: '1px solid hsl(var(--primary) / 0.15)' }}>
        <table className="w-full text-xs font-mono">
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.07)', borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}>
              {['Type', 'Identifier', 'Description', 'On Hand', 'Threshold', 'Location', 'Updated', 'Actions'].map(h => (
                <th key={h} className="px-3 py-2.5 text-left text-[10px] tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--primary))' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={9} className="px-3 py-6 text-center text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{loading ? 'Loading…' : 'No inventory records.'}</td></tr>
            )}
            {filtered.map(row => (
              <tr key={row.id} style={{ borderBottom: '1px solid hsl(var(--primary) / 0.08)', background: row.reorderFlag ? 'hsl(var(--portal-status-amber) / 0.04)' : undefined }}>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <span className="text-[9px] tracking-widest uppercase px-1.5 py-0.5 rounded-sm font-semibold" style={{ background: row.kitNumber ? 'hsl(var(--secondary) / 0.12)' : 'hsl(var(--primary) / 0.1)', color: row.kitNumber ? 'hsl(var(--secondary))' : 'hsl(var(--primary))' }}>
                    {row.kitNumber ? 'Kit' : 'Part'}
                  </span>
                </td>
                <td className="px-3 py-2.5 font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
                  {row.kitNumber ?? row.partNumber}
                </td>
                <td className="px-3 py-2.5 max-w-[160px] truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.partDescription ?? '—'}</td>
                <td className="px-3 py-2.5 font-bold text-center">
                  <span style={{ color: row.reorderFlag ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--portal-status-green))' }}>
                    {row.quantityOnHand}
                    {row.reorderFlag && <span className="ml-1 text-[9px]">⚠</span>}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.reorderThreshold}</td>
                <td className="px-3 py-2.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.location ?? <span className="opacity-40">—</span>}</td>
                <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{fmtDt(row.updatedAt)}</td>
                <td className="px-3 py-2.5">
                  {!isReadOnly && (
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => openAction(row, 'issue')} className="px-2 py-1 rounded-sm text-[9px] tracking-widest uppercase transition-all duration-100" style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.2)' }}>Issue</button>
                      <button onClick={() => openAction(row, 'count')} className="px-2 py-1 rounded-sm text-[9px] tracking-widest uppercase transition-all duration-100" style={{ background: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--portal-status-amber))', border: '1px solid hsl(var(--portal-status-amber) / 0.2)' }}>Count</button>
                      <button onClick={() => openAction(row, 'adjust')} className="px-2 py-1 rounded-sm text-[9px] tracking-widest uppercase transition-all duration-100" style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>Adjust</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Inline action panel */}
      <AnimatePresence>
        {actionRow && actionType && (
          <motion.div key={`${actionRow.id}-${actionType}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
            className="relative rounded-sm p-5 flex flex-col gap-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
            <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
            <div className="flex items-center justify-between">
              <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--primary))' }}>
                {actionType === 'issue' ? 'Issue to Shop' : actionType === 'count' ? 'Cycle Count' : 'Manual Adjustment'} — {actionRow.kitNumber ? `Kit ${actionRow.kitNumber}` : actionRow.partNumber}
              </p>
              <button onClick={() => { setActionRow(null); setActionType(null); }} className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>✕ Close</button>
            </div>

            {actionDone ? (
              <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-green))', background: 'hsl(var(--portal-status-green) / 0.08)', border: '1px solid hsl(var(--portal-status-green) / 0.2)' }}>{actionDone}</p>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
                      {actionType === 'issue' ? 'Quantity to Issue' : actionType === 'count' ? 'Actual Count on Shelf' : 'Adjustment (+/−)'}
                    </label>
                    <input type="number" value={actionQty} onChange={e => setActionQty(e.target.value)} placeholder={actionType === 'adjust' ? 'e.g. -2 or +3' : '1'} className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
                  </div>
                  {actionType === 'issue' && (
                    <>
                      <div className="flex flex-col gap-1.5">
                        <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>WO # <span className="opacity-40 normal-case tracking-normal" style={{ fontSize: '9px' }}>(optional)</span></label>
                        <input type="text" value={actionWo} onChange={e => setActionWo(e.target.value)} placeholder="Work order number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Task # <span className="opacity-40 normal-case tracking-normal" style={{ fontSize: '9px' }}>(optional)</span></label>
                        <input type="text" value={actionTask} onChange={e => setActionTask(e.target.value)} placeholder="Task number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>A/C S/N <span className="opacity-40 normal-case tracking-normal" style={{ fontSize: '9px' }}>(optional)</span></label>
                        <input type="text" value={actionAcSn} onChange={e => setActionAcSn(e.target.value)} placeholder="Aircraft serial number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
                      </div>
                    </>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Notes <span className="opacity-40 normal-case tracking-normal" style={{ fontSize: '9px' }}>(optional)</span></label>
                  <input type="text" value={actionNotes} onChange={e => setActionNotes(e.target.value)} placeholder="Reason or reference" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
                </div>
                {actionError && <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>{actionError}</p>}
                <div className="flex gap-2">
                  <button onClick={() => void submitAction()} disabled={actionLoading} className="px-4 py-2 rounded-sm text-xs font-mono font-semibold tracking-widest uppercase transition-all duration-150" style={{ background: actionLoading ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
                    {actionLoading ? 'Saving…' : 'Confirm'}
                  </button>
                  <button onClick={() => { setActionRow(null); setActionType(null); }} className="px-4 py-2 rounded-sm text-xs font-mono transition-all duration-150" style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>Cancel</button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Issue Tab ─────────────────────────────────────────────────────────────────

interface IssueTabProps {
  performedBy: string;
  isReadOnly: boolean;
}

function IssueTab({ performedBy, isReadOnly }: IssueTabProps) {
  const [idType, setIdType] = useState<'part' | 'kit'>('part');
  const [identifier, setIdentifier] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [referenceWo, setReferenceWo] = useState('');
  const [referenceTask, setReferenceTask] = useState('');
  const [referenceAcSn, setReferenceAcSn] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setDone('');
    if (!identifier.trim() || !quantity) { setError(`${idType === 'kit' ? 'Kit #' : 'Part #'} and quantity are required.`); return; }
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) { setError('Quantity must be a positive whole number.'); return; }
    setLoading(true);
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const body = idType === 'kit'
        ? { kitNumber: identifier.trim(), quantity: qty, performedBy, referenceWo: referenceWo || undefined, referenceTask: referenceTask || undefined, referenceAcSn: referenceAcSn || undefined, notes: notes || undefined }
        : { partNumber: identifier.trim(), quantity: qty, performedBy, referenceWo: referenceWo || undefined, referenceTask: referenceTask || undefined, referenceAcSn: referenceAcSn || undefined, notes: notes || undefined };
      const res = await fetch('/api/stockroom/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Portal-Token': token },
        body: JSON.stringify(body),
      });
      const data = await res.json() as { inventory?: { quantityOnHand: number }; error?: string };
      if (!res.ok) throw new Error(data.error || 'Issue failed');
      setDone(`Issued ${qty} × ${idType === 'kit' ? 'Kit' : 'Part'} ${identifier.trim()} — on-hand now ${data.inventory?.quantityOnHand ?? '?'}`);
      setIdentifier(''); setQuantity('1'); setReferenceWo(''); setReferenceTask(''); setReferenceAcSn(''); setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally { setLoading(false); }
  }

  return (
    <div className="relative rounded-sm p-5" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
      <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold mb-5" style={{ color: 'hsl(var(--primary))' }}>Issue to Shop</p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Kit / Part toggle + identifier */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 mb-0.5">
              {(['part', 'kit'] as const).map(t => (
                <button key={t} type="button" onClick={() => { setIdType(t); setIdentifier(''); }}
                  className="px-3 py-1 rounded-sm text-[9px] tracking-widest uppercase font-semibold transition-all duration-100"
                  style={{
                    background: idType === t ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.08)',
                    color: idType === t ? 'hsl(var(--primary-foreground))' : 'hsl(var(--primary))',
                    border: `1px solid hsl(var(--primary) / ${idType === t ? '1' : '0.2'})`,
                  }}>
                  {t === 'part' ? 'Part #' : 'Kit #'}
                </button>
              ))}
              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>
            </div>
            <input
              type="text"
              value={identifier}
              onChange={e => setIdentifier(e.target.value)}
              placeholder={idType === 'kit' ? 'Kit number' : 'Part number'}
              className={fieldClass}
              style={inputStyle()}
              onFocus={onInputFocus}
              onBlur={onInputBlur}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Quantity <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span></label>
            <input type="number" min="1" value={quantity} onChange={e => setQuantity(e.target.value)} className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>WO # <span className="opacity-40 normal-case tracking-normal" style={{ fontSize: '9px' }}>(optional)</span></label>
            <input type="text" value={referenceWo} onChange={e => setReferenceWo(e.target.value)} placeholder="Work order number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Task # <span className="opacity-40 normal-case tracking-normal" style={{ fontSize: '9px' }}>(optional)</span></label>
            <input type="text" value={referenceTask} onChange={e => setReferenceTask(e.target.value)} placeholder="Task number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>A/C S/N <span className="opacity-40 normal-case tracking-normal" style={{ fontSize: '9px' }}>(optional)</span></label>
            <input type="text" value={referenceAcSn} onChange={e => setReferenceAcSn(e.target.value)} placeholder="Aircraft serial number" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Notes <span className="opacity-40 normal-case tracking-normal" style={{ fontSize: '9px' }}>(optional)</span></label>
            <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Reason or reference" className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
        </div>

        {error && <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>{error}</p>}
        {done && <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-green))', background: 'hsl(var(--portal-status-green) / 0.08)', border: '1px solid hsl(var(--portal-status-green) / 0.2)' }}>✓ {done}</p>}

        <button type="submit" disabled={loading || isReadOnly} className="self-start px-5 py-2.5 rounded-sm text-sm font-mono font-semibold tracking-widest uppercase transition-all duration-150" style={{ background: loading ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: isReadOnly ? 0.4 : 1, cursor: isReadOnly ? 'not-allowed' : 'pointer' }}>
          {loading ? 'Issuing…' : 'Issue to Shop'}
        </button>
      </form>
    </div>
  );
}

// ── Movements Tab ─────────────────────────────────────────────────────────────

function MovementsTab() {
  const [rows, setRows] = useState<MovRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterPart, setFilterPart] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [filterIdType, setFilterIdType] = useState<'part' | 'kit'>('part');
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const params = new URLSearchParams();
      if (filterPart) {
        if (filterIdType === 'kit') params.set('kitNumber', filterPart);
        else params.set('partNumber', filterPart);
      }
      if (filterType) params.set('type', filterType);
      if (filterFrom) params.set('dateFrom', filterFrom);
      if (filterTo) params.set('dateTo', filterTo);
      const res = await fetch(`/api/stockroom/movements?${params}`, { headers: { 'X-Portal-Token': token } });
      if (res.ok) {
        const data = await res.json() as { movements: MovRow[] };
        setRows(data.movements);
      }
    } finally { setLoading(false); }
  }, [filterPart, filterType, filterFrom, filterTo, filterIdType]);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void load(), 350);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [load]);

  return (
    <div className="flex flex-col gap-4">
      {/* Filters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="flex flex-col gap-1">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Identifier</label>
          <div className="flex gap-1 mb-0.5">
            {(['part', 'kit'] as const).map(t => (
              <button key={t} type="button" onClick={() => { setFilterIdType(t); setFilterPart(''); }}
                className="px-2 py-0.5 rounded-sm text-[9px] tracking-widest uppercase font-semibold transition-all duration-100"
                style={{ background: filterIdType === t ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.08)', color: filterIdType === t ? 'hsl(var(--primary-foreground))' : 'hsl(var(--primary))', border: `1px solid hsl(var(--primary) / ${filterIdType === t ? '1' : '0.2'})` }}>
                {t === 'part' ? 'Part' : 'Kit'}
              </button>
            ))}
          </div>
          <input type="text" value={filterPart} onChange={e => setFilterPart(e.target.value)} placeholder={filterIdType === 'kit' ? 'Filter kit #' : 'Filter part #'} className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
        </div>
        <div className="flex flex-col gap-1">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Type</label>
          <select value={filterType} onChange={e => setFilterType(e.target.value)} className={fieldClass} style={selectStyle()} onFocus={onSelectFocus} onBlur={onSelectBlur}>
            <option value="">All types</option>
            <option value="RECEIVE">Receive</option>
            <option value="ISSUE">Issue</option>
            <option value="COUNT">Count</option>
            <option value="ADJUSTMENT">Adjustment</option>
            <option value="RETURN">Return</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>From</label>
          <input type="date" value={filterFrom} onChange={e => setFilterFrom(e.target.value)} className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
        </div>
        <div className="flex flex-col gap-1">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>To</label>
          <input type="date" value={filterTo} onChange={e => setFilterTo(e.target.value)} className={fieldClass} style={inputStyle()} onFocus={onInputFocus} onBlur={onInputBlur} />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-sm" style={{ border: '1px solid hsl(var(--primary) / 0.15)' }}>
        <table className="w-full text-xs font-mono">
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.07)', borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}>
              {['Date/Time', 'Type', 'Identifier', 'Qty', 'After', 'WO #', 'Task #', 'A/C S/N', 'PO #', 'By', 'Notes'].map(h => (
                <th key={h} className="px-3 py-2.5 text-left text-[10px] tracking-[0.2em] uppercase whitespace-nowrap" style={{ color: 'hsl(var(--primary))' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={11} className="px-3 py-6 text-center text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{loading ? 'Loading…' : 'No movements found.'}</td></tr>
            )}
            {rows.map(row => {
              const c = movTypeColor(row.movementType);
              return (
                <tr key={row.id} style={{ borderBottom: '1px solid hsl(var(--primary) / 0.08)' }}>
                  <td className="px-3 py-2.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{fmtDt(row.createdAt)}</td>
                  <td className="px-3 py-2.5">
                    <span className="px-2 py-0.5 rounded-sm text-[9px] tracking-widest uppercase" style={{ background: c.bg, color: c.text, border: `1px solid ${c.border}` }}>{row.movementType}</span>
                  </td>
                  <td className="px-3 py-2.5 font-semibold whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>
                    {row.kitNumber
                      ? <><span className="text-[9px] mr-1 opacity-60">Kit</span>{row.kitNumber}</>
                      : row.partNumber ?? '—'}
                  </td>
                  <td className="px-3 py-2.5 text-center font-bold" style={{ color: row.quantity < 0 ? 'hsl(var(--portal-status-red))' : 'hsl(var(--portal-status-green))' }}>
                    {row.quantity > 0 ? `+${row.quantity}` : row.quantity}
                  </td>
                  <td className="px-3 py-2.5 text-center" style={{ color: 'hsl(var(--foreground))' }}>{row.quantityAfter}</td>
                  <td className="px-3 py-2.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.referenceWo ?? '—'}</td>
                  <td className="px-3 py-2.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.referenceTask ?? '—'}</td>
                  <td className="px-3 py-2.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.referenceAcSn ?? '—'}</td>
                  <td className="px-3 py-2.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.referencePo ?? '—'}</td>
                  <td className="px-3 py-2.5" style={{ color: 'hsl(var(--foreground))' }}>{row.performedBy}</td>
                  <td className="px-3 py-2.5 max-w-[160px] truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.notes ?? '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Showing up to 200 most recent movements. Use filters to narrow results.</p>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

const TABS = ['Inventory', 'Issue to Shop', 'Movement Log'] as const;
type Tab = typeof TABS[number];

export default function StockroomPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('Inventory');
  const [inspectorName, setInspectorName] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_user') ?? '') : ''
  );
  const [sessionRole, setSessionRole] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_role') ?? '') : ''
  );
  const isReadOnly = ['visitor', 'demo'].includes(sessionStorage.getItem('lst_portal_role') ?? '');

  return (
    <>
      <Helmet>
        <title>{`${stockroom.meta.pageTitle} — ${stockroom.meta.brandLabel}`}</title>
        <meta name="description" content="Stock Room module — manage inventory, issue parts to shop, and track all movements." />
        <meta name="robots" content="noindex" />
      </Helmet>
      <ModuleLoginGate module="stockroom" onAuth={(username, role) => {
        const portalUser = (sessionStorage.getItem('lst_portal_user') ?? username).toLowerCase();
        setInspectorName(portalUser);
        setSessionRole(role);
        sessionStorage.setItem('lst_portal_role', role);
      }}>
        <div className="min-h-screen" style={{ background: 'hsl(var(--background))' }}>
          {/* Header */}
          <div className="sticky top-0 z-10" style={{ background: 'hsl(var(--background))', borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}>
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <button onClick={() => navigate('/')} className="flex items-center gap-1.5 text-[10px] font-mono tracking-[0.15em] uppercase transition-all duration-150" style={{ color: 'hsl(var(--muted-foreground))' }}
                  onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
                  onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
                  Workspace
                </button>
                <span style={{ color: 'hsl(var(--primary) / 0.3)' }}>|</span>
                <div className="flex items-center gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z" />
                    <path d="M16 3H8a2 2 0 00-2 2v2h12V5a2 2 0 00-2-2z" />
                  </svg>
                  <h1 className="text-sm font-semibold tracking-wide" style={{ color: 'hsl(var(--foreground))' }}><span>{stockroom.meta.pageTitle}</span></h1>
                  {isReadOnly && <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.12)', color: 'hsl(var(--portal-status-amber))', border: '1px solid hsl(var(--portal-status-amber) / 0.3)' }}>VIEW ONLY</span>}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-mono hidden sm:block" style={{ color: 'hsl(var(--muted-foreground))' }}>{inspectorName} · {sessionRole}</span>
                <button onClick={() => { clearModuleSession('stockroom'); navigate('/'); }} className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150" style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
                  onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)'; }}
                  onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)'; }}>
                  Lock
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-0">
              {TABS.map(t => (
                <button key={t} onClick={() => setTab(t)}
                  className="px-4 py-2.5 text-[10px] tracking-[0.2em] uppercase font-mono transition-all duration-150 border-b-2"
                  style={{
                    color: tab === t ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                    borderBottomColor: tab === t ? 'hsl(var(--primary))' : 'transparent',
                    background: 'none',
                  }}>
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Content */}
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
            <AnimatePresence mode="wait">
              <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                {tab === 'Inventory' && <InventoryTab performedBy={inspectorName} isReadOnly={isReadOnly} />}
                {tab === 'Issue to Shop' && <IssueTab performedBy={inspectorName} isReadOnly={isReadOnly} />}
                {tab === 'Movement Log' && <MovementsTab />}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </ModuleLoginGate>
    </>
  );
}
