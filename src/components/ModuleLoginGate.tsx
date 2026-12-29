/**
 * ModuleLoginGate
 *
 * Two-step security for all tracker modules:
 *   Step 1 — Portal session (lst_portal_user) must already exist.
 *             If missing, the user is redirected to / to log in first.
 *   Step 2 — Module-level passcode login. Stored in a module-specific
 *             sessionStorage key so each tracker has its own independent lock.
 *
 * Role enforcement per module:
 *   timesheet         → tech, admin
 *   wo-tracker        → tech, admin
 *   qa                → qa, admin
 *   receiving         → receiving, qa, admin
 *   employee-training → admin
 *
 * Usage:
 *   <ModuleLoginGate module="timesheet" onAuth={(name) => setUser(name)}>
 *     <YourTrackerContent />
 *   </ModuleLoginGate>
 */

import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'motion/react';

// ── Constants ─────────────────────────────────────────────────────────────────

export type TrackerModule = 'timesheet' | 'wo-tracker' | 'qa' | 'receiving' | 'employee-training' | 'tooling-cert' | 'inventory' | 'stockroom';

const PORTAL_SESSION_KEY = 'lst_portal_user';
const SESSION_TOKEN_KEY  = 'lst_portal_token';

const MODULE_SESSION_KEYS: Record<TrackerModule, string> = {
  'timesheet':          'lst_mod_timesheet',
  'wo-tracker':         'lst_mod_wo',
  'qa':                 'lst_mod_qa',
  'receiving':          'lst_mod_receiving',
  'employee-training':  'lst_mod_emp_training',
  'tooling-cert':       'lst_mod_tooling_cert',
  'inventory':          'lst_mod_inventory',
  'stockroom':          'lst_mod_stockroom',
};

