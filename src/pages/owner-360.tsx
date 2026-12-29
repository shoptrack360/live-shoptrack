/**
 * /owner-360 — Owner Portal
 *
 * Completely separate from the shop-floor /admin panel.
 * Accessible only with super_admin credentials.
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import React from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { tenant_admin } from 'virtual:content';

// ── Session keys ──────────────────────────────────────────────────────────────
export const SA_SESSION_KEY = 'sa_user';
export const SA_TOKEN_KEY   = 'sa_token';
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
  contact_email:   string | null;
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

type Tab = 'tenants' | 'create' | 'domains';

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
  // eslint-disable-next-line security/detect-object-injection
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
  const [editEmailId, setEditEmailId] = useState<number | null>(null);
  const [editEmailVal, setEditEmailVal] = useState('');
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

  async function saveEmail(t: Tenant) {
    await fetch(`/api/tenant-admin/tenants/${t.id}`, {
      method: 'PUT',
      headers: saHeaders({ 'X-Portal-User': superAdmin }),
      body: JSON.stringify({ contact_email: editEmailVal.trim() || null }),
    });
    setEditEmailId(null);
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
                {tbl.columns.map((h: string) => (
                  <th key={h} style={makeTableCell({ fontWeight: 700, fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'hsl(var(--muted-foreground))' })}>
                    <span>{h}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tenants.length === 0 && (
                <tr>
                  <td colSpan={10} style={makeTableCell({ textAlign: 'center', padding: 24, color: 'hsl(var(--muted-foreground))' })}>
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
                    {/* Email column */}
                    <td style={makeTableCell({ fontSize: 11 })}>
                      {editEmailId === t.id ? (
                        <div className="flex gap-1 items-center">
                          <input
                            type="email"
                            value={editEmailVal}
                            onChange={e => setEditEmailVal(e.target.value)}
                            className="px-2 py-0.5 rounded text-[11px] border"
                            style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--primary) / 0.4)', width: 160 }}
                            placeholder="email@domain.com"
                            onKeyDown={e => { if (e.key === 'Enter') void saveEmail(t); if (e.key === 'Escape') setEditEmailId(null); }}
                            autoFocus
                          />
                          <button onClick={() => void saveEmail(t)}
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold"
                            style={{ background: 'hsl(var(--audit-success) / 0.15)', color: 'hsl(var(--audit-success))', border: '1px solid hsl(var(--audit-success) / 0.3)' }}>✓</button>
                          <button onClick={() => setEditEmailId(null)}
                            className="px-1.5 py-0.5 rounded text-[10px]"
                            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>✕</button>
                        </div>
                      ) : (
                        <button
                          onClick={() => { setEditEmailId(t.id); setEditEmailVal(t.contact_email ?? ''); }}
                          className="text-left max-w-[160px] truncate block"
                          style={{ color: t.contact_email ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))', fontSize: 11, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                          title={t.contact_email ?? 'Click to set email'}>
                          {t.contact_email ?? <span style={{ fontStyle: 'italic' }}>—</span>}
                        </button>
                      )}
                    </td>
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
    contactEmail: '',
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
        body: JSON.stringify({ ...form, itar_controlled: form.itarControlled, contact_email: form.contactEmail.trim() || null }),
      });
      const d = await r.json();
      if (!r.ok) { setError(d.message ?? d.error ?? 'Failed'); return; }
      setSuccess(`Tenant "${form.name}" created (ID ${d.tenantId}, slug: ${d.slug})`);
      setForm({ name: '', slug: '', plan: 'starter', ownerUsername: '', ownerBadge: '', ownerPasscode: '', itarControlled: false, contactEmail: '' });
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
            Contact &amp; Owner
          </div>
          <div className="flex flex-col gap-3">
            <div>
              <label style={makeFormLabel()}><span>Contact Email</span></label>
              <input
                type="email"
                value={form.contactEmail}
                onChange={e => setForm(f => ({ ...f, contactEmail: e.target.value }))}
                className="px-3 py-2 rounded text-sm border"
                style={makeTextInput()}
                placeholder="tenant@shoptrack360.com"
              />
            </div>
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

