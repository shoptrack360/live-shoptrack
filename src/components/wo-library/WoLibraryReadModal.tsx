/**
 * WoLibraryReadModal
 * Full-screen overlay showing Sections 1, 2, and 3 of a WO in read-only format.
 * Mirrors the WoWorkflow section layout exactly.
 * Also exposes a Print button that opens a popup using document.write().
 */
import { useState, useEffect } from 'react';

// ── Types ─────────────────────────────────────────────────────────────────────

interface FullWo {
  id: number;
  woNumber: string;
  woType: string;
  woStatus: string;
  aircraftSN: string | null;
  assemblyNumber: string | null;
  assemblyRevLevel: string | null;
  taskNumber: string | null;
  revLevel: string | null;
  serialNumberEffectivity: string | null;
  mroManager: string | null;
  plannedDate: string | null;
  targetCompletionDate: string | null;
  initiatedBy: string;
  woDescription: string | null;
  workOrderNumber: string | null;
  estimatedHours: string | null;
  scopeNotes: string | null;
  plannedSteps: string | null;
  maintenanceManual: string | null;
  maintenanceManualNumber: string | null;
  chapters: string | null;
  drawings: string | null;
  specialTooling: string | null;
  parts: string | null;
  partsNotes: string | null;
  materialCertsRequired: string | null;
  step1SignedBy: string | null;
  step1SignedAt: string | null;
  step2SignedBy: string | null;
  step2SignedAt: string | null;
  step3SignedBy: string | null;
  step3SignedAt: string | null;
}

