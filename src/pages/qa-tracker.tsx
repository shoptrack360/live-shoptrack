import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import { qa_tracker } from 'virtual:content';
import ModuleLoginGate, { clearModuleSession } from '../components/ModuleLoginGate';

// ── Types ─────────────────────────────────────────────────────────────────────

interface QueueItem {
  source: 'TASK' | 'WO_STEP' | 'NCR' | 'REC_NCR';
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  aircraftSN: string | null;
  taskNumber: string | null;
  workOrderNumber: string | null;
  stepNumber: string | null;
  ncrNumber: string | null;
  rework: boolean;
  dateTimeIn: string | Date | null;
  dateTimeOut: string | Date | null;
  totalHours: string | null;
  qaStatus: string;
  // Rec NCR specific (populated on search results)
  poNumber?: string | null;
  kitNumber?: string | null;
  partNumber?: string | null;
  partDescription?: string | null;
  ncType?: string | null;
  severity?: string | null;
  disposition?: string | null;
}

interface InspectResult {
  ok: boolean;
  inspectionId: string;
  result: 'APPROVED' | 'REJECTED';
  ncrRequired: boolean;
  ncrType: string | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: '2-digit', day: '2-digit', year: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

function formatHours(h: string | null): string {
  if (!h) return '—';
  return parseFloat(h).toFixed(2) + ' hrs';
}

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const pos: Record<string, string> = {
    tl: 'top-0 left-0 border-t border-l',
    tr: 'top-0 right-0 border-t border-r',
    bl: 'bottom-0 left-0 border-b border-l',
    br: 'bottom-0 right-0 border-b border-r',
  };
  return (
    <span
      // eslint-disable-next-line security/detect-object-injection
      className={`absolute w-4 h-4 ${pos[corner]}`}
      style={{ borderColor: 'hsl(var(--primary))' }}
    />
  );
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
  return {
    background: 'hsl(var(--background))',
    border: '1px solid hsl(var(--primary) / 0.3)',
    color: 'hsl(var(--foreground))',
  };
}

function selectStyle(): React.CSSProperties {
  return {
    background: 'hsl(var(--background))',
    border: '1px solid hsl(var(--primary) / 0.3)',
    color: 'hsl(var(--foreground))',
    appearance: 'none',
    WebkitAppearance: 'none',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%230ea5e9' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 10px center',
    paddingRight: '28px',
  };
}

const labelClass = 'text-[10px] tracking-[0.25em] uppercase font-mono';
const fieldClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';

// ── Inspection Modal ──────────────────────────────────────────────────────────

interface InspectionModalProps {
  item: QueueItem;
  inspectorName: string;
  sessionRole: string;
  onClose: () => void;
  onDone: (result: InspectResult) => void;
  isReadOnly?: boolean;
}