// ── Super-Admin Login Gate ────────────────────────────────────────────────────
function SuperAdminLogin({ onUnlock }: { onUnlock: (username: string) => void }) {
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res  = await fetch('/api/tenant-admin/auth', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ username: username.trim(), passcode: passcode.trim() }),
      });
      const data = await res.json() as { ok?: boolean; token?: string; username?: string; error?: string; message?: string };
      if (!res.ok || !data.ok) {
        setError(data.message ?? 'Invalid credentials');
      } else {
        sessionStorage.setItem(SA_TOKEN_KEY, data.token ?? '');
        onUnlock(data.username ?? username.trim());
      }
    } catch {
      setError('Network error — please try again');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4"
      style={{ background: 'hsl(var(--background))' }}>
      <div className="w-full max-w-sm rounded-xl border p-8"
        style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.25)' }}>

        <div className="text-center mb-6">
          <div className="text-3xl mb-2">🏢</div>
          <h1 className="text-lg font-bold" style={{ color: 'hsl(var(--foreground))' }}>
            Owner 360 Portal
          </h1>
          <p className="text-xs mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Super-admin access only
          </p>
        </div>

        <form onSubmit={(e) => { void handleSubmit(e); }} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1"
              style={{ color: 'hsl(var(--muted-foreground))' }}>
              Username
            </label>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-md border px-3 py-2 text-sm font-mono"
              style={{
                background:   'hsl(var(--input))',
                borderColor:  'hsl(var(--border))',
                color:        'hsl(var(--foreground))',
                outline:      'none',
              }}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1"
              style={{ color: 'hsl(var(--muted-foreground))' }}>
              Passcode
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className="w-full rounded-md border px-3 py-2 text-sm font-mono"
              style={{
                background:  'hsl(var(--input))',
                borderColor: 'hsl(var(--border))',
                color:       'hsl(var(--foreground))',
                outline:     'none',
              }}
              required
            />
          </div>

          {error && (
            <p className="text-xs font-semibold rounded px-3 py-2"
              style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md py-2 text-sm font-bold"
            style={{
              background: loading ? 'hsl(var(--muted))' : 'hsl(var(--primary))',
              color:      loading ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary-foreground))',
              cursor:     loading ? 'not-allowed' : 'pointer',
            }}>
            {loading ? 'Authenticating…' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function TenantAdminPage() {
  const [superAdmin, setSuperAdmin] = useState<string | null>(
    () => sessionStorage.getItem(SA_SESSION_KEY)
  );
  const [tab, setTab] = useState<Tab>(() => {
    const saved = sessionStorage.getItem(SA_TAB_KEY) as Tab;
    return (['tenants', 'create', 'domains'] as Tab[]).includes(saved) ? saved : 'tenants';
  });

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
    tenants: { icon: tenant_admin.tabs.tenants.icon, label: tenant_admin.tabs.tenants.label },
    create:  { icon: tenant_admin.tabs.create.icon,  label: tenant_admin.tabs.create.label  },
    domains: { icon: tenant_admin.tabs.domains.icon, label: tenant_admin.tabs.domains.label },
  };

  return (
    <>
      <Helmet>
        <title>{tenant_admin.pageTitle}</title>
        <meta name="description" content={tenant_admin.pageDescription} />
        <link rel="canonical" href="/owner-360" />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>
        {/* Top bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.06)' }}>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
              className="flex items-center gap-1 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all"
              style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--muted))'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--muted) / 0.5)'; }}>
              <span>{tenant_admin.backToPortalLabel}</span>
            </button>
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

              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 p-4 md:p-6 overflow-auto">
          <div className="max-w-6xl mx-auto">
            <div className="flex items-center gap-2 mb-5">
              {/* eslint-disable-next-line security/detect-object-injection */}
              <span className="text-lg">{tabDefs[tab].icon}</span>
              <h1 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
                {/* eslint-disable-next-line security/detect-object-injection */}
                <span>{tabDefs[tab].label}</span>
              </h1>

              <div className="flex-1 h-px ml-2" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
            </div>

            {tab === 'tenants' && <TenantsTab superAdmin={superAdmin} />}
            {tab === 'create'  && <CreateTenantTab superAdmin={superAdmin} onCreated={() => handleTab('tenants')} />}
            {tab === 'domains' && <DomainsTab superAdmin={superAdmin} />}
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

// ── Embedded variant (no page chrome) — used by Admin Developer tab ───────────
export function OwnerPortalEmbed() {
  const navigate = useNavigate();
  const [superAdmin, setSuperAdmin] = useState<string | null>(
    () => sessionStorage.getItem(SA_SESSION_KEY)
  );
  const [tab, setTab] = useState<Tab>(() => {
    const saved = sessionStorage.getItem(SA_TAB_KEY) as Tab;
    return (['tenants', 'create', 'domains'] as Tab[]).includes(saved) ? saved : 'tenants';
  });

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
    tenants: { icon: tenant_admin.tabs.tenants.icon, label: tenant_admin.tabs.tenants.label },
    create:  { icon: tenant_admin.tabs.create.icon,  label: tenant_admin.tabs.create.label  },
    domains: { icon: tenant_admin.tabs.domains.icon, label: tenant_admin.tabs.domains.label },
  };

  return (
    <div className="flex flex-col rounded-xl overflow-hidden"
      style={{ border: '1px solid hsl(var(--primary) / 0.2)' }}>

      {/* Sub-tab bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b"
        style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.04)' }}>
        <div className="flex items-center gap-1">
          {(Object.entries(tabDefs) as [Tab, { icon: string; label: string }][]).map(([id, meta]) => (
            <button key={id} onClick={() => handleTab(id)}
              className="px-3 py-1.5 rounded text-[11px] font-bold tracking-wider whitespace-nowrap transition-all"
              style={{
                background: tab === id ? 'hsl(var(--primary))' : 'transparent',
                color:      tab === id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                border:     tab === id ? 'none' : '1px solid hsl(var(--primary) / 0.2)',
              }}>
              {meta.icon} {meta.label}
            </button>
          ))}
        </div>
        <button onClick={handleSignOut}
          className="text-[10px] px-2 py-1 rounded font-mono"
          style={{ background: 'hsl(var(--muted) / 0.5)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
          <span>{tenant_admin.signOutLabel}</span>
        </button>
      </div>

      {/* Content */}
      <div className="p-4">
        <div className="flex items-center gap-2 mb-4">
          {/* eslint-disable-next-line security/detect-object-injection */}
          <span className="text-base">{tabDefs[tab].icon}</span>
          <h2 className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
            {/* eslint-disable-next-line security/detect-object-injection */}
            <span>{tabDefs[tab].label}</span>
          </h2>
          <div className="flex-1 h-px ml-2" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
        </div>
        {tab === 'tenants' && <TenantsTab superAdmin={superAdmin} />}
        // eslint-disable-next-line security/detect-object-injection
        {tab === 'create'  && <CreateTenantTab superAdmin={superAdmin} onCreated={() => handleTab('tenants')} />}
        {tab === 'domains' && <DomainsTab superAdmin={superAdmin} />}
      </div>

      {/* Footer */}
      <div className="px-4 py-2 border-t text-center text-[10px]"
        style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>
        <span>{tenant_admin.footerText}</span>
      </div>
    </div>
  );
}
