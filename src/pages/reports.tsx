
import { useNavigate, useSearchParams } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { ClipboardList, Warehouse, FileWarning, Package } from 'lucide-react';
import ReportsPanelContent from '@/components/ReportsPanelContent';

export default function ReportsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialReport = searchParams.get('report') ?? undefined;

  return (
    <>
      <Helmet>
        <title>Reports — ShopTrack 360</title>
        <meta name="description" content="ShopTrack 360 operational reports: timesheets, QA, NCR, receiving, compliance, and forms — filterable by S/N, task, WO, and date." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      {/* Visually hidden h1 for SEO/accessibility — the page header renders its own label */}
      <h1 className="sr-only">Reports — ShopTrack 360</h1>

      {/* ── Standalone report links — only shown when no specific report is active ── */}
      {!initialReport && (
        <div className="px-4 pt-4 pb-0 flex gap-2 flex-wrap">
          {([
            { Icon: ClipboardList, label: 'Receiving Inspection Report', path: '/reports/rec-inspection',     desc: 'All-time receiving inspection log'              },
            { Icon: FileWarning,   label: 'Rec NCR Log',                 path: '/reports/rec-ncr',            desc: 'Receiving non-conformance records'              },
            { Icon: Warehouse,     label: 'Stockroom Movement Report',   path: '/reports/stockroom-movement', desc: 'All stockroom transactions — RECEIVE/ISSUE/etc' },
            { Icon: Package,       label: 'Inventory Report',            path: '/reports/inventory',          desc: 'Current inventory snapshot'                    },
          ] as { Icon: React.ElementType; label: string; path: string; desc: string }[]).map(({ Icon, label, path, desc }) => (
            <button
              key={path}
              type="button"
              onClick={() => navigate(path)}
              className="flex items-center gap-2.5 px-3 py-2 rounded-sm text-left transition-all duration-150"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--primary))' }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--primary) / 0.08)'; (e.currentTarget as HTMLButtonElement).style.borderColor = 'hsl(var(--primary))'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--card))'; (e.currentTarget as HTMLButtonElement).style.borderColor = 'hsl(var(--primary) / 0.25)'; }}
            >
              <Icon size={14} strokeWidth={1.8} className="shrink-0" />
              <div>
                <p className="text-[10px] font-semibold tracking-wide" style={{ color: 'hsl(var(--foreground))' }}>{label}</p>
                <p className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{desc}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      <ReportsPanelContent
        initialReport={initialReport}
        onClose={() => navigate('/')}
      />
    </>
  );
}
