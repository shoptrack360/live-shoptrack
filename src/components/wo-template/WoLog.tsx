/**
 * WoLog — list of all WO Planners with status filter chips and search.
 * Admin can create new; all allowed roles can open existing.
 *
 * Toolbar (admin only):
 *   Refresh | + Add to Trackers | + Work Order
 *
 * "+ Add to Trackers" — lightweight modal that inserts a WO number directly
 * into work_orders so it appears in all tracker dropdowns immediately.
 * Redundant with the WO Planner's atomic INSERT IGNORE, but intentional for
 * accuracy — duplicate entries are safely ignored by the backend.
 * Button dims to gray with a ✓ after each successful add.
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import type { WoTemplate, WoSession } from './types';
import { woStatusLabel, woStatusColor, formatDT } from './types';

interface Props {
  session: WoSession;
  onOpen: (wo: WoTemplate) => void;
  onNew: () => void;
}

const STATUS_CHIPS = [
{ key: 'ALL', label: 'All' },
{ key: 'OPEN', label: 'Open' },
{ key: 'STEP4_SIGNED', label: 'Tech Signed' },
{ key: 'QA1_PASSED', label: 'QA1 Approved' },
{ key: 'QA1_FAILED', label: 'QA1 Failed' },
{ key: 'FINAL_APPROVED', label: 'Final Approved' },
{ key: 'FINAL_REJECTED', label: 'Final Rejected' },
{ key: 'CLOSED', label: 'Closed' }];


export default function WoLog({ session, onOpen, onNew }: Props) {
  const [rows, setRows] = useState<WoTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // ── Add-to-Trackers (per-row) ──────────────────────────────────────────────
  // Maps wo.id → 'idle' | 'loading' | 'done' | 'error'
  const [addState, setAddState] = useState<Record<number, 'idle' | 'loading' | 'done' | 'error'>>({});

  // ── Load WO Planner log ────────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/wo-template');
      const data = (await res.json()) as WoTemplate[];
      setRows(Array.isArray(data) ? data : []);
    } catch {
      setError('Failed to load WO Planner log');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {void load();}, [load]);

  const canCreate = session.role === 'admin';

  // ── Add-to-Trackers (per-row) ──────────────────────────────────────────────
  async function handleAddToTrackers(wo: WoTemplate) {
    setAddState((s) => ({ ...s, [wo.id]: 'loading' }));
    try {
      const res = await fetch('/api/admin/work-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: wo.woNumber,
          description: wo.woDescription ?? null,
          changedBy: session.username
        })
      });
      const data = (await res.json()) as {error?: string;};
      if (!res.ok && res.status !== 409 && !(data.error ?? '').toLowerCase().includes('duplicate')) {
        setAddState((s) => ({ ...s, [wo.id]: 'error' }));
        return;
      }
      setAddState((s) => ({ ...s, [wo.id]: 'done' }));
    } catch {
      setAddState((s) => ({ ...s, [wo.id]: 'error' }));
    }
  }

  // ── Filtered list ──────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return rows.filter((r) => {
      const matchStatus = statusFilter === 'ALL' || r.woStatus === statusFilter;
      const q = search.toLowerCase();
      const matchSearch = !q ||
      (r.woNumber ?? '').toLowerCase().includes(q) ||
      (r.workOrderNumber ?? '').toLowerCase().includes(q) ||
      (r.aircraftSN ?? '').toLowerCase().includes(q) ||
      (r.assemblyNumber ?? '').toLowerCase().includes(q) ||
      (r.taskNumber ?? '').toLowerCase().includes(q) ||
      (r.initiatedBy ?? '').toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [rows, statusFilter, search]);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-3 p-4">

      {/* ── Toolbar ── */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 ml-auto">
          {/* Refresh */}
          <button
            onClick={() => void load()}
            className="text-xs px-3 py-1 rounded"
            style={{
              background: 'hsl(var(--muted))',
              color: 'hsl(var(--muted-foreground))',
              border: '1px solid hsl(var(--border) / 0.3)'
            }}>
            
            Refresh
          </button>

          {/* + Open New WO (admin only) */}
          {canCreate &&
          <button
            onClick={onNew}
            className="text-xs px-4 py-1.5 rounded font-semibold"
            style={{
              background: 'hsl(var(--primary))',
              color: 'hsl(var(--primary-foreground))'
            }}>
            
              + Open New WO
            </button>
          }
        </div>
      </div>

      {/* ── Status filter chips ── */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_CHIPS.map((chip) =>
        <button
          key={chip.key}
          onClick={() => setStatusFilter(chip.key)}
          className="px-3 py-1 rounded-full text-xs font-semibold transition-all"
          style={{
            background: statusFilter === chip.key ? 'hsl(var(--primary))' : 'hsl(var(--muted) / 0.5)',
            color: statusFilter === chip.key ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
            border: statusFilter === chip.key ? 'none' : '1px solid hsl(var(--border) / 0.3)'
          }}>
          
            {chip.label}
          </button>
        )}
      </div>

      {/* ── Search ── */}
      <input
        type="text"
        placeholder="Search WO #, Aircraft S/N, Assembly #, Task #, initiated by…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="rounded px-3 py-2 text-sm outline-none w-full max-w-md"
        style={{
          background: 'hsl(var(--background))',
          border: '1px solid hsl(var(--border) / 0.4)',
          color: 'hsl(var(--foreground))'
        }} />
      

      {/* ── Load error ── */}
      {error &&
      <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>
      }

      {/* ── List ── */}
      {loading ?
      <div className="flex flex-col gap-2 mt-2">
          {[1, 2, 3].map((i) =>
        <div
          key={i}
          className="h-16 rounded-lg animate-pulse"
          style={{ background: 'hsl(var(--muted) / 0.4)' }} />

        )}
        </div> :
      filtered.length === 0 ?
      <div
        className="rounded-lg p-10 text-center mt-2"
        style={{ border: '1px dashed hsl(var(--border) / 0.4)' }}>
        
          <p className="text-sm mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {rows.length === 0 ? 'No WO Planning records yet.' : 'No results match your filters.'}
          </p>
          {canCreate && rows.length === 0 &&
        <button
          onClick={onNew}
          className="text-xs px-4 py-2 rounded font-semibold"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          
              + Open New WO
            </button>
        }
        </div> :

      <div className="flex flex-col gap-2 mt-1">
          {filtered.map((wo) =>
        <button
          key={wo.id}
          onClick={() => onOpen(wo)}
          className="w-full text-left rounded-lg px-4 py-3 transition-all"
          style={{
            background: 'hsl(var(--card))',
            border: '1px solid hsl(var(--border) / 0.25)'
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLButtonElement).style.borderColor = 'hsl(var(--primary) / 0.4)';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.borderColor = 'hsl(var(--border) / 0.25)';
          }}>
          
              <div className="flex items-start justify-between gap-3 flex-wrap">
                {/* Left: WO number + meta */}
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="font-bold font-mono text-sm"
                      style={{ color: wo.woType === 'mfg' ? 'hsl(var(--secondary))' : 'hsl(var(--primary))' }}
                    >
                      {wo.woNumber}
                    </span>
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                      style={{
                        background: wo.woType === 'mfg' ? 'hsl(var(--secondary) / 0.15)' : 'hsl(var(--primary) / 0.15)',
                        color: wo.woType === 'mfg' ? 'hsl(var(--secondary))' : 'hsl(var(--primary))',
                      }}
                    >
                      {wo.woType === 'mfg' ? 'MFG' : 'MRO'}
                    </span>
                    {wo.woType === 'mfg' ? (
                      <>
                        {wo.aircraftSN && (
                          <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                            S/N {wo.aircraftSN}
                          </span>
                        )}
                        {wo.assemblyNumber && (
                          <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                            · Asm {wo.assemblyNumber}
                          </span>
                        )}
                        {wo.assemblyRevLevel && (
                          <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                            · Rev {wo.assemblyRevLevel}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          · {wo.aircraftSN}
                        </span>
                        <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          · Task {wo.taskNumber}
                        </span>
                        {wo.revLevel && (
                          <span className="text-xs font-mono px-1.5 py-0.5 rounded-sm" style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                            {wo.revLevel}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  {wo.woDescription && (
                    <p className="text-xs truncate max-w-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      {wo.woDescription}
                    </p>
                  )}
                  <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    Initiated by {wo.initiatedBy} · {formatDT(wo.createdAt)}
                  </p>
                </div>

                {/* Right: status + step + add-to-trackers */}
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span
                className="px-2 py-0.5 rounded-full text-xs font-semibold"
                style={{
                  background: `${woStatusColor(wo.woStatus)}22`,
                  color: woStatusColor(wo.woStatus),
                  border: `1px solid ${woStatusColor(wo.woStatus)}44`
                }}>
                
                    {woStatusLabel(wo.woStatus)}
                  </span>
                  <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {(() => {
                  const total = wo.woType === 'mfg' ? 6 : 7;
                  return `Step ${Math.min(wo.currentStep, total)}/${total}`;
                })()}
                  </span>
                  {canCreate &&
              <button
                onClick={(e) => {e.stopPropagation();void handleAddToTrackers(wo);}}
                disabled={addState[wo.id] === 'loading' || addState[wo.id] === 'done'}
                className="text-xs px-2 py-0.5 rounded transition-all"
                title="Manually sync this WO number into the work_orders tracker table"
                style={{
                  background: addState[wo.id] === 'done' ?
                  'hsl(var(--muted) / 0.5)' :
                  addState[wo.id] === 'error' ?
                  'hsl(var(--destructive) / 0.12)' :
                  'hsl(var(--primary) / 0.1)',
                  color: addState[wo.id] === 'done' ?
                  'hsl(var(--muted-foreground))' :
                  addState[wo.id] === 'error' ?
                  'hsl(var(--destructive))' :
                  'hsl(var(--primary))',
                  border: `1px solid ${
                  addState[wo.id] === 'done' ?
                  'hsl(var(--border) / 0.3)' :
                  addState[wo.id] === 'error' ?
                  'hsl(var(--destructive) / 0.4)' :
                  'hsl(var(--primary) / 0.3)'}`,

                  opacity: addState[wo.id] === 'loading' ? 0.6 : 1
                }}>
                
                      {addState[wo.id] === 'done' ?
                '✓ In Trackers' :
                addState[wo.id] === 'loading' ?
                'Adding…' :
                addState[wo.id] === 'error' ?
                '✕ Failed' :
                '+ Trackers'}
                    </button>
              }
                </div>
              </div>
            </button>
        )}
        </div>
      }
    </div>);

}