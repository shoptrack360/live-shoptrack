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
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { WoTemplate, WoSession } from './types';
import { woStatusLabel, woStatusColor, formatDT } from './types';

interface Props {
  session: WoSession;
  onOpen: (wo: WoTemplate) => void;
  onNew: () => void;
}

const STATUS_CHIPS = [
  { key: 'ALL',            label: 'All' },
  { key: 'OPEN',           label: 'Open' },
  { key: 'STEP4_SIGNED',   label: 'Tech Signed' },
  { key: 'QA1_PASSED',     label: 'QA1 Approved' },
  { key: 'QA1_FAILED',     label: 'QA1 Failed' },
  { key: 'FINAL_APPROVED', label: 'Final Approved' },
  { key: 'FINAL_REJECTED', label: 'Final Rejected' },
  { key: 'CLOSED',         label: 'Closed' },
];

export default function WoLog({ session, onOpen, onNew }: Props) {
  const [rows, setRows]               = useState<WoTemplate[]>([]);
  const [loading, setLoading]         = useState(true);
  const [error, setError]             = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch]           = useState('');

  // ── Add-to-Trackers modal ──────────────────────────────────────────────────
  const [showAddModal, setShowAddModal]   = useState(false);
  const [addWoNumber, setAddWoNumber]     = useState('');
  const [addDescription, setAddDescription] = useState('');
  const [addSubmitting, setAddSubmitting] = useState(false);
  const [addError, setAddError]           = useState('');
  // Increments on each successful add — drives the dimmed "✓ Added" state
  const [addedCount, setAddedCount]       = useState(0);
  const addInputRef = useRef<HTMLInputElement>(null);

  // ── Load WO Planner log ────────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res  = await fetch('/api/wo-template');
      const data = (await res.json()) as WoTemplate[];
      setRows(Array.isArray(data) ? data : []);
    } catch {
      setError('Failed to load WO Planner log');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const canCreate = session.role === 'admin';

  // Auto-focus WO number input when modal opens
  useEffect(() => {
    if (showAddModal) {
      setTimeout(() => addInputRef.current?.focus(), 50);
    }
  }, [showAddModal]);

  // ── Add-to-Trackers submit ─────────────────────────────────────────────────
  async function handleAddToTrackers(e: React.FormEvent) {
    e.preventDefault();
    if (!addWoNumber.trim()) { setAddError('WO number is required.'); return; }
    setAddError('');
    setAddSubmitting(true);
    try {
      const res  = await fetch('/api/admin/work-orders', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          orderNumber: addWoNumber.trim(),
          description: addDescription.trim() || null,
          changedBy:   session.username,
        }),
      });
      const data = await res.json() as { error?: string };
      if (!res.ok) {
        // 409 / duplicate key = already in trackers — treat as success
        if (res.status === 409 || (data.error ?? '').toLowerCase().includes('duplicate')) {
          setAddedCount(c => c + 1);
          setShowAddModal(false);
          setAddWoNumber('');
          setAddDescription('');
          return;
        }
        setAddError(data.error ?? 'Failed to add WO');
        return;
      }
      setAddedCount(c => c + 1);
      setShowAddModal(false);
      setAddWoNumber('');
      setAddDescription('');
    } catch {
      setAddError('Network error');
    } finally {
      setAddSubmitting(false);
    }
  }

  // ── Filtered list ──────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return rows.filter((r) => {
      const matchStatus = statusFilter === 'ALL' || r.woStatus === statusFilter;
      const q           = search.toLowerCase();
      const matchSearch = !q ||
        (r.woNumber ?? '').toLowerCase().includes(q) ||
        (r.workOrderNumber ?? '').toLowerCase().includes(q) ||
        (r.aircraftSN ?? '').toLowerCase().includes(q) ||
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
        <h2
          className="text-base font-bold"
          style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
        >
          WO Planning Log
        </h2>

        <div className="flex items-center gap-2">
          {/* Refresh */}
          <button
            onClick={() => void load()}
            className="text-xs px-3 py-1 rounded"
            style={{
              background: 'hsl(var(--muted))',
              color:      'hsl(var(--muted-foreground))',
              border:     '1px solid hsl(var(--border) / 0.3)',
            }}
          >
            Refresh
          </button>

          {/* + Add to Trackers (admin only) */}
          {canCreate && (
            <button
              onClick={() => { setShowAddModal(true); setAddError(''); }}
              className="text-xs px-3 py-1.5 rounded font-semibold flex items-center gap-1.5 transition-all"
              title="Add a WO number directly to work_orders so it appears in all tracker dropdowns"
              style={{
                background: addedCount > 0 ? 'hsl(var(--muted))' : 'hsl(var(--primary) / 0.12)',
                color:      addedCount > 0 ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary))',
                border:     `1px solid ${addedCount > 0 ? 'hsl(var(--border) / 0.3)' : 'hsl(var(--primary) / 0.35)'}`,
                opacity:    addedCount > 0 ? 0.6 : 1,
              }}
            >
              {addedCount > 0 ? (
                <><span style={{ fontSize: '11px' }}>✓</span> Added to Trackers</>
              ) : (
                '+ Add to Trackers'
              )}
            </button>
          )}

          {/* + Work Order (7-step planner, admin only) */}
          {canCreate && (
            <button
              onClick={onNew}
              className="text-xs px-4 py-1.5 rounded font-semibold"
              style={{
                background: 'hsl(var(--primary))',
                color:      'hsl(var(--primary-foreground))',
              }}
            >
              + Work Order
            </button>
          )}
        </div>
      </div>

      {/* ── Add-to-Trackers modal ── */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: 'hsl(var(--modal-backdrop) / 0.55)' }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowAddModal(false); }}
        >
          <div
            className="rounded-xl p-5 w-full max-w-sm mx-4 flex flex-col gap-4"
            style={{
              background:  'hsl(var(--card))',
              border:      '1px solid hsl(var(--border) / 0.3)',
              boxShadow:   '0 8px 32px hsl(var(--modal-shadow) / 0.35)',
            }}
          >
            <div>
              <h3
                className="text-sm font-bold mb-1"
                style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
              >
                Add WO to Trackers
              </h3>
              <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Inserts this WO number into <strong>work_orders</strong> so it appears in all
                tracker dropdowns immediately. Safe to run even if the WO already exists —
                duplicates are silently ignored.
              </p>
            </div>

            <form onSubmit={(e) => void handleAddToTrackers(e)} className="flex flex-col gap-3">
              {/* WO Number */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  WO Number <span style={{ color: 'hsl(var(--destructive))' }}>*</span>
                </label>
                <input
                  ref={addInputRef}
                  required
                  value={addWoNumber}
                  onChange={e => setAddWoNumber(e.target.value)}
                  placeholder="e.g. MRO-0010"
                  className="rounded px-3 py-2 text-sm outline-none"
                  style={{
                    background: 'hsl(var(--background))',
                    border:     '1px solid hsl(var(--border) / 0.4)',
                    color:      'hsl(var(--foreground))',
                  }}
                />
              </div>

              {/* Description (optional) */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Description <span style={{ color: 'hsl(var(--muted-foreground))' }}>(optional)</span>
                </label>
                <input
                  value={addDescription}
                  onChange={e => setAddDescription(e.target.value)}
                  placeholder="e.g. Landing gear overhaul"
                  className="rounded px-3 py-2 text-sm outline-none"
                  style={{
                    background: 'hsl(var(--background))',
                    border:     '1px solid hsl(var(--border) / 0.4)',
                    color:      'hsl(var(--foreground))',
                  }}
                />
              </div>

              {addError && (
                <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>{addError}</p>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={addSubmitting}
                  className="flex-1 py-2 rounded text-sm font-semibold"
                  style={{
                    background: 'hsl(var(--primary))',
                    color:      'hsl(var(--primary-foreground))',
                    opacity:    addSubmitting ? 0.6 : 1,
                  }}
                >
                  {addSubmitting ? 'Adding…' : 'Add to Trackers'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded text-sm"
                  style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Status filter chips ── */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_CHIPS.map((chip) => (
          <button
            key={chip.key}
            onClick={() => setStatusFilter(chip.key)}
            className="px-3 py-1 rounded-full text-xs font-semibold transition-all"
            style={{
              background: statusFilter === chip.key ? 'hsl(var(--primary))' : 'hsl(var(--muted) / 0.5)',
              color:      statusFilter === chip.key ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
              border:     statusFilter === chip.key ? 'none' : '1px solid hsl(var(--border) / 0.3)',
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* ── Search ── */}
      <input
        type="text"
        placeholder="Search WO #, Aircraft S/N, Task #, initiated by…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="rounded px-3 py-2 text-sm outline-none w-full max-w-md"
        style={{
          background: 'hsl(var(--background))',
          border:     '1px solid hsl(var(--border) / 0.4)',
          color:      'hsl(var(--foreground))',
        }}
      />

      {/* ── Load error ── */}
      {error && (
        <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>
      )}

      {/* ── List ── */}
      {loading ? (
        <div className="flex flex-col gap-2 mt-2">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-16 rounded-lg animate-pulse"
              style={{ background: 'hsl(var(--muted) / 0.4)' }}
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="rounded-lg p-10 text-center mt-2"
          style={{ border: '1px dashed hsl(var(--border) / 0.4)' }}
        >
          <p className="text-sm mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {rows.length === 0 ? 'No WO Planning records yet.' : 'No results match your filters.'}
          </p>
          {canCreate && rows.length === 0 && (
            <button
              onClick={onNew}
              className="text-xs px-4 py-2 rounded font-semibold"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
            >
              + Create First WO Plan
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2 mt-1">
          {filtered.map((wo) => (
            <button
              key={wo.id}
              onClick={() => onOpen(wo)}
              className="w-full text-left rounded-lg px-4 py-3 transition-all"
              style={{
                background: 'hsl(var(--card))',
                border:     '1px solid hsl(var(--border) / 0.25)',
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.borderColor = 'hsl(var(--primary) / 0.4)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.borderColor = 'hsl(var(--border) / 0.25)';
              }}
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                {/* Left: WO number + meta */}
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold font-mono text-sm" style={{ color: 'hsl(var(--primary))' }}>
                      {wo.woNumber}
                    </span>
                    <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      WO #{wo.workOrderNumber}
                    </span>
                    <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      · {wo.aircraftSN}
                    </span>
                    <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      · Task {wo.taskNumber}
                    </span>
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

                {/* Right: status + step */}
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span
                    className="px-2 py-0.5 rounded-full text-xs font-semibold"
                    style={{
                      background: `${woStatusColor(wo.woStatus)}22`,
                      color:       woStatusColor(wo.woStatus),
                      border:     `1px solid ${woStatusColor(wo.woStatus)}44`,
                    }}
                  >
                    {woStatusLabel(wo.woStatus)}
                  </span>
                  <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    Step {Math.min(wo.currentStep, 7)}/7
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
