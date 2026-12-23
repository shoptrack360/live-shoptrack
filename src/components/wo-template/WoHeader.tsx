/**
 * WoHeader — top bar for the /wo-template page.
 * Standard header: two-color eyebrow, H1, username below, ← Workspace top-right.
 * No logo image, no sticky bar.
 */
import { useNavigate } from 'react-router';
import type { WoSession } from './types';

interface Props {
  session: WoSession;
  activeWoNumber: string | null;
  onLock: () => void;
  onBack: () => void;
  onPrint?: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  inspector: 'Inspector',
  manufacturing_engineer: 'Mfg Engineer',
  tech: 'Technician',
  qa: 'QA',
  admin: 'admin',
};

export default function WoHeader({ session, activeWoNumber, onLock, onBack, onPrint }: Props) {
  const navigate = useNavigate();

  return (
    <div className="relative z-10 flex items-center justify-between px-4 sm:px-6 pt-8 pb-4">
      {/* Left: eyebrow + H1 + username */}
      <div>
        <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1">
          <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
          <span style={{ color: 'hsl(var(--accent))' }}>360</span>
        </p>
        <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>
          WO Planning
          {activeWoNumber && (
            <span className="ml-3 text-lg font-semibold" style={{ color: 'hsl(var(--primary))' }}>
              — {activeWoNumber}
            </span>
          )}
        </h1>
        <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--primary))' }}>
          {session.username.toLowerCase()}
          {session.stampNumber && (
            <span style={{ color: 'hsl(var(--muted-foreground))' }}> #{session.stampNumber}</span>
          )}
          <span
            className="ml-2 px-1.5 py-0.5 rounded text-[10px]"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
          >
            {ROLE_LABELS[session.role] ?? session.role}
          </span>
        </p>
      </div>

      {/* Right: WO Log + Print + Lock + Workspace */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); onBack(); }}
          className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
          style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)', background: 'transparent' }}
          onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)'; }}
          onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)'; }}
        >
          ← WO Log
        </button>
        {activeWoNumber && onPrint && (
          <button
            type="button"
            onClick={onPrint}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border) / 0.4)', background: 'hsl(var(--muted) / 0.5)' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--muted))'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'hsl(var(--muted) / 0.5)'; }}
          >
            &#128438; Print
          </button>
        )}
        <button
          type="button"
          onClick={onLock}
          className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
          style={{ color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.3)', background: 'hsl(var(--destructive) / 0.08)' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.15)'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.08)'; }}
        >
          Logout
        </button>
        <button
          type="button"
          onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
          className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
          style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)', background: 'transparent' }}
          onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)'; }}
          onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)'; }}
        >
          ← Workspace
        </button>
      </div>
    </div>
  );
}
