/**
 * /tenant-admin — Super-Admin Tenant Management Portal
 *
 * Completely separate from the shop-floor /admin panel.
 * Accessible only with super_admin credentials.
 */
import { useState, useEffect, useCallback } from 'react';
import React from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { tenant_admin } from 'virtual:content';

// ── Session keys ──────────────────────────────────────────────────────────────
const SA_SESSION_KEY = 'sa_user';
const SA_TOKEN_KEY   = 'sa_token';
const SA_TAB_KEY     = 'sa_tab';
const SA_IMPERSONATE = 'sa_impersonate_tenant';

/** Return Authorization header for all tenant-admin API calls. */
function saHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = sessionStorage.getItem(SA_TOKEN_KEY) ?? '';
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...extra };
}

// ── Types ─────────────────────────────────────────────────────────────────────
interface Tenant {
  id:              number;
  slug:            string;
  name:            string;
  plan:            string;
  active:          number | boolean;
  itar_controlled: number | boolean;
  created_at:      string;
  user_count:      number;
}

interface AuditRow {
  id:          number;
  username:    string;
  action:      string;
  entity_type: string | null;
  entity_id:   string | null;
  old_value:   string | null;
  new_value:   string | null;
  ip_address:  string | null;
  created_at:  string;
}

type Tab = 'tenants' | 'create' | 'domains' | 'provisioning';

// ── Shared style factories (not user-visible text — pure CSS) ─────────────────
function makeTableCell(extra?: React.CSSProperties): React.CSSProperties {
  return {
    padding: '10px 12px',
    borderBottom: '1px solid hsl(var(--border))',
    fontSize: 12,
    verticalAlign: 'middle',
    ...extra,
  };
}

function makeAuditCell(extra?: React.CSSProperties): React.CSSProperties {
  return {
    padding: '5px 8px',
    borderBottom: '1px solid hsl(var(--border))',
    fontSize: 11,
    fontFamily: 'monospace',
    verticalAlign: 'top',
    ...extra,
  };
}

function makeTextInput(): React.CSSProperties {
  return {
    background: 'hsl(var(--background))',
    borderColor: 'hsl(var(--border))',
    color: 'hsl(var(--foreground))',
    width: '100%',
  };
}

function makeFormLabel(): React.CSSProperties {
  return {
    display: 'block',
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: '0.06em',
    textTransform: 'uppercase' as const,
    color: 'hsl(var(--muted-foreground))',
    marginBottom: 4,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const PLAN_COLOR_VARS: Record<string, string> = {
  starter:      '--audit-info',
  professional: '--audit-success',
  enterprise:   '--audit-purple',
};

function planColorVar(plan: string) {
  return PLAN_COLOR_VARS[plan] ?? '--muted-foreground';
}

function formatTs(ts: string): string {
  try {
    return new Date(ts).toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false,
    });
  } catch { return ts; }
}

function prettyJson(raw: string | null): string {
  if (!raw) return '—';
  try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw; }
}

// ── Sub-components ────────────────────────────────────────────────────────────

