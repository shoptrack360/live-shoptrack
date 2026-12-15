/**
 * NcrWorkflow — 6-step NCR form for a single NCR record.
 * Handles both shop (ShopNcr) and receiving (RecNcr) types.
 *
 * Section locking: once a step is signed it is permanently locked.
 * Role gates (admin/owner/system may sign any step):
 *   Step 1 — inspector
 *   Step 2 — manufacturing_engineer
 *   Step 3 — mrb_engineer
 *   Step 4 — manufacturing_engineer
 *   Step 5 — tech
 *   Step 6 — qa | inspector
 */
import { useState, useRef } from 'react';
import type { NcrSession, NcrType, ShopNcr, RecNcr, AnyNcr } from './types';
import {
  NC_TYPES, SEVERITIES, DISPOSITIONS, ROOT_CAUSE_CATEGORIES,
  statusColor, statusLabel, formatDT, getNcrNumber,
} from './types';
import { openPrintView } from './NcrPrintView';

interface Props {
  ncr: AnyNcr;
  ncrType: NcrType;
  session: NcrSession;
  onRefresh: (updated: AnyNcr) => void;
  onSupersede: () => void;
}

// admin, owner, and system are included in every step — they authenticate through
// NcrLogin like all other roles and may sign any step.
// Must stay in sync with STEP_ROLE_GATES in src/server/api/ncr/workflow/[id]/sign/PUT.ts.
// Backend enforces this from the authenticated NCR session — this is UI-only gating.
const STEP_ROLE_GATES: Record<number, string[]> = {
  1: ['inspector', 'admin', 'owner', 'system'],
  2: ['manufacturing_engineer', 'admin', 'owner', 'system'],
  3: ['mrb_engineer', 'admin', 'owner', 'system'],
  4: ['manufacturing_engineer', 'admin', 'owner', 'system'],
  5: ['tech', 'admin', 'owner', 'system'],
  6: ['qa', 'inspector', 'admin', 'owner', 'system'],
};

const STEP_LABELS: Record<number, string> = {
  1: 'Description',
  2: 'Mfg Eng',
  3: 'MRB Eng',
  4: 'Mfg Plan',
  5: 'Correction',
  6: 'QA Appr',
};

const STEP_ROLE_LABELS: Record<number, string> = {
  1: 'Inspector',
  2: 'Manufacturing Engineer',
  3: 'MRB Engineer',
  4: 'Manufacturing Engineer',
  5: 'Technician',
  6: 'QA',
};

// ── Colour helpers ────────────────────────────────────────────────────────────
function stepActiveColor(step: number): string {
  if (step === 1) return 'hsl(var(--portal-status-red))';       // Description  — Red
  if (step === 2) return 'hsl(var(--metrics-chart-orange))';    // Mfg Eng      — Orange
  if (step === 3) return 'hsl(var(--portal-status-amber))';     // MRB Eng      — Amber
  if (step === 4) return 'hsl(var(--metrics-chart-teal))';      // Mfg Plan     — Teal
  if (step === 5) return 'hsl(var(--metrics-chart-purple))';   // Correction   — Purple
  return 'hsl(var(--portal-status-green))';                     // QA Appr      — Green
}

function stepSignedColor(step: number): string {
  if (step === 1) return 'hsl(var(--portal-status-red))';
  if (step === 2) return 'hsl(var(--metrics-chart-orange))';
  if (step === 3) return 'hsl(var(--portal-status-amber))';
  if (step === 4) return 'hsl(var(--metrics-chart-teal))';
  if (step === 5) return 'hsl(var(--metrics-chart-purple))';
  return 'hsl(var(--portal-status-green))';
}

// ── Stable sub-components (defined OUTSIDE the main component) ────────────────