// Roles that are always allowed per module regardless of the matrix.
// Roles NOT listed here (e.g. 'visitor', ) fall back to the
// userModuleAccess matrix check via GET /api/portal/module-access.
const ALLOWED_ROLES: Record<TrackerModule, string[]> = {
  'timesheet':          ['tech', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
  'wo-tracker':         ['tech', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
  'qa':                 ['qa', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
  'receiving':          ['receiving', 'qa', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
  'employee-training':  ['admin', 'system', 'owner', 'helpdesk', 'visitor'],
  'tooling-cert':       ['admin', 'system', 'owner', 'helpdesk', 'visitor'],
  'inventory':          ['receiving', 'qa', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
  'stockroom':          ['receiving', 'qa', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
};

// ── Role-module permission config (fetched once per page load) ───────────────
// Merges DB overrides into ALLOWED_ROLES so Admin can grant extra roles
// access to modules without a code deploy.
// Shape: { [roleKey]: { [moduleKey]: true } }
let _roleModuleConfig: Record<string, Record<string, boolean>> | null = null;
let _roleModuleConfigFetching = false;
let _roleModuleConfigPromise: Promise<void> | null = null;

async function loadRoleModuleConfig(): Promise<void> {
  if (_roleModuleConfig !== null) return;
  if (_roleModuleConfigFetching) { await _roleModuleConfigPromise; return; }
  _roleModuleConfigFetching = true;
  _roleModuleConfigPromise = (async () => {
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token');
      if (!token) { _roleModuleConfig = {}; return; }
      const res = await fetch('/api/admin/portal-config?key=role_module_permissions', {
        headers: { 'X-Portal-Token': token },
      });
      if (!res.ok) { _roleModuleConfig = {}; return; }
      const data = await res.json() as { value?: Record<string, Record<string, boolean>> };
      _roleModuleConfig = data.value ?? {};
    } catch {
      _roleModuleConfig = {};
    } finally {
      _roleModuleConfigFetching = false;
    }
  })();
  await _roleModuleConfigPromise;
}

/**
 * Returns the effective allowed roles for a module, merging DB overrides
 * into the hardcoded ALLOWED_ROLES defaults.
 * owner/system/admin are always included regardless of config.
 */
function getEffectiveAllowedRoles(mod: TrackerModule): string[] {
  // eslint-disable-next-line security/detect-object-injection
  const base = [...ALLOWED_ROLES[mod]];
  const config = _roleModuleConfig ?? {};
  // Add any role that has this module set to true in the config
  for (const [roleKey, moduleMap] of Object.entries(config)) {
    // eslint-disable-next-line security/detect-object-injection
    if (moduleMap[mod] === true && !base.includes(roleKey)) {
      base.push(roleKey);
    }
  }
  // Permanent constraint: owner/system/admin always allowed
  for (const r of ['owner', 'system', 'admin']) {
    if (!base.includes(r)) base.push(r);
  }
  return base;
}

/**
 * Check module access via the matrix for roles not in ALLOWED_ROLES.
 * Calls GET /api/portal/module-access?module=<key> with the portal token.
 */
async function checkMatrixAccess(mod: TrackerModule): Promise<boolean> {
  const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
  if (!token) return false;
  try {
    const res = await fetch(`/api/portal/module-access?module=${encodeURIComponent(mod)}`, {
      headers: { 'X-Portal-Token': token },
    });
    if (!res.ok) return false;
    const data = await res.json() as { approved?: boolean };
    return data.approved === true;
  } catch {
    return false;
  }
}

const MODULE_LABELS: Record<TrackerModule, string> = {
  'timesheet':          'Task Timesheet Tracker',
  'wo-tracker':         'WO Timesheet Tracker',
  'qa':                 'QA Tracker',
  'receiving':          'Receiving Inspection',
  'employee-training':  'Learning and Development',
  'tooling-cert':       'Tooling Cert Tracker',
  'inventory':          'Inventory Tracker',
  'stockroom':          'Stock Room',
};

const MODULE_ROLE_LABELS: Record<TrackerModule, string> = {
  'timesheet':          'Tech Access Required',
  'wo-tracker':         'Tech Access Required',
  'qa':                 'QA Access Required',
  'receiving':          'Receiving Inspector Access Required',
  'employee-training':  'Admin Access Required',
  'tooling-cert':       'Admin Access Required',
  'inventory':          'Receiving Inspector Access Required',
  'stockroom':          'Stockroom Access Required',
};

// ── Shared style helpers ──────────────────────────────────────────────────────

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const pos: Record<string, string> = {
    tl: 'top-0 left-0 border-t border-l',
    tr: 'top-0 right-0 border-t border-r',
    bl: 'bottom-0 left-0 border-b border-l',
    br: 'bottom-0 right-0 border-b border-r',
  };
  return (
    <span
      // eslint-disable-next-line security/detect-object-injection
      className={`absolute w-4 h-4 ${pos[corner]}`}
      style={{ borderColor: 'hsl(var(--primary))' }}
    />
  );
}

function onInputFocus(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary))';
  e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
}
function onInputBlur(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
  e.currentTarget.style.boxShadow = 'none';
}

const labelClass = 'text-[10px] tracking-[0.25em] uppercase font-mono';
const fieldClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';

// ── Module icon per tracker ───────────────────────────────────────────────────

function ModuleIcon({ mod }: { mod: TrackerModule }) {
  if (mod === 'timesheet') return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
  if (mod === 'wo-tracker') return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
  if (mod === 'qa') return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
    </svg>
  );
  // receiving
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z" />
      <path d="M16 3H8a2 2 0 00-2 2v2h12V5a2 2 0 00-2-2z" />
    </svg>
  );
}

// ── Step 1 redirect screen (no portal session) ────────────────────────────────

function PortalRequired({ mod }: { mod: TrackerModule }) {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'hsl(var(--background))' }}>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' as const }}
        className="w-full max-w-sm"
      >
        <div className="relative rounded-sm p-8 text-center" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
          <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />

          {/* Back button — top left, always visible including mobile */}
          <button
            type="button"
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="absolute top-4 left-4 flex items-center gap-1.5 text-[10px] font-mono tracking-[0.15em] uppercase transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
            Workspace
          </button>

          <div className="w-10 h-10 rounded-sm flex items-center justify-center mx-auto mb-4 mt-4" style={{ background: 'hsl(var(--portal-status-amber) / 0.12)', border: '1px solid hsl(var(--portal-status-amber) / 0.3)' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--portal-status-amber))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0110 0v4" />
            </svg>
          </div>
          <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-2" style={{ color: 'hsl(var(--portal-status-amber))' }}>Workspace Login Required</p>
          {/* eslint-disable-next-line security/detect-object-injection */}
          <h2 className="text-base font-semibold mb-1" style={{ color: 'hsl(var(--foreground))' }}>{MODULE_LABELS[mod]}</h2>
          <p className="text-xs font-mono mb-6" style={{ color: 'hsl(var(--muted-foreground))' }}>
            You must log in to the workspace first before accessing this module.
          </p>
          {/* eslint-disable-next-line security/detect-object-injection */}
          <button
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="w-full py-2.5 rounded-sm text-sm font-semibold tracking-widest uppercase transition-all duration-150"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
          >
            Go to Workspace
          </button>
        </div>
      </motion.div>
    </div>
  );
}

