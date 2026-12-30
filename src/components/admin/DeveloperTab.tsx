/**
 * DeveloperTab — Owner-only developer tools panel.
 * Accessible only when adminRole === 'owner'.
 * Houses large/complex developer utilities that would bloat admin.tsx.
 * Component lives in src/components/admin/ — NOT a routed page.
 */
import { useState, useEffect } from 'react';
import Owner360Embed from './Owner360Embed';
import RecordsRequestSection from './RecordsRequestSection';

// ── Section registry ──────────────────────────────────────────────────────────

type DevSection = 'overview' | 'schema' | 'routes' | 'secrets' | 'owner-portal' | 'records-request' | 'ai-features';

interface DevSectionMeta {
  id: DevSection;
  icon: string;
  label: string;
  description: string;
}

const SECTIONS: DevSectionMeta[] = [
  { id: 'overview',        icon: '🛠️', label: 'Overview',          description: 'Platform build info, environment, and quick-reference links.' },
  { id: 'schema',          icon: '🗄️', label: 'Schema Reference',  description: 'Live database table and column reference for all tenant tables.' },
  { id: 'routes',          icon: '🔌', label: 'API Routes',         description: 'Registered API endpoints and their expected request shapes.' },
  { id: 'secrets',         icon: '🔑', label: 'Secrets Checklist',  description: 'Required secrets and their current configured state.' },
  { id: 'ai-features',     icon: '🤖', label: 'AI Features',        description: 'Enable or disable the AI Assistant for this tenant.' },
  { id: 'owner-portal',    icon: '🏢', label: 'Owner 360 Portal',   description: 'Tenant management — create, edit, and audit tenants and domains.' },
  { id: 'records-request', icon: '📋', label: 'Records Request',    description: 'Generate a per-S/N build records export (.xlsx) for delivered aircraft.' },
];

// ── Overview ──────────────────────────────────────────────────────────────────

const BUILD_INFO = [
  { label: 'Platform Version',    value: 'v3.4.0' },
  { label: 'Build Date',          value: 'Nov 8, 2026' },
  { label: 'Environment',         value: 'Production' },
  { label: 'Database',            value: 'MySQL (Drizzle ORM)' },
  { label: 'Auth',                value: 'bcrypt cost 12 · WebAuthn passkeys' },
  { label: 'Tenant Resolution',   value: 'X-Tenant-ID → subdomain → custom domain → fallback 1' },
  { label: 'Session TTL',         value: '4 hours (portal token)' },
  { label: 'KPI Poll Interval',   value: '60 seconds' },
];

const QUICK_LINKS = [
  { label: 'Owner 360 Portal', href: '/owner-360' },
  { label: 'System Status',    href: '/system-status' },
  { label: 'KPIs Dashboard',   href: '/kpis-dash' },
  { label: 'Reports',          href: '/reports' },
  { label: 'Metrics',          href: '/metrics' },
];

