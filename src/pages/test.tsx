/**
 * /test — Developer Sandbox
 * Three panels: UI Sandbox | MRO Dashboard Preview | Live DB Probe
 * NOT linked from the main hub. Safe to experiment here without affecting production.
 */
import { useState, useEffect, useCallback } from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';

// ─── Types ───────────────────────────────────────────────────────────────────

type Tab = 'sandbox' | 'mro' | 'db';

interface DbTable {
  count: number;
  sample: Record<string, unknown>[];
}

interface DbProbeResult {
  ok: boolean;
  tables: Record<string, DbTable>;
  probed_at: string;
  error?: string;
}

// ─── MRO KPI Card ────────────────────────────────────────────────────────────

function MroKpiCard({
  label,
  value,
  sub,
  color,
}: {
  label: string;
  value: string;
  sub: string;
  color: string;
}) {
  return (
    <div
      className="rounded-xl p-5 flex flex-col gap-2"
      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}
    >
      <span className="text-xs font-medium" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {label}
      </span>
      <span className="text-3xl font-bold" style={{ color }}>
        {value}
      </span>
      <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {sub}
      </span>
    </div>
  );
}

// ─── DB Probe Panel ──────────────────────────────────────────────────────────

function DbProbePanel() {
  const [data, setData] = useState<DbProbeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const runProbe = useCallback(async () => {
    setLoading(true);
    setData(null);
    try {
      const token =
        sessionStorage.getItem('lst_portal_token') ||
        localStorage.getItem('lst_portal_token') ||
        '';
      const res = await fetch('/api/test/db-probe', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      setData(json);
    } catch (err) {
      setData({ ok: false, tables: {}, probed_at: '', error: String(err) });
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
            Live DB Probe
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Queries row counts + 3-row sample from each core table. Read-only.
          </p>
        </div>
        <button
          onClick={runProbe}
          disabled={loading}
          className="px-4 py-2 rounded-lg text-sm font-medium transition-opacity disabled:opacity-50"
          style={{
            background: 'hsl(var(--primary))',
            color: 'hsl(var(--primary-foreground))',
          }}
        >
          {loading ? 'Probing…' : 'Run Probe'}
        </button>
      </div>

      {data && !data.ok && (
        <div
          className="rounded-lg p-4 text-sm"
          style={{ background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))' }}
        >
          Error: {data.error}
        </div>
      )}

      {data?.ok && (
        <div className="space-y-2">
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Probed at {new Date(data.probed_at).toLocaleTimeString()}
          </p>
          {Object.entries(data.tables).map(([table, info]) => (
            <div
              key={table}
              className="rounded-lg overflow-hidden"
              style={{ border: '1px solid hsl(var(--border))' }}
            >
              <button
                className="w-full flex items-center justify-between px-4 py-3 text-left transition-colors hover:opacity-80"
                style={{ background: 'hsl(var(--card))' }}
                onClick={() => setExpanded(expanded === table ? null : table)}
              >
                <span className="font-mono text-sm" style={{ color: 'hsl(var(--foreground))' }}>
                  {table}
                </span>
                <div className="flex items-center gap-3">
                  <span
                    className="text-sm font-semibold"
                    style={{
                      color:
                        info.count === -1
                          ? 'hsl(var(--destructive))'
                          : info.count === 0
                          ? 'hsl(var(--muted-foreground))'
                          : 'hsl(var(--primary))',
                    }}
                  >
                    {info.count === -1 ? 'ERROR' : `${info.count.toLocaleString()} rows`}
                  </span>
                  <span style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {expanded === table ? '▲' : '▼'}
                  </span>
                </div>
              </button>

              {expanded === table && info.sample.length > 0 && (
                <div
                  className="overflow-x-auto p-3"
                  style={{ background: 'hsl(var(--background))' }}
                >
                  <table className="w-full text-xs">
                    <thead>
                      <tr>
                        {Object.keys(info.sample[0]).map((col) => (
                          <th
                            key={col}
                            className="text-left px-2 py-1 font-mono whitespace-nowrap"
                            style={{ color: 'hsl(var(--muted-foreground))' }}
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {info.sample.map((row, i) => (
                        <tr key={i} style={{ borderTop: '1px solid hsl(var(--border))' }}>
                          {Object.values(row).map((val, j) => (
                            <td
                              key={j}
                              className="px-2 py-1 font-mono whitespace-nowrap max-w-xs truncate"
                              style={{ color: 'hsl(var(--foreground))' }}
                              title={String(val ?? '')}
                            >
                              {val === null ? (
                                <span style={{ color: 'hsl(var(--muted-foreground))' }}>null</span>
                              ) : (
                                String(val)
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {expanded === table && info.count === 0 && (
                <div
                  className="px-4 py-3 text-xs"
                  style={{
                    background: 'hsl(var(--background))',
                    color: 'hsl(var(--muted-foreground))',
                  }}
                >
                  Table is empty — no rows to display.
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!data && !loading && (
        <div
          className="rounded-lg p-8 text-center text-sm"
          style={{ border: '1px dashed hsl(var(--border))', color: 'hsl(var(--muted-foreground))' }}
        >
          Click "Run Probe" to query live table row counts and sample data.
        </div>
      )}
    </div>
  );
}

// ─── UI Sandbox Panel ─────────────────────────────────────────────────────────

function SandboxPanel() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
          UI Sandbox
        </h2>
        <p className="text-xs mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Drop components here to preview before wiring to real data. Changes here don't affect any
          other page.
        </p>
      </div>

      {/* Color palette preview */}
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Color tokens
        </p>
        <div className="flex flex-wrap gap-2">
          {[
            ['primary', 'hsl(var(--primary))', 'hsl(var(--primary-foreground))'],
            ['secondary', 'hsl(var(--secondary))', 'hsl(var(--secondary-foreground))'],
            ['accent', 'hsl(var(--accent))', 'hsl(var(--accent-foreground))'],
            ['muted', 'hsl(var(--muted))', 'hsl(var(--muted-foreground))'],
            ['card', 'hsl(var(--card))', 'hsl(var(--card-foreground))'],
            ['destructive', 'hsl(var(--destructive))', 'hsl(var(--destructive-foreground))'],
          ].map(([name, bg, fg]) => (
            <div
              key={name}
              className="px-3 py-2 rounded-lg text-xs font-mono font-medium"
              style={{ background: bg, color: fg }}
            >
              {name}
            </div>
          ))}
        </div>
      </div>

      {/* Button variants */}
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Button variants
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            className="px-4 py-2 rounded-lg text-sm font-medium"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
          >
            Primary
          </button>
          <button
            className="px-4 py-2 rounded-lg text-sm font-medium"
            style={{ background: 'hsl(var(--secondary))', color: 'hsl(var(--secondary-foreground))' }}
          >
            Secondary
          </button>
          <button
            className="px-4 py-2 rounded-lg text-sm font-medium"
            style={{ background: 'hsl(var(--accent))', color: 'hsl(var(--accent-foreground))' }}
          >
            Accent
          </button>
          <button
            className="px-4 py-2 rounded-lg text-sm font-medium"
            style={{
              background: 'transparent',
              color: 'hsl(var(--foreground))',
              border: '1px solid hsl(var(--border))',
            }}
          >
            Outline
          </button>
          <button
            className="px-4 py-2 rounded-lg text-sm font-medium"
            style={{ background: 'hsl(var(--destructive))', color: 'hsl(var(--destructive-foreground))' }}
          >
            Destructive
          </button>
        </div>
      </div>

      {/* Typography scale */}
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Typography
        </p>
        <div
          className="rounded-xl p-5 space-y-3"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}
        >
          <p className="text-3xl font-bold" style={{ color: 'hsl(var(--foreground))' }}>
            Heading XL — Space Grotesk
          </p>
          <p className="text-xl font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
            Heading LG
          </p>
          <p className="text-base" style={{ color: 'hsl(var(--foreground))' }}>
            Body text — Inter. The quick brown fox jumps over the lazy dog.
          </p>
          <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Muted / caption text — smaller supporting copy.
          </p>
          <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Monospace — used for IDs, codes, table data.
          </p>
        </div>
      </div>

      {/* Placeholder component slot */}
      <div
        className="rounded-xl p-8 text-center"
        style={{ border: '2px dashed hsl(var(--border))' }}
      >
        <p className="text-sm font-medium" style={{ color: 'hsl(var(--muted-foreground))' }}>
          ✦ Drop your test components here ✦
        </p>
        <p className="text-xs mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Edit <code className="font-mono">src/pages/test.tsx</code> → SandboxPanel
        </p>
      </div>
    </div>
  );
}

// ─── MRO Preview Panel ────────────────────────────────────────────────────────

const MRO_TABS = ['Overview', 'Timesheet', 'QA', 'WO Tracker', 'Users'] as const;
type MroTab = (typeof MRO_TABS)[number];

function MroDashboardPreview() {
  const [activeTab, setActiveTab] = useState<MroTab>('Overview');

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
          MRO Dashboard Preview
        </h2>
        <p className="text-xs mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Layout preview for <code className="font-mono">/mro-dashboard</code>. Not linked from the
          hub. Wire to real data when ready.
        </p>
      </div>

      {/* Tab bar */}
      <div
        className="flex gap-1 p-1 rounded-xl w-fit"
        style={{ background: 'hsl(var(--card))' }}
      >
        {MRO_TABS.map((t) => (
          <button
            key={t}
            onClick={() => setActiveTab(t)}
            className="px-4 py-2 rounded-lg text-sm font-medium transition-all"
            style={
              activeTab === t
                ? {
                    background: 'hsl(var(--primary))',
                    color: 'hsl(var(--primary-foreground))',
                  }
                : {
                    background: 'transparent',
                    color: 'hsl(var(--muted-foreground))',
                  }
            }
          >
            {t}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'Overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <MroKpiCard
              label="Total Steps Logged"
              value="—"
              sub="Pending live data"
              color="hsl(var(--primary))"
            />
            <MroKpiCard
              label="First-Pass Yield"
              value="—"
              sub="QA inspections"
              color="hsl(var(--accent))"
            />
            <MroKpiCard
              label="Shop Rework Rate"
              value="—"
              sub="vs. prior period"
              color="hsl(var(--secondary))"
            />
            <MroKpiCard
              label="Active Quality Holds"
              value="—"
              sub="Open NCRs"
              color="hsl(var(--destructive))"
            />
          </div>
          <PlaceholderBlock label="Overview charts — wire to /api/mro/overview" />
        </div>
      )}

      {activeTab === 'Timesheet' && (
        <PlaceholderBlock label="Timesheet pivot — wire to /api/wo-tracker/pivot" />
      )}

      {activeTab === 'QA' && (
        <PlaceholderBlock label="QA Inspections table — wire to /api/reports/qa-wo" />
      )}

      {activeTab === 'WO Tracker' && (
        <PlaceholderBlock label="WO Tracker grid — wire to /api/wo-tracker" />
      )}

      {activeTab === 'Users' && (
        <PlaceholderBlock label="Users panel — wire to /api/admin/users" />
      )}
    </div>
  );
}

function PlaceholderBlock({ label }: { label: string }) {
  return (
    <div
      className="rounded-xl p-10 text-center"
      style={{ border: '2px dashed hsl(var(--border))' }}
    >
      <p className="text-sm font-medium" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {label}
      </p>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function TestPage() {
  const [tab, setTab] = useState<Tab>('sandbox');

  // Warn in production
  const [isProd, setIsProd] = useState(false);
  useEffect(() => {
    setIsProd(window.location.hostname !== 'localhost' && !window.location.hostname.includes('preview'));
  }, []);

  return (
    <>
      <Helmet>
        <title>Dev Sandbox — ShopTrack 360</title>
        <meta name="description" content="Internal developer sandbox — UI components, MRO preview, and DB probe. Not for production use." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">Dev Sandbox</h1>

      <div
        className="min-h-screen"
        style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}
      >
        {/* Header */}
        <div
          className="sticky top-0 z-10 px-6 py-4 flex items-center justify-between"
          style={{
            background: 'hsl(var(--card))',
            borderBottom: '1px solid hsl(var(--border))',
          }}
        >
          <div className="flex items-center gap-3">
            <span
              className="px-2 py-0.5 rounded text-xs font-bold font-mono"
              style={{ background: 'hsl(var(--accent))', color: 'hsl(var(--accent-foreground))' }}
            >
              DEV
            </span>
            <span className="font-semibold text-sm">ShopTrack 360 — Test Sandbox</span>
            <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              /test · not linked from hub
            </span>
          </div>

          {isProd && (
            <span
              className="text-xs px-3 py-1 rounded-full font-medium"
              style={{ background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))' }}
            >
              ⚠ Live production environment
            </span>
          )}
        </div>

        {/* Tab nav */}
        <div
          className="px-6 flex gap-1 pt-4 pb-0"
          style={{ borderBottom: '1px solid hsl(var(--border))' }}
        >
          {(
            [
              { id: 'sandbox', label: '🧪 UI Sandbox' },
              { id: 'mro', label: '📊 MRO Preview' },
              { id: 'db', label: '🗄 DB Probe' },
            ] as { id: Tab; label: string }[]
          ).map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className="px-5 py-3 text-sm font-medium border-b-2 transition-colors"
              style={
                tab === id
                  ? {
                      borderColor: 'hsl(var(--primary))',
                      color: 'hsl(var(--primary))',
                    }
                  : {
                      borderColor: 'transparent',
                      color: 'hsl(var(--muted-foreground))',
                    }
              }
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-6 max-w-6xl mx-auto">
          {tab === 'sandbox' && <SandboxPanel />}
          {tab === 'mro' && <MroDashboardPreview />}
          {tab === 'db' && <DbProbePanel />}
        </div>
      </div>
    </>
  );
}