function SectionHeader({
  step, label, roleLabel, signed, signedBy, signedAt, color,
}: {
  step: number; label: string; roleLabel: string;
  signed: boolean; signedBy: string | null; signedAt: string | null; color: string;
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 rounded-t-lg"
      style={{ background: color }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-white font-bold text-sm shrink-0">Step {step}</span>
        <span className="text-white text-sm opacity-90 truncate">— {label}</span>
        <span className="text-white text-xs opacity-70 hidden sm:inline shrink-0">({roleLabel})</span>
      </div>
      {signed && (
        <div className="text-white text-xs opacity-90 flex items-center gap-1.5 shrink-0">
          <span className="font-semibold">✓ {signedBy}</span>
          <span className="opacity-70 hidden sm:inline">{formatDT(signedAt)}</span>
        </div>
      )}
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {label}
      </label>
      {children}
    </div>
  );
}

function ReadonlyField({ value }: { value: string | null | undefined }) {
  return (
    <div
      className="rounded px-3 py-2 text-sm"
      style={{
        background: 'hsl(var(--muted) / 0.5)',
        color: 'hsl(var(--foreground))',
        border: '1px solid hsl(var(--border) / 0.2)',
        minHeight: '36px',
      }}
    >
      {value ?? '—'}
    </div>
  );
}

function inputStyle(locked: boolean): React.CSSProperties {
  return {
    background: locked ? 'hsl(var(--muted) / 0.5)' : 'hsl(var(--background))',
    border: '1px solid hsl(var(--border) / 0.4)',
    color: 'hsl(var(--foreground))',
    borderRadius: '4px',
    padding: '6px 10px',
    fontSize: '13px',
    width: '100%',
    outline: 'none',
  };
}

function selectStyle(locked: boolean): React.CSSProperties {
  return { ...inputStyle(locked), cursor: locked ? 'default' : 'pointer' };
}

function textareaStyle(locked: boolean): React.CSSProperties {
  return { ...inputStyle(locked), minHeight: '80px', resize: 'vertical' as const };
}

// ── Section wrapper ───────────────────────────────────────────────────────────
function Section({
  step, ncr, isSuperseded, children,
}: {
  step: number;
  ncr: AnyNcr;
  isSuperseded: boolean;
  children: React.ReactNode;
}) {
  const signed = !!(ncr as unknown as Record<string, unknown>)[`step${step}SignedBy`];
  const active = ncr.currentStep === step && !isSuperseded;

  let color: string;
  if (signed) color = stepSignedColor(step);
  else if (active) color = stepActiveColor(step);
  else color = 'hsl(var(--muted))';

  const signedBy = (ncr as unknown as Record<string, string | null>)[`step${step}SignedBy`];
  const signedAt = (ncr as unknown as Record<string, string | null>)[`step${step}SignedAt`];

  return (
    <div
      className="rounded-lg mb-4 overflow-hidden"
      style={{
        border: active ? `1px solid ${color}` : '1px solid hsl(var(--border) / 0.2)',
        opacity: !signed && !active ? 0.55 : 1,
      }}
    >
      <SectionHeader
        step={step}
        // eslint-disable-next-line security/detect-object-injection
        label={STEP_LABELS[step]}
        // eslint-disable-next-line security/detect-object-injection
        roleLabel={STEP_ROLE_LABELS[step]}
        signed={signed}
        signedBy={signedBy ?? null}
        signedAt={signedAt ?? null}
        color={signed ? stepSignedColor(step) : color}
      />
      <div className="p-4" style={{ background: 'hsl(var(--card))' }}>
        {children}
      </div>
    </div>
  );
}

// ── Sign button ───────────────────────────────────────────────────────────────
/**
 * ReAuthModal — stamp number re-verification for Steps 5 & 6.
 * Hits /api/ncr/sign-verify with the current username + stamp number.
 * On success calls onVerified with the confirmed stamp number.
 *
 * Uses a dedicated endpoint + limiter — does NOT share the login rate-limit bucket.
 */
function ReAuthModal({
  username,
  stepLabel,
  onVerified,
  onCancel,
}: {
  username: string;
  stepLabel: string;
  onVerified: (stampNumber: string | null) => void;
  onCancel: () => void;
}) {
  const [stampNumber, setStampNumber] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!stampNumber.trim()) { setError('Stamp number required'); return; }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/ncr/sign-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, stampNumber: stampNumber.trim() }),
      });
      const data = await res.json() as { ok?: boolean; stampNumber?: string | null; error?: string; message?: string };
      if (!res.ok || !data.ok) {
        setError(data.message ?? data.error ?? 'Stamp number does not match');
        setStampNumber('');
        inputRef.current?.focus();
        return;
      }
      onVerified(data.stampNumber ?? null);
    } catch {
      setError('Network error — please try again');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="mt-4 rounded-lg p-4 flex flex-col gap-3"
      style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--primary) / 0.35)' }}
    >
      <p className="text-sm font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
        Enter your stamp number to sign{' '}
        <span style={{ color: 'hsl(var(--primary))' }}>{stepLabel}</span>
      </p>
      <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
        Signing as <strong>{username}</strong>. This action is permanent and cannot be undone.
      </p>
      <form onSubmit={handleVerify} className="flex flex-col gap-2">
        <input
          ref={inputRef}
          type="text"
          autoComplete="off"
          autoFocus
          placeholder="Stamp number"
          value={stampNumber}
          onChange={e => setStampNumber(e.target.value)}
          className="rounded px-3 py-2 text-sm outline-none w-full max-w-xs font-mono tracking-widest"
          style={{
            background: 'hsl(var(--background))',
            border: '1px solid hsl(var(--border) / 0.5)',
            color: 'hsl(var(--foreground))',
          }}
        />
        {error && (
          <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>
        )}
        <div className="flex flex-wrap gap-2 mt-1">
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded text-sm font-semibold"
            style={{
              background: 'hsl(var(--primary))',
              color: 'hsl(var(--primary-foreground))',
              opacity: loading ? 0.6 : 1,
            }}
          >
            {loading ? 'Verifying…' : 'Verify & Sign'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded text-sm"
            style={{ background: 'transparent', color: 'hsl(var(--muted-foreground))' }}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

function SignButton({
  step, canSign, confirmStep, signing, signError,
  onRequestConfirm, onConfirm, onCancel, username, role,
}: {
  step: number;
  canSign: boolean;
  confirmStep: number | null;
  signing: boolean;
  signError: string;
  onRequestConfirm: (step: number) => void;
  onConfirm: (step: number, verifiedStamp?: string | null) => void;
  onCancel: () => void;
  username: string;
  role: string;
}) {
  // Steps 5 & 6 require re-authentication before signing.
  if (!canSign) return null;

  const stepLabel = step === 5 ? 'Step 5 — Tech Sign-Off' : step === 6 ? 'Step 6 — QA Sign-Off' : `Step ${step}`;
  const requiresReAuth = step === 5 || step === 6;

  if (confirmStep === step) {
    // Steps 5 & 6: show re-auth modal — user must re-enter stamp to sign.
    // admin/system have no stamp requirement — skip directly to confirm.
    const noStampRole = role === 'admin' || role === 'system';
    if (requiresReAuth && !noStampRole) {
      return (
        <ReAuthModal
          username={username}
          stepLabel={stepLabel}
          onVerified={(stamp) => {
            onConfirm(step, stamp);
          }}
          onCancel={() => { onCancel(); }}
        />
      );
    }

    // Steps 1–4: original plain confirm flow
    return (
      <div
        className="mt-4 rounded-lg p-4 flex flex-col gap-3"
        style={{ background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border) / 0.3)' }}
      >
        <p className="text-sm font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
          Sign Step {step} as{' '}
          <span style={{ color: 'hsl(var(--primary))' }}>{username}</span>?
          {' '}This action is permanent and cannot be undone.
        </p>
        {signError && (
          <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>{signError}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onConfirm(step)}
            disabled={signing}
            className="px-4 py-2 rounded text-sm font-semibold"
            style={{
              background: 'hsl(var(--primary))',
              color: 'hsl(var(--primary-foreground))',
              opacity: signing ? 0.6 : 1,
            }}
          >
            {signing ? 'Signing…' : 'Confirm & Sign'}
          </button>
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded text-sm"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      onClick={() => onRequestConfirm(step)}
      className="mt-4 px-5 py-2 rounded text-sm font-semibold"
      style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
    >
      Sign Step {step}
    </button>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function NcrWorkflow({ ncr, ncrType, session, onRefresh, onSupersede }: Props) {
  const isRec = ncrType === 'rec';
  const ncrNum = getNcrNumber(ncr);
  const isSuperseded = ncr.ncrStatus === 'SUPERSEDED';

  const [draft, setDraft] = useState<Record<string, string>>({});
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState('');

  // ── Step 1 photo capture state ────────────────────────────────────────────
  const [photoUrls, setPhotoUrls] = useState<string[]>(
    !isRec && (ncr as ShopNcr).photoUrls ? ((ncr as ShopNcr).photoUrls as string[]) : []
  );
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [confirmStep, setConfirmStep] = useState<number | null>(null);

  // NCR Origin — drives Step 1 display
  const shopNcrRef = !isRec ? (ncr as ShopNcr) : null;
  const isMfgOrigin = shopNcrRef?.ncrOrigin === 'component_mfg';

  // Email send state — tracks per-mode send status ('idle'|'sending'|'sent'|'error')
  const [emailStep4Status, setEmailStep4Status] = useState<'idle'|'sending'|'sent'|'error'>('idle');
  const [emailClosedStatus, setEmailClosedStatus] = useState<'idle'|'sending'|'sent'|'error'>('idle');

  async function handleSendEmail(mode: 'step4' | 'step6') {
    const setter = mode === 'step4' ? setEmailStep4Status : setEmailClosedStatus;
    setter('sending');
    try {
      const res = await fetch(`/api/ncr/workflow/${ncr.id}/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: ncrType, mode }),
      });
      if (!res.ok) throw new Error('Send failed');
      setter('sent');
      // Reset back to idle after 4 seconds
      setTimeout(() => setter('idle'), 4000);
    } catch {
      setter('error');
      setTimeout(() => setter('idle'), 4000);
    }
  }

  // ── Photo upload handler ─────────────────────────────────────────────────
  async function handlePhotoFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    if (photoUrls.length + files.length > 5) {
      setPhotoError('Maximum 5 photos allowed.');
      return;
    }
    setPhotoError('');
    setPhotoUploading(true);
    const newUrls: string[] = [];
    try {
      for (let i = 0; i < files.length; i++) {
        // eslint-disable-next-line security/detect-object-injection
        const file = files[i];
        const res = await fetch('/api/ncr/upload-photo', {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'image/jpeg' },
          body: file,
        });
        if (!res.ok) throw new Error('Upload failed');
        const data = await res.json() as { ok: boolean; photoUrl: string };
        newUrls.push(data.photoUrl);
      }
      setPhotoUrls(prev => [...prev, ...newUrls]);
    } catch {
      setPhotoError('Photo upload failed. Please try again.');
    } finally {
      setPhotoUploading(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  }

  function removePhoto(url: string) {
    setPhotoUrls(prev => prev.filter(u => u !== url));
  }

  function canSign(step: number): boolean {
    if (isSuperseded) return false;
    if (ncr.currentStep !== step) return false;
    // eslint-disable-next-line security/detect-object-injection
    const allowed = STEP_ROLE_GATES[step] ?? [];
    return allowed.includes(session.role);
  }

  function stepSigned(step: number): boolean {
    const key = `step${step}SignedBy` as keyof AnyNcr;
    // eslint-disable-next-line security/detect-object-injection
    return !!ncr[key];
  }

  // verifiedStamp is passed from the re-auth modal for steps 5 & 6;
  // for steps 1–4 it is undefined and falls back to session.stampNumber.
  async function handleSign(step: number, verifiedStamp?: string | null) {
    setSigning(true);
    setSignError('');
    try {
      const fields: Record<string, unknown> = {};
      // eslint-disable-next-line security/detect-object-injection
      Object.entries(draft).forEach(([k, v]) => { if (v) fields[k] = v; });
      // Include photo URLs in Step 1 sign payload (shop NCRs only)
      if (step === 1 && !isRec && photoUrls.length > 0) {
        fields.photoUrls = photoUrls;
      }

      const stampToUse = verifiedStamp !== undefined ? verifiedStamp : session.stampNumber;

      const res = await fetch(`/api/ncr/workflow/${ncr.id}/sign`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: ncrType,
          step,
          signedBy: session.username,
          ncrRole: session.role,
          stampNumber: stampToUse,
          fields,
        }),
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        setSignError(data.error ?? 'Sign failed');
        return;
      }
      const updated = await fetch(`/api/ncr/workflow?type=${ncrType}&id=${ncr.id}`);
      const refreshed = await updated.json() as AnyNcr;
      setDraft({});
      setConfirmStep(null);
      onRefresh(refreshed);
    } catch {
      setSignError('Network error');
    } finally {
      setSigning(false);
    }
  }

  function d(key: string, fallback?: string): string {
    // eslint-disable-next-line security/detect-object-injection
    return draft[key] ?? (ncr as unknown as Record<string, string>)[key] ?? fallback ?? '';
  }

  function setD(key: string, val: string) {
    setDraft(prev => ({ ...prev, [key]: val }));
  }

  // Shared sign button props builder
  function signBtnProps(step: number) {
    return {
      step,
      canSign: canSign(step),
      confirmStep,
      signing,
      signError,
      onRequestConfirm: setConfirmStep,
      onConfirm: (s: number, verifiedStamp?: string | null) => { void handleSign(s, verifiedStamp); },
      onCancel: () => { setConfirmStep(null); setSignError(''); },
      username: session.username,
      role: session.role,
    };
  }

  // ── Supersession banner ───────────────────────────────────────────────────────
  const supersessionBanner = isSuperseded ? (
    <div
      className="rounded-lg px-4 py-3 mb-4 text-sm font-semibold flex items-center gap-2"
      style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
    >
      <span>⚠</span>
      <span>
        This NCR has been superseded by{' '}
        <span className="font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
          {ncr.supersededBy}
        </span>
        . It is read-only.
      </span>
    </div>
  ) : null;

  const supersedesNote = ncr.supersedes ? (
    <div
      className="rounded px-3 py-2 mb-3 text-xs"
      style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
    >
      Supersedes: <span className="font-mono font-semibold">{ncr.supersedes}</span>
    </div>
  ) : null;

  const canSupersede =
    !isSuperseded &&
    stepSigned(1) &&
    ncr.ncrStatus !== 'CLOSED' &&
    ['inspector', 'admin'].includes(session.role);

  // ── Step indicator bar ────────────────────────────────────────────────────────
  const stepBar = (
    <div className="flex items-center gap-1 mb-5">
      {[1, 2, 3, 4, 5, 6].map(s => {
        const signed = stepSigned(s);
        const active = ncr.currentStep === s && !isSuperseded;
        let color: string;
        if (signed) color = stepSignedColor(s);
        else if (active) color = stepActiveColor(s);
        else color = 'hsl(var(--muted))';
        return (
          <div key={s} className="flex items-center gap-1 min-w-0">
            <div
              className="flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold whitespace-nowrap"
              style={{
                background: signed || active ? color : 'hsl(var(--muted))',
                color: signed || active ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                opacity: !active && !signed ? 0.5 : 1,
              }}
              // eslint-disable-next-line security/detect-object-injection
              title={STEP_LABELS[s]}
            >
              {/* On mobile: just the step number/check; on sm+: full label */}
              <span>{signed ? '✓' : s}</span>
              {/* eslint-disable-next-line security/detect-object-injection */}
              <span className="hidden sm:inline">{STEP_LABELS[s]}</span>
            </div>
            {s < 6 && <span className="text-xs shrink-0" style={{ color: 'hsl(var(--muted-foreground))' }}>›</span>}
          </div>
        );
      })}
    </div>
  );

  // eslint-disable-next-line security/detect-object-injection
  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div className="p-4 max-w-3xl mx-auto">
      {/* NCR number + status + action buttons */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <h2
          className="text-lg font-bold"
          style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
        >
          {ncrNum}
        </h2>
        <span
          className="text-xs font-semibold px-2 py-0.5 rounded"
          style={{
            background: statusColor(ncr.ncrStatus, ncr.currentStep) + '22',
            color: statusColor(ncr.ncrStatus, ncr.currentStep),
            border: `1px solid ${statusColor(ncr.ncrStatus, ncr.currentStep)}44`,
          }}
        >
          {statusLabel(ncr.ncrStatus, ncr.currentStep)}
        </span>
        {canSupersede && (
          <button
            onClick={onSupersede}
            className="text-xs px-3 py-1.5 rounded font-semibold"
            style={{
              background: 'hsl(var(--portal-status-amber) / 0.15)',
              color: 'hsl(var(--portal-status-amber))',
              border: '1px solid hsl(var(--portal-status-amber) / 0.4)',
            }}
          >
            Supersede NCR
          </button>
        )}
        {stepSigned(4) && (
          <>
            <button
              onClick={() => openPrintView(ncr, 'step4', ncrType)}
              className="text-xs px-3 py-1.5 rounded font-semibold"
              style={{
                background: 'hsl(var(--muted))',
                color: 'hsl(var(--muted-foreground))',
                border: '1px solid hsl(var(--border) / 0.3)',
              }}
            >
              Print (Sec 1–4)
            </button>
            <button
              onClick={() => handleSendEmail('step4')}
              disabled={emailStep4Status === 'sending'}
              className="text-xs px-3 py-1.5 rounded font-semibold"
              style={{
                background: emailStep4Status === 'sent'
                  ? 'hsl(var(--portal-status-green) / 0.15)'
                  : emailStep4Status === 'error'
                    ? 'hsl(var(--destructive) / 0.12)'
                    : 'hsl(var(--primary) / 0.1)',
                color: emailStep4Status === 'sent'
                  ? 'hsl(var(--portal-status-green))'
                  : emailStep4Status === 'error'
                    ? 'hsl(var(--destructive))'
                    : 'hsl(var(--primary))',
                border: emailStep4Status === 'sent'
                  ? '1px solid hsl(var(--portal-status-green) / 0.4)'
                  : emailStep4Status === 'error'
                    ? '1px solid hsl(var(--destructive) / 0.4)'
                    : '1px solid hsl(var(--primary) / 0.35)',
                opacity: emailStep4Status === 'sending' ? 0.6 : 1,
              }}
            >
              {emailStep4Status === 'sending' ? 'Sending…'
                : emailStep4Status === 'sent' ? '✓ Sent'
                : emailStep4Status === 'error' ? 'Send Failed'
                : 'Email (Sec 1–4)'}
            </button>
          </>
        )}
        {ncr.ncrStatus === 'CLOSED' && (
          <>
            <button
              onClick={() => openPrintView(ncr, 'step6', ncrType)}
              className="text-xs px-3 py-1.5 rounded font-semibold"
              style={{
                background: 'hsl(var(--portal-status-green) / 0.12)',
                color: 'hsl(var(--portal-status-green))',
                border: '1px solid hsl(var(--portal-status-green) / 0.4)',
              }}
            >
              Print Full NCR
            </button>
            <button
              onClick={() => handleSendEmail('step6')}
              disabled={emailClosedStatus === 'sending'}
              className="text-xs px-3 py-1.5 rounded font-semibold"
              style={{
                background: emailClosedStatus === 'sent'
                  ? 'hsl(var(--portal-status-green) / 0.15)'
                  : emailClosedStatus === 'error'
                    ? 'hsl(var(--destructive) / 0.12)'
                    : 'hsl(var(--primary) / 0.1)',
                color: emailClosedStatus === 'sent'
                  ? 'hsl(var(--portal-status-green))'
                  : emailClosedStatus === 'error'
                    ? 'hsl(var(--destructive))'
                    : 'hsl(var(--primary))',
                border: emailClosedStatus === 'sent'
                  ? '1px solid hsl(var(--portal-status-green) / 0.4)'
                  : emailClosedStatus === 'error'
                    ? '1px solid hsl(var(--destructive) / 0.4)'
                    : '1px solid hsl(var(--primary) / 0.35)',
                opacity: emailClosedStatus === 'sending' ? 0.6 : 1,
              }}
            >
              {emailClosedStatus === 'sending' ? 'Sending…'
                : emailClosedStatus === 'sent' ? '✓ Sent'
                : emailClosedStatus === 'error' ? 'Send Failed'
                : 'Email Full NCR'}
            </button>
          </>
        )}
      </div>

      {supersessionBanner}
      {supersedesNote}
      {stepBar}

      {/* ── STEP 1 — Condition Report ── */}
      <Section step={1} ncr={ncr} isSuperseded={isSuperseded}>
        {isRec ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Path badge */}
            <div className="col-span-full">
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded"
                style={{
                  background: (ncr as RecNcr).recPath !== 'part' ? 'hsl(var(--primary) / 0.1)' : 'hsl(var(--portal-status-green) / 0.12)',
                  color:      (ncr as RecNcr).recPath !== 'part' ? 'hsl(var(--primary))' : 'hsl(var(--portal-status-green))',
                  border:     (ncr as RecNcr).recPath !== 'part' ? '1px solid hsl(var(--primary) / 0.25)' : '1px solid hsl(var(--portal-status-green) / 0.3)',
                }}
              >
                {(ncr as RecNcr).recPath !== 'part' ? 'KIT-BASED' : 'PART-BASED'}
              </span>
            </div>
            <FieldRow label="RNCR #"><ReadonlyField value={(ncr as RecNcr).recNcrNumber} /></FieldRow>
            <FieldRow label="PO #"><ReadonlyField value={(ncr as RecNcr).poNumber} /></FieldRow>
            {(ncr as RecNcr).recPath !== 'part' && <FieldRow label="Kit #"><ReadonlyField value={(ncr as RecNcr).kitNumber} /></FieldRow>}
            {(ncr as RecNcr).recPath === 'part' && <FieldRow label="Part #"><ReadonlyField value={(ncr as RecNcr).partNumber} /></FieldRow>}
            {(ncr as RecNcr).partDescription && <FieldRow label="Part Description"><ReadonlyField value={(ncr as RecNcr).partDescription} /></FieldRow>}
            <FieldRow label="Quantity"><ReadonlyField value={String((ncr as RecNcr).quantity)} /></FieldRow>
            {(ncr as RecNcr).recPath === 'part' && (ncr as RecNcr).lotNumber && <FieldRow label="Lot #"><ReadonlyField value={(ncr as RecNcr).lotNumber} /></FieldRow>}
            {(ncr as RecNcr).serialNumber && <FieldRow label="Serial #"><ReadonlyField value={(ncr as RecNcr).serialNumber} /></FieldRow>}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Origin badge */}
            <div>
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded"
                style={{
                  background: isMfgOrigin ? 'hsl(var(--portal-status-amber) / 0.15)' : 'hsl(var(--primary) / 0.1)',
                  color: isMfgOrigin ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--primary))',
                  border: isMfgOrigin ? '1px solid hsl(var(--portal-status-amber) / 0.35)' : '1px solid hsl(var(--primary) / 0.25)',
                }}
              >
                {isMfgOrigin ? '⚙ Component MFG / Build-to-Stock' : '✈ Aircraft Work'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FieldRow label="NCR #"><ReadonlyField value={(ncr as ShopNcr).ncrNumber} /></FieldRow>
              {!isMfgOrigin && (
                <FieldRow label="Aircraft S/N"><ReadonlyField value={(ncr as ShopNcr).aircraftSN} /></FieldRow>
              )}
              {isMfgOrigin && (ncr as ShopNcr).aircraftSN && (ncr as ShopNcr).aircraftSN !== 'STOCK' && (
                <FieldRow label="Aircraft S/N (assigned)"><ReadonlyField value={(ncr as ShopNcr).aircraftSN} /></FieldRow>
              )}
              {(ncr as ShopNcr).taskNumber && (
                <FieldRow label="Task #"><ReadonlyField value={(ncr as ShopNcr).taskNumber} /></FieldRow>
              )}
              <FieldRow label="Work Order #"><ReadonlyField value={(ncr as ShopNcr).workOrder} /></FieldRow>
            </div>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
          <FieldRow label="Initiated By"><ReadonlyField value={ncr.initiatedBy} /></FieldRow>
          <FieldRow label="NC Type">
            {stepSigned(1) ? <ReadonlyField value={ncr.ncType} /> : (
              <select
                value={d('ncType')}
                onChange={e => setD('ncType', e.target.value)}
                disabled={!canSign(1)}
                style={selectStyle(!canSign(1))}
              >
                <option value="">— Select —</option>
                {NC_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            )}
          </FieldRow>
          <FieldRow label="Severity">
            {stepSigned(1) ? <ReadonlyField value={ncr.severity} /> : (
              <select
                value={d('severity')}
                onChange={e => setD('severity', e.target.value)}
                disabled={!canSign(1)}
                style={selectStyle(!canSign(1))}
              >
                <option value="">— Select —</option>
                {SEVERITIES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
          </FieldRow>
        </div>
        <div className="mt-3">
          <FieldRow label="Non-Conformance Description">
            {stepSigned(1) ? <ReadonlyField value={ncr.ncDescription} /> : (
              <textarea
                value={d('ncDescription')}
                onChange={e => setD('ncDescription', e.target.value)}
                disabled={!canSign(1)}
                style={textareaStyle(!canSign(1))}
              />
            )}
          </FieldRow>
        </div>
        {/* ── Step 1 Photo Capture (Shop NCRs only, before sign-off) ── */}
        {!isRec && (
          <div className="mt-4 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Defect Photos <span className="font-normal normal-case tracking-normal">(optional · max 5)</span>
              </span>
              {!stepSigned(1) && canSign(1) && photoUrls.length < 5 && (
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={photoUploading}
                  className="flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold transition-colors"
                  style={{
                    background: 'hsl(var(--primary) / 0.1)',
                    border: '1px solid hsl(var(--primary) / 0.3)',
                    color: 'hsl(var(--primary))',
                    opacity: photoUploading ? 0.6 : 1,
                  }}
                >
                  {photoUploading ? 'Uploading…' : '+ Add Photo'}
                </button>
              )}
            </div>
            {/* Hidden file input — camera on mobile, file picker on desktop */}
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="hidden"
              onChange={e => { void handlePhotoFiles(e.target.files); }}
            />
            {photoError && (
              <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>{photoError}</p>
            )}
            {/* Photo thumbnails */}
            {photoUrls.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-1">
                {photoUrls.map((url, idx) => (
                  <div key={url} className="relative group" style={{ width: 80, height: 80 }}>
                    <img
                      src={url}
                      alt={`Defect photo ${idx + 1}`}
                      className="w-full h-full object-cover rounded"
                      style={{ border: '1px solid hsl(var(--border) / 0.4)' }}
                    />
                    {!stepSigned(1) && canSign(1) && (
                      <button
                        type="button"
                        onClick={() => removePhoto(url)}
                        className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full flex items-center justify-center text-white text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity bg-destructive"
                        title="Remove photo"
                      >
                        ×
                      </button>
                    )}
                    <span className="absolute bottom-0.5 left-0.5 text-[9px] font-bold px-1 rounded bg-black/55 text-white">
                      {idx + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {photoUrls.length === 0 && stepSigned(1) && (
              <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No photos attached.</p>
            )}
          </div>
        )}
        <SignButton {...signBtnProps(1)} />
      </Section>

      {/* ── STEP 2 — ME Investigation & Root Cause ── */}
      <Section step={2} ncr={ncr} isSuperseded={isSuperseded}>
        <FieldRow label="ME Investigation / Detailed Description">
          {stepSigned(2) ? <ReadonlyField value={ncr.ncDetailedDesc} /> : (
            <textarea
              value={d('ncDetailedDesc')}
              onChange={e => setD('ncDetailedDesc', e.target.value)}
              disabled={!canSign(2)}
              style={textareaStyle(!canSign(2))}
            />
          )}
        </FieldRow>
        <div className="mt-3">
          <FieldRow label="Root Cause Category">
            {stepSigned(2) ? <ReadonlyField value={ncr.rootCauseCategory} /> : (
              <select
                value={d('rootCauseCategory')}
                onChange={e => setD('rootCauseCategory', e.target.value)}
                disabled={!canSign(2)}
                style={selectStyle(!canSign(2))}
              >
                <option value="">— Select —</option>
                {ROOT_CAUSE_CATEGORIES.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            )}
          </FieldRow>
        </div>
        <div className="mt-3">
          <FieldRow label="Root Cause Description">
            {stepSigned(2) ? <ReadonlyField value={ncr.rootCauseDescription} /> : (
              <textarea
                value={d('rootCauseDescription')}
                onChange={e => setD('rootCauseDescription', e.target.value)}
                disabled={!canSign(2)}
                style={textareaStyle(!canSign(2))}
              />
            )}
          </FieldRow>
        </div>
        <SignButton {...signBtnProps(2)} />
      </Section>

      {/* ── STEP 3 — Disposition ── */}
      <Section step={3} ncr={ncr} isSuperseded={isSuperseded}>
        <FieldRow label="Disposition">
          {stepSigned(3) ? <ReadonlyField value={ncr.disposition} /> : (
            <select
              value={d('disposition')}
              onChange={e => setD('disposition', e.target.value)}
              disabled={!canSign(3)}
              style={selectStyle(!canSign(3))}
            >
              <option value="">— Select —</option>
              {DISPOSITIONS.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          )}
        </FieldRow>
        <div className="mt-3">
          <FieldRow label="Disposition Notes">
            {stepSigned(3) ? <ReadonlyField value={ncr.dispositionNotes} /> : (
              <textarea
                value={d('dispositionNotes')}
                onChange={e => setD('dispositionNotes', e.target.value)}
                disabled={!canSign(3)}
                style={textareaStyle(!canSign(3))}
              />
            )}
          </FieldRow>
        </div>
        <SignButton {...signBtnProps(3)} />
      </Section>

      {/* ── STEP 4 — Corrective Action ── */}
      <Section step={4} ncr={ncr} isSuperseded={isSuperseded}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldRow label="Responsible Party">
            {stepSigned(4) ? <ReadonlyField value={ncr.responsibleParty} /> : (
              <input
                type="text"
                value={d('responsibleParty')}
                onChange={e => setD('responsibleParty', e.target.value)}
                disabled={!canSign(4)}
                style={inputStyle(!canSign(4))}
              />
            )}
          </FieldRow>
          <FieldRow label="Due Date">
            {stepSigned(4) ? <ReadonlyField value={ncr.dueDate} /> : (
              <input
                type="date"
                value={d('dueDate')}
                onChange={e => setD('dueDate', e.target.value)}
                disabled={!canSign(4)}
                style={inputStyle(!canSign(4))}
              />
            )}
          </FieldRow>
        </div>
        <div className="mt-3">
          <FieldRow label="Corrective Action">
            {stepSigned(4) ? <ReadonlyField value={ncr.correctiveAction} /> : (
              <textarea
                value={d('correctiveAction')}
                onChange={e => setD('correctiveAction', e.target.value)}
                disabled={!canSign(4)}
                style={textareaStyle(!canSign(4))}
              />
            )}
          </FieldRow>
        </div>
        <SignButton {...signBtnProps(4)} />
      </Section>

      {/* ── STEP 5 — Tech Sign-Off ── */}
      <Section step={5} ncr={ncr} isSuperseded={isSuperseded}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldRow label="Tech Stamp #">
            <ReadonlyField value={ncr.techStamp ?? session.stampNumber} />
          </FieldRow>
          <FieldRow label="Signed By">
            <ReadonlyField value={ncr.step5SignedBy} />
          </FieldRow>
        </div>
        {!stepSigned(5) && canSign(5) && (
          <p className="text-xs mt-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Your stamp #{session.stampNumber ?? '—'} will be recorded on sign.
          </p>
        )}
        <SignButton {...signBtnProps(5)} />
      </Section>

      {/* ── STEP 6 — QA Sign-Off ── */}
      <Section step={6} ncr={ncr} isSuperseded={isSuperseded}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldRow label="QA Approval Stamp #">
            <ReadonlyField value={ncr.qaApprovalStamp ?? (canSign(6) ? session.stampNumber : null)} />
          </FieldRow>
          <FieldRow label="Signed By">
            <ReadonlyField value={ncr.step6SignedBy} />
          </FieldRow>
        </div>
        {!stepSigned(6) && canSign(6) && (
          <p className="text-xs mt-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Your stamp #{session.stampNumber ?? '—'} will be recorded on sign.
          </p>
        )}
        <SignButton {...signBtnProps(6)} />
      </Section>
    </div>
  );
}