interface Props {
  woId: number;
  woNumber: string;
  onClose: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseList(v: string | null): { seq: number; description: string }[] {
  if (!v) return [];
  try {
    const arr = JSON.parse(v) as { seq: number; description: string }[];
    return arr.filter(i => i.description && i.description !== 'N/A');
  } catch { return []; }
}

function parseParts(v: string | null): { seq: number; partNumber: string; description: string; quantity: string }[] {
  if (!v) return [];
  try { return JSON.parse(v) as { seq: number; partNumber: string; description: string; quantity: string }[]; }
  catch { return []; }
}

function fmtDate(d: string | null): string {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ── Print popup ───────────────────────────────────────────────────────────────

function printWo(wo: FullWo) {
  const isMfg = wo.woNumber.toUpperCase().startsWith('MFG-');
  const origin = window.location.origin;
  const logo = `${origin}/airo-assets/images/logo/horizontal`;

  const plannedSteps = parseList(wo.plannedSteps);
  const chapters     = parseList(wo.chapters);
  const drawings     = parseList(wo.drawings);
  const tools        = parseList(wo.specialTooling);
  const parts        = parseParts(wo.parts);

  function listHtml(items: { seq: number; description: string }[]): string {
    if (!items.length) return '<span style="color:#888">—</span>';
    return items.map(i => `<div><span style="color:#888;margin-right:6px">${i.seq}.</span>${i.description}</div>`).join('');
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>WO ${wo.woNumber} — Sections 1–3</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,sans-serif;font-size:10.5px;color:#111;background:#fff;padding:28px 32px}
.page{max-width:800px;margin:0 auto}
.action-bar{display:flex;justify-content:space-between;align-items:center;margin-bottom:16px}
.btn{padding:7px 20px;border-radius:4px;cursor:pointer;font-size:12px;font-weight:600}
.btn-close{background:#f3f4f6;color:#374151;border:1px solid #d1d5db}
.btn-print{background:#0ea5e9;color:#fff;border:none}
.doc-header{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;border:2px solid #111}
.logo-cell{padding:8px 12px;border-right:1px solid #555}
.logo-cell img{height:44px;object-fit:contain;display:block}
.title-cell{text-align:center;padding:8px 16px}
.title-cell .doc-title{font-size:15px;font-weight:700;letter-spacing:.04em;text-transform:uppercase}
.title-cell .doc-subtitle{font-size:10px;color:#555;margin-top:2px}
.meta-row{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;border:2px solid #111;border-top:none}
.meta-cell{padding:4px 10px;font-size:10px;border-right:1px solid #555}
.meta-cell:last-child{border-right:none}
.meta-label{font-weight:700;text-transform:uppercase;font-size:9px;color:#555}
.meta-value{font-size:12px;font-weight:700;color:#0ea5e9}
table{width:100%;border-collapse:collapse;border:2px solid #111;border-top:none;font-size:10.5px}
th,td{border:1px solid #ccc;padding:4px 8px;text-align:left}
th{background:#f3f4f6;font-weight:700;font-size:9.5px;text-transform:uppercase;color:#555}
.section-header{background:#f8fafc;border:2px solid #111;border-top:none;padding:5px 10px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#0ea5e9}
.field-block{border:2px solid #111;border-top:none;padding:0}
.field-row{display:grid;grid-template-columns:160px 1fr;border-bottom:1px solid #e5e7eb}
.field-row:last-child{border-bottom:none}
.field-label{padding:5px 10px;font-size:9px;font-weight:700;text-transform:uppercase;color:#555;background:#f8fafc;border-right:1px solid #e5e7eb}
.field-value{padding:5px 10px;font-size:11px;white-space:pre-wrap}
.sign-row{display:flex;gap:24px;padding:6px 10px;background:#f0fdf4;border-top:1px solid #bbf7d0}
.sign-label{font-size:9px;font-weight:700;text-transform:uppercase;color:#555}
.sign-value{font-size:11px;font-weight:700;color:#16a34a}
@media print{.action-bar{display:none}.page{padding:0}}
</style>
</head>
<body>
<div class="page">
  <div class="action-bar">
    <button id="pv-close" class="btn btn-close">✕ Close</button>
    <button id="pv-print" class="btn btn-print">🖨 Print</button>
  </div>

  <div class="doc-header">
    <div class="logo-cell"><img src="${logo}" alt="ShopTrack 360"/></div>
    <div class="title-cell">
      <div class="doc-title">Work Order Planning Package</div>
      <div class="doc-subtitle">Sections 1–3 · ${isMfg ? 'Manufacturing' : 'MRO'} · ${wo.woStatus}</div>
    </div>
    <div class="logo-cell" style="border-left:1px solid #555;border-right:none;text-align:right">
      <div style="font-size:9px;color:#555;font-weight:700">WO NUMBER</div>
      <div style="font-size:18px;font-weight:700;color:#0ea5e9">${wo.woNumber}</div>
    </div>
  </div>

  <div class="meta-row">
    <div class="meta-cell"><div class="meta-label">Initiated By</div><div class="meta-value">${wo.initiatedBy}</div></div>
    <div class="meta-cell"><div class="meta-label">Planned Date</div><div class="meta-value">${wo.plannedDate ?? '—'}</div></div>
    <div class="meta-cell"><div class="meta-label">Target Completion</div><div class="meta-value">${wo.targetCompletionDate ?? '—'}</div></div>
    <div class="meta-cell"><div class="meta-label">Status</div><div class="meta-value">${wo.woStatus}</div></div>
  </div>

  <!-- SECTION 1 -->
  <div class="section-header" style="margin-top:16px">Section 1 — WO Initiation</div>
  <div class="field-block">
    ${isMfg ? `
    <div class="field-row"><div class="field-label">Aircraft S/N</div><div class="field-value">${wo.aircraftSN ?? '—'}</div></div>
    <div class="field-row"><div class="field-label">Assembly Number</div><div class="field-value">${wo.assemblyNumber ?? '—'}</div></div>
    <div class="field-row"><div class="field-label">Assembly Rev Level</div><div class="field-value">${wo.assemblyRevLevel ?? '—'}</div></div>
    ` : `
    <div class="field-row"><div class="field-label">Aircraft N#</div><div class="field-value">${wo.aircraftSN ?? '—'}</div></div>
    <div class="field-row"><div class="field-label">MRO Manager</div><div class="field-value">${wo.mroManager ?? '—'}</div></div>
    `}
    <div class="field-row"><div class="field-label">Task / WO Number</div><div class="field-value">${wo.taskNumber ?? wo.workOrderNumber ?? '—'}</div></div>
    <div class="field-row"><div class="field-label">Rev Level</div><div class="field-value">${wo.revLevel ?? '—'}</div></div>
    <div class="field-row"><div class="field-label">S/N Effectivity</div><div class="field-value">${wo.serialNumberEffectivity ?? '—'}</div></div>
    <div class="field-row"><div class="field-label">Description</div><div class="field-value">${wo.woDescription ?? '—'}</div></div>
    ${wo.step1SignedBy ? `<div class="sign-row"><div><div class="sign-label">Signed By</div><div class="sign-value">✓ ${wo.step1SignedBy}</div></div><div><div class="sign-label">Date</div><div class="sign-value">${fmtDate(wo.step1SignedAt)}</div></div></div>` : ''}
  </div>

  <!-- SECTION 2 -->
  <div class="section-header" style="margin-top:12px">Section 2 — Planning Review</div>
  <div class="field-block">
    <div class="field-row"><div class="field-label">Estimated Hours</div><div class="field-value">${wo.estimatedHours ?? '—'}</div></div>
    <div class="field-row"><div class="field-label">Scope Notes</div><div class="field-value">${wo.scopeNotes ?? '—'}</div></div>
    <div class="field-row"><div class="field-label">Planned Work Steps</div><div class="field-value">${listHtml(plannedSteps)}</div></div>
    <div class="field-row"><div class="field-label">Maintenance Manual</div><div class="field-value">${wo.maintenanceManual ?? '—'}</div></div>
    <div class="field-row"><div class="field-label">Manual Number</div><div class="field-value">${wo.maintenanceManualNumber ?? '—'}</div></div>
    <div class="field-row"><div class="field-label">Chapters</div><div class="field-value">${listHtml(chapters)}</div></div>
    <div class="field-row"><div class="field-label">Drawings</div><div class="field-value">${listHtml(drawings)}</div></div>
    <div class="field-row"><div class="field-label">Special Tooling</div><div class="field-value">${listHtml(tools)}</div></div>
    ${wo.step2SignedBy ? `<div class="sign-row"><div><div class="sign-label">Signed By</div><div class="sign-value">✓ ${wo.step2SignedBy}</div></div><div><div class="sign-label">Date</div><div class="sign-value">${fmtDate(wo.step2SignedAt)}</div></div></div>` : ''}
  </div>

  <!-- SECTION 3 -->
  <div class="section-header" style="margin-top:12px">Section 3 — Parts &amp; Materials</div>
  ${parts.length ? `
  <table>
    <thead><tr><th>#</th><th>Part Number</th><th>Description</th><th>Qty</th></tr></thead>
    <tbody>
      ${parts.map(p => `<tr><td>${p.seq}</td><td>${p.partNumber || '—'}</td><td>${p.description || '—'}</td><td>${p.quantity || '—'}</td></tr>`).join('')}
    </tbody>
  </table>
  ` : '<div class="field-block"><div class="field-row"><div class="field-label">Parts</div><div class="field-value">—</div></div></div>'}
  ${wo.partsNotes ? `<div class="field-block" style="border-top:none"><div class="field-row"><div class="field-label">Parts Notes</div><div class="field-value">${wo.partsNotes}</div></div></div>` : ''}
  ${wo.materialCertsRequired ? `<div class="field-block" style="border-top:none"><div class="field-row"><div class="field-label">Material Certs Required</div><div class="field-value">${wo.materialCertsRequired}</div></div></div>` : ''}
  ${wo.step3SignedBy ? `<div class="sign-row" style="border:2px solid #111;border-top:none"><div><div class="sign-label">Signed By</div><div class="sign-value">✓ ${wo.step3SignedBy}</div></div><div><div class="sign-label">Date</div><div class="sign-value">${fmtDate(wo.step3SignedAt)}</div></div></div>` : ''}

  <div style="margin-top:24px;text-align:center;font-size:9px;color:#aaa">
    ShopTrack 360 · WO Library Print · ${wo.woNumber} · Generated ${new Date().toLocaleDateString('en-US')}
  </div>
</div>
<script>
  document.getElementById("pv-close").addEventListener("click", function() { window.close(); });
  document.getElementById("pv-print").addEventListener("click", function() { window.print(); });
</script>
</body>
</html>`;

  // Use Blob URL — works in sandboxed iframes (builder preview) and normal tabs alike.
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) { alert('Pop-up blocked. Please allow pop-ups for this site.'); }
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// ── Read Modal ────────────────────────────────────────────────────────────────

export default function WoLibraryReadModal({ woId, woNumber, onClose }: Props) {
  const [wo, setWo] = useState<FullWo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/wo-library/${woId}`)
      .then(r => r.json() as Promise<{ wo: FullWo }>)
      .then(d => setWo(d.wo))
      .catch((e: unknown) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [woId]);

  const isMfg = woNumber.toUpperCase().startsWith('MFG-');

  const lbl = 'text-[9px] font-mono font-semibold uppercase tracking-[0.1em]';

  function Field({ label, value }: { label: string; value: string | null | undefined }) {
    return (
      <div>
        <p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</p>
        <p className="text-xs font-mono mt-0.5 whitespace-pre-wrap" style={{ color: 'hsl(var(--foreground))' }}>{value || '—'}</p>
      </div>
    );
  }

  function ListField({ label, value }: { label: string; value: string | null }) {
    const items = parseList(value);
    return (
      <div className="col-span-2">
        <p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</p>
        {items.length === 0 ? (
          <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>—</p>
        ) : (
          <div className="flex flex-col gap-0.5 mt-0.5">
            {items.map(i => (
              <div key={i.seq} className="flex gap-2 text-xs font-mono">
                <span className="shrink-0 w-5 text-right" style={{ color: 'hsl(var(--muted-foreground))' }}>{i.seq}.</span>
                <span style={{ color: 'hsl(var(--foreground))' }}>{i.description}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  function SignBadge({ by, at }: { by: string | null; at: string | null }) {
    if (!by) return null;
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 rounded mt-2" style={{ background: 'hsl(var(--success) / 0.1)', border: '1px solid hsl(var(--success) / 0.3)' }}>
        <span style={{ color: 'hsl(var(--success))' }}>✓</span>
        <span className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--success))' }}>{by}</span>
        {at && <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{fmtDate(at)}</span>}
      </div>
    );
  }

  function SectionHeader({ num, title }: { num: number; title: string }) {
    return (
      <div className="px-4 py-2 mt-4 first:mt-0" style={{ background: 'hsl(var(--muted) / 0.5)', borderBottom: '1px solid hsl(var(--border) / 0.3)' }}>
        <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
          Section {num} — {title}
        </span>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto py-4 px-2"
      style={{ background: 'hsl(var(--modal-backdrop) / 0.75)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-2xl rounded-lg overflow-hidden flex flex-col"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.3)', maxHeight: '90vh' }}
      >
        {/* Modal header */}
        <div className="flex items-center justify-between px-4 py-3 border-b shrink-0" style={{ borderColor: 'hsl(var(--border) / 0.2)' }}>
          <div>
            <span className="text-sm font-bold font-mono" style={{ color: 'hsl(var(--primary))' }}>{woNumber}</span>
            <span className="text-xs font-mono ml-2" style={{ color: 'hsl(var(--muted-foreground))' }}>Sections 1–3 · Read Only</span>
          </div>
          <div className="flex items-center gap-2">
            {wo && (
              <button
                onClick={() => printWo(wo)}
                className="text-xs font-mono font-semibold px-3 py-1.5 rounded"
                style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
              >
                🖨 Print
              </button>
            )}
            <button
              onClick={onClose}
              className="text-xs font-mono px-3 py-1.5 rounded"
              style={{ background: 'hsl(var(--muted) / 0.5)', color: 'hsl(var(--muted-foreground))' }}
            >
              ✕ Close
            </button>
          </div>
        </div>

        {/* Modal body */}
        <div className="overflow-y-auto flex-1">
          {loading && <p className="text-xs font-mono text-center py-8" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>}
          {error   && <p className="text-xs font-mono text-center py-8" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>}

          {wo && (
            <div className="pb-4">
              {/* Section 1 */}
              <SectionHeader num={1} title="WO Initiation" />
              <div className="px-4 pt-3 grid grid-cols-2 gap-3">
                {isMfg ? (
                  <>
                    <Field label="Aircraft S/N" value={wo.aircraftSN} />
                    <Field label="Assembly Number" value={wo.assemblyNumber} />
                    <Field label="Assembly Rev Level" value={wo.assemblyRevLevel} />
                  </>
                ) : (
                  <>
                    <Field label="Aircraft N#" value={wo.aircraftSN} />
                    <Field label="MRO Manager" value={wo.mroManager} />
                  </>
                )}
                <Field label="Task / WO Number" value={wo.taskNumber ?? wo.workOrderNumber} />
                <Field label="Rev Level" value={wo.revLevel} />
                <Field label="S/N Effectivity" value={wo.serialNumberEffectivity} />
                <Field label="Planned Date" value={fmtDate(wo.plannedDate)} />
                <Field label="Target Completion" value={fmtDate(wo.targetCompletionDate)} />
                <Field label="Initiated By" value={wo.initiatedBy} />
                <div className="col-span-2">
                  <p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>Description</p>
                  <p className="text-xs font-mono mt-0.5 whitespace-pre-wrap" style={{ color: 'hsl(var(--foreground))' }}>{wo.woDescription || '—'}</p>
                </div>
                <div className="col-span-2">
                  <SignBadge by={wo.step1SignedBy} at={wo.step1SignedAt} />
                </div>
              </div>

              {/* Section 2 */}
              <SectionHeader num={2} title="Planning Review" />
              <div className="px-4 pt-3 grid grid-cols-2 gap-3">
                <Field label="Estimated Hours" value={wo.estimatedHours} />
                <div className="col-span-2">
                  <p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>Scope Notes</p>
                  <p className="text-xs font-mono mt-0.5 whitespace-pre-wrap" style={{ color: 'hsl(var(--foreground))' }}>{wo.scopeNotes || '—'}</p>
                </div>
                <ListField label="Planned Work Steps" value={wo.plannedSteps} />
                <Field label="Maintenance Manual" value={wo.maintenanceManual} />
                <Field label="Manual Number" value={wo.maintenanceManualNumber} />
                <ListField label="Chapters" value={wo.chapters} />
                <ListField label="Drawings" value={wo.drawings} />
                <ListField label="Special Tooling" value={wo.specialTooling} />
                <div className="col-span-2">
                  <SignBadge by={wo.step2SignedBy} at={wo.step2SignedAt} />
                </div>
              </div>

              {/* Section 3 */}
              <SectionHeader num={3} title="Parts & Materials" />
              <div className="px-4 pt-3">
                {parseParts(wo.parts).length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs font-mono border-collapse" style={{ border: '1px solid hsl(var(--border) / 0.2)' }}>
                      <thead>
                        <tr style={{ background: 'hsl(var(--muted) / 0.5)' }}>
                          <th className="px-2 py-1.5 text-left" style={{ color: 'hsl(var(--muted-foreground))', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', borderBottom: '1px solid hsl(var(--border) / 0.2)' }}>#</th>
                          <th className="px-2 py-1.5 text-left" style={{ color: 'hsl(var(--muted-foreground))', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', borderBottom: '1px solid hsl(var(--border) / 0.2)' }}>Part Number</th>
                          <th className="px-2 py-1.5 text-left" style={{ color: 'hsl(var(--muted-foreground))', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', borderBottom: '1px solid hsl(var(--border) / 0.2)' }}>Description</th>
                          <th className="px-2 py-1.5 text-left" style={{ color: 'hsl(var(--muted-foreground))', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', borderBottom: '1px solid hsl(var(--border) / 0.2)' }}>Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parseParts(wo.parts).map(p => (
                          <tr key={p.seq} style={{ borderBottom: '1px solid hsl(var(--border) / 0.1)' }}>
                            <td className="px-2 py-1.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{p.seq}</td>
                            <td className="px-2 py-1.5" style={{ color: 'hsl(var(--foreground))' }}>{p.partNumber || '—'}</td>
                            <td className="px-2 py-1.5" style={{ color: 'hsl(var(--foreground))' }}>{p.description || '—'}</td>
                            <td className="px-2 py-1.5" style={{ color: 'hsl(var(--foreground))' }}>{p.quantity || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>No parts listed.</p>
                )}
                {wo.partsNotes && (
                  <div className="mt-2">
                    <p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>Parts Notes</p>
                    <p className="text-xs font-mono mt-0.5 whitespace-pre-wrap" style={{ color: 'hsl(var(--foreground))' }}>{wo.partsNotes}</p>
                  </div>
                )}
                {wo.materialCertsRequired && (
                  <div className="mt-2">
                    <p className={lbl} style={{ color: 'hsl(var(--muted-foreground))' }}>Material Certs Required</p>
                    <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--foreground))' }}>{wo.materialCertsRequired}</p>
                  </div>
                )}
                <SignBadge by={wo.step3SignedBy} at={wo.step3SignedAt} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
