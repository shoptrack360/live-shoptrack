/**
 * /system-overview — ShopTrack 360 System Overview
 * Standalone page for the module flow & data dependency diagram.
 * Public route — no auth required.
 */
import { system_overview } from 'virtual:content';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router';
import SystemOverviewDiagram from '../components/admin/SystemOverviewDiagram';

const fadeUp = {
  hidden:  { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: 'easeOut' as const } },
};

export default function SystemOverviewPage() {
  const navigate = useNavigate();
  const siteUrl  = 'https://shoptrack360.com';
  const pageUrl  = `${siteUrl}/system-overview`;
  const title    = 'System Overview — ShopTrack 360';
  const desc     = 'Interactive module flow and data dependency diagram for the ShopTrack 360 platform. Trace how every module connects, what it feeds, and what it depends on.';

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
          <div className="max-w-5xl mx-auto px-4 py-10 md:py-14">
            <motion.div initial="hidden" animate="visible" variants={fadeUp}>

              {/* Back button + breadcrumb */}
              <div className="flex items-center gap-2 mb-5">
                <button
                  type="button"
                  onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
                  className="text-[11px] font-mono px-2 py-1 rounded transition-colors"
                  style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--border))'; e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'hsl(var(--muted))';   e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}>
                  {system_overview.backLabel}
                </button>
                <span className="text-[11px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{system_overview.breadcrumb}</span>
              </div>

              {/* Eyebrow */}
              <div className="text-[11px] font-bold tracking-widest uppercase mb-3 font-mono">
                <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
                <span style={{ color: 'hsl(var(--accent))' }}>360</span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}> {system_overview.eyebrow}</span>
              </div>

              {/* H1 */}
              <h1 className="text-2xl md:text-3xl font-bold mb-3 leading-tight"
                style={{ color: 'hsl(var(--foreground))' }}>
                <span>{system_overview.heading}</span>
              </h1>

              <p className="text-sm max-w-2xl" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {system_overview.subtitle}
              </p>

            </motion.div>
          </div>
        </div>

        {/* ── Diagram ── */}
        <div className="max-w-5xl mx-auto px-4 py-10">
          <motion.div initial="hidden" animate="visible" variants={fadeUp}>
            <SystemOverviewDiagram defaultOpen={true} />
          </motion.div>
        </div>

      </main>
    </>
  );
}
