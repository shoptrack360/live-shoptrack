/**
 * /explore — ShopTrack 360 advertising landing page
 *
 * Full-viewport video background with branding overlay and a single CTA.
 * Standalone page — no shared header/footer.
 *
 * Flow:
 *   1. Visitor arrives at /explore (from ad link)
 *   2. Clicks "Enter the Platform"
 *   3. POST /api/demo/token → receives single-use token
 *   4. Redirected to /?t=<token> → workspace auto-logs them in as visitor
 */

import { useState } from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';
import { explore } from 'virtual:content';

export default function ExplorePage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleEnter() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/demo/token', { method: 'POST' });
      if (!res.ok) throw new Error('Could not start session');
      const { token } = await res.json() as { token: string };
      window.location.href = `/?t=${encodeURIComponent(token)}`;
    } catch {
      setError(explore.hero.errorMessage);
      setLoading(false);
    }
  }

  return (
    <>
      <Helmet>
        <title>ShopTrack 360 — See It Live</title>
        <meta name="description" content="Watch ShopTrack 360 in action and step inside the platform — no passcode required." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      {/* ── Full-viewport video background ─────────────────────────────────── */}
      <div className="relative w-screen h-screen overflow-hidden bg-gray-950">
        <video
          src="/airo-assets/videos/pages/explore/hero-video"
          autoPlay
          muted
          loop
          playsInline
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* Dark gradient overlay — pointer-events-none so video stays clickable */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: [
              'linear-gradient(to bottom,',
              'hsl(var(--explore-overlay-top) / 0.55) 0%,',
              'hsl(var(--explore-overlay-mid) / 0.72) 60%,',
              'hsl(var(--explore-overlay-bot) / 0.88) 100%)',
            ].join(' '),
          }}
        />

        {/* ── Content overlay ──────────────────────────────────────────────── */}
        <div className="relative z-10 flex flex-col items-center justify-center h-full px-6 text-center">

          {/* Logo */}
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: 'easeOut' as const }}
            className="mb-8"
          >
            <img
              src="/airo-assets/images/logo/horizontal/dark"
              alt="ShopTrack 360"
              className="h-auto max-h-14 w-auto max-w-xs object-contain mx-auto"
            />
          </motion.div>

          {/* Headline */}
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.15, ease: 'easeOut' as const }}
            className="text-white font-bold leading-tight mb-4"
            style={{ fontSize: 'clamp(2rem, 5vw, 3.5rem)' }}
          >
            <span>{explore.hero.headline}</span><br />
            <span style={{ color: 'hsl(var(--primary))' }}>{explore.hero.headlineAccent}</span>
          </motion.h1>

          {/* Subtext */}
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.28, ease: 'easeOut' as const }}
            className="text-gray-200 max-w-xl mb-10 leading-relaxed"
            style={{ fontSize: 'clamp(1rem, 2vw, 1.2rem)' }}
          >
            <span>{explore.hero.subtext}</span>
          </motion.p>

          {/* CTA */}
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.42, ease: 'easeOut' as const }}
          >
            <button
              onClick={handleEnter}
              disabled={loading}
              className="relative inline-flex items-center gap-3 px-10 py-4 rounded-lg font-semibold text-lg transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed"
              style={{
                background: 'hsl(var(--primary))',
                color: 'hsl(var(--primary-foreground))',
                boxShadow: '0 0 32px hsl(var(--primary) / 0.45)',
              }}
            >
              {loading ? (
                <>
                  <span className="inline-block w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  <span>{explore.hero.ctaLoading}</span>
                </>
              ) : (
                <>
                  <span>{explore.hero.ctaLabel}</span>
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </>
              )}
            </button>
          </motion.div>

          {error && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mt-4 text-sm"
              style={{ color: 'hsl(var(--destructive))' }}
            >
              <span>{error}</span>
            </motion.p>
          )}

          {/* Fine print */}
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.6, ease: 'easeOut' as const }}
            className="mt-8 text-xs text-gray-400"
          >
            <span>{explore.hero.finePrint}</span>
          </motion.p>
        </div>
      </div>
    </>
  );
}
