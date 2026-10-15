/**
 * NcrHeader — top bar for the /ncr page.
 * Shows NCR number (if active), logged-in user, role badge, and Lock Session.
 */
import type { NcrSession, NcrType } from './types';

interface Props {
  session: NcrSession;
  activeNcrNumber: string | null;
  ncrType: NcrType;
  onLock: () => void;
  onBack: () => void; // back to log list
}

const ROLE_LABELS: Record<string, string> = {
  inspector: 'Inspector',
  manufacturing_engineer: 'Mfg Engineer',
  mrb_engineer: 'MRB Engineer',
  qa: 'QA',
  admin: 'admin'
};

export default function NcrHeader({ session, activeNcrNumber, ncrType, onLock, onBack }: Props) {
  return (
    <div
      className="w-full flex items-center justify-between px-4 py-2 gap-3 flex-wrap"
      style={{
        background: 'hsl(var(--card))',
        borderBottom: '1px solid hsl(var(--border) / 0.3)',
        minHeight: '48px'
      }}>
      
      {/* Left: logo + module label */}
      <div className="flex items-center gap-3">
        <img
          src="/airo-assets/images/logo/horizontal"
          alt="ShopTrack 360"
          className="h-7 w-auto object-contain" />
        
        <span
          className="text-xs font-semibold tracking-wide hidden sm:block"
          style={{ color: 'hsl(var(--muted-foreground))', fontFamily: 'var(--font-heading)' }}>
          
          NCR Module
        </span>
        {activeNcrNumber &&
        <>
            <span style={{ color: 'hsl(var(--border) / 0.5)' }}>|</span>
            <span
            className="text-sm font-bold"
            style={{
              color: ncrType === 'rec' ? 'hsl(var(--secondary))' : 'hsl(var(--primary))',
              fontFamily: 'var(--font-heading)'
            }}>
            
              {activeNcrNumber}
            </span>
          </>
        }
      </div>

      {/* Right: back + user info + lock */}
      <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2">
        {/* Row 1 (mobile) / inline (desktop): nav buttons */}
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          <button
            onClick={onBack}
            className="text-xs px-2.5 py-1 rounded font-semibold"
            style={{
              color: activeNcrNumber ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
              border: '1px solid hsl(var(--border) / 0.3)',
              background: activeNcrNumber ? 'hsl(var(--primary) / 0.08)' : 'transparent'
            }}>
            ← NCR Log
          </button>
          {activeNcrNumber && (
            <a
              href={`/api/ncr/print?ncrNumber=${encodeURIComponent(activeNcrNumber)}&source=${ncrType}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs px-2.5 py-1 rounded font-semibold"
              style={{
                color: 'hsl(var(--foreground))',
                border: '1px solid hsl(var(--border) / 0.4)',
                background: 'hsl(var(--muted) / 0.5)',
              }}>
              &#128438; Print
            </a>
          )}
          <button
            onClick={onLock}
            className="text-xs px-2.5 py-1 rounded font-semibold"
            style={{
              background: 'hsl(var(--destructive) / 0.15)',
              color: 'hsl(var(--destructive))',
              border: '1px solid hsl(var(--destructive) / 0.3)'
            }}>
            Logout
          </button>
          <a
            href="/"
            className="text-xs px-2.5 py-1 rounded font-semibold"
            style={{
              color: 'hsl(var(--primary))',
              border: '1px solid hsl(var(--primary) / 0.4)',
              background: 'hsl(var(--primary) / 0.07)',
            }}>
            ← Workspace
          </a>
        </div>
        {/* Row 2 (mobile) / inline (desktop): user identity */}
        <div className="flex items-center gap-1.5">
          <span
            className="text-xs px-2 py-0.5 rounded"
            style={{
              background: 'hsl(var(--muted))',
              color: 'hsl(var(--muted-foreground))'
            }}>
            {ROLE_LABELS[session.role] ?? session.role}
          </span>
          <span className="text-xs font-medium" style={{ color: 'hsl(var(--foreground))' }}>
            {session.username}
          </span>
          {session.stampNumber &&
            <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              #{session.stampNumber}
            </span>
          }
        </div>
      </div>
    </div>);

}