function TenantAuditDrawer({ tenant, onClose }: { tenant: Tenant; onClose: () => void }) {
  const [rows,     setRows]     = useState<AuditRow[]>([]);
  const [total,    setTotal]    = useState(0);
  const [page,     setPage]     = useState(1);
  const [loading,  setLoading]  = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const LIMIT = 50;

  const load = useCallback(async (p: number) => {
    setLoading(true);
    try {
      const r = await fetch(`/api/tenant-admin/tenants/${tenant.id}/audit-log?page=${p}&limit=${LIMIT}`, {
        headers: saHeaders(),
      });
      const d = await r.json();
      setRows(d.rows ?? []);
      setTotal(d.total ?? 0);
    } finally { setLoading(false); }
  }, [tenant.id]);

  useEffect(() => { load(1); }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / LIMIT));
  const c = tenant_admin.auditDrawer;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ background: 'hsl(var(--overlay-scrim) / 0.5)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="flex flex-col h-full overflow-hidden"
        style={{ width: 680, maxWidth: '95vw', background: 'hsl(var(--background))', borderLeft: '1px solid hsl(var(--border))' }}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.06)' }}>
          <div>
            <div className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              🔍 <span>{c.heading}</span>
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {tenant.name} <span style={{ color: 'hsl(var(--primary) / 0.5)' }}>·</span> {total.toLocaleString()} events
            </div>
          </div>
          <button onClick={onClose} className="text-xs px-3 py-1 rounded"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}>
            <span>{c.closeButton}</span>
          </button>
        </div>

        <div className="flex-1 overflow-auto p-3">
          {loading && <p className="text-xs text-center py-8" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>}
          {!loading && (
            <table className="w-full border-collapse" style={{ minWidth: 560 }}>
              <thead>
                <tr style={{ background: 'hsl(var(--muted) / 0.5)' }}>
                  {['Timestamp', 'User', 'Action', 'Entity', ''].map(h => (
                    <th key={h} style={makeAuditCell({ fontWeight: 700, fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'hsl(var(--muted-foreground))' })}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={5} style={makeAuditCell({ textAlign: 'center', padding: 24, color: 'hsl(var(--muted-foreground))' })}>
                      <span>{c.noEvents}</span>
                    </td>
                  </tr>
                )}
                {rows.map(row => {
                  const isOpen    = expanded === row.id;
                  const hasDetail = !!(row.old_value || row.new_value);
                  return (
                    <>
                      <tr key={row.id}
                        style={{ cursor: hasDetail ? 'pointer' : 'default', background: isOpen ? 'hsl(var(--muted) / 0.3)' : 'transparent' }}
                        onClick={() => hasDetail && setExpanded(isOpen ? null : row.id)}>
                        <td style={makeAuditCell({ whiteSpace: 'nowrap', color: 'hsl(var(--muted-foreground))' })}>{formatTs(row.created_at)}</td>
                        <td style={makeAuditCell({ fontWeight: 600, color: 'hsl(var(--foreground))' })}>{row.username}</td>
                        <td style={makeAuditCell()}>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold"
                            style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                            {row.action}
                          </span>
                        </td>
                        <td style={makeAuditCell({ color: 'hsl(var(--muted-foreground))' })}>
                          {row.entity_type ? `${row.entity_type}${row.entity_id ? ` #${row.entity_id}` : ''}` : '—'}
                        </td>
                        <td style={makeAuditCell({ textAlign: 'center', color: 'hsl(var(--muted-foreground))' })}>
                          {hasDetail ? (isOpen ? '▲' : '▼') : ''}
                        </td>
                      </tr>
                      {isOpen && hasDetail && (
                        <tr key={`${row.id}-d`} style={{ background: 'hsl(var(--muted) / 0.2)' }}>
                          <td colSpan={5} style={{ padding: '8px 12px', borderBottom: '1px solid hsl(var(--border))' }}>
                            <div className="flex gap-3 flex-wrap">
                              {row.old_value && (
                                <div style={{ flex: 1, minWidth: 160 }}>
                                  <div className="text-[10px] font-bold mb-1" style={{ color: 'hsl(var(--audit-danger))' }}>
                                    <span>{c.beforeLabel}</span>
                                  </div>
                                  <pre className="text-[10px] rounded p-2 overflow-auto"
                                    style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', maxHeight: 120 }}>
                                    {prettyJson(row.old_value)}
                                  </pre>
                                </div>
                              )}
                              {row.new_value && (
                                <div style={{ flex: 1, minWidth: 160 }}>
                                  <div className="text-[10px] font-bold mb-1" style={{ color: 'hsl(var(--audit-success))' }}>
                                    <span>{c.afterLabel}</span>
                                  </div>
                                  <pre className="text-[10px] rounded p-2 overflow-auto"
                                    style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', maxHeight: 120 }}>
                                    {prettyJson(row.new_value)}
                                  </pre>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-2 border-t" style={{ borderColor: 'hsl(var(--border))' }}>
            <button disabled={page <= 1} onClick={() => { const p = page - 1; setPage(p); load(p); }}
              className="px-3 py-1 rounded text-xs disabled:opacity-40"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}>
              <span>{c.prevButton}</span>
            </button>
            <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Page {page} of {totalPages}</span>
            <button disabled={page >= totalPages} onClick={() => { const p = page + 1; setPage(p); load(p); }}
              className="px-3 py-1 rounded text-xs disabled:opacity-40"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}>
              <span>{c.nextButton}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function TenantsTab({ superAdmin }: { superAdmin: string }) {
  const [tenants,   setTenants]   = useState<Tenant[]>([]);
  const [loading,   setLoading]   = useState(false);
  const [auditFor,  setAuditFor]  = useState<Tenant | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [impersonating, setImpersonating] = useState<string | null>(
    () => sessionStorage.getItem(SA_IMPERSONATE)
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/tenant-admin/tenants', { headers: saHeaders() });
      setTenants(await r.json());
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function toggleActive(t: Tenant) {
    await fetch(`/api/tenant-admin/tenants/${t.id}`, {
      method: 'PUT',
      headers: saHeaders({ 'X-Portal-User': superAdmin }),
      body: JSON.stringify({ active: !t.active }),
    });
    setConfirmId(null);
    load();
  }

  function impersonate(t: Tenant) {
    sessionStorage.setItem(SA_IMPERSONATE, t.slug);
    setImpersonating(t.slug);
  }

  function clearImpersonate() {
    sessionStorage.removeItem(SA_IMPERSONATE);
    setImpersonating(null);
  }

  const tbl = tenant_admin.tenantsTable;

  return (
    <div>
      {/* Header with live count */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--foreground))' }}>
            WORKSPACES
          </h2>
          {!loading && (
            <span className="px-2 py-0.5 rounded text-[11px] font-bold"
              style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
              {tenants.length}
            </span>
          )}
        </div>
        <button onClick={load} disabled={loading}
          className="px-3 py-1 rounded text-xs font-semibold"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
          {loading ? '…' : '↻ Refresh'}
        </button>
      </div>

      {impersonating && (
        <div className="flex items-center justify-between px-4 py-2 rounded mb-4 text-xs font-bold"
          style={{ background: 'hsl(var(--audit-warning) / 0.15)', border: '1px solid hsl(var(--audit-warning) / 0.4)', color: 'hsl(var(--audit-warning))' }}>
          <span>
            ⚠ <span>{tenant_admin.impersonateBanner}</span> <strong>{impersonating}</strong> <span>{tenant_admin.impersonateBannerSuffix}</span>
          </span>
          <button onClick={clearImpersonate} className="ml-4 px-2 py-0.5 rounded text-[10px]"
            style={{ background: 'hsl(var(--audit-warning) / 0.2)', border: '1px solid hsl(var(--audit-warning) / 0.5)' }}>
            <span>{tenant_admin.clearImpersonateLabel}</span>
          </button>
        </div>
      )}

      {loading && <p className="text-xs py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>}

      {!loading && (
        <div className="overflow-x-auto rounded-lg" style={{ border: '1px solid hsl(var(--border))' }}>
          <table className="w-full border-collapse" style={{ minWidth: 820 }}>
            <thead>
              <tr style={{ background: 'hsl(var(--muted) / 0.6)' }}>
                {[...tbl.columns, 'ITAR'].map((h: string) => (
                  <th key={h} style={makeTableCell({ fontWeight: 700, fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'hsl(var(--muted-foreground))' })}>
                    <span>{h}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tenants.length === 0 && (
                <tr>
                  <td colSpan={9} style={makeTableCell({ textAlign: 'center', padding: 24, color: 'hsl(var(--muted-foreground))' })}>
                    No workspaces yet — create one using the New Workspace tab.
                  </td>
                </tr>
              )}
              {tenants.map(t => {
                const isActive  = Boolean(t.active);
                const isItar    = Boolean(t.itar_controlled);
                const pVar      = planColorVar(t.plan);
                return (
                  <tr key={t.id} style={{ background: isActive ? 'transparent' : 'hsl(var(--audit-danger) / 0.04)' }}>
                    <td style={makeTableCell({ fontFamily: 'monospace', color: 'hsl(var(--muted-foreground))' })}>{t.id}</td>
                    <td style={makeTableCell({ fontWeight: 700, color: 'hsl(var(--foreground))' })}>{t.name}</td>
                    <td style={makeTableCell({ fontFamily: 'monospace', fontSize: 11, color: 'hsl(var(--muted-foreground))' })}>{t.slug}</td>
                    <td style={makeTableCell()}>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                        style={{ background: `hsl(var(${pVar}) / 0.13)`, color: `hsl(var(${pVar}))`, border: `1px solid hsl(var(${pVar}) / 0.3)` }}>
                        {t.plan}
                      </span>
                    </td>
                    <td style={makeTableCell({ textAlign: 'center', fontFamily: 'monospace' })}>{Number(t.user_count)}</td>
                    <td style={makeTableCell()}>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                        style={{
                          background: isActive ? 'hsl(var(--audit-success) / 0.13)' : 'hsl(var(--audit-danger) / 0.13)',
                          color:      isActive ? 'hsl(var(--audit-success))' : 'hsl(var(--audit-danger))',
                          border:     `1px solid hsl(var(${isActive ? '--audit-success' : '--audit-danger'}) / 0.3)`,
                        }}>
                        <span>{isActive ? tbl.activeLabel : tbl.suspendedLabel}</span>
                      </span>
                    </td>
                    <td style={makeTableCell({ fontSize: 11, color: 'hsl(var(--muted-foreground))' })}>{formatTs(t.created_at)}</td>
                    {/* ITAR column */}
                    <td style={makeTableCell({ textAlign: 'center' })}>
                      {isItar ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold"
                          style={{ background: 'hsl(var(--audit-warning) / 0.15)', color: 'hsl(var(--audit-warning))', border: '1px solid hsl(var(--audit-warning) / 0.4)' }}>
                          ⚠ ITAR
                        </span>
                      ) : (
                        <span style={{ color: 'hsl(var(--muted-foreground))', fontSize: 11 }}>—</span>
                      )}
                    </td>
                    <td style={makeTableCell()}>
                      <div className="flex gap-1 flex-wrap">
                        <button onClick={() => setAuditFor(t)}
                          className="px-2 py-1 rounded text-[10px] font-bold"
                          style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
                          <span>{tbl.auditButton}</span>
                        </button>
                        <button onClick={() => impersonate(t)}
                          className="px-2 py-1 rounded text-[10px] font-bold"
                          style={{ background: 'hsl(var(--audit-change) / 0.12)', color: 'hsl(var(--audit-change))', border: '1px solid hsl(var(--audit-change) / 0.3)' }}>
                          <span>{tbl.impersonateButton}</span>
                        </button>
                        {t.id !== 1 && (
                          confirmId === t.id ? (
                            <div className="flex gap-1">
                              <button onClick={() => toggleActive(t)}
                                className="px-2 py-1 rounded text-[10px] font-bold"
                                style={{
                                  background: isActive ? 'hsl(var(--audit-danger) / 0.15)' : 'hsl(var(--audit-success) / 0.15)',
                                  color:      isActive ? 'hsl(var(--audit-danger))' : 'hsl(var(--audit-success))',
                                  border:     `1px solid hsl(var(${isActive ? '--audit-danger' : '--audit-success'}) / 0.3)`,
                                }}>
                                <span>{tbl.confirmButton}</span>
                              </button>
                              <button onClick={() => setConfirmId(null)}
                                className="px-2 py-1 rounded text-[10px]"
                                style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}>
                                <span>{tbl.cancelButton}</span>
                              </button>
                            </div>
                          ) : (
                            <button onClick={() => setConfirmId(t.id)}
                              className="px-2 py-1 rounded text-[10px] font-bold"
                              style={{
                                background: isActive ? 'hsl(var(--audit-danger) / 0.1)' : 'hsl(var(--audit-success) / 0.1)',
                                color:      isActive ? 'hsl(var(--audit-danger))' : 'hsl(var(--audit-success))',
                                border:     `1px solid hsl(var(${isActive ? '--audit-danger' : '--audit-success'}) / 0.25)`,
                              }}>
                              <span>{isActive ? tbl.suspendButton : tbl.reactivateButton}</span>
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {auditFor && <TenantAuditDrawer tenant={auditFor} onClose={() => setAuditFor(null)} />}
    </div>
  );
}

function CreateTenantTab({ superAdmin, onCreated }: { superAdmin: string; onCreated: () => void }) {
  const [form, setForm] = useState({
    name: '', slug: '', plan: 'starter',
    ownerUsername: '', ownerBadge: '', ownerPasscode: '',
    itarControlled: false,
  });
  const [slugAuto, setSlugAuto] = useState(true);
  const [saving,   setSaving]   = useState(false);
  const [error,    setError]    = useState('');
  const [success,  setSuccess]  = useState('');

  function handleName(v: string) {
    setForm(f => ({
      ...f,
      name: v,
      slug: slugAuto
        ? v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        : f.slug,
    }));
  }

  function handleSlug(v: string) {
    setSlugAuto(false);
    setForm(f => ({ ...f, slug: v.toLowerCase().replace(/[^a-z0-9-]/g, '') }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setSuccess('');
    setSaving(true);
    try {
      const r = await fetch('/api/tenant-admin/tenants', {
        method: 'POST',
        headers: saHeaders({ 'X-Portal-User': superAdmin }),
        body: JSON.stringify({ ...form, itar_controlled: form.itarControlled }),
      });
      const d = await r.json();
      if (!r.ok) { setError(d.message ?? d.error ?? 'Failed'); return; }
      setSuccess(`Tenant "${form.name}" created (ID ${d.tenantId}, slug: ${d.slug})`);
      setForm({ name: '', slug: '', plan: 'starter', ownerUsername: '', ownerBadge: '', ownerPasscode: '', itarControlled: false });
      setSlugAuto(true);
      onCreated();
    } finally { setSaving(false); }
  }

  const cf = tenant_admin.createForm;

  return (
    <div style={{ maxWidth: 560 }}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {/* Tenant Info */}
        <div className="p-4 rounded-lg" style={{ background: 'hsl(var(--muted) / 0.3)', border: '1px solid hsl(var(--border))' }}>
          <div className="text-[10px] font-bold tracking-widest uppercase mb-3" style={{ color: 'hsl(var(--primary))' }}>
            <span>{cf.tenantSectionHeading}</span>
          </div>
          <div className="flex flex-col gap-3">
            <div>
              <label style={makeFormLabel()}><span>{cf.nameLabel}</span></label>
              <input value={form.name} onChange={e => handleName(e.target.value)} required
                className="px-3 py-2 rounded text-sm border" style={makeTextInput()} placeholder={cf.namePlaceholder} />
            </div>
            <div>
              <label style={makeFormLabel()}>
                <span>{cf.slugLabel}</span>{' '}
                <span style={{ fontWeight: 400, textTransform: 'none' }}>{cf.slugLabelNote}</span>
              </label>
              <input value={form.slug} onChange={e => handleSlug(e.target.value)} required
                className="px-3 py-2 rounded text-sm border font-mono" style={makeTextInput()} placeholder={cf.slugPlaceholder} />
            </div>
            <div>
              <label style={makeFormLabel()}><span>{cf.planLabel}</span></label>
              <select value={form.plan} onChange={e => setForm(f => ({ ...f, plan: e.target.value }))}
                className="px-3 py-2 rounded text-sm border" style={makeTextInput()}>
                <option value="starter">Starter</option>
                <option value="professional">Professional</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>
            {/* ITAR Controlled */}
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setForm(f => ({ ...f, itarControlled: !f.itarControlled }))}
                className="flex items-center gap-2 text-xs font-semibold select-none"
                style={{ color: form.itarControlled ? 'hsl(var(--audit-warning))' : 'hsl(var(--muted-foreground))' }}
              >
                <span
                  className="inline-flex items-center justify-center rounded"
                  style={{
                    width: 18, height: 18,
                    background: form.itarControlled ? 'hsl(var(--audit-warning) / 0.2)' : 'hsl(var(--muted))',
                    border: `2px solid ${form.itarControlled ? 'hsl(var(--audit-warning))' : 'hsl(var(--border))'}`,
                    flexShrink: 0,
                  }}
                >
                  {form.itarControlled && <span style={{ fontSize: 11, fontWeight: 900, color: 'hsl(var(--audit-warning))' }}>✓</span>}
                </span>
                ITAR Controlled
              </button>
              {form.itarControlled && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold"
                  style={{ background: 'hsl(var(--audit-warning) / 0.15)', color: 'hsl(var(--audit-warning))', border: '1px solid hsl(var(--audit-warning) / 0.4)' }}>
                  ⚠ ITAR
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Owner Account */}
        <div className="p-4 rounded-lg" style={{ background: 'hsl(var(--muted) / 0.3)', border: '1px solid hsl(var(--border))' }}>
          <div className="text-[10px] font-bold tracking-widest uppercase mb-3" style={{ color: 'hsl(var(--primary))' }}>
            <span>{cf.ownerSectionHeading}</span>
          </div>
          <div className="flex flex-col gap-3">
            <div>
              <label style={makeFormLabel()}><span>{cf.ownerUsernameLabel}</span></label>
              <input value={form.ownerUsername} onChange={e => setForm(f => ({ ...f, ownerUsername: e.target.value }))} required
                className="px-3 py-2 rounded text-sm border" style={makeTextInput()} placeholder={cf.ownerUsernamePlaceholder} />
            </div>
            <div>
              <label style={makeFormLabel()}><span>{cf.ownerBadgeLabel}</span></label>
              <input value={form.ownerBadge} onChange={e => setForm(f => ({ ...f, ownerBadge: e.target.value }))} required
                className="px-3 py-2 rounded text-sm border" style={makeTextInput()} placeholder={cf.ownerBadgePlaceholder} />
            </div>
            <div>
              <label style={makeFormLabel()}><span>{cf.ownerPasscodeLabel}</span></label>
              <input type="password" value={form.ownerPasscode}
                onChange={e => setForm(f => ({ ...f, ownerPasscode: e.target.value }))} required
                className="px-3 py-2 rounded text-sm border" style={makeTextInput()}
                placeholder={cf.ownerPasscodePlaceholder} minLength={6} />
            </div>
          </div>
        </div>

        {error && (
          <div className="px-3 py-2 rounded text-xs font-bold"
            style={{ background: 'hsl(var(--audit-danger) / 0.1)', color: 'hsl(var(--audit-danger))', border: '1px solid hsl(var(--audit-danger) / 0.3)' }}>
            ✕ {error}
          </div>
        )}
        {success && (
          <div className="px-3 py-2 rounded text-xs font-bold"
            style={{ background: 'hsl(var(--audit-success) / 0.1)', color: 'hsl(var(--audit-success))', border: '1px solid hsl(var(--audit-success) / 0.3)' }}>
            ✓ {success}
          </div>
        )}

        <button type="submit" disabled={saving}
          className="px-6 py-2.5 rounded text-sm font-bold disabled:opacity-50"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          <span>{saving ? cf.submitButtonLoading : cf.submitButton}</span>
        </button>
      </form>
    </div>
  );
}

// ── Domains Tab ───────────────────────────────────────────────────────────────

interface DomainRow {
  id:         number;
  tenant_id:  number;
  domain:     string;
  verified:   number | boolean;
  created_at: string;
}

function DomainsTab({ superAdmin }: { superAdmin: string }) {
  const [tenants,    setTenants]    = useState<Tenant[]>([]);
  const [selected,   setSelected]   = useState<number | ''>('');
  const [domains,    setDomains]    = useState<DomainRow[]>([]);
  const [newDomain,  setNewDomain]  = useState('');
  const [loading,    setLoading]    = useState(false);
  const [saving,     setSaving]     = useState(false);
  const [error,      setError]      = useState('');
  const [success,    setSuccess]    = useState('');

  // Load tenant list once
  useEffect(() => {
    fetch('/api/tenant-admin/tenants', { headers: saHeaders() })
      .then(r => r.json())
      .then(setTenants)
      .catch(() => {});
  }, []);

  const loadDomains = useCallback(async (tid: number) => {
    setLoading(true);
    setError(''); setSuccess('');
    try {
      const r = await fetch(`/api/tenant-admin/tenants/${tid}/domains`, { headers: saHeaders() });
      setDomains(await r.json());
    } finally { setLoading(false); }
  }, []);

  function handleTenantChange(tid: number | '') {
    setSelected(tid);
    setDomains([]);
    setNewDomain('');
    setError(''); setSuccess('');
    if (tid !== '') loadDomains(tid);
  }

  async function addDomain(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !newDomain.trim()) return;
    setError(''); setSuccess(''); setSaving(true);
    try {
      const r = await fetch(`/api/tenant-admin/tenants/${selected}/domains`, {
        method: 'POST',
        headers: saHeaders({ 'X-Portal-User': superAdmin }),
        body: JSON.stringify({ domain: newDomain.trim() }),
      });
      const d = await r.json();
      if (!r.ok) { setError(d.message ?? d.error ?? 'Failed'); return; }
      setSuccess(`Domain "${d.domain}" added`);
      setNewDomain('');
      loadDomains(selected);
    } finally { setSaving(false); }
  }

  async function removeDomain(domainId: number, domainStr: string) {
    if (!selected) return;
    if (!window.confirm(`Remove domain "${domainStr}"?`)) return;
    setError(''); setSuccess('');
    try {
      const r = await fetch(`/api/tenant-admin/tenants/${selected}/domains/${domainId}`, {
        method: 'DELETE',
        headers: saHeaders({ 'X-Portal-User': superAdmin }),
      });
      if (!r.ok) { const d = await r.json(); setError(d.message ?? 'Failed'); return; }
      setSuccess(`Domain "${domainStr}" removed`);
      loadDomains(selected);
    } catch { setError('Connection error'); }
  }

  async function toggleVerified(row: DomainRow) {
    if (!selected) return;
    const newVal = !row.verified;
    try {
      await fetch(`/api/tenant-admin/tenants/${selected}/domains/${row.id}`, {
        method: 'PUT',
        headers: saHeaders({ 'X-Portal-User': superAdmin }),
        body: JSON.stringify({ verified: newVal }),
      });
      loadDomains(selected);
    } catch { setError('Update failed'); }
  }

  const selectedTenant = tenants.find(t => t.id === selected);

  return (
    <div style={{ maxWidth: 640 }}>
      {/* Tenant selector */}
      <div className="mb-5">
        <label style={makeFormLabel()}>Select Tenant</label>
        <select
          value={selected}
          onChange={e => handleTenantChange(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
          className="px-3 py-2 rounded text-sm border"
          style={makeTextInput()}
        >
          <option value="">— choose a tenant —</option>
          {tenants.map(t => (
            <option key={t.id} value={t.id}>{t.name} ({t.slug})</option>
          ))}
        </select>
      </div>

      {selected !== '' && (
        <>
          {/* Add domain form */}
          <form onSubmit={addDomain} className="flex gap-2 mb-5">
            <input
              value={newDomain}
              onChange={e => setNewDomain(e.target.value)}
              placeholder="acme.com or portal.acme.com"
              className="flex-1 px-3 py-2 rounded text-sm border font-mono"
              style={makeTextInput()}
              required
            />
            <button type="submit" disabled={saving}
              className="px-4 py-2 rounded text-sm font-bold disabled:opacity-50 whitespace-nowrap"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
              {saving ? 'Adding…' : '+ Add Domain'}
            </button>
          </form>

          {error && (
            <div className="px-3 py-2 rounded text-xs font-bold mb-3"
              style={{ background: 'hsl(var(--audit-danger) / 0.1)', color: 'hsl(var(--audit-danger))', border: '1px solid hsl(var(--audit-danger) / 0.3)' }}>
              ✕ {error}
            </div>
          )}
          {success && (
            <div className="px-3 py-2 rounded text-xs font-bold mb-3"
              style={{ background: 'hsl(var(--audit-success) / 0.1)', color: 'hsl(var(--audit-success))', border: '1px solid hsl(var(--audit-success) / 0.3)' }}>
              ✓ {success}
            </div>
          )}

          {/* Domain list */}
          {loading && <p className="text-xs py-4 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>}
          {!loading && (
            <div className="rounded overflow-hidden" style={{ border: '1px solid hsl(var(--border))' }}>
              <div className="px-3 py-2 text-[10px] font-bold tracking-widest uppercase"
                style={{ background: 'hsl(var(--muted) / 0.6)', color: 'hsl(var(--muted-foreground))', borderBottom: '1px solid hsl(var(--border))' }}>
                Custom Domains — {selectedTenant?.name}
              </div>
              {domains.length === 0 ? (
                <div className="px-4 py-6 text-xs text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  No custom domains assigned. Add one above.
                </div>
              ) : (
                <table className="w-full border-collapse">
                  <thead>
                    <tr style={{ background: 'hsl(var(--muted) / 0.4)' }}>
                      {['Domain', 'Verified', 'Added', ''].map(h => (
                        <th key={h} style={makeTableCell({ fontWeight: 700, fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'hsl(var(--muted-foreground))' })}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {domains.map(row => (
                      <tr key={row.id}>
                        <td style={makeTableCell({ fontFamily: 'monospace', fontSize: 12, color: 'hsl(var(--foreground))' })}>{row.domain}</td>
                        <td style={makeTableCell()}>
                          <button
                            onClick={() => toggleVerified(row)}
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                            style={{
                              background: row.verified ? 'hsl(var(--audit-success) / 0.13)' : 'hsl(var(--audit-warning) / 0.13)',
                              color:      row.verified ? 'hsl(var(--audit-success))' : 'hsl(var(--audit-warning))',
                              border:     `1px solid hsl(var(${row.verified ? '--audit-success' : '--audit-warning'}) / 0.3)`,
                              cursor: 'pointer',
                            }}>
                            {row.verified ? '✓ Verified' : '⏳ Pending'}
                          </button>
                        </td>
                        <td style={makeTableCell({ fontSize: 11, color: 'hsl(var(--muted-foreground))' })}>{formatTs(row.created_at)}</td>
                        <td style={makeTableCell()}>
                          <button
                            onClick={() => removeDomain(row.id, row.domain)}
                            className="px-2 py-1 rounded text-[10px] font-bold"
                            style={{ background: 'hsl(var(--audit-danger) / 0.1)', color: 'hsl(var(--audit-danger))', border: '1px solid hsl(var(--audit-danger) / 0.25)' }}>
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          <div className="mt-4 px-3 py-2 rounded text-[11px]"
            style={{ background: 'hsl(var(--muted) / 0.4)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
            <strong>How it works:</strong> Once a domain is added and DNS is pointed at this server, the tenant middleware automatically routes all requests from that hostname to this tenant. Toggle "Verified" once DNS is confirmed.
          </div>
        </>
      )}
    </div>
  );
}

// ── Provisioning Tab ──────────────────────────────────────────────────────────
// All bulk import tools — for internal use only during client onboarding.

type ImportMode =
  'aircraft' | 'tasks' | 'users' |
  'inventory' | 'task-planning' | 'wo-rev' |
  'tooling-certs' | 'employee-training' | 'delivery-dates';

interface RowResult {
  taskNumber?: string; username?: string; serialNumber?: string;
  toolId?: string; trainingId?: string; key?: string;
  status: string; message?: string;
}
interface ImportSummary { inserted: number; updated?: number; skipped: number; errors: number; results: RowResult[]; }

const MODE_ENDPOINT: Record<ImportMode, string> = {
  'aircraft':          '/api/admin/import/aircraft',
  'tasks':             '/api/admin/import/tasks',
  'users':             '/api/admin/import/users',
  'inventory':         '/api/admin/import/inventory',
  'task-planning':     '/api/admin/import/task-planning',
  'wo-rev':            '/api/admin/import/wo-rev',
  'tooling-certs':     '/api/admin/import/tooling-certs',
  'employee-training': '/api/admin/import/employee-training',
  'delivery-dates':    '/api/admin/import/delivery-dates',
};
const MODE_MAX_ROWS: Record<ImportMode, number> = {
  'aircraft': 1000, 'tasks': 1000, 'users': 500,
  'inventory': 2000, 'task-planning': 2000, 'wo-rev': 2000,
  'tooling-certs': 1000, 'employee-training': 1000, 'delivery-dates': 1000,
};
const MODE_HEADERS: Record<ImportMode, string[]> = {
  'aircraft':          ['serialNumber', 'model'],
  'tasks':             ['taskNumber', 'revLevel'],
  'users':             ['username', 'badgeNumber', 'stampNumber', 'passcode', 'role'],
  'inventory':         ['kitNumber', 'poNumber', 'itemName', 'partNumber'],
  'task-planning':     ['taskNumber', 'revLevel', 'plannedHours', 'target', 'team', 'plannedProductivity'],
  'wo-rev':            ['woNumber', 'revLevel', 'plannedHours', 'target', 'team', 'aircraftNumber', 'plannedProductivity'],
  'tooling-certs':     ['toolId', 'toolName', 'certificationDate', 'expiryDate', 'certifiedBy'],
  'employee-training': ['trainingId', 'employeeName', 'badgeNumber', 'trainingType', 'taskNumber', 'department', 'courseName', 'completionDate', 'expiryDate', 'instructor', 'email'],
  'delivery-dates':    ['serialNumber', 'promiseDeliveryDate'],
};
const MODE_REQUIRED: Record<ImportMode, string[]> = {
  'aircraft':          ['serialNumber'],
  'tasks':             ['taskNumber', 'revLevel'],
  'users':             ['username', 'badgeNumber', 'passcode', 'role'],
  'inventory':         ['kitNumber', 'poNumber'],
  'task-planning':     ['taskNumber', 'plannedHours', 'target'],
  'wo-rev':            ['woNumber', 'revLevel'],
  'tooling-certs':     ['toolId', 'toolName'],
  'employee-training': ['trainingId', 'employeeName', 'badgeNumber', 'trainingType'],
  'delivery-dates':    ['serialNumber', 'promiseDeliveryDate'],
};
const MODE_SAMPLE: Record<ImportMode, string> = {
  'aircraft':          'serialNumber,model\n',
  'tasks':             'taskNumber,revLevel\n',
  'users':             'username,badgeNumber,stampNumber,passcode,role\n',
  'inventory':         'kitNumber,poNumber,itemName,partNumber\n',
  'task-planning':     'taskNumber,revLevel,plannedHours,target,team,plannedProductivity\n',
  'wo-rev':            'woNumber,revLevel,plannedHours,target,team,aircraftNumber,plannedProductivity\nMFG-0001,Rev A,12,85.00%,5,,85.00%\n',
  'tooling-certs':     'toolId,toolName,certificationDate,expiryDate,certifiedBy\n',
  'employee-training': 'trainingId,employeeName,badgeNumber,trainingType,taskNumber,department,courseName,completionDate,expiryDate,instructor,email\n',
  'delivery-dates':    'serialNumber,promiseDeliveryDate\n1050,05-10-2026\n',
};

function modeResultKey(mode: ImportMode, r: RowResult): string | undefined {
  if (mode === 'tasks') return r.taskNumber;
  if (mode === 'users') return r.username;
  if (mode === 'aircraft') return r.serialNumber;
  if (mode === 'tooling-certs') return r.toolId;
  if (mode === 'employee-training') return r.trainingId;
  return r.key;
}

function modeLabel(m: ImportMode): string {
  if (m === 'aircraft') return '✈ Aircraft';
  if (m === 'tasks') return '📋 Tasks';
  if (m === 'users') return '👤 Users';
  if (m === 'inventory') return '📦 Inventory';
  if (m === 'task-planning') return '📊 Task Planning';
  if (m === 'wo-rev') return '🔩 WO & Rev';
  if (m === 'tooling-certs') return '🔧 Tooling Certs';
  if (m === 'delivery-dates') return '📅 Delivery Dates';
  return '🎓 Employee Training';
}

function modeNote(m: ImportMode): string {
  if (m === 'aircraft') return 'Required: serialNumber | Optional: model. Existing serial numbers are skipped.';
  if (m === 'tasks') return 'Required: taskNumber, revLevel. Existing tasks are updated; new tasks get a rev history seed row.';
  if (m === 'users') return 'Required: username, badgeNumber, passcode, role. stampNumber required for tech/inspector. Existing usernames are skipped.';
  if (m === 'inventory') return 'Required: kitNumber, poNumber. Optional: itemName, partNumber, aircraftNumber.';
  if (m === 'task-planning') return 'Required: taskNumber. Optional: plannedHours, target, revLevel, team, plannedProductivity. Template rows have no S/N.';
  if (m === 'wo-rev') return 'Required: woNumber (format: MFG-0001), revLevel. Optional: plannedHours, target, team, aircraftNumber, plannedProductivity.';
  if (m === 'tooling-certs') return 'Required: toolId, toolName. Optional: certificationDate, expiryDate, certifiedBy. Dates: MM-DD-YYYY.';
  if (m === 'delivery-dates') return 'Required: serialNumber, promiseDeliveryDate. Aircraft must already be registered. Date format: MM-DD-YYYY.';
  return 'Required: trainingId, employeeName, badgeNumber, trainingType. Optional: taskNumber, department, courseName, completionDate, expiryDate, instructor, email.';
}

function parseCsvProv(text: string): Record<string, string>[] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const lines = cleaned.trim().split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  if (lines.length < 2) return [];
  const stripQuotes = (s: string) => s.trim().replace(/^["']|["']$/g, '');
  const headers = lines[0].split(',').map(stripQuotes);
  return lines.slice(1).map((line) => {
    const vals = line.split(',').map(stripQuotes);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
    return obj;
  });
}

function downloadCsvProv(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// Provisioning uses saHeaders (super-admin token) instead of adminFetch
function provFetch(url: string, opts?: RequestInit): Promise<Response> {
  const headers = saHeaders(opts?.headers as Record<string, string> | undefined);
  return fetch(url, { ...opts, headers });
}

function ProvisioningTab() {
  const [mode, setMode] = useState<ImportMode>('aircraft');
  const [csvText, setCsvText] = useState('');
  const [preview, setPreview] = useState<Record<string, string>[]>([]);
  const [parseErr, setParseErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState('');
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  // Backfill state
  const [backfilling, setBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Snapshot state
  const [snapLabel, setSnapLabel] = useState('');
  const [snapping, setSnapping] = useState(false);
  const [snapResult, setSnapResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [snapHistoryOpen, setSnapHistoryOpen] = useState(false);
  const [snapHistoryLoading, setSnapHistoryLoading] = useState(false);
  type SnapshotHeader = { id: number; label: string; snapshotAt: string; aircraftCount: number; tasksCount: number; workOrdersCount: number; taskPlanningCount: number; teamHoursCount: number; };
  const [snapHistory, setSnapHistory] = useState<SnapshotHeader[]>([]);
  const [viewSnap, setViewSnap] = useState<{ header: SnapshotHeader; payload: unknown } | null>(null);
  const [viewLoading, setViewLoading] = useState(false);

  // BQ state
  const [bqCreating, setBqCreating] = useState(false);
  const [bqResult, setBqResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Clear state
  const [clearConfirm, setClearConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearResult, setClearResult] = useState<{ ok: boolean; message: string; counts?: Record<string, number> } | null>(null);

  function handleModeChange(m: ImportMode) {
    setMode(m); setCsvText(''); setPreview([]); setParseErr(''); setSummary(null); setSubmitErr('');
  }

  function handleCsvChange(text: string) {
    setCsvText(text); setSummary(null); setSubmitErr('');
    if (!text.trim()) { setPreview([]); setParseErr(''); return; }
    const rows = parseCsvProv(text);
    if (rows.length === 0) { setParseErr('Could not parse CSV — check the format'); setPreview([]); return; }
    const missing = MODE_REQUIRED[mode].filter((h) => !(h in rows[0]));
    if (missing.length > 0) { setParseErr(`Missing required columns: ${missing.join(', ')}`); setPreview([]); return; }
    if (rows.length > MODE_MAX_ROWS[mode]) { setParseErr(`Too many rows (${rows.length}). Max ${MODE_MAX_ROWS[mode]}.`); setPreview([]); return; }
    setParseErr(''); setPreview(rows);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => handleCsvChange(ev.target?.result as string ?? '');
    reader.readAsText(file);
    e.target.value = '';
  }

  async function handleSubmit() {
    if (preview.length === 0) return;
    setSubmitting(true); setSubmitErr(''); setSummary(null);
    try {
      const res = await provFetch(MODE_ENDPOINT[mode], {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: preview }),
      });
      const data = await res.json();
      if (!res.ok) { setSubmitErr(data.error || 'Import failed'); }
      else { setSummary(data as ImportSummary); setCsvText(''); setPreview([]); }
    } catch (err) { setSubmitErr(String(err)); }
    setSubmitting(false);
  }

  async function handleBackfill() {
    setBackfilling(true); setBackfillResult(null);
    try {
      const res = await provFetch('/api/admin/backfill-aircraft-summary', { method: 'POST' });
      const data = await res.json();
      setBackfillResult({ ok: res.ok, message: data.message || (res.ok ? 'Backfill complete.' : 'Backfill failed.') });
    } catch (err) { setBackfillResult({ ok: false, message: String(err) }); }
    setBackfilling(false);
  }

  async function handleSaveSnapshot() {
    setSnapping(true); setSnapResult(null);
    try {
      const now = new Date();
      const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      const label = snapLabel.trim() || `Baseline — ${dateStr}`;
      const r = await provFetch('/api/admin/baseline-snapshot', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label }),
      });
      const data = await r.json();
      if (r.ok) {
        setSnapResult({ ok: true, message: `Snapshot saved: "${data.label}" — ${data.counts.aircraft} aircraft, ${data.counts.tasks} tasks, ${data.counts.taskPlanning} task-planning rows.` });
        setSnapLabel('');
        if (snapHistoryOpen) loadSnapHistory();
      } else { setSnapResult({ ok: false, message: data.error || 'Snapshot failed' }); }
    } catch (err) { setSnapResult({ ok: false, message: String(err) }); }
    setSnapping(false);
  }

  async function loadSnapHistory() {
    setSnapHistoryLoading(true);
    try {
      const r = await provFetch('/api/admin/baseline-snapshot');
      if (r.ok) setSnapHistory(await r.json());
    } finally { setSnapHistoryLoading(false); }
  }

  async function handleViewSnap(header: SnapshotHeader) {
    if (viewSnap?.header.id === header.id) { setViewSnap(null); return; }
    setViewLoading(true);
    try {
      const r = await provFetch(`/api/admin/baseline-snapshot/${header.id}`);
      if (r.ok) { const d = await r.json(); setViewSnap({ header, payload: d.payload }); }
    } finally { setViewLoading(false); }
  }

  async function handleCreateBqViews() {
    setBqCreating(true); setBqResult(null);
    try {
      const res = await provFetch('/api/admin/bq-create-views', { method: 'POST' });
      const data = await res.json();
      setBqResult({ ok: res.ok, message: data.message || (res.ok ? 'Views created.' : 'Failed.') });
    } catch (err) { setBqResult({ ok: false, message: String(err) }); }
    setBqCreating(false);
  }

  async function handleClearAll() {
    setClearing(true); setClearResult(null);
    try {
      const res = await provFetch('/api/admin/clear-planning-data', { method: 'POST' });
      const data = await res.json();
      setClearResult({ ok: res.ok, message: data.message || (res.ok ? 'Done.' : 'Failed.'), counts: data.counts });
    } catch (err) { setClearResult({ ok: false, message: String(err) }); }
    setClearing(false); setClearConfirm(false);
  }

  const statusColor = (s: string) => {
    if (s === 'inserted') return 'hsl(var(--audit-success))';
    if (s === 'updated')  return 'hsl(var(--primary))';
    if (s === 'skipped')  return 'hsl(var(--muted-foreground))';
    return 'hsl(var(--audit-danger))';
  };

  const modeRows: ImportMode[][] = [
    ['aircraft', 'tasks', 'users'],
    ['inventory', 'task-planning', 'wo-rev'],
    ['tooling-certs', 'employee-training', 'delivery-dates'],
  ];
  const headers = MODE_HEADERS[mode];

  return (
    <div className="space-y-5">

      {/* ── Onboarding Order Guide ── */}
      <div className="rounded-lg p-4" style={{ background: 'hsl(var(--primary) / 0.04)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <p className="text-xs font-bold mb-2" style={{ color: 'hsl(var(--primary))' }}>📋 Client Onboarding Order</p>
        <div className="flex flex-wrap gap-2 text-[11px]" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {['1. Aircraft', '2. Backfill Dashboards', '3. Tasks', '4. Task Planning', '5. WO & Rev', '6. Users', '7. Inventory', '8. Tooling Certs', '9. Employee Training', '10. Save Baseline Snapshot'].map((step, i) => (
            <span key={i} className="px-2 py-0.5 rounded font-mono"
              style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))' }}>
              {step}
            </span>
          ))}
        </div>
        <p className="text-[11px] mt-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
          After initial import, clients manage all data through the live modules. Bulk imports are a one-time onboarding tool.
        </p>
      </div>

      {/* ── Aircraft Summary Backfill ── */}
      <div className="rounded-lg p-4" style={{ background: 'hsl(var(--primary) / 0.04)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-base">📡</span>
          <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>Backfill Dashboard Data</p>
        </div>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Seeds <code className="px-1 rounded" style={{ background: 'hsl(var(--muted))' }}>aircraft_summary</code> from the aircraft registry. Run this after importing aircraft so dashboards populate. Safe to re-run.
        </p>
        <button onClick={handleBackfill} disabled={backfilling}
          className="px-4 py-1.5 rounded text-xs font-bold transition-all"
          style={{ background: backfilling ? 'hsl(var(--primary) / 0.4)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: backfilling ? 'not-allowed' : 'pointer' }}>
          {backfilling ? 'Running…' : '📡 Backfill Dashboard Data'}
        </button>
        {backfillResult && (
          <div className="mt-2 flex items-center gap-2 text-xs font-semibold"
            style={{ color: backfillResult.ok ? 'hsl(var(--audit-success))' : 'hsl(var(--audit-danger))' }}>
            <span>{backfillResult.ok ? '✓' : '✗'}</span>
            <span>{backfillResult.message}</span>
            <button onClick={() => setBackfillResult(null)} className="ml-auto opacity-60 hover:opacity-100 text-[10px]">✕</button>
          </div>
        )}
      </div>

      {/* ── Baseline Snapshot ── */}
      <div className="rounded-lg p-4" style={{ background: 'hsl(var(--primary) / 0.04)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-base">🗂</span>
          <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>Save Baseline Snapshot</p>
          <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>Write-once · permanent history</span>
        </div>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Captures the current state of Aircraft, Tasks, Work Orders, Task Planning, and Team Hours as a permanent read-only record. Save after initial import and after any major planning revision.
        </p>
        <div className="flex flex-wrap gap-2 items-center mb-2">
          <input value={snapLabel} onChange={e => setSnapLabel(e.target.value)}
            placeholder={`Baseline — ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}`}
            className="flex-1 min-w-[200px] px-3 py-1.5 rounded text-xs border"
            style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }} />
          <button onClick={handleSaveSnapshot} disabled={snapping}
            className="px-4 py-1.5 rounded text-xs font-bold transition-all"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: snapping ? 0.6 : 1 }}>
            {snapping ? 'Saving…' : '💾 Save Baseline Snapshot'}
          </button>
          <button onClick={() => { setSnapHistoryOpen(o => !o); if (!snapHistoryOpen) loadSnapHistory(); }}
            className="px-3 py-1.5 rounded text-xs font-semibold transition-all"
            style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: snapHistoryOpen ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}>
            {snapHistoryOpen ? '▲ Hide History' : '▼ Snapshot History'}
          </button>
        </div>
        {snapResult && (
          <div className="flex items-start gap-2 rounded px-3 py-2 text-xs mb-2"
            style={{ background: snapResult.ok ? 'hsl(var(--audit-success) / 0.12)' : 'hsl(var(--audit-danger) / 0.1)', color: snapResult.ok ? 'hsl(var(--audit-success))' : 'hsl(var(--audit-danger))' }}>
            <span>{snapResult.ok ? '✓' : '✗'}</span>
            <span className="flex-1">{snapResult.message}</span>
            <button onClick={() => setSnapResult(null)} className="ml-2 opacity-60 hover:opacity-100">✕</button>
          </div>
        )}
        {snapHistoryOpen && (
          <div className="mt-2">
            {snapHistoryLoading ? (
              <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
            ) : snapHistory.length === 0 ? (
              <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No snapshots saved yet.</p>
            ) : (
              <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.15)', maxHeight: 300 }}>
                <table className="text-xs w-full border-collapse" style={{ minWidth: 640 }}>
                  <thead>
                    <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                      {['Label', 'Saved At', 'Aircraft', 'Tasks', 'WOs', 'Task Plan', 'Team Hrs', ''].map(h => (
                        <th key={h} className="px-3 py-1.5 text-left font-semibold border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {snapHistory.map((s, i) => (
                      <React.Fragment key={s.id}>
                        <tr style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.02)' }}>
                          <td className="px-3 py-1.5 border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{s.label}</td>
                          <td className="px-3 py-1.5 border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                            {new Date(s.snapshotAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </td>
                          {[s.aircraftCount, s.tasksCount, s.workOrdersCount, s.taskPlanningCount, s.teamHoursCount].map((n, ci) => (
                            <td key={ci} className="px-3 py-1.5 border-b text-center font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{n}</td>
                          ))}
                          <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                            <button onClick={() => handleViewSnap(s)} disabled={viewLoading}
                              className="px-2 py-0.5 rounded text-xs font-semibold"
                              style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: viewSnap?.header.id === s.id ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}>
                              {viewSnap?.header.id === s.id ? 'Hide' : 'View'}
                            </button>
                          </td>
                        </tr>
                        {viewSnap?.header.id === s.id && (
                          <tr>
                            <td colSpan={8} className="px-3 py-3 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', background: 'hsl(var(--background))' }}>
                              <pre className="text-xs overflow-auto rounded p-3 max-h-64"
                                style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                                {JSON.stringify(viewSnap.payload, null, 2)}
                              </pre>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── BigQuery Views ── */}
      <div className="rounded-lg p-4" style={{ background: 'hsl(var(--primary) / 0.04)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-base">☁</span>
          <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>BigQuery Views</p>
        </div>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Creates or recreates the <code className="px-1 rounded" style={{ background: 'hsl(var(--muted))' }}>task_planning_deduped</code> and <code className="px-1 rounded" style={{ background: 'hsl(var(--muted))' }}>task_planning_team_summary</code> views in BigQuery. Safe to re-run.
        </p>
        <button onClick={handleCreateBqViews} disabled={bqCreating}
          className="px-4 py-1.5 rounded text-xs font-bold transition-all"
          style={{ background: bqCreating ? 'hsl(var(--primary) / 0.4)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: bqCreating ? 'not-allowed' : 'pointer' }}>
          {bqCreating ? 'Creating…' : '☁ Create BQ Views'}
        </button>
        {bqResult && (
          <div className="mt-2 flex items-center gap-2 text-xs font-semibold"
            style={{ color: bqResult.ok ? 'hsl(var(--audit-success))' : 'hsl(var(--audit-danger))' }}>
            <span>{bqResult.ok ? '✓' : '✗'}</span>
            <span>{bqResult.message}</span>
            <button onClick={() => setBqResult(null)} className="ml-auto opacity-60 hover:opacity-100 text-[10px]">✕</button>
          </div>
        )}
      </div>

      {/* ── Clear All Planning Data ── */}
      <div className="rounded-lg p-4" style={{ background: 'hsl(var(--audit-danger) / 0.04)', border: '1px solid hsl(var(--audit-danger) / 0.3)' }}>
        <p className="text-xs font-bold mb-1" style={{ color: 'hsl(var(--audit-danger))' }}>⚠ Clear All Planning Data</p>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Wipes all rows from every import-managed table for this tenant. Aircraft registry and user accounts are untouched. Use before a fresh client data import.
        </p>
        {!clearConfirm && !clearResult && (
          <button onClick={() => setClearConfirm(true)}
            className="px-4 py-1.5 rounded text-xs font-bold"
            style={{ background: 'hsl(var(--audit-danger) / 0.12)', color: 'hsl(var(--audit-danger))', border: '1px solid hsl(var(--audit-danger) / 0.4)' }}>
            Clear All Data
          </button>
        )}
        {clearConfirm && !clearResult && (
          <div className="flex items-center gap-3">
            <p className="text-xs font-semibold" style={{ color: 'hsl(var(--audit-danger))' }}>This cannot be undone. Confirm?</p>
            <button onClick={handleClearAll} disabled={clearing}
              className="px-4 py-1.5 rounded text-xs font-bold"
              style={{ background: clearing ? 'hsl(var(--audit-danger) / 0.4)' : 'hsl(var(--audit-danger))', color: 'hsl(var(--primary-foreground))', cursor: clearing ? 'not-allowed' : 'pointer' }}>
              {clearing ? 'Clearing…' : 'Yes, Clear Everything'}
            </button>
            {!clearing && (
              <button onClick={() => setClearConfirm(false)}
                className="px-3 py-1.5 rounded text-xs font-semibold"
                style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
                Cancel
              </button>
            )}
          </div>
        )}
        {clearResult && (
          <div>
            <p className="text-xs font-semibold mb-2" style={{ color: clearResult.ok ? 'hsl(var(--audit-success))' : 'hsl(var(--audit-danger))' }}>
              {clearResult.ok ? '✓' : '✗'} {clearResult.message}
            </p>
            {clearResult.ok && clearResult.counts && (
              <div className="flex flex-wrap gap-2 mb-3">
                {Object.entries(clearResult.counts).filter(([, n]) => n > 0).map(([tbl, n]) => (
                  <span key={tbl} className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold"
                    style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
                    {tbl}: {n}
                  </span>
                ))}
              </div>
            )}
            <button onClick={() => setClearResult(null)}
              className="px-3 py-1 rounded text-xs font-semibold"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* ── Bulk CSV Import ── */}
      <div className="border-t pt-5" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
        <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>Bulk CSV Import</p>

        {/* Mode selector */}
        <div className="space-y-2 mb-4">
          {modeRows.map((group, gi) => (
            <div key={gi} className="flex flex-wrap gap-2">
              {group.map((m) => (
                <button key={m} onClick={() => handleModeChange(m)}
                  className="px-3 py-1.5 rounded text-xs font-bold tracking-wider transition-all"
                  style={{
                    background: mode === m ? 'hsl(var(--primary))' : 'transparent',
                    color:      mode === m ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                    border:     mode === m ? 'none' : '1px solid hsl(var(--primary) / 0.25)',
                  }}>
                  {modeLabel(m)}
                </button>
              ))}
            </div>
          ))}
        </div>

        {/* Mode note */}
        <div className="rounded px-3 py-2 mb-3 text-xs" style={{ background: 'hsl(var(--muted) / 0.4)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
          {modeNote(mode)}
        </div>

        {/* Sample download */}
        <button onClick={() => downloadCsvProv(MODE_SAMPLE[mode], `template-${mode}.csv`)}
          className="mb-3 px-3 py-1.5 rounded text-xs font-semibold transition-all"
          style={{ background: 'transparent', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
          ⬇ Download CSV Template
        </button>

        {/* File upload */}
        <div className="mb-3">
          <label className="block text-xs font-semibold mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Upload CSV File</label>
          <input type="file" accept=".csv,text/csv" onChange={handleFileUpload}
            className="block text-xs" style={{ color: 'hsl(var(--foreground))' }} />
        </div>

        {/* Paste area */}
        <div className="mb-3">
          <label className="block text-xs font-semibold mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Or Paste CSV</label>
          <textarea value={csvText} onChange={e => handleCsvChange(e.target.value)}
            rows={5} placeholder={`${headers.join(',')}\n...`}
            className="w-full rounded border px-3 py-2 text-xs font-mono resize-y"
            style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }} />
        </div>

        {parseErr && <p className="text-xs mb-2 font-semibold" style={{ color: 'hsl(var(--audit-danger))' }}>⚠ {parseErr}</p>}

        {/* Preview */}
        {preview.length > 0 && (
          <div className="mb-3">
            <p className="text-xs font-semibold mb-1" style={{ color: 'hsl(var(--primary))' }}>{preview.length} rows ready to import</p>
            <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: 180 }}>
              <table className="text-xs w-full border-collapse">
                <thead>
                  <tr style={{ background: 'hsl(var(--primary) / 0.1)' }}>
                    {headers.map(h => (
                      <th key={h} className="px-2 py-1.5 text-left font-semibold whitespace-nowrap border-b border-r"
                        style={{ borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.slice(0, 5).map((row, i) => (
                    <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.02)' }}>
                      {headers.map(h => (
                        <td key={h} className="px-2 py-1 border-b border-r font-mono"
                          style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{row[h] ?? ''}</td>
                      ))}
                    </tr>
                  ))}
                  {preview.length > 5 && (
                    <tr>
                      <td colSpan={headers.length} className="px-2 py-1 text-center"
                        style={{ color: 'hsl(var(--muted-foreground))' }}>
                        …and {preview.length - 5} more rows
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <button onClick={handleSubmit} disabled={submitting || preview.length === 0}
          className="px-5 py-2 rounded text-xs font-bold tracking-wider transition-all disabled:opacity-40"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          {submitting ? 'Importing…' : `Import ${preview.length > 0 ? preview.length + ' rows' : ''}`}
        </button>

        {submitErr && <p className="mt-2 text-xs font-semibold" style={{ color: 'hsl(var(--audit-danger))' }}>⚠ {submitErr}</p>}

        {/* Results */}
        {summary && (
          <div className="mt-4 rounded border p-4" style={{ borderColor: 'hsl(var(--audit-success) / 0.3)', background: 'hsl(var(--audit-success) / 0.05)' }}>
            <div className="flex gap-4 mb-3 text-xs font-bold">
              <span style={{ color: 'hsl(var(--audit-success))' }}>✓ {summary.inserted} inserted</span>
              {summary.updated !== undefined && <span style={{ color: 'hsl(var(--primary))' }}>↻ {summary.updated} updated</span>}
              <span style={{ color: 'hsl(var(--muted-foreground))' }}>— {summary.skipped} skipped</span>
              {summary.errors > 0 && <span style={{ color: 'hsl(var(--audit-danger))' }}>✗ {summary.errors} errors</span>}
            </div>
            <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--border))', maxHeight: 200 }}>
              <table className="text-xs w-full border-collapse">
                <thead>
                  <tr style={{ background: 'hsl(var(--muted) / 0.5)' }}>
                    <th className="px-3 py-1.5 text-left font-semibold border-b" style={{ borderColor: 'hsl(var(--border))' }}>Key</th>
                    <th className="px-3 py-1.5 text-left font-semibold border-b" style={{ borderColor: 'hsl(var(--border))' }}>Status</th>
                    <th className="px-3 py-1.5 text-left font-semibold border-b" style={{ borderColor: 'hsl(var(--border))' }}>Message</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.results.map((r, i) => (
                    <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--muted) / 0.2)' }}>
                      <td className="px-3 py-1 border-b font-mono" style={{ borderColor: 'hsl(var(--border))', color: 'hsl(var(--foreground))' }}>{modeResultKey(mode, r) ?? '—'}</td>
                      <td className="px-3 py-1 border-b font-bold" style={{ borderColor: 'hsl(var(--border))', color: statusColor(r.status) }}>{r.status}</td>
                      <td className="px-3 py-1 border-b" style={{ borderColor: 'hsl(var(--border))', color: 'hsl(var(--muted-foreground))' }}>{r.message ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button onClick={() => setSummary(null)} className="mt-3 px-3 py-1 rounded text-xs font-semibold"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
              ✕ Dismiss
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SuperAdminLogin({ onUnlock }: { onUnlock: (username: string) => void }) {
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error,    setError]    = useState('');
  const [loading,  setLoading]  = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const r = await fetch('/api/tenant-admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: passcode.trim() }),
      });
      const d = await r.json();
      if (!r.ok) { setError(d.message ?? 'Invalid credentials'); return; }
      if (d.token) sessionStorage.setItem(SA_TOKEN_KEY, d.token);
      onUnlock(d.username);
    } catch {
      setError('Connection error — please try again');
    } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
      <div className="w-full max-w-sm p-8 rounded-lg"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <div className="text-center mb-6">
          <div className="text-2xl mb-1">🔐</div>
          <h1 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
            <span>{tenant_admin.loginHeading}</span>
          </h1>
          <p className="text-xs mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>{tenant_admin.loginSubtitle}</span>
          </p>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <input value={username} onChange={e => setUsername(e.target.value)} required
            placeholder={tenant_admin.loginUsernamePlaceholder} autoComplete="username"
            className="px-3 py-2.5 rounded text-sm border" style={makeTextInput()} />
          <input type="password" value={passcode} onChange={e => setPasscode(e.target.value)} required
            placeholder={tenant_admin.loginPasscodePlaceholder} autoComplete="current-password"
            className="px-3 py-2.5 rounded text-sm border" style={makeTextInput()} />
          {error && (
            <p className="text-xs font-bold" style={{ color: 'hsl(var(--audit-danger))' }}>{error}</p>
          )}
          <button type="submit" disabled={loading}
            className="py-2.5 rounded text-sm font-bold mt-1 disabled:opacity-50"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            <span>{loading ? tenant_admin.loginButtonLoading : tenant_admin.loginButtonLabel}</span>
          </button>
        </form>
        <p className="text-center mt-4 text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>
          <a href="/" style={{ color: 'hsl(var(--primary))' }}>
            <span>{tenant_admin.loginBackLink}</span>
          </a>
        </p>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function TenantAdminPage() {
  const [superAdmin, setSuperAdmin] = useState<string | null>(
    () => sessionStorage.getItem(SA_SESSION_KEY)
  );
  const [tab, setTab] = useState<Tab>(
    () => (sessionStorage.getItem(SA_TAB_KEY) as Tab) ?? 'tenants'
  );

  function handleUnlock(username: string) {
    sessionStorage.setItem(SA_SESSION_KEY, username);
    setSuperAdmin(username);
  }

  function handleTab(t: Tab) {
    sessionStorage.setItem(SA_TAB_KEY, t);
    setTab(t);
  }

  function handleSignOut() {
    sessionStorage.removeItem(SA_SESSION_KEY);
    sessionStorage.removeItem(SA_TOKEN_KEY);
    sessionStorage.removeItem(SA_TAB_KEY);
    sessionStorage.removeItem(SA_IMPERSONATE);
    setSuperAdmin(null);
  }

  if (!superAdmin) return <SuperAdminLogin onUnlock={handleUnlock} />;

  const tabDefs: Record<Tab, { icon: string; label: string }> = {
    tenants:      { icon: tenant_admin.tabs.tenants.icon,      label: tenant_admin.tabs.tenants.label      },
    create:       { icon: tenant_admin.tabs.create.icon,       label: tenant_admin.tabs.create.label       },
    domains:      { icon: tenant_admin.tabs.domains.icon,      label: tenant_admin.tabs.domains.label      },
    provisioning: { icon: tenant_admin.tabs.provisioning.icon, label: tenant_admin.tabs.provisioning.label },
  };

  return (
    <>
      <Helmet>
        <title>{tenant_admin.pageTitle}</title>
        <meta name="description" content={tenant_admin.pageDescription} />
        <link rel="canonical" href="/tenant-admin" />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>
        {/* Top bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.06)' }}>
          <div className="flex items-center gap-3">
            <a href="/"
              className="flex items-center gap-1 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all"
              style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }}
              onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--muted))'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--muted) / 0.5)'; }}>
              <span>{tenant_admin.backToPortalLabel}</span>
            </a>
            <span style={{ color: 'hsl(var(--primary) / 0.3)' }}>|</span>
            <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              🔐 <span>{tenant_admin.topBarTitle}</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              👤 <span className="font-semibold" style={{ color: 'hsl(var(--primary))' }}>{superAdmin}</span>
              <span className="ml-1 px-1.5 py-0.5 rounded text-[9px] font-bold"
                style={{ background: 'hsl(var(--audit-purple) / 0.15)', color: 'hsl(var(--audit-purple))' }}>
                <span>{tenant_admin.superAdminBadge}</span>
              </span>
            </span>
            <button onClick={handleSignOut}
              className="px-2 py-1 rounded text-[10px]"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
              <span>{tenant_admin.signOutLabel}</span>
            </button>
          </div>
        </div>

        {/* Tab bar — icon + label card style */}
        <div className="flex items-stretch gap-0 border-b overflow-x-auto"
          style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.03)' }}>
          {(Object.entries(tabDefs) as [Tab, { icon: string; label: string }][]).map(([id, meta]) => {
            const isActive = tab === id;
            return (
              <button key={id} onClick={() => handleTab(id)}
                className="flex flex-col items-center justify-center gap-1 px-5 py-3 text-xs font-bold tracking-wide whitespace-nowrap transition-all relative"
                style={{
                  background:   isActive ? 'hsl(var(--background))' : 'transparent',
                  color:        isActive ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                  borderBottom: isActive ? '2px solid hsl(var(--primary))' : '2px solid transparent',
                  borderRight:  '1px solid hsl(var(--primary) / 0.1)',
                  minWidth: 90,
                }}>
                <span className="text-base leading-none">{meta.icon}</span>
                <span style={{ fontSize: 10, letterSpacing: '0.06em' }}>{meta.label}</span>
                {id === 'provisioning' && (
                  <span className="absolute top-1.5 right-1.5 px-1 py-0.5 rounded text-[8px] font-bold"
                    style={{ background: 'hsl(var(--audit-warning) / 0.2)', color: 'hsl(var(--audit-warning))', border: '1px solid hsl(var(--audit-warning) / 0.4)' }}>
                    INTERNAL
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 p-4 md:p-6 overflow-auto">
          <div className="max-w-6xl mx-auto">
            <div className="flex items-center gap-2 mb-5">
              <span className="text-lg">{tabDefs[tab].icon}</span>
              <h1 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
                <span>{tabDefs[tab].label}</span>
              </h1>
              {tab === 'provisioning' && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold"
                  style={{ background: 'hsl(var(--audit-warning) / 0.15)', color: 'hsl(var(--audit-warning))', border: '1px solid hsl(var(--audit-warning) / 0.4)' }}>
                  Internal Use Only
                </span>
              )}
              <div className="flex-1 h-px ml-2" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
            </div>

            {tab === 'tenants'      && <TenantsTab superAdmin={superAdmin} />}
            {tab === 'create'       && <CreateTenantTab superAdmin={superAdmin} onCreated={() => handleTab('tenants')} />}
            {tab === 'domains'      && <DomainsTab superAdmin={superAdmin} />}
            {tab === 'provisioning' && <ProvisioningTab />}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t text-center text-[10px]"
          style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>
          <span>{tenant_admin.footerText}</span>
        </div>
      </div>
    </>
  );
}