function InspectionModal({ item, inspectorName, sessionRole, onClose, onDone, isReadOnly = false }: InspectionModalProps) {
  const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole.toLowerCase());
  const [stamp, setStamp] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_stamp') ?? '') : ''
  );
  const [result, setResult] = useState<'APPROVED' | 'REJECTED' | ''>('');
  const [ncrRequired, setNcrRequired] = useState(false);
  const [ncrType, setNcrType] = useState<'SHOP' | 'RECEIVING' | ''>('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Photo capture state
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Derived source flags — must be declared before handleSubmit references them
  const isTask = item.source === 'TASK';
  const isNcr = item.source === 'NCR';
  const isRecNcr = item.source === 'REC_NCR';
  const isNcrType = isNcr || isRecNcr;

  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhotoDataUrl(reader.result as string);
    reader.readAsDataURL(file);
  }

  async function uploadPhoto(dataUrl: string): Promise<string> {
    const [meta, b64] = dataUrl.split(',');
    const mimeMatch = meta.match(/data:([^;]+);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    // eslint-disable-next-line security/detect-object-injection
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: mime });
    const res = await fetch('/api/qa/inspect/photo', {
      method: 'POST',
      headers: { 'Content-Type': mime },
      body: blob,
    });
    if (!res.ok) throw new Error('Photo upload failed');
    const data = await res.json() as { photoUrl: string };
    return data.photoUrl;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!isAdminRole && !stamp) { setError('Inspector stamp number is required.'); return; }
    if (!isAdminRole && !result) { setError('Select Approved or Rejected.'); return; }
    if (result === 'REJECTED' && ncrRequired && !ncrType) {
      setError('Select NCR type (Shop or Receiving).'); return;
    }
    setLoading(true);
    try {
      let photoUrl: string | null = null;
      if (photoDataUrl) {
        setPhotoUploading(true);
        photoUrl = await uploadPhoto(photoDataUrl);
        setPhotoUploading(false);
      }

      const portalToken = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const res = await fetch('/api/qa/inspect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(portalToken ? { 'X-Portal-Token': portalToken } : {}),
        },
        body: JSON.stringify({
          inspectorName,
          inspectorStamp: stamp,
          inspectionType: item.source,
          sourceId: item.id,
          result,
          ncrRequired: isNcrType ? false : (result === 'REJECTED' ? ncrRequired : false),
          ncrType: isNcrType ? null : (result === 'REJECTED' && ncrRequired ? ncrType : null),
          notes,
          photoUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Inspection failed');
      onDone(data as InspectResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setLoading(false);
    }
  }

  function modalTitle() {
    if (isTask) return `${item.aircraftSN} · Task ${item.taskNumber}`;
    if (isNcr) return `NCR ${item.ncrNumber}`;
    if (isRecNcr) return `Rec-NCR ${item.ncrNumber}`;
    return `WO ${item.workOrderNumber} · Step ${item.stepNumber}`;
  }

  function modalSubtitle() {
    if (isRecNcr) return `PO: ${item.poNumber ?? item.workOrderNumber} · Kit: ${item.kitNumber ?? '—'} · Part: ${item.partNumber ?? '—'}`;
    if (isNcr) return `A/C: ${item.aircraftSN} · Task: ${item.taskNumber} · WO: ${item.workOrderNumber ?? '—'}`;
    return `Tech: ${item.name} · Stamp ${item.stampNumber}`;
  }

  function inspectionTypeLabel() {
    if (isTask) return 'Task Inspection';
    if (isNcr) return 'NCR QA Sign-Off';
    if (isRecNcr) return 'Rec-NCR QA Sign-Off';
    return 'WO Step Inspection';
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ background: 'hsl(var(--background) / 0.85)', backdropFilter: 'blur(4px)' }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 16 }}
        transition={{ duration: 0.22, ease: 'easeOut' as const }}
        className="w-full max-w-lg rounded-sm p-6 relative"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)' }}
      >
        <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />

        {/* Header */}
        <div className="flex items-start justify-between mb-5">
          <div>
            <p className="text-[10px] tracking-[0.25em] uppercase font-mono mb-1"
              style={{ color: 'hsl(var(--primary))' }}>
              {inspectionTypeLabel()}
            </p>
            <h2 className="text-base font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
              {modalTitle()}
            </h2>
            <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {modalSubtitle()}
              {item.rework && (
                <span className="ml-2 px-1.5 py-0.5 rounded-sm text-[10px]"
                  style={{
                    background: 'hsl(var(--portal-status-amber) / 0.15)',
                    color: 'hsl(var(--portal-status-amber))',
                  }}>
                  REWORK
                </span>
              )}
            </p>
          </div>
          <button onClick={onClose}
            className="text-xs font-mono px-2 py-1 rounded-sm transition-colors"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
            ✕
          </button>
        </div>

        {/* Rec NCR detail strip */}
        {isRecNcr && (item.ncType || item.severity || item.disposition) && (
          <div className="grid grid-cols-3 gap-3 mb-4 p-3 rounded-sm"
            style={{ background: 'hsl(var(--portal-status-amber) / 0.05)', border: '1px solid hsl(var(--portal-status-amber) / 0.15)' }}>
            <div>
              <p className="text-[9px] tracking-widest uppercase font-mono mb-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>NC Type</p>
              <p className="text-xs font-mono" style={{ color: 'hsl(var(--foreground))' }}>{item.ncType ?? '—'}</p>
            </div>
            <div>
              <p className="text-[9px] tracking-widest uppercase font-mono mb-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>Severity</p>
              <p className="text-xs font-mono" style={{ color: 'hsl(var(--foreground))' }}>{item.severity ?? '—'}</p>
            </div>
            <div>
              <p className="text-[9px] tracking-widest uppercase font-mono mb-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>Disposition</p>
              <p className="text-xs font-mono" style={{ color: 'hsl(var(--foreground))' }}>{item.disposition ?? '—'}</p>
            </div>
          </div>
        )}

        {/* Details strip */}
        <div className="grid grid-cols-3 gap-3 mb-5 p-3 rounded-sm"
          style={{ background: 'hsl(var(--primary) / 0.05)', border: '1px solid hsl(var(--primary) / 0.1)' }}>
          <div>
            <p className="text-[9px] tracking-widest uppercase font-mono mb-0.5"
              style={{ color: 'hsl(var(--muted-foreground))' }}>{isNcrType ? 'Initiated' : 'Clocked In'}</p>
            <p className="text-xs font-mono" style={{ color: 'hsl(var(--foreground))' }}>
              {formatDateTime(item.dateTimeIn ? String(item.dateTimeIn) : null)}
            </p>
          </div>
          <div>
            <p className="text-[9px] tracking-widest uppercase font-mono mb-0.5"
              style={{ color: 'hsl(var(--muted-foreground))' }}>{isNcrType ? 'Step 5 Signed' : 'Clocked Out'}</p>
            <p className="text-xs font-mono" style={{ color: 'hsl(var(--foreground))' }}>
              {formatDateTime(item.dateTimeOut ? String(item.dateTimeOut) : null)}
            </p>
          </div>
          <div>
            <p className="text-[9px] tracking-widest uppercase font-mono mb-0.5"
              style={{ color: 'hsl(var(--muted-foreground))' }}>{isNcrType ? 'Current Status' : 'Total Hours'}</p>
            <p className="text-xs font-mono" style={{ color: 'hsl(var(--foreground))' }}>
              {isNcrType ? (item.qaStatus ?? 'PENDING_QA') : formatHours(item.totalHours)}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Inspector stamp confirmation */}
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
              Inspector Stamp #{!isAdminRole && <span style={{ color: 'hsl(var(--portal-status-red))' }}> *</span>}
            </label>
            {isAdminRole ? (
              <p className="text-sm font-mono italic px-3 py-2.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                N/A — admin role
              </p>
            ) : (
              <input type="text" value={stamp} onChange={e => setStamp(e.target.value)}
                placeholder="Confirm your stamp number" className={fieldClass} style={inputStyle()}
                onFocus={onInputFocus} onBlur={onInputBlur} />
            )}
            <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Logged in as: <span style={{ color: 'hsl(var(--primary))' }}>{inspectorName}</span>
            </p>
          </div>

          {/* Approve / Reject */}
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
              Inspection Result {!isAdminRole && <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button type="button"
                onClick={() => { setResult('APPROVED'); setNcrRequired(false); setNcrType(''); }}
                className="py-3 rounded-sm text-sm font-semibold tracking-wider uppercase transition-all duration-150"
                style={{
                  background: result === 'APPROVED'
                    ? 'hsl(var(--portal-status-green))'
                    : 'hsl(var(--portal-status-green) / 0.08)',
                  color: result === 'APPROVED'
                    ? 'hsl(var(--pure-white))'
                    : 'hsl(var(--portal-status-green))',
                  border: `1px solid hsl(var(--portal-status-green) / ${result === 'APPROVED' ? '1' : '0.3'})`,
                }}>
                ✓ Approved
              </button>
              <button type="button"
                onClick={() => setResult('REJECTED')}
                className="py-3 rounded-sm text-sm font-semibold tracking-wider uppercase transition-all duration-150"
                style={{
                  background: result === 'REJECTED'
                    ? 'hsl(var(--portal-status-red))'
                    : 'hsl(var(--portal-status-red) / 0.08)',
                  color: result === 'REJECTED'
                    ? 'hsl(var(--pure-white))'
                    : 'hsl(var(--portal-status-red))',
                  border: `1px solid hsl(var(--portal-status-red) / ${result === 'REJECTED' ? '1' : '0.3'})`,
                }}>
                ✕ Rejected
              </button>
            </div>
          </div>

          {/* NCR options — only on REJECTED, and only for TASK / WO_STEP sources */}
          <AnimatePresence>
            {result === 'REJECTED' && !isNcrType && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="flex flex-col gap-3 p-3 rounded-sm"
                  style={{
                    background: 'hsl(var(--portal-status-red) / 0.06)',
                    border: '1px solid hsl(var(--portal-status-red) / 0.2)',
                  }}>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={ncrRequired}
                      onChange={e => { setNcrRequired(e.target.checked); if (!e.target.checked) setNcrType(''); }}
                      className="w-4 h-4 rounded-sm" />
                    <span className="text-xs font-mono" style={{ color: 'hsl(var(--foreground))' }}>
                      NCR Required — flag for NCR workflow
                    </span>
                  </label>
                  <AnimatePresence>
                    {ncrRequired && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.15 }}
                        className="overflow-hidden"
                      >
                        <div className="flex flex-col gap-1.5 pt-1">
                          <label className={labelClass} style={{ color: 'hsl(var(--portal-status-red))' }}>
                            NCR Type
                          </label>
                          <select value={ncrType}
                            onChange={e => setNcrType(e.target.value as 'SHOP' | 'RECEIVING')}
                            className={fieldClass} style={selectStyle()}
                            onFocus={onSelectFocus} onBlur={onSelectBlur}>
                            <option value="">— Select NCR Type —</option>
                            <option value="SHOP">Shop NCR</option>
                            <option value="RECEIVING">Receiving NCR</option>
                          </select>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Notes */}
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
              Notes (optional)
            </label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)}
              placeholder="Inspection notes, discrepancy details…"
              rows={2}
              className={`${fieldClass} resize-none`}
              style={inputStyle()}
              onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>

          {/* Photo capture — shown when APPROVED */}
          <AnimatePresence>
            {result === 'APPROVED' && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="flex flex-col gap-2 p-3 rounded-sm"
                  style={{
                    background: 'hsl(var(--portal-status-green) / 0.05)',
                    border: '1px solid hsl(var(--portal-status-green) / 0.2)',
                  }}>
                  <p className={labelClass} style={{ color: 'hsl(var(--portal-status-green))' }}>
                    Approval Photo (optional)
                  </p>
                  {photoDataUrl ? (
                    <div className="flex items-center gap-3">
                      <img
                        src={photoDataUrl}
                        alt="Approval photo preview"
                        className="rounded-sm object-cover"
                        style={{ width: 72, height: 72, border: '1px solid hsl(var(--portal-status-green) / 0.4)' }}
                      />
                      <div className="flex flex-col gap-1.5">
                        <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>
                          Photo captured
                        </p>
                        <button
                          type="button"
                          onClick={() => { setPhotoDataUrl(null); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                          className="text-[10px] font-mono px-2 py-1 rounded-sm"
                          style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-2 py-2 px-3 rounded-sm text-xs font-mono transition-all duration-150 w-fit"
                      style={{
                        color: 'hsl(var(--portal-status-green))',
                        border: '1px solid hsl(var(--portal-status-green) / 0.3)',
                        background: 'hsl(var(--portal-status-green) / 0.06)',
                      }}>
                      <span>📷</span> Capture / Upload Photo
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={handlePhotoChange}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {error && (
            <p className="text-xs font-mono py-2 px-3 rounded-sm"
              style={{
                color: 'hsl(var(--portal-status-red))',
                background: 'hsl(var(--portal-status-red) / 0.08)',
                border: '1px solid hsl(var(--portal-status-red) / 0.2)',
              }}>
              {error}
            </p>
          )}

          <div className="flex gap-3 mt-1">
            <button type="button" onClick={onClose}
              className="flex-1 py-2.5 rounded-sm text-sm font-mono transition-all duration-150"
              style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
              Cancel
            </button>
            <button type="submit" disabled={loading || (!isAdminRole && !result) || isReadOnly}
              className="flex-1 py-2.5 rounded-sm text-sm font-semibold tracking-wider uppercase transition-all duration-150"
              style={{
                background: (!isAdminRole && !result) || loading || isReadOnly ? 'hsl(var(--primary) / 0.4)' : 'hsl(var(--primary))',
                color: 'hsl(var(--primary-foreground))',
              }}>
              {isReadOnly ? 'View Only' : loading ? (photoUploading ? 'Uploading Photo…' : 'Submitting…') : 'Submit Inspection'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

// ── Queue Item Card ───────────────────────────────────────────────────────────

interface QueueCardProps {
  item: QueueItem;
  onInspect: (item: QueueItem) => void;
}

function QueueCard({ item, onInspect }: QueueCardProps) {
  const isTask = item.source === 'TASK';
  const isNcr = item.source === 'NCR';
  const isRecNcr = item.source === 'REC_NCR';

  function badgeStyle() {
    if (isTask) return { bg: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))', border: 'hsl(var(--primary) / 0.25)' };
    if (isNcr) return { bg: 'hsl(var(--portal-status-amber) / 0.12)', color: 'hsl(var(--portal-status-amber))', border: 'hsl(var(--portal-status-amber) / 0.25)' };
    if (isRecNcr) return { bg: 'hsl(var(--secondary) / 0.12)', color: 'hsl(var(--secondary))', border: 'hsl(var(--secondary) / 0.25)' };
    return { bg: 'hsl(var(--muted) / 0.4)', color: 'hsl(var(--muted-foreground))', border: 'hsl(var(--border))' };
  }

  function badgeLabel() {
    if (isTask) return 'Task';
    if (isNcr) return 'NCR';
    if (isRecNcr) return 'Rec NCR';
    return 'WO Step';
  }

  function mainLine() {
    if (isTask) return `${item.aircraftSN} · Task ${item.taskNumber}`;
    if (isNcr) return `NCR ${item.ncrNumber} · A/C ${item.aircraftSN}`;
    if (isRecNcr) return `Rec-NCR ${item.ncrNumber} · PO ${item.workOrderNumber}`;
    return `WO ${item.workOrderNumber} · Step ${item.stepNumber}`;
  }

  function subLine() {
    if (isRecNcr) return `Kit: ${item.kitNumber ?? '—'} · Part: ${item.partNumber ?? '—'} · Initiated by ${item.name}`;
    if (isNcr) return `Task: ${item.taskNumber} · Initiated by ${item.name}`;
    return `${item.name} · Stamp ${item.stampNumber}`;
  }

  const bs = badgeStyle();

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="relative rounded-sm p-4 flex flex-col sm:flex-row sm:items-center gap-3"
      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}
    >
      {/* Type badge */}
      <div className="flex-shrink-0">
        <span className="text-[9px] tracking-[0.2em] uppercase font-mono px-2 py-1 rounded-sm"
          style={{
            background: bs.bg,
            color: bs.color,
            border: `1px solid ${bs.border}`,
          }}>
          {badgeLabel()}
        </span>
      </div>

      {/* Main info */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold font-mono truncate" style={{ color: 'hsl(var(--foreground))' }}>
          {mainLine()}
        </p>
        <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {subLine()}
          {item.rework && (
            <span className="ml-2 px-1.5 py-0.5 rounded-sm text-[9px]"
              style={{
                background: 'hsl(var(--portal-status-amber) / 0.15)',
                color: 'hsl(var(--portal-status-amber))',
              }}>
              REWORK
            </span>
          )}
        </p>
      </div>

      {/* Hours / date */}
      <div className="text-right flex-shrink-0 hidden sm:block">
        <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {isNcr || isRecNcr ? 'Step 5 Signed' : 'Completed'}
        </p>
        <p className="text-sm font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
          {isNcr || isRecNcr ? '—' : formatHours(item.totalHours)}
        </p>
        <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {formatDateTime(item.dateTimeOut ? String(item.dateTimeOut) : null)}
        </p>
      </div>

      {/* Inspect button */}
      <button onClick={() => onInspect(item)}
        className="flex-shrink-0 px-4 py-2 rounded-sm text-xs font-semibold tracking-wider uppercase transition-all duration-150"
        style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
        Inspect
      </button>
    </motion.div>
  );
}

// ── Search Panel ──────────────────────────────────────────────────────────────

interface SearchPanelProps {
  onResults: (items: QueueItem[]) => void;
}

function SearchPanel({ onResults }: SearchPanelProps) {
  const [searchType, setSearchType] = useState<'TASK' | 'WO_STEP' | 'REC_NCR'>('TASK');
  const [aircraftSN, setAircraftSN] = useState('');
  const [taskNumber, setTaskNumber] = useState('');
  const [workOrderNumber, setWorkOrderNumber] = useState('');
  const [stepNumber, setStepNumber] = useState('');
  const [poNumber, setPoNumber] = useState('');
  const [kitNumber, setKitNumber] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // WO dropdown options
  const [woOptions, setWoOptions] = useState<string[]>([]);
  const [woOptionsLoading, setWoOptionsLoading] = useState(false);
  // Step dropdown options for the selected WO (includes already-approved steps for QA search)
  const [stepOptions, setStepOptions] = useState<{ value: string; label: string }[]>([]);
  const [stepsLoading, setStepsLoading] = useState(false);

  // Load active WOs when switching to WO_STEP mode
  useEffect(() => {
    if (searchType !== 'WO_STEP') return;
    setWoOptionsLoading(true);
    fetch('/api/wo-tracker/dropdowns')
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { workOrders: string[] }) => setWoOptions(data.workOrders))
      .catch(() => setWoOptions([]))
      .finally(() => setWoOptionsLoading(false));
  }, [searchType]);

  // Load steps for selected WO — QA sees ALL planned steps (including approved, for re-inspection)
  useEffect(() => {
    if (!workOrderNumber || searchType !== 'WO_STEP') {
      setStepOptions([]);
      setStepNumber('');
      return;
    }
    setStepsLoading(true);
    setStepNumber('');
    // Use the same endpoint but we show all steps (approved ones may need re-inspection)
    fetch(`/api/wo-tracker/wo-steps?workOrder=${encodeURIComponent(workOrderNumber)}`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { steps: { value: string; label: string }[] }) => setStepOptions(data.steps))
      .catch(() => setStepOptions([]))
      .finally(() => setStepsLoading(false));
  }, [workOrderNumber, searchType]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const params = new URLSearchParams({ type: searchType });
      if (searchType === 'TASK') {
        if (aircraftSN) params.set('aircraftSN', aircraftSN);
        if (taskNumber) params.set('taskNumber', taskNumber);
      } else if (searchType === 'WO_STEP') {
        if (workOrderNumber) params.set('workOrderNumber', workOrderNumber);
        if (stepNumber) params.set('stepNumber', stepNumber);
      } else {
        // REC_NCR
        if (poNumber) params.set('poNumber', poNumber);
        if (kitNumber) params.set('kitNumber', kitNumber);
        if (partNumber) params.set('partNumber', partNumber);
      }
      const res = await fetch(`/api/qa/search?${params}`);
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Search failed'); }
      const data: QueueItem[] = await res.json();
      onResults(data);
      if (data.length === 0) setError('No records found for those criteria.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSearch} className="flex flex-col gap-4">
      {/* Type toggle */}
      <div className="flex gap-2 flex-wrap">
        {(['TASK', 'WO_STEP', 'REC_NCR'] as const).map((t) => (
          <button key={t} type="button"
            onClick={() => { setSearchType(t); setWorkOrderNumber(''); setStepNumber(''); setPoNumber(''); setKitNumber(''); setPartNumber(''); }}
            className="flex-1 py-2 rounded-sm text-xs font-semibold tracking-wider uppercase transition-all duration-150"
            style={{
              background: searchType === t ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.08)',
              color: searchType === t ? 'hsl(var(--primary-foreground))' : 'hsl(var(--primary))',
              border: `1px solid hsl(var(--primary) / ${searchType === t ? '1' : '0.25'})`,
            }}>
            {t === 'TASK' ? 'Task' : t === 'WO_STEP' ? 'WO Step' : 'Rec NCR'}
          </button>
        ))}
      </div>

      {searchType === 'TASK' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Aircraft S/N</label>
            <input type="text" value={aircraftSN} onChange={e => setAircraftSN(e.target.value)}
              placeholder="e.g. SN-12345" className={fieldClass} style={inputStyle()}
              onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Task #</label>
            <input type="text" value={taskNumber} onChange={e => setTaskNumber(e.target.value)}
              placeholder="e.g. T-001" className={fieldClass} style={inputStyle()}
              onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
        </div>
      )}

      {searchType === 'WO_STEP' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>WO #</label>
            <select
              value={workOrderNumber}
              onChange={e => setWorkOrderNumber(e.target.value)}
              className={fieldClass}
              style={selectStyle()}
              onFocus={onSelectFocus}
              onBlur={onSelectBlur}
              disabled={woOptionsLoading}
            >
              <option value="" disabled style={{ color: 'hsl(var(--muted-foreground))' }}>
                {woOptionsLoading ? 'Loading…' : 'Select WO #'}
              </option>
              {woOptions.map(opt => (
                <option key={opt} value={opt} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Step #</label>
            <select
              value={stepNumber}
              onChange={e => setStepNumber(e.target.value)}
              className={fieldClass}
              style={selectStyle()}
              onFocus={onSelectFocus}
              onBlur={onSelectBlur}
              disabled={!workOrderNumber || stepsLoading}
            >
              <option value="" disabled style={{ color: 'hsl(var(--muted-foreground))' }}>
                {stepsLoading
                  ? 'Loading steps…'
                  : !workOrderNumber
                    ? 'Select WO first'
                    : stepOptions.length === 0
                      ? 'No steps found'
                      : 'Select step'}
              </option>
              {stepOptions.map(opt => (
                <option key={opt.value} value={opt.value} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {searchType === 'REC_NCR' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>PO #</label>
            <input type="text" value={poNumber} onChange={e => setPoNumber(e.target.value)}
              placeholder="e.g. PO-12345" className={fieldClass} style={inputStyle()}
              onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Kit #</label>
            <input type="text" value={kitNumber} onChange={e => setKitNumber(e.target.value)}
              placeholder="e.g. KIT-001" className={fieldClass} style={inputStyle()}
              onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Part #</label>
            <input type="text" value={partNumber} onChange={e => setPartNumber(e.target.value)}
              placeholder="e.g. P/N-5678" className={fieldClass} style={inputStyle()}
              onFocus={onInputFocus} onBlur={onInputBlur} />
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs font-mono py-2 px-3 rounded-sm"
          style={{
            color: 'hsl(var(--portal-status-red))',
            background: 'hsl(var(--portal-status-red) / 0.08)',
            border: '1px solid hsl(var(--portal-status-red) / 0.2)',
          }}>
          {error}
        </p>
      )}

      <button type="submit" disabled={loading}
        className="py-2.5 rounded-sm text-sm font-semibold tracking-widest uppercase transition-all duration-150"
        style={{
          background: loading ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))',
          color: 'hsl(var(--primary-foreground))',
        }}>
        {loading ? 'Searching…' : 'Search Records'}
      </button>
    </form>
  );
}

// ── Success Toast ─────────────────────────────────────────────────────────────

interface ToastProps {
  result: InspectResult;
  onDismiss: () => void;
}

function InspectionToast({ result, onDismiss }: ToastProps) {
  useEffect(() => {
    const t = setTimeout(onDismiss, 5000);
    return () => clearTimeout(t);
  }, [onDismiss]);

  const approved = result.result === 'APPROVED';
  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.25 }}
      className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-sm flex items-center gap-3 shadow-lg"
      style={{
        background: approved ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-red))',
        color: 'hsl(var(--pure-white))',
        minWidth: '280px',
      }}
    >
      <span className="text-lg">{approved ? '✓' : '✕'}</span>
      <div>
        <p className="text-sm font-semibold">
          {approved ? 'Inspection Approved' : 'Inspection Rejected'}
        </p>
        {!approved && result.ncrRequired && (
          <p className="text-xs opacity-90">NCR flagged — {result.ncrType} NCR incoming</p>
        )}
      </div>
      <button onClick={onDismiss} className="ml-auto opacity-70 hover:opacity-100 text-xs">✕</button>
    </motion.div>
  );
}

