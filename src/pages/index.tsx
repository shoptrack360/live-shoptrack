import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';
import { useState } from 'react';

import { home } from 'virtual:content';

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const positions: Record<string, string> = {
    tl: 'top-0 left-0 border-t border-l',
    tr: 'top-0 right-0 border-t border-r',
    bl: 'bottom-0 left-0 border-b border-l',
    br: 'bottom-0 right-0 border-b border-r',
  };
  return (
    <span
      className={`absolute w-4 h-4 ${positions[corner]}`}
      style={{ borderColor: 'hsl(var(--primary))' }}
    />
  );
}

export default function HomePage() {
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');

  return (
    <>
      <Helmet>
        <title>ShopTrack Live — Secure Portal</title>
        <meta name="description" content="ShopTrack Live corporate access portal. Authorized personnel only." />
        <meta name="robots" content="noindex, nofollow" />
        <link rel="canonical" href="https://live-shoptrack.com" />
      </Helmet>

      <main
        className="relative min-h-screen w-full flex flex-col items-center justify-center overflow-hidden"
        style={{ background: 'hsl(var(--background))' }}
      >
        {/* Background grid */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: `
              linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px),
              linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)
            `,
            backgroundSize: '40px 40px',
          }}
        />

        {/* Radial vignette */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'radial-gradient(ellipse 80% 70% at 50% 50%, transparent 40%, hsl(var(--background)) 100%)',
          }}
        />

        {/* Content */}
        <motion.div
          className="relative z-10 flex flex-col items-center gap-8 w-full px-4"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' as const }}
        >
          {/* Logo */}
          <img
            src="/airo-assets/images/logo/horizontal"
            alt="ShopTrack Live"
            className="block h-auto max-h-12 w-auto max-w-xs object-contain"
          />

          {/* Kicker */}
          <p
            className="text-xs tracking-[0.3em] uppercase font-mono -mt-4"
            style={{ color: 'hsl(var(--primary))' }}
          >
            {home.kicker}
          </p>

          {/* Login card */}
          <motion.div
            className="relative w-full max-w-sm rounded-sm p-8"
            style={{
              background: 'hsl(var(--card))',
              border: '1px solid hsl(var(--primary) / 0.6)',
            }}
            animate={{
              boxShadow: [
                '0 0 16px hsl(var(--primary) / 0.15), 0 0 40px hsl(var(--primary) / 0.06)',
                '0 0 28px hsl(var(--primary) / 0.3), 0 0 64px hsl(var(--primary) / 0.12)',
                '0 0 16px hsl(var(--primary) / 0.15), 0 0 40px hsl(var(--primary) / 0.06)',
              ],
            }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' as const }}
          >
            <Reticle corner="tl" />
            <Reticle corner="tr" />
            <Reticle corner="bl" />
            <Reticle corner="br" />

            {/* Card header */}
            <div className="mb-8 text-center">
              <h1
                className="text-xs tracking-[0.35em] uppercase font-mono"
                style={{ color: 'hsl(var(--primary))' }}
              >
                {home.platformName}
              </h1>
              <div
                className="h-px w-full mt-3"
                style={{ background: 'hsl(var(--primary) / 0.25)' }}
              />
            </div>

            <div className="flex flex-col gap-6">
              {/* Username */}
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="username"
                  className="text-[10px] tracking-[0.25em] uppercase font-mono"
                  style={{ color: 'hsl(var(--primary))' }}
                >
                  Username
                </label>
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150"
                  style={{
                    background: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--primary) / 0.3)',
                    color: 'hsl(var(--foreground))',
                  }}
                  onFocus={(e) => {
                    e.currentTarget.style.border = '1px solid hsl(var(--primary))';
                    e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                  placeholder={home.usernamePlaceholder}
                />
              </div>

              {/* Passcode */}
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="passcode"
                  className="text-[10px] tracking-[0.25em] uppercase font-mono"
                  style={{ color: 'hsl(var(--primary))' }}
                >
                  Passcode
                </label>
                <input
                  id="passcode"
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="w-full rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150"
                  style={{
                    background: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--primary) / 0.3)',
                    color: 'hsl(var(--foreground))',
                  }}
                  onFocus={(e) => {
                    e.currentTarget.style.border = '1px solid hsl(var(--primary))';
                    e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                  placeholder={home.passcodePlaceholder}
                />
              </div>

              {/* Authorize button */}
              <motion.button
                type="button"
                className="w-full py-3 rounded-sm text-sm font-bold tracking-[0.15em] uppercase font-mono transition-all duration-150"
                style={{
                  background: 'hsl(var(--primary))',
                  color: 'hsl(var(--portal-btn-text))',
                }}
                whileHover={{ filter: 'brightness(1.15)' }}
                whileTap={{ scale: 0.98 }}
              >
                {home.authorizeButton}
              </motion.button>

              {/* Status line */}
              <div className="flex items-center justify-center gap-2 pt-1">
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full flex-shrink-0"
                  style={{ background: 'hsl(var(--portal-status-green))' }}
                />
                <span
                  className="text-[10px] tracking-[0.2em] uppercase font-mono"
                  style={{ color: 'hsl(var(--muted-foreground))' }}
                >
                  {home.statusText}
                </span>
              </div>
            </div>
          </motion.div>

          {/* Footer note */}
          <p
            className="text-[10px] tracking-[0.15em] uppercase font-mono text-center"
            style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}
          >
            {home.footerNote}
          </p>
        </motion.div>
      </main>
    </>
  );
}