function OverviewSection() {
  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <div className="px-4 py-2.5" style={{ background: 'hsl(var(--primary) / 0.08)' }}>
          <span className="text-[10px] font-bold tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>Build Info</span>
        </div>
        <div className="divide-y" style={{ borderColor: 'hsl(var(--border) / 0.15)' }}>
          {BUILD_INFO.map((row) => (
            <div key={row.label} className="flex items-center gap-4 px-4 py-2.5">
              <span className="text-[11px] font-mono w-44 flex-shrink-0" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.label}</span>
              <span className="text-[11px] font-mono" style={{ color: 'hsl(var(--foreground))' }}>{row.value}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <div className="px-4 py-2.5" style={{ background: 'hsl(var(--primary) / 0.08)' }}>
          <span className="text-[10px] font-bold tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>Quick Links</span>
        </div>
        <div className="flex flex-wrap gap-2 p-4">
          {QUICK_LINKS.map((link) => (
            <a key={link.href} href={link.href}
              className="px-3 py-1.5 rounded text-[11px] font-mono font-semibold transition-opacity hover:opacity-80"
              style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
              {link.label}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Schema Reference ──────────────────────────────────────────────────────────

const SCHEMA_TABLES = [
  { name: 'users', planned: false, columns: [
    'id · tenantId · username · badgeNumber · stampNumber',
    'passcodeHash · role · active · createdAt',
    'hireDate (varchar) · department (varchar) — planned additions',
  ]},
  { name: 'task_timesheets', planned: false, columns: [
    'id · tenantId · logId · name · stampNumber',
    'aircraftNumber · taskNumber · workOrder · dateTimeIn · dateTimeOut',
    'prior_seconds · totalHours · status · rework',
    'ncr_number · po_number · kit_number · part_number',
  ]},
  { name: 'qa_inspections', planned: false, columns: [
    'inspectionId · inspectorName · inspectorStamp',
    'inspectionType · sourceId · result · aircraftSN · tenantId',
  ]},
  { name: 'aircraft', planned: false, columns: [
    'id · tenantId · serialNumber · model · productLine',
    'Authoritative source for S/N ↔ Product Line mapping',
  ]},
  { name: 'workforce_events', planned: true, columns: [
    'id · tenantId · eventType (voluntary|involuntary|retirement|new_hire)',
    'employeeName · badgeNumber · department · eventDate · notes',
    '⚠ Planned — schema not yet migrated',
  ]},
  { name: 'safety_events', planned: true, columns: [
    'id · tenantId · eventType (recordable|lost_time|first_aid|near_miss|training_complete)',
    'employeeName · badgeNumber · eventDate · description · daysLost · resolved',
    '⚠ Planned — schema not yet migrated',
  ]},
];

function SchemaSection() {
  return (
    <div className="flex flex-col gap-3">
      {SCHEMA_TABLES.map((table) => {
        const colorVar = table.planned ? '--portal-status-amber' : '--primary';
        return (
          <div key={table.name} className="rounded-xl overflow-hidden" style={{ border: `1px solid hsl(var(${colorVar}) / 0.2)` }}>
            <div className="px-4 py-2.5 flex items-center gap-2" style={{ background: `hsl(var(${colorVar}) / 0.08)` }}>
              <span className="text-[10px] font-bold tracking-[0.2em] uppercase font-mono" style={{ color: `hsl(var(${colorVar}))` }}>{table.name}</span>
              {table.planned && (
                <span className="text-[9px] font-bold font-mono px-1.5 py-0.5 rounded-sm tracking-widest"
                  style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))' }}>PLANNED</span>
              )}
            </div>
            <div className="px-4 py-3 flex flex-col gap-1">
              {table.columns.map((col, i) => (
                <p key={i} className="text-[11px] font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>{col}</p>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── API Routes ────────────────────────────────────────────────────────────────

const API_ROUTES = [
  { method: 'POST', path: '/api/portal/auth',                      desc: 'Portal login — returns token + role + stampNumber' },
  { method: 'POST', path: '/api/admin/admin-auth',                  desc: 'Admin PinGate login — returns token + role' },
  { method: 'GET',  path: '/api/portal/kpis',                       desc: 'Live KPIs polled every 60s; powers left rail gauges' },
  { method: 'POST', path: '/api/qa/inspect',                        desc: 'Submit QA inspection; writes qa_inspections + updates source qaStatus' },
  { method: 'POST', path: '/api/admin/import/aircraft',             desc: 'Bulk import aircraft records' },
  { method: 'POST', path: '/api/admin/import/tasks',                desc: 'Bulk import task records' },
  { method: 'POST', path: '/api/admin/import/users',                desc: 'Bulk import user records' },
  { method: 'POST', path: '/api/admin/import/inventory',            desc: 'Bulk import inventory records' },
  { method: 'POST', path: '/api/admin/import/task-planning',        desc: 'Bulk import task planning records' },
  { method: 'POST', path: '/api/admin/import/wo-rev',               desc: 'Bulk import WO revision records' },
  { method: 'POST', path: '/api/admin/import/tooling-certs',        desc: 'Bulk import tooling cert records' },
  { method: 'POST', path: '/api/admin/import/employee-training',    desc: 'Bulk import employee training records' },
  { method: 'POST', path: '/api/admin/import/delivery-dates',       desc: 'Bulk import delivery date records' },
  { method: 'POST', path: '/api/admin/import/workforce-baseline',   desc: 'Bulk import workforce baseline (planned)' },
  { method: 'POST', path: '/api/admin/import/safety-baseline',      desc: 'Bulk import safety baseline (planned)' },
  { method: 'POST', path: '/api/admin/kpi/workforce-event',         desc: 'Log workforce event (planned)' },
  { method: 'GET',  path: '/api/admin/kpi/workforce-event',         desc: 'List workforce events (planned)' },
  { method: 'POST', path: '/api/admin/kpi/safety-event',            desc: 'Log safety event (planned)' },
  { method: 'GET',  path: '/api/admin/kpi/safety-event',            desc: 'List safety events (planned)' },
  { method: 'GET',  path: '/api/portal/kpis/workforce',             desc: 'Live workforce KPIs for dashboard (planned)' },
  { method: 'GET',  path: '/api/portal/kpis/safety',                desc: 'Live safety KPIs for dashboard (planned)' },
];

const METHOD_COLORS: Record<string, string> = {
  GET:    '--portal-status-green',
  POST:   '--primary',
  PUT:    '--portal-status-amber',
  PATCH:  '--portal-status-amber',
  DELETE: '--portal-status-red',
};

function RoutesSection() {
  return (
    <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.2)' }}>
      <div className="px-4 py-2.5" style={{ background: 'hsl(var(--primary) / 0.08)' }}>
        <span className="text-[10px] font-bold tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
          Registered + Planned API Endpoints
        </span>
      </div>
      <div className="divide-y" style={{ borderColor: 'hsl(var(--border) / 0.12)' }}>
        {API_ROUTES.map((route) => {
          const colorVar = METHOD_COLORS[route.method] ?? '--muted-foreground';
          const isPlanned = route.desc.includes('(planned)');
          return (
            <div key={route.method + route.path} className="flex items-start gap-3 px-4 py-2.5">
              <span className="text-[9px] font-bold font-mono px-1.5 py-0.5 rounded-sm flex-shrink-0 mt-0.5 tracking-widest"
                style={{ background: `hsl(var(${colorVar}) / 0.12)`, color: `hsl(var(${colorVar}))` }}>
                {route.method}
              </span>
              <span className="text-[11px] font-mono flex-shrink-0 w-72" style={{ color: 'hsl(var(--foreground))' }}>{route.path}</span>
              <span className="text-[11px] font-mono" style={{ color: isPlanned ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' }}>
                {route.desc}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Secrets Checklist ─────────────────────────────────────────────────────────

const SECRETS_LIST = [
  { name: 'OWNER_USERNAME',            required: true,  desc: 'Master key bypass username' },
  { name: 'OWNER_PASSCODE',            required: true,  desc: 'Master key bypass passcode' },
  { name: 'OWNER_STAMP',               required: false, desc: 'Stamp number returned for owner sessions' },
  { name: 'DB_POOL_SIZE',              required: false, desc: 'MySQL connection pool size (default 10)' },
  { name: 'GCP_SERVICE_ACCOUNT_JSON',  required: true,  desc: 'GCP service account for Datastream / BigQuery' },
  { name: 'DATASTREAM_BEARER_TOKEN',   required: true,  desc: 'Bearer token for Datastream webhook auth' },
  { name: 'DATASTREAM_WEBHOOK_SECRET', required: true,  desc: 'HMAC secret for Datastream webhook signature' },
  { name: 'PLANNING_REPORT_EMAIL',     required: false, desc: 'Recipient for planning report emails' },
  { name: 'COMPLIANCE_RECIPIENTS_1',   required: false, desc: 'Compliance email recipient list' },
];

function SecretsSection() {
  return (
    <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.2)' }}>
      <div className="px-4 py-2.5" style={{ background: 'hsl(var(--primary) / 0.08)' }}>
        <span className="text-[10px] font-bold tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>Secrets Checklist</span>
      </div>
      <div className="divide-y" style={{ borderColor: 'hsl(var(--border) / 0.12)' }}>
        {SECRETS_LIST.map((s) => (
          <div key={s.name} className="flex items-start gap-3 px-4 py-2.5">
            <span className="text-[9px] font-bold font-mono px-1.5 py-0.5 rounded-sm flex-shrink-0 mt-0.5 tracking-widest"
              style={{
                background: s.required ? 'hsl(var(--primary) / 0.12)' : 'hsl(var(--muted) / 0.5)',
                color: s.required ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
              }}>
              {s.required ? 'REQ' : 'OPT'}
            </span>
            <span className="text-[11px] font-mono flex-shrink-0 w-60" style={{ color: 'hsl(var(--foreground))' }}>{s.name}</span>
            <span className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.desc}</span>
          </div>
        ))}
      </div>
      <div className="px-4 py-3 flex items-start gap-2" style={{ background: 'hsl(var(--muted) / 0.3)', borderTop: '1px solid hsl(var(--border) / 0.15)' }}>
        <span className="text-[9px] font-bold font-mono px-1.5 py-0.5 rounded-sm flex-shrink-0 mt-0.5 tracking-widest"
          style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))' }}>NOTE</span>
        <p className="text-[11px] font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Secrets are managed in Settings → Secrets. This checklist reflects the expected set — actual configured state is visible in the builder secrets panel.
        </p>
      </div>
    </div>
  );
}

// ── AI Features ───────────────────────────────────────────────────────────────

function AiFeaturesSection() {
  const [enabled, setEnabled]   = useState<boolean | null>(null);
  const [saving, setSaving]     = useState(false);
  const [message, setMessage]   = useState<{ text: string; ok: boolean } | null>(null);

  // Read current state from the features endpoint
  useEffect(() => {
    fetch('/api/tenant/features')
      .then((r) => r.json())
      .then((d: { aiEnabled: boolean }) => setEnabled(d.aiEnabled))
      .catch(() => setEnabled(false));
  }, []);

  async function toggle() {
    if (enabled === null || saving) return;
    setSaving(true);
    setMessage(null);
    const next = !enabled;
    try {
      const res = await fetch('/api/tenant-admin/tenants/1', {
        method:  'PUT',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ ai_enabled: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setEnabled(next);
      // Bust the session cache so the header re-reads the new value
      sessionStorage.removeItem('lst_tenant_features');
      setMessage({ text: `AI Assistant ${next ? 'enabled' : 'disabled'} — reload the page to see the header button update.`, ok: true });
    } catch (err) {
      setMessage({ text: `Failed to update: ${String(err)}`, ok: false });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <div className="px-4 py-2.5" style={{ background: 'hsl(var(--primary) / 0.08)' }}>
          <span className="text-[10px] font-bold tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            AI Assistant Toggle
          </span>
        </div>
        <div className="px-4 py-4 flex flex-col gap-4">
          <p className="text-[11px] font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
            When enabled, an <strong style={{ color: 'hsl(var(--foreground))' }}>AI</strong> button appears in the workspace header for all logged-in users.
            It opens a Gemini-powered chat panel scoped to this tenant's operations data.
            The button is hidden on G-Dash and Pulse-Dash (overhead monitors).
          </p>

          {/* Toggle row */}
          <div className="flex items-center justify-between rounded-lg px-4 py-3"
            style={{ background: 'hsl(var(--gateway-panel-card))', border: '1px solid hsl(var(--primary) / 0.12)' }}>
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
                AI Assistant
              </span>
              <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Vertex AI · Gemini 1.5 Flash · project live-shoptrack-bq
              </span>
            </div>
            <button
              type="button"
              onClick={() => void toggle()}
              disabled={enabled === null || saving}
              className="relative flex-shrink-0 rounded-full transition-colors duration-200 focus:outline-none"
              style={{
                width: '44px',
                height: '24px',
                background: enabled
                  ? 'hsl(var(--portal-status-green))'
                  : 'hsl(var(--muted))',
                opacity: enabled === null || saving ? 0.5 : 1,
                cursor: enabled === null || saving ? 'not-allowed' : 'pointer',
              }}
              aria-label={enabled ? 'Disable AI Assistant' : 'Enable AI Assistant'}
            >
              <span
                className="absolute top-0.5 rounded-full transition-transform duration-200"
                style={{
                  width: '20px',
                  height: '20px',
                  background: 'hsl(var(--primary-foreground))',
                  transform: enabled ? 'translateX(22px)' : 'translateX(2px)',
                }}
              />
            </button>
          </div>

          {/* Status badge */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold tracking-widest uppercase px-2 py-1 rounded"
              style={{
                background: enabled
                  ? 'hsl(var(--portal-status-green) / 0.12)'
                  : 'hsl(var(--muted) / 0.5)',
                color: enabled
                  ? 'hsl(var(--portal-status-green))'
                  : 'hsl(var(--muted-foreground))',
                border: `1px solid ${enabled ? 'hsl(var(--portal-status-green) / 0.3)' : 'hsl(var(--border) / 0.2)'}`,
              }}>
              {enabled === null ? 'Loading…' : enabled ? 'Enabled' : 'Disabled'}
            </span>
            {saving && (
              <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Saving…</span>
            )}
          </div>

          {/* Feedback message */}
          {message && (
            <p className="text-[11px] font-mono px-3 py-2 rounded"
              style={{
                background: message.ok ? 'hsl(var(--portal-status-green) / 0.08)' : 'hsl(var(--destructive) / 0.08)',
                color:      message.ok ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))',
                border:     `1px solid ${message.ok ? 'hsl(var(--portal-status-green) / 0.25)' : 'hsl(var(--destructive) / 0.25)'}`,
              }}>
              {message.text}
            </p>
          )}
        </div>
      </div>

      {/* Info card */}
      <div className="rounded-xl px-4 py-3 flex flex-col gap-1.5"
        style={{ background: 'hsl(var(--primary) / 0.05)', border: '1px solid hsl(var(--primary) / 0.12)' }}>
        <span className="text-[10px] font-bold tracking-[0.15em] uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
          How it works
        </span>
        {[
          'Toggle persists to the tenants table (ai_enabled column).',
          'The header reads the flag via GET /api/tenant/features on each session.',
          'Chat requests hit POST /api/ai/chat — blocked with 403 when disabled.',
          'Uses Application Default Credentials on Cloud Run — no API key needed.',
          'Reload the page after toggling to see the header button appear or disappear.',
        ].map((line, i) => (
          <p key={i} className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            · {line}
          </p>
        ))}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function DeveloperTab() {
  const [activeSection, setActiveSection] = useState<DevSection>('overview');

  return (
    <div className="flex flex-col gap-4">
      {/* Section nav */}
      <div className="flex flex-wrap gap-1.5">
        {SECTIONS.map((s) => {
          const isActive = activeSection === s.id;
          return (
            <button key={s.id} onClick={() => setActiveSection(s.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-[11px] font-mono font-semibold transition-all"
              style={{
                background: isActive ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--muted) / 0.4)',
                color: isActive ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                border: `1px solid ${isActive ? 'hsl(var(--primary) / 0.4)' : 'hsl(var(--border) / 0.2)'}`,
              }}>
              <span>{s.icon}</span>
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* Section description */}
      <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {SECTIONS.find((s) => s.id === activeSection)?.description}
      </p>

      {/* Section content */}
      {activeSection === 'overview'        && <OverviewSection />}
      {activeSection === 'schema'          && <SchemaSection />}
      {activeSection === 'routes'          && <RoutesSection />}
      {activeSection === 'secrets'         && <SecretsSection />}
      {activeSection === 'ai-features'     && <AiFeaturesSection />}
      {activeSection === 'owner-portal'    && <Owner360Embed />}
      {activeSection === 'records-request' && <RecordsRequestSection />}
    </div>
  );
}
