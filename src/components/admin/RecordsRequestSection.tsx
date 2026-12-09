/**
 * RecordsRequestSection — Owner-only panel in the Developer tab.
 * Generates a per-S/N build records .xlsx export for delivered aircraft.
 */
import { useState, useRef } from 'react';

const SHEET_INFO = [
  { sheet: 'Task Timesheets',   filter: 'aircraft_number = "S/N {sn}"', date: 'date_time_in' },
  { sheet: 'WO Tracker',        filter: 'aircraft_sn = "{sn}"',          date: 'date_time_in' },
  { sheet: 'QA Task Approvals', filter: 'aircraft_number = "S/N {sn}"', date: 'date_time' },
  { sheet: 'NCR Workflow',      filter: 'aircraft_sn = "{sn}" (closed)', date: 'step6_signed_at' },
];

export default function RecordsRequestSection() {
  const [sn, setSn] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const portalToken = useRef<string | null>(
    typeof window !== 'undefined' ? sessionStorage.getItem('portal_token') : null,
  );

  async function handleGenerate() {
    const trimmed = sn.trim();
    if (!trimmed) { setError('Enter a serial number.'); return; }
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/records-request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(portalToken.current ? { 'x-portal-token': portalToken.current } : {}),
        },
        body: JSON.stringify({ serialNumber: trimmed }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        setError(body.error ?? `Server error ${res.status}`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Records-Request-${trimmed}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setSuccess(`Downloaded Records-Request-${trimmed}.xlsx`);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  const fieldClass = [
    'w-full rounded px-3 py-2 text-[12px] font-mono outline-none transition-colors',
    'bg-[hsl(var(--muted)/0.3)] border border-[hsl(var(--border)/0.3)]',
    'text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground)/0.5)]',
    'focus:border-[hsl(var(--primary)/0.6)] focus:bg-[hsl(var(--muted)/0.5)]',
  ].join(' ');

  return (
    <div className="flex flex-col gap-4 max-w-md">
      {/* Input panel */}
      <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <div className="px-4 py-2.5" style={{ background: 'hsl(var(--primary) / 0.08)' }}>
          <span className="text-[10px] font-bold tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            Per-S/N Build Records Export
          </span>
        </div>
        <div className="px-4 py-4 flex flex-col gap-3">
          <p className="text-[11px] font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Generates a <strong style={{ color: 'hsl(var(--foreground))' }}>.xlsx workbook</strong> for a delivered
            aircraft containing all 4 stamp-bearing tables: Task Timesheets, WO Tracker, QA Task Approvals,
            and NCR Workflow (closed NCRs only).
          </p>
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-mono font-semibold uppercase tracking-widest" style={{ color: 'hsl(var(--primary))' }}>
              Aircraft Serial Number
            </label>
            <input
              type="text"
              value={sn}
              onChange={e => { setSn(e.target.value); setError(''); setSuccess(''); }}
              placeholder="e.g. QF-2001"
              className={fieldClass}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              onKeyDown={e => { if (e.key === 'Enter') handleGenerate(); }}
            />
            <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
              Enter without "S/N " prefix — the system adds it where needed.
            </p>
          </div>
          <button
            onClick={handleGenerate}
            disabled={loading || !sn.trim()}
            className="px-4 py-2 rounded text-[12px] font-mono font-semibold transition-all disabled:opacity-40"
            style={{
              background: 'hsl(var(--primary) / 0.15)',
              color: 'hsl(var(--primary))',
              border: '1px solid hsl(var(--primary) / 0.4)',
            }}
          >
            {loading ? 'Generating…' : '⬇ Generate & Download'}
          </button>
          {error && (
            <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>
          )}
          {success && (
            <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--success))' }}>{success}</p>
          )}
        </div>
      </div>

      {/* Sheet reference */}
      <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--border) / 0.15)' }}>
        <div className="px-4 py-2.5" style={{ background: 'hsl(var(--muted) / 0.2)' }}>
          <span className="text-[10px] font-bold tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Sheet Contents
          </span>
        </div>
        <div className="divide-y" style={{ borderColor: 'hsl(var(--border) / 0.1)' }}>
          {SHEET_INFO.map(row => (
            <div key={row.sheet} className="flex items-start gap-3 px-4 py-2.5">
              <span className="text-[11px] font-mono font-semibold w-36 flex-shrink-0" style={{ color: 'hsl(var(--foreground))' }}>
                {row.sheet}
              </span>
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.filter}</span>
                <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>sorted by {row.date}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
