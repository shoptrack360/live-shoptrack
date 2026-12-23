/**
 * WoRelease — Release tab for a WO.
 * Shows WO summary + planning steps, then lets planners/admins release the WO.
 * On release: sets wo_status = 'RELEASED' and auto-creates a WO_BUYOUT QA task.
 */
import { useState, useEffect, useCallback } from 'react';
import type { WoTemplate, WoSession } from './types';
import { openWoPrintView } from './WoTemplatePrintView';

interface WoStep {
  id: number;
  stepNumber: number;
  title: string;
  status: string;
  estimatedHours: number | null;
  team: string | null;
  assignedTo: string | null;
}

interface Props {
  wo: WoTemplate;
  session: WoSession;
  onReleased: (updated: WoTemplate) => void;
}

const RELEASED_STATUSES = ['RELEASED', 'CLOSED', 'FINAL_APPROVED', 'FINAL_REJECTED'];

export default function WoRelease({ wo, session, onReleased }: Props) {
  const [steps, setSteps] = useState<WoStep[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAlreadyReleased = RELEASED_STATUSES.includes(wo.woStatus ?? '');
  const canRelease = session.role === 'admin' || session.role === 'manufacturing_engineer' || session.role === 'qa';

  const token = (() => {
    try {
      return JSON.parse(sessionStorage.getItem('wo_template_session') ?? '{}').token ?? '';
    } catch { return ''; }
  })();

  const authHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const fetchSteps = useCallback(async () => {
    try {
      const res = await fetch(`/api/wo-template/steps?woId=${wo.id}`, { headers: authHeaders });
      if (!res.ok) return;
      const data = await res.json() as { records: WoStep[] };
      setSteps(data.records ?? []);
    } catch { /* non-fatal */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wo.id]);

  useEffect(() => { void fetchSteps(); }, [fetchSteps]);

  async function handleRelease() {
    setReleasing(true);
    setError(null);
    try {
      const res = await fetch(`/api/wo-template/${wo.id}/release`, {
        method: 'PATCH',
        headers: authHeaders,
      });
      if (!res.ok) {
        const body = await res.json() as { error?: string };
        setError(body.error ?? 'Release failed');
        return;
      }
      const woRes = await fetch(`/api/wo-template?id=${wo.id}`, { headers: authHeaders });
      if (woRes.ok) {
        const updated = await woRes.json() as WoTemplate;
        if (updated && !Array.isArray(updated)) onReleased(updated);
      }
      setConfirming(false);
    } catch (err) {
      setError(String(err));
    } finally {
      setReleasing(false);
    }
  }

  const totalHours = steps.reduce((s, r) => s + (r.estimatedHours ?? 0), 0);

  const fieldRow = (label: string, value: string | null | undefined) => (
    <div key={label} style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
      <span style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))', minWidth: 140, fontFamily: 'monospace' }}>{label}</span>
      <span style={{ fontSize: 11, color: 'hsl(var(--foreground))' }}>{value ?? '—'}</span>
    </div>
  );

  const stepStatusColor = (status: string) => {
    if (status === 'complete') return 'hsl(var(--accent))';
    if (status === 'in-progress') return 'hsl(var(--primary))';
    return 'hsl(var(--muted-foreground))';
  };

  return (
    <div className="p-5 max-w-2xl">
      {/* WO Summary card */}
      <div style={{ border: '1px solid hsl(var(--border))', borderRadius: 8, padding: 16, marginBottom: 20, background: 'hsl(var(--muted) / 0.2)' }}>
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))', fontFamily: 'var(--font-heading)' }}>
            {wo.woNumber}
          </span>
          <span style={{
            fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
            background: isAlreadyReleased ? 'hsl(var(--accent) / 0.15)' : 'hsl(var(--muted) / 0.5)',
            color: isAlreadyReleased ? 'hsl(var(--accent))' : 'hsl(var(--muted-foreground))',
            border: `1px solid ${isAlreadyReleased ? 'hsl(var(--accent) / 0.3)' : 'hsl(var(--border))'}`,
            textTransform: 'uppercase' as const, letterSpacing: '0.08em',
          }}>
            {wo.woStatus ?? 'OPEN'}
          </span>
        </div>
        {fieldRow('WO Type', wo.woType?.toUpperCase())}
        {fieldRow('Aircraft S/N', wo.aircraftSN)}
        {fieldRow('Initiated By', wo.initiatedBy)}
        {wo.woType === 'mfg' && fieldRow('Assembly #', wo.assemblyNumber)}
        {wo.woType === 'mro' && fieldRow('Task #', wo.taskNumber)}
        {fieldRow('Planned Date', wo.plannedDate)}
        {wo.woDescription && fieldRow('Description', wo.woDescription)}
      </div>

      {/* Planning steps list */}
      {steps.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <p className="text-xs font-semibold mb-2" style={{ color: 'hsl(var(--muted-foreground))', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Planning Steps ({steps.length}) — {totalHours}h est.
          </p>
          <div style={{ border: '1px solid hsl(var(--border))', borderRadius: 6, overflow: 'hidden' }}>
            {steps.map((step, idx) => (
              <div key={step.id} style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
                borderBottom: idx < steps.length - 1 ? '1px solid hsl(var(--border) / 0.5)' : 'none',
              }}>
                <span style={{ fontSize: 10, fontFamily: 'monospace', color: 'hsl(var(--muted-foreground))', minWidth: 20 }}>{step.stepNumber}</span>
                <span style={{ fontSize: 12, color: 'hsl(var(--foreground))', flex: 1 }}>{step.title}</span>
                {step.team && <span style={{ fontSize: 10, color: 'hsl(var(--muted-foreground))' }}>{step.team}</span>}
                {step.estimatedHours != null && <span style={{ fontSize: 10, color: 'hsl(var(--muted-foreground))' }}>{step.estimatedHours}h</span>}
                <span style={{ fontSize: 10, color: stepStatusColor(step.status) }}>{step.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Release action */}
      {isAlreadyReleased ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'hsl(var(--accent))' }}>✓ Released</span>
          <button onClick={() => openWoPrintView(wo, 'step3')}
            style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', borderRadius: 4, padding: '5px 14px', fontSize: 11, cursor: 'pointer', color: 'hsl(var(--foreground))' }}>
            🖨 Print Planning Package (Sec 1–3)
          </button>
        </div>
      ) : canRelease ? (
        <>
          {!confirming ? (
            <button onClick={() => setConfirming(true)}
              style={{ background: 'hsl(var(--accent))', color: 'hsl(var(--accent-foreground))', border: 'none', borderRadius: 5, padding: '8px 20px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              Release WO
            </button>
          ) : (
            <div style={{ background: 'hsl(var(--destructive) / 0.07)', border: '1px solid hsl(var(--destructive) / 0.2)', borderRadius: 8, padding: 16 }}>
              <p className="text-sm font-semibold mb-1" style={{ color: 'hsl(var(--destructive))' }}>Confirm Release</p>
              <p className="text-xs mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Releasing <strong>{wo.woNumber}</strong> will set its status to RELEASED and create a QA Buyout task.
                This action cannot be undone.
              </p>
              {error && <p className="text-xs mb-3" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>}
              <div className="flex gap-2">
                <button onClick={() => void handleRelease()} disabled={releasing}
                  style={{ background: 'hsl(var(--accent))', color: 'hsl(var(--accent-foreground))', border: 'none', borderRadius: 4, padding: '6px 18px', fontSize: 12, fontWeight: 600, cursor: 'pointer', opacity: releasing ? 0.7 : 1 }}>
                  {releasing ? 'Releasing…' : 'Confirm Release'}
                </button>
                <button onClick={() => { setConfirming(false); setError(null); }}
                  style={{ background: 'transparent', border: '1px solid hsl(var(--border))', borderRadius: 4, padding: '6px 18px', fontSize: 12, cursor: 'pointer', color: 'hsl(var(--muted-foreground))' }}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Release requires admin, manufacturing_engineer, or qa role.
        </p>
      )}
    </div>
  );
}
