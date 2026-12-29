/**
 * /instructions — ShopTrack 360 Public Instructions
 * Standalone page — no auth required.
 * Shows only user-facing categories: Getting Started, Daily Operations, Module Overview.
 * Admin/Owner/Onboarding/Compliance categories are intentionally excluded.
 * All section/category data is static (chrome strings) — not content-layer values.
 * Only the page-level copy (heading, subheading, subtitle, backLabel, breadcrumb)
 * comes from virtual:content.
 */
import { instructions } from 'virtual:content';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router';
import { BookOpen, ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';

// ── Animation ──────────────────────────────────────────────────────────────────
const fadeUp = {
  hidden:  { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: 'easeOut' as const } },
};

// ── Collapsible section — receives only chrome strings, no content-layer values ─
interface Step { label: string; detail: string; }
interface SectionData {
  id: string;
  title: string;
  subtitle: string;
  steps: Step[];
  footer?: string;
}

function InstructionSection({ section, accentVar }: { section: SectionData; accentVar: string }) {
  const [open, setOpen] = useState(false);
  const accent = `hsl(var(${accentVar}))`;
  return (
    <div style={{ background: 'hsl(var(--card))' }}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-3 px-5 py-3 text-left transition-colors"
        style={{ background: open ? `hsl(var(${accentVar}) / 0.06)` : 'transparent' }}>
        <div className="w-0.5 self-stretch rounded-full flex-shrink-0"
          style={{ background: accent }} />
        <div className="flex-1 min-w-0">
          <p className="text-[12.5px] font-semibold leading-snug" style={{ color: 'hsl(var(--foreground))' }}>
            {section.title}
          </p>
          <p className="text-[10.5px] mt-0.5 leading-none" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {section.subtitle.length > 90 ? section.subtitle.slice(0, 90) + '…' : section.subtitle}
          </p>
        </div>
        <span className="flex-shrink-0 transition-transform" style={{ color: accent }}>
          {open
            ? <ChevronDown size={14} strokeWidth={2.5} />
            : <ChevronRight size={14} strokeWidth={2} style={{ color: 'hsl(var(--muted-foreground))' }} />}
        </span>
      </button>
      {open && (
        <div className="px-5 pb-5 pt-1" style={{ borderTop: `1px solid hsl(var(${accentVar}) / 0.12)` }}>
          <p className="text-[11.5px] pt-3 pb-3 leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {section.subtitle}
          </p>
          <ol className="space-y-2">
            {section.steps.map((s, i) => (
              <li key={i} className="flex gap-3 rounded-md px-3 py-2.5"
                style={{ background: 'hsl(var(--muted) / 0.3)', border: `1px solid ${accent.replace(')', ' / 0.45)')}` }}>
                <span className="flex-shrink-0 w-5 h-5 rounded-sm flex items-center justify-center text-[9px] font-bold mt-0.5"
                  style={{ background: accent.replace(')', ' / 0.15)'), color: accent }}>
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-[11.5px] font-semibold mb-0.5 leading-snug" style={{ color: 'hsl(var(--foreground))' }}>{s.label}</p>
                  <p className="text-[11px] leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.detail}</p>
                </div>
              </li>
            ))}
          </ol>
          {section.footer && (
            <div className="mt-3 flex gap-2.5 rounded-md px-3 py-2.5"
              style={{ background: accent.replace(')', ' / 0.06)'), border: `1px solid ${accent.replace(')', ' / 0.45)')}` }}>
              <span className="flex-shrink-0 text-[9px] font-bold font-mono px-1.5 py-0.5 rounded-sm h-fit mt-0.5 tracking-widest"
                style={{ background: accent.replace(')', ' / 0.15)'), color: accent }}>NOTE</span>
              <p className="text-[11px] leading-relaxed" style={{ color: 'hsl(var(--foreground))' }}>{section.footer}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────
export default function InstructionsPage() {
  const navigate   = useNavigate();
  const siteUrl    = 'https://shoptrack360.com';
  const pageUrl    = `${siteUrl}/instructions`;
  const title      = 'Instructions — ShopTrack 360';
  const desc       = 'Step-by-step platform guides for ShopTrack 360 users — module access, biometric login, QA inspection workflow, and more.';
  const sectionMap = Object.fromEntries(instructions.SECTIONS.map((s) => [s.id, s]));

  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={desc} />
        <link rel="canonical" href={pageUrl} />
        <meta property="og:title"       content={title} />
        <meta property="og:description" content={desc} />
        <meta property="og:url"         content={pageUrl} />
        <meta property="og:type"        content="website" />
        <meta name="robots"             content="noindex, nofollow" />
        <meta name="twitter:card"       content="summary_large_image" />
      </Helmet>

      <main style={{ background: 'hsl(var(--background))', minHeight: '100vh' }}>

        {/* ── Header band ── */}
        <div style={{ background: 'hsl(var(--primary) / 0.06)', borderBottom: '1px solid hsl(var(--primary) / 0.12)' }}>
          <div className="max-w-3xl mx-auto px-4 py-10 md:py-14">
            <motion.div initial="hidden" animate="visible" variants={fadeUp}>

              {/* Back + breadcrumb */}
              <div className="flex items-center gap-2 mb-5">
                <button
                  type="button"
                  onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
                  className="text-[11px] font-mono px-2 py-1 rounded transition-colors"
                  style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--border))'; e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'hsl(var(--muted))';   e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}>
                  {instructions.backLabel}
                </button>
                <span className="text-[11px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{instructions.breadcrumb}</span>
              </div>

              {/* Eyebrow */}
              <div className="text-[11px] font-bold tracking-widest uppercase mb-3 font-mono">
                <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
                <span style={{ color: 'hsl(var(--accent))' }}>360</span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}> · Platform Instructions</span>
              </div>

              {/* H1 */}
              <h1 className="text-2xl md:text-3xl font-bold mb-3 leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                <span>{instructions.heading}</span>
              </h1>

              <p className="text-sm max-w-2xl" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {instructions.subtitle}
              </p>

            </motion.div>
          </div>
        </div>

        {/* ── Content ── */}
        <div className="max-w-3xl mx-auto px-4 py-10">
          <motion.div initial="hidden" animate="visible" variants={fadeUp}
            className="flex flex-col gap-4">

            {/* Page header card */}
            <div className="flex items-center gap-3 rounded-xl px-4 py-3"
              style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))' }}>
              <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                style={{ background: 'hsl(var(--primary) / 0.12)' }}>
                <BookOpen size={15} style={{ color: 'hsl(var(--primary))' }} />
              </div>
              <div>
                <p className="text-[13px] font-bold leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                  {instructions.heading}
                </p>
                <p className="text-[10.5px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
                  <span style={{ color: 'hsl(var(--accent))' }}>360</span>
                  {' '}— {instructions.subheading}. Select a category to expand.
                </p>
              </div>
            </div>

            {/* Category blocks — inlined, no CategoryBlock component */}
            {instructions.CATEGORIES.map((cat) => {
              // eslint-disable-next-line security/detect-object-injection
              const sections = cat.sectionIds.map((id) => sectionMap[id]).filter(Boolean) as SectionData[];
              if (sections.length === 0) return null;
              const accent = `hsl(var(${cat.color}))`;
              return (
                <div key={cat.label} className="overflow-hidden rounded-xl"
                  style={{ border: `1px solid hsl(var(${cat.color}) / 0.28)` }}>

                  {/* Category header */}
                  <div className="flex items-center gap-2.5 px-4 py-2"
                    style={{ background: `hsl(var(${cat.color}) / 0.1)`, borderBottom: `1px solid hsl(var(${cat.color}) / 0.2)` }}>
                    <div className="w-[3px] h-3.5 rounded-full flex-shrink-0" style={{ background: accent }} />
                    <p className="text-[10.5px] font-semibold tracking-[0.18em] uppercase"
                      style={{ color: accent, fontFamily: 'var(--font-mono, monospace)' }}>
                      {cat.label}
                    </p>
                    <span className="ml-auto text-[9px] font-mono px-1.5 py-0.5 rounded-sm"
                      style={{ background: `hsl(var(${cat.color}) / 0.12)`, color: `hsl(var(${cat.color}) / 0.8)` }}>
                      {sections.length} {sections.length === 1 ? 'section' : 'sections'}
                    </span>
                  </div>

                  {/* Sections */}
                  <div className="flex flex-col" style={{ background: 'hsl(var(--card))' }}>
                    {sections.map((s, idx) => (
                      <div key={s.id} style={idx > 0 ? { borderTop: '1px solid hsl(var(--border))' } : {}}>
                        <InstructionSection section={s} accentVar={cat.color} />
                      </div>
                    ))}
                  </div>

                </div>
              );
            })}

          </motion.div>
        </div>

      </main>
    </>
  );
}
