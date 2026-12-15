/**
 * /onboarding — Self-service tenant onboarding wizard
 * Public route — no auth required.
 * Steps: Company → Account → Plan → Confirmation
 */
import { useState, useEffect, useRef } from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { onboarding } from 'virtual:content';

// ── Types ─────────────────────────────────────────────────────────────────────
type StepId = 'company' | 'account' | 'plan' | 'confirm';

interface FormState {
  companyName:   string;
  slug:          string;
  ownerUsername: string;
  ownerBadge:    string;
  ownerPasscode: string;
  ownerEmail:    string;
  plan:          string;
}

interface SubmitResult {
  tenantId: number;
  slug:     string;
  plan:     string;
}

// ── Style helpers (pure CSS — not user-visible text) ──────────────────────────
function makeInput(extra?: React.CSSProperties): React.CSSProperties {
  return {
    background: 'hsl(var(--background))',
    borderColor: 'hsl(var(--border))',
    color: 'hsl(var(--foreground))',
    width: '100%',
    ...extra,
  };
}

function makeLabel(): React.CSSProperties {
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

// ── Step indicator ────────────────────────────────────────────────────────────
function StepIndicator({ currentStep }: { currentStep: StepId }) {
  const steps = onboarding.steps;
  const stepIds: StepId[] = ['company', 'account', 'plan', 'confirm'];
  const currentIdx = stepIds.indexOf(currentStep);

  return (
    <div className="flex items-center justify-center gap-0 mb-8">
      {steps.map((s: { id: string; number: number; label: string }, i: number) => {
        const idx = stepIds.indexOf(s.id as StepId);
        const done    = idx < currentIdx;
        const active  = idx === currentIdx;
        return (
          <div key={s.id} className="flex items-center">
            <div className="flex flex-col items-center">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300"
                style={{
                  background: done
                    ? 'hsl(var(--audit-success))'
                    : active
                      ? 'hsl(var(--primary))'
                      : 'hsl(var(--muted))',
                  color: done || active
                    ? 'hsl(var(--primary-foreground))'
                    : 'hsl(var(--muted-foreground))',
                  border: active ? '2px solid hsl(var(--primary))' : '2px solid transparent',
                  boxShadow: active ? '0 0 0 3px hsl(var(--primary) / 0.2)' : 'none',
                }}
              >
                {done ? '✓' : <span>{s.number}</span>}
              </div>
              <span
                className="text-[10px] mt-1 font-semibold tracking-wide"
                style={{ color: active ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))' }}
              >
                <span>{s.label}</span>
              </span>
            </div>
            {i < steps.length - 1 && (
              <div
                className="w-12 h-0.5 mx-1 mb-5 transition-all duration-300"
                style={{ background: idx < currentIdx ? 'hsl(var(--audit-success))' : 'hsl(var(--border))' }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Step 1: Company ───────────────────────────────────────────────────────────
function StepCompany({
  form, setForm, onNext,
}: {
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  onNext: () => void;
}) {
  const s = onboarding.step1;
  const [slugStatus, setSlugStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [slugAuto, setSlugAuto] = useState(true);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleName(v: string) {
    setForm(f => ({
      ...f,
      companyName: v,
      slug: slugAuto
        ? v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        : f.slug,
    }));
  }

  function handleSlug(v: string) {
    setSlugAuto(false);
    const clean = v.toLowerCase().replace(/[^a-z0-9-]/g, '');
    setForm(f => ({ ...f, slug: clean }));
  }

  // Debounced slug check
  useEffect(() => {
    if (!form.slug || form.slug.length < 2) { setSlugStatus('idle'); return; }
    setSlugStatus('checking');
    if (checkTimer.current) clearTimeout(checkTimer.current);
    checkTimer.current = setTimeout(async () => {
      try {
        const r = await fetch(`/api/onboarding/check-slug?slug=${encodeURIComponent(form.slug)}`);
        const d = await r.json();
        setSlugStatus(d.available ? 'available' : 'taken');
      } catch { setSlugStatus('idle'); }
    }, 500);
    return () => { if (checkTimer.current) clearTimeout(checkTimer.current); };
  }, [form.slug]);

  const canContinue = form.companyName.trim().length >= 2 && form.slug.length >= 2 && slugStatus === 'available';

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (canContinue) onNext();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div>
        <label style={makeLabel()}><span>{s.nameLabel}</span></label>
        <input
          value={form.companyName}
          onChange={e => handleName(e.target.value)}
          required
          className="px-3 py-2.5 rounded text-sm border"
          style={makeInput()}
          placeholder={s.namePlaceholder}
          autoFocus
        />
      </div>
      <div>
        <label style={makeLabel()}>
          <span>{s.slugLabel}</span>{' '}
          <span style={{ fontWeight: 400, textTransform: 'none', fontSize: 10 }}>{s.slugNote}</span>
        </label>
        <div className="relative">
          <input
            value={form.slug}
            onChange={e => handleSlug(e.target.value)}
            required
            className="px-3 py-2.5 rounded text-sm border font-mono pr-28"
            style={makeInput()}
            placeholder={s.slugPlaceholder}
          />
          {form.slug.length >= 2 && (
            <span
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold"
              style={{
                color: slugStatus === 'available'
                  ? 'hsl(var(--audit-success))'
                  : slugStatus === 'taken'
                    ? 'hsl(var(--audit-danger))'
                    : 'hsl(var(--muted-foreground))',
              }}
            >
              {slugStatus === 'available' && <span>{s.slugAvailable}</span>}
              {slugStatus === 'taken'     && <span>{s.slugTaken}</span>}
              {slugStatus === 'checking'  && <span>{s.slugChecking}</span>}
            </span>
          )}
        </div>
      </div>
      <button
        type="submit"
        disabled={!canContinue}
        className="py-2.5 rounded text-sm font-bold mt-2 disabled:opacity-40 transition-opacity"
        style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
      >
        <span>{s.nextButton}</span>
      </button>
    </form>
  );
}

// ── Step 2: Account ───────────────────────────────────────────────────────────
function StepAccount({
  form, setForm, onNext, onBack,
}: {
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  onNext: () => void;
  onBack: () => void;
}) {
  const s = onboarding.step2;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onNext();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div>
        <label style={makeLabel()}><span>{s.usernameLabel}</span></label>
        <input
          value={form.ownerUsername}
          onChange={e => setForm(f => ({ ...f, ownerUsername: e.target.value }))}
          required
          className="px-3 py-2.5 rounded text-sm border"
          style={makeInput()}
          placeholder={s.usernamePlaceholder}
          autoFocus
        />
      </div>
      <div>
        <label style={makeLabel()}><span>{s.badgeLabel}</span></label>
        <input
          value={form.ownerBadge}
          onChange={e => setForm(f => ({ ...f, ownerBadge: e.target.value }))}
          required
          className="px-3 py-2.5 rounded text-sm border"
          style={makeInput()}
          placeholder={s.badgePlaceholder}
        />
      </div>
      <div>
        <label style={makeLabel()}><span>{s.passcodeLabel}</span></label>
        <input
          type="password"
          value={form.ownerPasscode}
          onChange={e => setForm(f => ({ ...f, ownerPasscode: e.target.value }))}
          required
          minLength={6}
          className="px-3 py-2.5 rounded text-sm border"
          style={makeInput()}
          placeholder={s.passcodePlaceholder}
        />
      </div>
      <div>
        <label style={makeLabel()}><span>{s.emailLabel}</span></label>
        <input
          type="email"
          value={form.ownerEmail}
          onChange={e => setForm(f => ({ ...f, ownerEmail: e.target.value }))}
          className="px-3 py-2.5 rounded text-sm border"
          style={makeInput()}
          placeholder={s.emailPlaceholder}
        />
      </div>
      <div className="flex gap-2 mt-2">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 py-2.5 rounded text-sm font-bold"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}
        >
          <span>{s.backButton}</span>
        </button>
        <button
          type="submit"
          className="flex-[2] py-2.5 rounded text-sm font-bold"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
        >
          <span>{s.nextButton}</span>
        </button>
      </div>
    </form>
  );
}

// ── Step 3: Plan ──────────────────────────────────────────────────────────────
function StepPlan({
  form, setForm, onSubmit, onBack, submitting, error,
}: {
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  onSubmit: () => void;
  onBack: () => void;
  submitting: boolean;
  error: string;
}) {
  const s = onboarding.step3;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        {s.plans.map((p: { id: string; name: string; price: string; description: string; features: string[] }) => {
          const selected = form.plan === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setForm(f => ({ ...f, plan: p.id }))}
              className="p-4 rounded-lg text-left transition-all"
              style={{
                background: selected ? 'hsl(var(--primary) / 0.08)' : 'hsl(var(--muted) / 0.4)',
                border: selected
                  ? '2px solid hsl(var(--primary))'
                  : '2px solid hsl(var(--border))',
                boxShadow: selected ? '0 0 0 3px hsl(var(--primary) / 0.15)' : 'none',
              }}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-bold" style={{ color: selected ? 'hsl(var(--primary))' : 'hsl(var(--foreground))' }}>
                  <span>{p.name}</span>
                </span>
                {selected && (
                  <span className="text-xs font-bold px-1.5 py-0.5 rounded"
                    style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
                    ✓
                  </span>
                )}
              </div>
              <div className="text-xs mb-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span>{p.description}</span>
              </div>
              <div className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>
                <span>{p.price}</span>
              </div>
              <ul className="flex flex-col gap-1">
                {p.features.map((f: string, i: number) => (
                  <li key={i} className="text-[11px] flex items-start gap-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span style={{ color: 'hsl(var(--audit-success))', flexShrink: 0 }}>✓</span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="px-3 py-2 rounded text-xs font-bold"
          style={{ background: 'hsl(var(--audit-danger) / 0.1)', color: 'hsl(var(--audit-danger))', border: '1px solid hsl(var(--audit-danger) / 0.3)' }}>
          ✕ {error}
        </div>
      )}

      <div className="flex gap-2 mt-2">
        <button
          type="button"
          onClick={onBack}
          disabled={submitting}
          className="flex-1 py-2.5 rounded text-sm font-bold disabled:opacity-40"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}
        >
          <span>{s.backButton}</span>
        </button>
        <button
          type="button"
          onClick={onSubmit}
          disabled={submitting}
          className="flex-[2] py-2.5 rounded text-sm font-bold disabled:opacity-50 transition-opacity"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
        >
          <span>{submitting ? s.creatingLabel : s.nextButton}</span>
        </button>
      </div>
    </div>
  );
}

// ── Step 4: Confirmation ──────────────────────────────────────────────────────
function StepConfirm({
  form, result,
}: {
  form: FormState;
  result: SubmitResult;
}) {
  const s = onboarding.step4;
  const labels = s.summaryLabels;

  const rows = [
    { label: labels.company,  value: form.companyName },
    { label: labels.slug,     value: result.slug },
    { label: labels.plan,     value: result.plan.charAt(0).toUpperCase() + result.plan.slice(1) },
    { label: labels.username, value: form.ownerUsername },
  ];

  return (
    <div className="flex flex-col items-center text-center gap-6">
      <motion.div
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        className="w-16 h-16 rounded-full flex items-center justify-center text-3xl"
        style={{ background: 'hsl(var(--audit-success) / 0.15)', border: '2px solid hsl(var(--audit-success) / 0.4)' }}
      >
        ✓
      </motion.div>

      <div>
        <h2 className="text-lg font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>
          <span>{s.heading}</span>
        </h2>
        <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
          <span>{s.subheading}</span>
        </p>
      </div>

      <div className="w-full rounded-lg overflow-hidden" style={{ border: '1px solid hsl(var(--border))' }}>
        {rows.map((r, i) => (
          <div
            key={r.label}
            className="flex items-center justify-between px-4 py-3"
            style={{
              borderBottom: i < rows.length - 1 ? '1px solid hsl(var(--border))' : 'none',
              background: i % 2 === 0 ? 'hsl(var(--muted) / 0.3)' : 'transparent',
            }}
          >
            <span className="text-xs font-bold" style={{ color: 'hsl(var(--muted-foreground))' }}>
              <span>{r.label}</span>
            </span>
            <span className="text-sm font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
              {r.value}
            </span>
          </div>
        ))}
      </div>

      <p className="text-xs px-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
        <span>{s.seedNote}</span>
      </p>

      <a
        href={s.loginHref}
        className="w-full py-3 rounded text-sm font-bold text-center block transition-opacity hover:opacity-90"
        style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
      >
        <span>{s.loginButton}</span>
      </a>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function OnboardingPage() {
  const [step, setStep]           = useState<StepId>('company');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]         = useState('');
  const [result, setResult]       = useState<SubmitResult | null>(null);

  const [form, setForm] = useState<FormState>({
    companyName:   '',
    slug:          '',
    ownerUsername: '',
    ownerBadge:    '',
    ownerPasscode: '',
    ownerEmail:    '',
    plan:          'starter',
  });

  async function handleSubmit() {
    setError('');
    setSubmitting(true);
    try {
      const r = await fetch('/api/onboarding/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName:   form.companyName,
          slug:          form.slug,
          plan:          form.plan,
          ownerUsername: form.ownerUsername,
          ownerBadge:    form.ownerBadge,
          ownerPasscode: form.ownerPasscode,
          ownerEmail:    form.ownerEmail || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) { setError(d.message ?? d.error ?? 'Registration failed'); return; }
      setResult(d as SubmitResult);
      setStep('confirm');
    } catch {
      setError('Connection error — please try again');
    } finally {
      setSubmitting(false);
    }
  }

  const stepHeadings: Record<StepId, { heading: string; subheading: string }> = {
    company: { heading: onboarding.step1.heading, subheading: onboarding.step1.subheading },
    account: { heading: onboarding.step2.heading, subheading: onboarding.step2.subheading },
    plan:    { heading: onboarding.step3.heading, subheading: onboarding.step3.subheading },
    confirm: { heading: onboarding.step4.heading, subheading: onboarding.step4.subheading },
  };

  const variants = {
    enter:  { opacity: 0, x: 24 },
    center: { opacity: 1, x: 0 },
    exit:   { opacity: 0, x: -24 },
  } as const;

  return (
    <>
      <Helmet>
        <title>{onboarding.pageTitle}</title>
        <meta name="description" content={onboarding.pageDescription} />
        <link rel="canonical" href="/onboarding" />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>
        {/* Top bar */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}
        >
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              <span>{onboarding.topBarBrand}</span>
            </span>
            <span style={{ color: 'hsl(var(--primary) / 0.3)' }}>·</span>
            <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              <span>{onboarding.topBarTagline}</span>
            </span>
          </div>
          <a
            href="/"
            className="text-xs px-3 py-1.5 rounded"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}
          >
            <span>{onboarding.backToLoginLabel}</span>
          </a>
        </div>

        {/* Wizard card */}
        <div className="flex-1 flex items-start justify-center px-4 py-10">
          <div
            className="w-full rounded-xl shadow-lg"
            style={{
              maxWidth: step === 'plan' ? 680 : 480,
              background: 'hsl(var(--card))',
              border: '1px solid hsl(var(--primary) / 0.15)',
              transition: 'max-width 0.3s ease',
            }}
          >
            {/* Card header */}
            <div
              className="px-6 pt-6 pb-4 border-b"
              style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}
            >
              <StepIndicator currentStep={step} />
              <AnimatePresence mode="wait">
                <motion.div
                  key={step + '-heading'}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.2 }}
                >
                  <h1 className="text-base font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>
                    // eslint-disable-next-line security/detect-object-injection
                    <span>{stepHeadings[step].heading}</span>
                  // eslint-disable-next-line security/detect-object-injection
                  </h1>
                  <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    // eslint-disable-next-line security/detect-object-injection
                    <span>{stepHeadings[step].subheading}</span>
                  </p>
                // eslint-disable-next-line security/detect-object-injection
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Card body */}
            <div className="px-6 py-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={step}
                  variants={variants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.22, ease: 'easeInOut' as const }}
                >
                  {step === 'company' && (
                    <StepCompany
                      form={form}
                      setForm={setForm}
                      onNext={() => setStep('account')}
                    />
                  )}
                  {step === 'account' && (
                    <StepAccount
                      form={form}
                      setForm={setForm}
                      onNext={() => setStep('plan')}
                      onBack={() => setStep('company')}
                    />
                  )}
                  {step === 'plan' && (
                    <StepPlan
                      form={form}
                      setForm={setForm}
                      onSubmit={handleSubmit}
                      onBack={() => setStep('account')}
                      submitting={submitting}
                      error={error}
                    />
                  )}
                  {step === 'confirm' && result && (
                    <StepConfirm form={form} result={result} />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="px-4 py-3 text-center text-[10px] border-t"
          style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground))' }}
        >
          <span>{onboarding.footerText}</span>
        </div>
      </div>
    </>
  );
}