// ── Inp Log (Inspection History) ──────────────────────────────────────────────

interface InpLogRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  aircraftNumber: string;
  taskNumber: string;
  ncrNumber: string | null;
  status: string;
  dateTime: string;
}

interface InpLogResponse {
  total: number;
  page: number;
  pageSize: number;
  rows: InpLogRow[];
}

function InpLogPanel() {
  const [rows,      setRows]      = useState<InpLogRow[]>([]);
  const [total,     setTotal]     = useState(0);
  const [page,      setPage]      = useState(1);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState('');
  const PAGE_SIZE = 50;

  // Filter state
  const [fAircraft,  setFAircraft]  = useState('');
  const [fTask,      setFTask]      = useState('');
  const [fInspector, setFInspector] = useState('');
  const [fResult,    setFResult]    = useState('');
  const [fDateFrom,  setFDateFrom]  = useState('');
  const [fDateTo,    setFDateTo]    = useState('');

  const token = typeof window !== 'undefined'
    ? (sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '')
    : '';

  const load = useCallback(async (pg: number) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(pg), pageSize: String(PAGE_SIZE) });
      if (fAircraft)  params.set('aircraftSN', fAircraft.trim());
      if (fTask)      params.set('taskNumber', fTask.trim());
      if (fInspector) params.set('inspector',  fInspector.trim());
      if (fResult)    params.set('result',     fResult.trim());
      if (fDateFrom)  params.set('dateFrom',   fDateFrom);
      if (fDateTo)    params.set('dateTo',     fDateTo);

      const res = await fetch(`/api/qa/inp-log?${params.toString()}`, {
        headers: { 'X-Portal-Token': token },
      });
      if (!res.ok) throw new Error(await res.text());
      const data: InpLogResponse = await res.json();
      setRows(data.rows);
      setTotal(data.total);
      setPage(pg);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [fAircraft, fTask, fInspector, fResult, fDateFrom, fDateTo, token]);

  useEffect(() => { load(1); }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function filterInputStyle(): React.CSSProperties {
    return {
      background: 'hsl(var(--background))',
      border: '1px solid hsl(var(--primary) / 0.25)',
      color: 'hsl(var(--foreground))',
      borderRadius: '2px',
      padding: '5px 8px',
      fontSize: '11px',
      fontFamily: 'monospace',
      width: '100%',
      outline: 'none',
    };
  }

  function statusColor(s: string) {
    const u = s.toUpperCase();
    if (u.includes('APPROVED') || u.includes('PASS')) return 'hsl(var(--portal-status-green))';
    if (u.includes('REJECT') || u.includes('FAIL'))   return 'hsl(var(--portal-status-red))';
    return 'hsl(var(--muted-foreground))';
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Filter bar */}
      <div className="rounded-sm p-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
        <p className="text-[10px] tracking-[0.25em] uppercase font-mono mb-3" style={{ color: 'hsl(var(--primary))' }}>
          Filter Inspection Log
        </p>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
          <div>
            <label className="block text-[10px] font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Aircraft S/N</label>
            <input style={filterInputStyle()} value={fAircraft} onChange={e => setFAircraft(e.target.value)} placeholder="Any" />
          </div>
          <div>
            <label className="block text-[10px] font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Task #</label>
            <input style={filterInputStyle()} value={fTask} onChange={e => setFTask(e.target.value)} placeholder="Any" />
          </div>
          <div>
            <label className="block text-[10px] font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Inspector</label>
            <input style={filterInputStyle()} value={fInspector} onChange={e => setFInspector(e.target.value)} placeholder="Any" />
          </div>
          <div>
            <label className="block text-[10px] font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Result</label>
            <input style={filterInputStyle()} value={fResult} onChange={e => setFResult(e.target.value)} placeholder="Approved / Rejected" />
          </div>
          <div>
            <label className="block text-[10px] font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Date From</label>
            <input type="date" style={filterInputStyle()} value={fDateFrom} onChange={e => setFDateFrom(e.target.value)} />
          </div>
          <div>
            <label className="block text-[10px] font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Date To</label>
            <input type="date" style={filterInputStyle()} value={fDateTo} onChange={e => setFDateTo(e.target.value)} />
          </div>
        </div>
        <div className="flex gap-2 mt-3">
          <button
            onClick={() => load(1)}
            className="px-4 py-1.5 rounded-sm text-xs font-mono transition-all"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            Apply Filters
          </button>
          <button
            onClick={() => { setFAircraft(''); setFTask(''); setFInspector(''); setFResult(''); setFDateFrom(''); setFDateTo(''); }}
            className="px-4 py-1.5 rounded-sm text-xs font-mono transition-all"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
            Clear
          </button>
        </div>
      </div>

      {/* Summary */}
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {loading ? 'Loading…' : `${total.toLocaleString()} record${total !== 1 ? 's' : ''}`}
          {total > 0 && !loading && ` · Page ${page} of ${totalPages}`}
        </p>
        {error && <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>{error}</p>}
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-sm" style={{ border: '1px solid hsl(var(--primary) / 0.15)' }}>
        <table style={{ minWidth: 'max-content' }} className="w-full text-[11px] font-mono border-collapse">
          <thead>
            <tr style={{ background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--primary) / 0.2)' }}>
              {['Date / Time', 'Inspector', 'Stamp', 'Aircraft S/N', 'Task #', 'NCR #', 'Result'].map(col => (
                <th key={col} className="text-left px-3 py-2 font-normal tracking-[0.12em] text-[10px] whitespace-nowrap"
                  style={{ color: 'hsl(var(--muted-foreground))' }}>{col}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  No inspection records found
                </td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={r.id}
                style={{
                  background: i % 2 === 0 ? 'transparent' : 'hsl(var(--card) / 0.4)',
                  borderBottom: '1px solid hsl(var(--primary) / 0.08)',
                }}>
                <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>
                  {new Date(r.dateTime).toLocaleString()}
                </td>
                <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>{r.name}</td>
                <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.stampNumber}</td>
                <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>{r.aircraftNumber}</td>
                <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>{r.taskNumber}</td>
                <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--portal-status-amber, var(--muted-foreground)))' }}>
                  {r.ncrNumber ?? '—'}
                </td>
                <td className="px-3 py-2 whitespace-nowrap font-semibold" style={{ color: statusColor(r.status) }}>
                  {r.status}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center gap-2 justify-end">
          <button
            disabled={page <= 1}
            onClick={() => load(page - 1)}
            className="px-3 py-1 rounded-sm text-xs font-mono disabled:opacity-40"
            style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))' }}>
            ← Prev
          </button>
          <span className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {page} / {totalPages}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => load(page + 1)}
            className="px-3 py-1 rounded-sm text-xs font-mono disabled:opacity-40"
            style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))' }}>
            Next →
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function QaTrackerPage() {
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
  const [activeTab, setActiveTab] = useState<'queue' | 'search' | 'inp-log'>('queue');
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [searchResults, setSearchResults] = useState<QueueItem[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [selectedItem, setSelectedItem] = useState<QueueItem | null>(null);
  const [toast, setToast] = useState<InspectResult | null>(null);

  const loadQueue = useCallback(async () => {
    setQueueLoading(true);
    try {
      const res = await fetch('/api/qa/queue');
      if (res.ok) setQueue(await res.json());
    } finally {
      setQueueLoading(false);
    }
  }, []);

  useEffect(() => {
    if (inspectorName) loadQueue();
  }, [inspectorName, loadQueue]);

  function handleInspectionDone(result: InspectResult) {
    const inspectedId   = selectedItem?.id;
    const inspectedSource = selectedItem?.source;
    // Capture item fields before closing the modal — needed for NCR creation below.
    const itemAircraftSN     = selectedItem?.aircraftSN     ?? null;
    const itemTaskNumber     = selectedItem?.taskNumber     ?? null;
    const itemWorkOrder      = selectedItem?.workOrderNumber ?? null;

    setSelectedItem(null);
    setToast(result);
    setQueue(q => q.filter(i => !(i.id === inspectedId && i.source === inspectedSource)));
    setSearchResults(r => r.filter(i => !(i.id === inspectedId && i.source === inspectedSource)));

    // ── Auto-create Shop NCR when QA rejects a TASK and flags ncrRequired ────
    // The backend stores ncrRequired as a flag on qa_inspections but never
    // creates the NCR record itself — that must be done here. Without this
    // call the "Issue NCR" toast message is cosmetic only and no NCR appears
    // in the NCR module.
    if (
      result.result === 'REJECTED' &&
      result.ncrRequired &&
      result.ncrType === 'SHOP' &&
      inspectedSource === 'TASK' &&
      itemAircraftSN &&
      itemTaskNumber
    ) {
      const portalToken =
        sessionStorage.getItem('lst_portal_token') ??
        localStorage.getItem('lst_portal_token') ?? '';

      fetch('/api/ncr/workflow', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(portalToken ? { 'X-Portal-Token': portalToken } : {}),
        },
        body: JSON.stringify({
          type:        'shop',
          ncrOrigin:   'aircraft_work',
          aircraftSN:  itemAircraftSN,
          taskNumber:  itemTaskNumber,
          workOrder:   itemWorkOrder ?? undefined,
          initiatedBy: inspectorName || 'QA',
        }),
      }).then(async (r) => {
        if (!r.ok) {
          // Surface server-side rejections so they are not silently swallowed.
          const body = await r.json().catch(() => ({})) as { error?: string };
          console.error('[qa-tracker] NCR creation rejected by server:', r.status, body);
          setToast({
            ok: false,
            inspectionId: '',
            result: 'REJECTED',
            ncrRequired: true,
            ncrType: 'SHOP',
          });
        }
      }).catch((err: unknown) => {
        // Network-level failure — log only, do not crash the UI.
        console.error('[qa-tracker] Auto NCR creation network error:', err);
      });
    }
  }

  const displayItems = activeTab === 'queue' ? queue : searchResults;

  return (
    <ModuleLoginGate module="qa" onAuth={(_username, role, _stamp) => {
      const portalUser = (sessionStorage.getItem('lst_portal_user') ?? _username).toLowerCase();
      setInspectorName(portalUser);
      setSessionRole(role);
      sessionStorage.setItem('lst_portal_role', role);
      setIsReadOnly(['visitor'].includes(role));
    }}>
      <>
      <Helmet>
        <title>{qa_tracker.meta.pageTitle} — {qa_tracker.meta.brandLabel}</title>
        <meta name="description" content="QA inspection queue for ShopTrack 360. Approve or reject completed tasks and WO steps, flag NCRs, and trigger rework cycles." />
        <meta name="robots" content="noindex" />
      </Helmet>

      <AnimatePresence>
        {toast && <InspectionToast result={toast} onDismiss={() => setToast(null)} />}
      </AnimatePresence>

      <AnimatePresence>
        {selectedItem && (
          <InspectionModal
            item={selectedItem}
            inspectorName={inspectorName}
            sessionRole={sessionRole}
            onClose={() => setSelectedItem(null)}
            onDone={handleInspectionDone}
            isReadOnly={isReadOnly}
          />
        )}
      </AnimatePresence>

      <div className="min-h-screen px-4 py-8" style={{ background: 'hsl(var(--background))' }}>
        <div className={activeTab === 'inp-log' ? 'max-w-6xl mx-auto' : 'max-w-3xl mx-auto'}>

          {/* Page header */}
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
                <span>{qa_tracker.meta.pageTitle}</span>
              </h1>
              <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span style={{ color: 'hsl(var(--primary))' }}>{inspectorName}</span>
              </p>
            </div>
            <div className="flex gap-2">
              <button onClick={loadQueue}
                className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
                style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
                ↻ Refresh
              </button>
              <button onClick={() => { clearModuleSession('qa'); navigate(-1); }}
                className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
                style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                ← Workspace
              </button>
            </div>
          </motion.div>

          {/* Tabs */}
          <div className="flex gap-1 mb-6 p-1 rounded-sm"
            style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
            {(['queue', 'search', 'inp-log'] as const).map((tab) => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                className="flex-1 py-2 rounded-sm text-xs font-semibold tracking-wider uppercase transition-all duration-150"
                style={{
                  background: activeTab === tab ? 'hsl(var(--primary))' : 'transparent',
                  color: activeTab === tab ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                }}>
                {tab === 'queue'
                  ? `Pending Queue${queue.length > 0 ? ` (${queue.length})` : ''}`
                  : tab === 'search'
                  ? 'Search Records'
                  : 'Inp Log'}
              </button>
            ))}
          </div>

          {/* Search panel */}
          <AnimatePresence mode="wait">
            {activeTab === 'search' && (
              <motion.div
                key="search"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2 }}
                className="relative rounded-sm p-5 mb-6"
                style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}
              >
                <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
                <p className="text-[10px] tracking-[0.25em] uppercase font-mono mb-4"
                  style={{ color: 'hsl(var(--primary))' }}>Search Completed Records</p>
                <SearchPanel onResults={setSearchResults} />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Inp Log panel */}
          <AnimatePresence mode="wait">
            {activeTab === 'inp-log' && (
              <motion.div
                key="inp-log"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2 }}
              >
                <InpLogPanel />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Items list — queue and search only */}
          {activeTab !== 'inp-log' && (
          <div className="flex flex-col gap-3">
            {activeTab === 'queue' && queueLoading && (
              <div className="text-center py-12">
                <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Loading queue…
                </p>
              </div>
            )}

            {!queueLoading && displayItems.length === 0 && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-center py-16 rounded-sm"
                style={{ border: '1px dashed hsl(var(--primary) / 0.2)' }}
              >
                <div className="w-10 h-10 rounded-sm flex items-center justify-center mx-auto mb-3"
                  style={{ background: 'hsl(var(--primary) / 0.08)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
                    stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 11l3 3L22 4" />
                    <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
                  </svg>
                </div>
                <p className="text-sm font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {activeTab === 'queue'
                    ? 'No tasks pending QA inspection'
                    : 'No results — run a search above'}
                </p>
              </motion.div>
            )}

            <AnimatePresence>
              {displayItems.map((item) => (
                <QueueCard
                  key={`${item.source}-${item.id}`}
                  item={item}
                  onInspect={setSelectedItem}
                />
              ))}
            </AnimatePresence>
          </div>
          )}

        </div>
      </div>
      </>
    </ModuleLoginGate>
  );
}
