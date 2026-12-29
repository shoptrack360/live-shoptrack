import { Helmet } from '@dr.pogodin/react-helmet';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import WoLibraryReadModal from '../components/wo-library/WoLibraryReadModal';

// ── Types ─────────────────────────────────────────────────────────────────────

interface WoLibraryRow {
  source: 'template' | 'import';
  id: number;
  woNumber: string;
  woType: string | null;
  woStatus: string | null;
  aircraftSN: string | null;
  productLine: string | null;
  revLevel: string | null;
  assemblyNumber?: string | null;
  woDescription: string | null;
  initiatedBy: string | null;
  plannedDate?: string | null;
  targetCompletionDate?: string | null;
  estimatedHours?: string | null;
  step1SignedBy?: string | null;
  step2SignedBy?: string | null;
  step3SignedBy?: string | null;
  step6SignedBy?: string | null;
  step7SignedBy?: string | null;
  createdAt: string | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function statusColor(s: string | null): string {
  if (s === 'CLOSED')   return 'hsl(var(--portal-status-green))';
  if (s === 'RELEASED') return 'hsl(var(--secondary))';
  return 'hsl(var(--muted-foreground))';
}

function statusLabel(s: string | null): string {
  if (s === 'CLOSED')   return 'CLOSED';
  if (s === 'RELEASED') return 'RELEASED';
  if (!s) return 'IMPORTED';
  return s;
}

function fmt(d: string | null): string {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function WoLibraryPage() {
  const navigate = useNavigate();
  const [wos, setWos] = useState<WoLibraryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'mfg' | 'mro' | 'import'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'RELEASED' | 'CLOSED' | 'IMPORTED'>('all');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [readModal, setReadModal] = useState<{ id: number; woNumber: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/wo-library');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as { wos: WoLibraryRow[] };
      setWos(data.wos ?? []);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = wos.filter(w => {
    if (typeFilter === 'import' && w.source !== 'import') return false;
    if (typeFilter === 'mfg' && (w.source !== 'template' || !w.woNumber.toUpperCase().startsWith('MFG-'))) return false;
    if (typeFilter === 'mro' && (w.source !== 'template' || !w.woNumber.toUpperCase().startsWith('MRO-'))) return false;
    if (statusFilter === 'IMPORTED' && w.source !== 'import') return false;
    if (statusFilter === 'RELEASED' && w.woStatus !== 'RELEASED') return false;
    if (statusFilter === 'CLOSED' && w.woStatus !== 'CLOSED') return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        w.woNumber.toLowerCase().includes(q) ||
        (w.aircraftSN ?? '').toLowerCase().includes(q) ||
        (w.assemblyNumber ?? '').toLowerCase().includes(q) ||
        (w.productLine ?? '').toLowerCase().includes(q) ||
        (w.revLevel ?? '').toLowerCase().includes(q) ||
        (w.woDescription ?? '').toLowerCase().includes(q) ||
        (w.initiatedBy ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const labelClass = 'text-[9px] font-mono font-semibold uppercase tracking-[0.1em]';

  return (
    <>
      <Helmet>
        <title>WO Library — ShopTrack 360</title>
        <meta name="description" content="Read-only library of all released and closed work orders." />
      </Helmet>

      <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'hsl(var(--border) / 0.2)', background: 'hsl(var(--card))' }}>
          <div className="flex items-center gap-3">
            <button
              onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
              className="text-xs font-mono px-2 py-1 rounded"
              style={{ background: 'hsl(var(--muted) / 0.4)', color: 'hsl(var(--muted-foreground))' }}
            >
              ← Workspace
            </button>
            <div>
              <h1 className="text-sm font-semibold font-mono tracking-wide" style={{ color: 'hsl(var(--primary))' }}>
                WO LIBRARY
              </h1>
              <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Released &amp; closed work orders — read only
              </p>
            </div>
          </div>
          <button
            onClick={() => void load()}
            className="text-[10px] font-mono px-3 py-1.5 rounded"
            style={{ background: 'hsl(var(--muted) / 0.4)', color: 'hsl(var(--muted-foreground))' }}
          >
            ↺ Refresh
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b" style={{ borderColor: 'hsl(var(--border) / 0.15)', background: 'hsl(var(--card) / 0.5)' }}>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search WO #, S/N, description…"
            className="text-xs font-mono px-3 py-1.5 rounded flex-1 min-w-[180px]"
            style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--border) / 0.3)', color: 'hsl(var(--foreground))' }}
          />
          <div className="flex items-center gap-1 p-0.5 rounded" style={{ background: 'hsl(var(--muted) / 0.4)' }}>
            {(['all', 'mfg', 'mro', 'import'] as const).map(t => (
              <button key={t} onClick={() => setTypeFilter(t)}
                className="px-3 py-1 rounded text-[10px] font-mono font-semibold uppercase tracking-wide transition-all"
                style={{
                  background: typeFilter === t ? 'hsl(var(--primary))' : 'transparent',
                  color: typeFilter === t ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                }}
              >{t === 'all' ? 'All Types' : t.toUpperCase()}</button>
            ))}
          </div>
          <div className="flex items-center gap-1 p-0.5 rounded" style={{ background: 'hsl(var(--muted) / 0.4)' }}>
            {(['all', 'RELEASED', 'CLOSED', 'IMPORTED'] as const).map(s => (
              <button key={s} onClick={() => setStatusFilter(s)}
                className="px-3 py-1 rounded text-[10px] font-mono font-semibold uppercase tracking-wide transition-all"
                style={{
                  background: statusFilter === s ? 'hsl(var(--primary))' : 'transparent',
                  color: statusFilter === s ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                }}
              >{s === 'all' ? 'All Status' : s}</button>
            ))}
          </div>
          <span className="text-[10px] font-mono ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {filtered.length} WO{filtered.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto px-4 py-3">
          {loading && (
            <p className="text-xs font-mono text-center py-8" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
          )}
          {error && (
            <p className="text-xs font-mono text-center py-8" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>
          )}
          {!loading && !error && filtered.length === 0 && (
            <p className="text-xs font-mono text-center py-8" style={{ color: 'hsl(var(--muted-foreground))' }}>No work orders found.</p>
          )}
          {!loading && !error && filtered.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {filtered.map(wo => {
                const isOpen = expanded === wo.id;
                const isMfg = wo.woNumber.toUpperCase().startsWith('MFG-');
                return (
                  <div key={wo.id} className="rounded overflow-hidden" style={{ border: '1px solid hsl(var(--border) / 0.2)', background: 'hsl(var(--card))' }}>
                    {/* Row header — click to expand */}
                    <button
                      type="button"
                      onClick={() => setExpanded(isOpen ? null : wo.id)}
                      className="w-full text-left px-4 py-2.5 flex items-center gap-3 hover:bg-white/5 transition-colors"
                    >
                      {/* WO # + type badge */}
                      <span className="font-mono font-bold text-sm min-w-[90px]" style={{ color: 'hsl(var(--primary))' }}>{wo.woNumber}</span>
                      {wo.source === 'import' ? (
                        <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded uppercase" style={{ background: 'hsl(var(--muted) / 0.4)', color: 'hsl(var(--muted-foreground))' }}>
                          IMPORT
                        </span>
                      ) : (
                        <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded uppercase" style={{ background: isMfg ? 'hsl(var(--secondary) / 0.15)' : 'hsl(var(--accent) / 0.15)', color: isMfg ? 'hsl(var(--secondary))' : 'hsl(var(--accent))' }}>
                          {isMfg ? 'MFG' : 'MRO'}
                        </span>
                      )}
                      {/* Status */}
                      <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded uppercase" style={{ background: `${statusColor(wo.woStatus)}22`, color: statusColor(wo.woStatus), border: `1px solid ${statusColor(wo.woStatus)}44` }}>
                        {statusLabel(wo.woStatus)}
                      </span>
                      {/* Description */}
                      <span className="flex-1 text-xs font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        {wo.woDescription ?? (wo.assemblyNumber ?? wo.aircraftSN ?? '—')}
                      </span>
                      {/* S/N or Assembly */}
                      <span className="text-[10px] font-mono hidden sm:block" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        {isMfg ? (wo.assemblyNumber ?? '—') : (wo.aircraftSN ?? '—')}
                      </span>
                      {/* Date */}
                      <span className="text-[10px] font-mono hidden md:block" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        {fmt(wo.plannedDate ?? wo.createdAt)}
                      </span>
                      {/* Chevron */}
                      <span className="text-[10px] font-mono ml-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        {isOpen ? '▲' : '▼'}
                      </span>
                    </button>

                        {/* Expanded detail */}
                    {isOpen && (
                      <div className="px-4 pb-4 pt-1 border-t" style={{ borderColor: 'hsl(var(--border) / 0.15)' }}>
                        {/* Action buttons */}
                        <div className="flex gap-2 mb-3">
                          {wo.source === 'template' ? (
                            <button
                              type="button"
                              onClick={() => setReadModal({ id: wo.id, woNumber: wo.woNumber })}
                              className="text-xs font-mono font-semibold px-3 py-1.5 rounded"
                              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
                            >
                              📄 Read WO
                            </button>
                          ) : (
                            <span className="text-[10px] font-mono px-3 py-1.5 rounded" style={{ background: 'hsl(var(--muted) / 0.4)', color: 'hsl(var(--muted-foreground))' }}>
                              Bulk-imported WO — no step document on file
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 mb-3">
                          <div>
                            <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>WO Number</p>
                            <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--primary))' }}>{wo.woNumber}</p>
                          </div>
                          <div>
                            <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Type</p>
                            <p className="text-xs font-mono mt-0.5">{wo.source === 'import' ? 'Bulk Import' : isMfg ? 'Manufacturing' : 'MRO'}</p>
                          </div>
                          <div>
                            <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Status</p>
                            <p className="text-xs font-mono mt-0.5" style={{ color: statusColor(wo.woStatus) }}>{statusLabel(wo.woStatus)}</p>
                          </div>
                          <div>
                            <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Initiated By</p>
                            <p className="text-xs font-mono mt-0.5">{wo.initiatedBy}</p>
                          </div>
                          {wo.source === 'import' ? (
                            <>
                              <div>
                                <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Product Line</p>
                                <p className="text-xs font-mono mt-0.5">{wo.productLine ?? '—'}</p>
                              </div>
                              <div>
                                <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Rev Level</p>
                                <p className="text-xs font-mono mt-0.5">{wo.revLevel ?? '—'}</p>
                              </div>
                            </>
                          ) : isMfg ? (
                            <>
                              <div>
                                <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Assembly #</p>
                                <p className="text-xs font-mono mt-0.5">{wo.assemblyNumber ?? '—'}</p>
                              </div>
                              <div>
                                <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Aircraft S/N</p>
                                <p className="text-xs font-mono mt-0.5">{wo.aircraftSN ?? '—'}</p>
                              </div>
                            </>
                          ) : (
                            <div>
                              <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Aircraft S/N</p>
                              <p className="text-xs font-mono mt-0.5">{wo.aircraftSN ?? '—'}</p>
                            </div>
                          )}
                          <div>
                            <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Planned Date</p>
                            <p className="text-xs font-mono mt-0.5">{fmt(wo.plannedDate)}</p>
                          </div>
                          <div>
                            <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Target Completion</p>
                            <p className="text-xs font-mono mt-0.5">{fmt(wo.targetCompletionDate)}</p>
                          </div>
                          <div>
                            <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Est. Hours</p>
                            <p className="text-xs font-mono mt-0.5">{wo.estimatedHours ?? '—'}</p>
                          </div>
                          <div className="col-span-2 sm:col-span-3 md:col-span-4">
                            <p className={labelClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Description</p>
                            <p className="text-xs font-mono mt-0.5 whitespace-pre-wrap">{wo.woDescription ?? '—'}</p>
                          </div>
                        </div>

                        {/* Sign-off summary */}
                        <div className="mt-2 pt-2 border-t" style={{ borderColor: 'hsl(var(--border) / 0.15)' }}>
                          <p className={`${labelClass} mb-1.5`} style={{ color: 'hsl(var(--muted-foreground))' }}>Sign-off Summary</p>
                          <div className="flex flex-wrap gap-2">
                            {[
                              { label: 'Sec 1', val: wo.step1SignedBy },
                              { label: 'Sec 2', val: wo.step2SignedBy },
                              { label: 'Sec 3', val: wo.step3SignedBy },
                              { label: 'Sec 6', val: wo.step6SignedBy },
                              { label: 'Sec 7', val: wo.step7SignedBy },
                            ].map(({ label, val }) => (
                              <div key={label} className="flex items-center gap-1.5 px-2 py-1 rounded text-[10px] font-mono"
                                style={{ background: val ? 'hsl(var(--success) / 0.1)' : 'hsl(var(--muted) / 0.3)', border: `1px solid ${val ? 'hsl(var(--success) / 0.3)' : 'hsl(var(--border) / 0.2)'}` }}>
                                <span style={{ color: val ? 'hsl(var(--success))' : 'hsl(var(--muted-foreground))' }}>{val ? '✓' : '○'}</span>
                                <span style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
                                {val && <span className="font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{val}</span>}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Read Modal */}
        {readModal && (
          <WoLibraryReadModal
            woId={readModal.id}
            woNumber={readModal.woNumber}
            onClose={() => setReadModal(null)}
          />
        )}

        {/* Footer */}
        <div className="px-4 py-2 border-t text-center" style={{ borderColor: 'hsl(var(--border) / 0.15)' }}>
          <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
            <span style={{ color: 'hsl(var(--accent))' }}>360</span>
            {' '}· WO Library · Read Only · v3.4.0
          </span>
        </div>
      </div>
    </>
  );
}