// ── Step 2: Module login form ─────────────────────────────────────────────────

interface ModuleLoginFormProps {
  mod: TrackerModule;
  onAuth: (username: string, role: string, stampNumber: string) => void;
}

function ModuleLoginForm({ mod, onAuth }: ModuleLoginFormProps) {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passcodeRef = useRef<HTMLInputElement>(null);

  // Defer focus by one frame so the input is fully painted before the browser
  // hands it focus — prevents the OS-level "grayed/disabled" visual glitch that
  // autoFocus can trigger when the component mounts mid-transition.
  // Always focus username — all users type their own credentials fresh.
  useEffect(() => {
    const id = setTimeout(() => {
      usernameRef.current?.focus();
    }, 50);
    return () => clearTimeout(id);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!username.trim()) { setError('Username required.'); return; }
    if (!passcode) { setError('Passcode required.'); return; }
    setLoading(true);
    const loginUsername = username.trim();
    try {
      const res = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUsername, passcode: passcode.trim() }),
      });
      const data = await res.json() as { ok?: boolean; error?: string; role?: string; username?: string; stampNumber?: string | null };
      if (!res.ok || !data.ok) throw new Error(data.error || 'Invalid passcode');

      const role = (data.role ?? '').toLowerCase();

      // Portal role is always authoritative for visitor/demo — a visitor who somehow
      // authenticates with a tech/admin passcode must still be treated as read-only.
      const portalRole = (sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase();
      const effectiveRole = ['visitor', ].includes(portalRole) ? portalRole : role;

      // Load DB config overrides (cached after first call)
      await loadRoleModuleConfig();
      const allowed = getEffectiveAllowedRoles(mod);

      if (!allowed.includes(effectiveRole)) {
        // Role not in the hardcoded list or DB config — check the userModuleAccess matrix
        const matrixApproved = await checkMatrixAccess(mod);
        if (!matrixApproved) {
          // eslint-disable-next-line security/detect-object-injection
          throw new Error(`${MODULE_ROLE_LABELS[mod]} — your role (${role || 'unknown'}) does not have access.`);
        }
      }

      const stamp = data.stampNumber ?? '';

      // Store module session
      // eslint-disable-next-line security/detect-object-injection
      sessionStorage.setItem(MODULE_SESSION_KEYS[mod], JSON.stringify({ username: (data.username ?? '').toLowerCase(), role: effectiveRole }));
      onAuth((data.username ?? loginUsername).toLowerCase(), effectiveRole, stamp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'hsl(var(--background))' }}>
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' as const }}
        className="w-full max-w-sm"
      >
        <div className="relative rounded-sm p-8" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
          <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />

          {/* Back to workspace */}
          <button
            type="button"
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="flex items-center gap-1.5 mb-5 text-[10px] font-mono tracking-[0.15em] uppercase transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
            Workspace
          </button>

          {/* Step indicator */}
          <div className="flex items-center gap-2 mb-6">
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold" style={{ background: 'hsl(var(--portal-status-green))', color: 'hsl(var(--pure-white))' }}>✓</span>
              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>WORKSPACE</span>
            </div>
            <div className="flex-1 h-px" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold" style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>2</span>
              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>MODULE</span>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2 mb-7">
            <div className="w-10 h-10 rounded-sm flex items-center justify-center mb-1" style={{ background: 'hsl(var(--primary) / 0.12)', border: '1px solid hsl(var(--primary) / 0.3)' }}>
              <ModuleIcon mod={mod} />
            </div>
            <h1 className="text-base font-semibold tracking-wide text-center" style={{ color: 'hsl(var(--foreground))' }}>
              {/* eslint-disable-next-line security/detect-object-injection */}
              {MODULE_LABELS[mod]}
            </h1>
            <p className="text-[10px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {/* eslint-disable-next-line security/detect-object-injection */}
              {MODULE_ROLE_LABELS[mod]}
            </p>
          </div>

          // eslint-disable-next-line security/detect-object-injection
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
                Username
              // eslint-disable-next-line security/detect-object-injection
              </label>
              <input
                ref={usernameRef}
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Your username"
                className={fieldClass}
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                onFocus={onInputFocus}
                onBlur={onInputBlur}
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Module Passcode</label>
              <input
                ref={passcodeRef}
                type="text"
                inputMode="numeric"
                value={passcode}
                onChange={e => setPasscode(e.target.value)}
                placeholder="000000"
                className={fieldClass}
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                onFocus={onInputFocus}
                onBlur={onInputBlur}
                autoComplete="new-password"
              />
            </div>

            {error && (
              <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 py-2.5 rounded-sm text-sm font-semibold tracking-widest uppercase transition-all duration-150"
              style={{ background: loading ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
            >
              {loading ? 'Verifying…' : 'Enter Module'}
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

interface ModuleLoginGateProps {
  module: TrackerModule;
  /** Called once both steps pass. Receives the authenticated username, role, and stamp number. */
  onAuth: (username: string, role: string, stampNumber: string) => void;
  children: React.ReactNode;
}

/**
 * Wraps a tracker page with two-step auth.
 * Renders children only when both steps are satisfied.
 * Exposes a `clearModuleSession(mod)` helper for lock buttons.
 */
export default function ModuleLoginGate({ module: mod, onAuth, children }: ModuleLoginGateProps) {
  const [portalUser, setPortalUser] = useState<string | null>(null);
  const [moduleAuthed, setModuleAuthed] = useState(false);
  const [ready, setReady] = useState(false);



  useEffect(() => {
    // SSR-safe: read sessionStorage only on client
    const portal = sessionStorage.getItem(PORTAL_SESSION_KEY);
    setPortalUser(portal);

    if (portal) {
      // Portal role is always authoritative.
      // - visitor/demo: force read-only regardless of what the cached module session says.
      // - Any other role (admin, tech, qa, etc.): the cached module session must belong to
      //   the SAME user AND carry a non-visitor/demo role. If the cached session was written
      //   by a different user (e.g. previous visitor login), discard it and force re-auth so
      //   the real role is resolved fresh from the DB.
      const portalRole = (sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase();
      const isReadOnlyPortal = ['visitor'].includes(portalRole);
      const isSuperuser = ['owner', 'system', 'admin'].includes(portalRole);

      // Superuser (owner/system/admin): bypass ALL module gates — no passcode, no cached
      // session check. Write a module session so navigating back also skips the gate.
      if (isSuperuser) {
        // eslint-disable-next-line security/detect-object-injection
        sessionStorage.setItem(MODULE_SESSION_KEYS[mod], JSON.stringify({ username: portal.toLowerCase(), role: portalRole }));
        setModuleAuthed(true);
        onAuth(portal.toLowerCase(), portalRole, '');
        setReady(true);
        return;
      }

      // Visitor/demo: bypass the module passcode gate entirely — no cached session needed.
      // Write a module session so subsequent navigations also skip the gate.
      // eslint-disable-next-line security/detect-object-injection
      if (isReadOnlyPortal && ALLOWED_ROLES[mod].includes(portalRole)) {
        // eslint-disable-next-line security/detect-object-injection
        sessionStorage.setItem(MODULE_SESSION_KEYS[mod], JSON.stringify({ username: portal.toLowerCase(), role: portalRole }));
        setModuleAuthed(true);
        onAuth(portal.toLowerCase(), portalRole, '');
        setReady(true);
        return;
      }

      // eslint-disable-next-line security/detect-object-injection
      const raw = sessionStorage.getItem(MODULE_SESSION_KEYS[mod]);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as { username: string; role: string };
          const cachedRole = (parsed.role ?? '').toLowerCase();

          // If the portal user is visitor/demo, always use that role (read-only).
          // If the portal user is privileged, only restore the session if the cached
          // role is also privileged (not visitor/demo). A mismatch means the cache
          // belongs to a previous session — discard it and show the module login form.
          const isCachedReadOnly = ['visitor', ].includes(cachedRole);

          if (isReadOnlyPortal) {
            // Visitor/demo: restore with the portal role (enforces read-only)
            const role = portalRole;
            // eslint-disable-next-line security/detect-object-injection
            const allowed = ALLOWED_ROLES[mod];
            if (allowed.includes(role)) {
              setModuleAuthed(true);
              const currentPortalUser = (sessionStorage.getItem(PORTAL_SESSION_KEY) ?? parsed.username).toLowerCase();
              onAuth(currentPortalUser, role, '');
            }
          } else if (!isCachedReadOnly) {
            // Privileged portal user + privileged cached role — safe to restore ONLY if
            // the cached session belongs to the same portal user. A mismatch means a
            // different user left a stale module session; discard it and show the login form.
            const currentPortalUser = (sessionStorage.getItem(PORTAL_SESSION_KEY) ?? '').toLowerCase();
            const cachedUsername = (parsed.username ?? '').toLowerCase();
            if (currentPortalUser && cachedUsername && currentPortalUser !== cachedUsername) {
              // Stale session from a different user — clear it and fall through to login form
              // eslint-disable-next-line security/detect-object-injection
              sessionStorage.removeItem(MODULE_SESSION_KEYS[mod]);
              setReady(true);
              return;
            }
            const role = cachedRole;
            // eslint-disable-next-line security/detect-object-injection
            const allowed = ALLOWED_ROLES[mod];
            if (allowed.includes(role)) {
              setModuleAuthed(true);
              onAuth(currentPortalUser || cachedUsername, role, '');
            } else {
              // Role not in hardcoded list — verify matrix access before restoring session
              checkMatrixAccess(mod).then((matrixApproved) => {
                if (matrixApproved) {
                  setModuleAuthed(true);
                  onAuth(currentPortalUser || cachedUsername, role, '');
                }
                setReady(true);
              }).catch(() => setReady(true));
              return; // setReady called inside the async branch above
            }
          } else {
            // Privileged portal user but cached role is visitor/demo — stale cache.
            // Discard it so the module login form shows and the real role is resolved.
            // eslint-disable-next-line security/detect-object-injection
            sessionStorage.removeItem(MODULE_SESSION_KEYS[mod]);
          }
        } catch { /* invalid JSON — re-auth */ }
      } else {
        // No cached module session — check if this portal user has pre-approval via the
        // admin matrix. If they do, bypass the module passcode gate entirely and write a
        // module session so subsequent navigations also skip the gate.
        // This is the normal path for a tech who was pre-approved on the Admin Users page.
        const currentPortalUser = portal.toLowerCase();
        // eslint-disable-next-line security/detect-object-injection
        const allowed = ALLOWED_ROLES[mod];
        if (allowed.includes(portalRole)) {
          // Role is in the hardcoded allow list — bypass immediately.
          // eslint-disable-next-line security/detect-object-injection
          sessionStorage.setItem(MODULE_SESSION_KEYS[mod], JSON.stringify({ username: currentPortalUser, role: portalRole }));
          setModuleAuthed(true);
          onAuth(currentPortalUser, portalRole, '');
          setReady(true);
          return;
        }
        // Role not in hardcoded list — check the admin matrix.
        checkMatrixAccess(mod).then((matrixApproved) => {
          if (matrixApproved) {
            // eslint-disable-next-line security/detect-object-injection
            sessionStorage.setItem(MODULE_SESSION_KEYS[mod], JSON.stringify({ username: currentPortalUser, role: portalRole }));
            setModuleAuthed(true);
            onAuth(currentPortalUser, portalRole, '');
          }
          setReady(true);
        }).catch(() => setReady(true));
        return; // setReady called inside the async branch above
      }
    }
    setReady(true);
  // onAuth is stable per render; intentionally omitted from deps to avoid loops
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mod]);

  if (!ready) return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--background))' }} />
  );

  // Step 1 failed — no portal session
  if (!portalUser) return <PortalRequired mod={mod} />;

  // Step 2 pending — module not yet unlocked
  if (!moduleAuthed) {
    return (
      <ModuleLoginForm
        mod={mod}
        onAuth={(username, role, stamp) => {
          setModuleAuthed(true);
          onAuth(username, role, stamp);
        }}
      />
    );
  }

  // Both steps passed — render the tracker
  return <>{children}</>;
}

/** Call from a tracker's lock/logout button to clear the module session. */
export function clearModuleSession(mod: TrackerModule): void {
  // eslint-disable-next-line security/detect-object-injection
  sessionStorage.removeItem(MODULE_SESSION_KEYS[mod]);
}
