/**
 * NcrSupersede — confirmation dialog for superseding an NCR.
 * Fetches the next NCR number, shows what will happen, then calls the API.
 */
import { useState, useEffect } from 'react';
import type { NcrSession, NcrType, AnyNcr } from './types';
import { getNcrNumber } from './types';

interface Props {
  ncr: AnyNcr;
  ncrType: NcrType;
  session: NcrSession;
  onDone: (newId: number) => void;
  onCancel: () => void;
}

export default function NcrSupersede({ ncr, ncrType, session, onDone, onCancel }: Props) {
  const originalNum = getNcrNumber(ncr);
  const [nextNum, setNextNum] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/ncr/next-number?type=${ncrType}`)
      .then(r => r.json() as Promise<{ number: string }>)
      .then(d => { setNextNum(d.number); setLoading(false); })
      .catch(() => { setError('Failed to get next NCR number'); setLoading(false); });
  }, [ncrType]);

  async function handleConfirm() {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/ncr/workflow/${ncr.id}/supersede`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: ncrType,
          newNumber: nextNum,
          initiatedBy: session.username,
        }),
      });
      const data = await res.json() as { ok?: boolean; id?: number; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Supersession failed');
        return;
      }
      onDone(data.id!);
    } catch {
      setError('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="p-4 max-w-lg mx-auto">
      <div
        className="rounded-xl p-6 flex flex-col gap-4"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.3)' }}
      >
        <h2
          className="text-base font-bold"
          style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
        >
          Supersede NCR
        </h2>

        {loading ? (
          <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>Assigning new NCR number…</p>
        ) : (
          <>
            <div
              className="rounded-lg p-4 text-sm flex flex-col gap-2"
              style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--portal-status-amber) / 0.4)' }}
            >
              <p style={{ color: 'hsl(var(--foreground))' }}>
                <span className="font-semibold" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                  {originalNum}
                </span>{' '}
                will be marked <strong>Superseded</strong> and become read-only.
              </p>
              <p style={{ color: 'hsl(var(--foreground))' }}>
                A new NCR{' '}
                <span className="font-semibold font-mono" style={{ color: 'hsl(var(--primary))' }}>
                  {nextNum}
                </span>{' '}
                will be created with the same header fields, locked with{' '}
                <em>Supersedes: {originalNum}</em>.
              </p>
              <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                This action cannot be undone.
              </p>
            </div>

            {error && (
              <p className="text-sm" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>
            )}

            <div className="flex gap-2">
              <button
                onClick={() => void handleConfirm()}
                disabled={submitting}
                className="px-5 py-2 rounded text-sm font-semibold"
                style={{
                  background: 'hsl(var(--portal-status-amber))',
                  color: 'hsl(var(--warning-foreground))',
                  opacity: submitting ? 0.6 : 1,
                }}
              >
                {submitting ? 'Processing…' : `Confirm — Create ${nextNum}`}
              </button>
              <button
                onClick={onCancel}
                className="px-4 py-2 rounded text-sm"
                style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
              >
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
