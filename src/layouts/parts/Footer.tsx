/**
 * Footer — sticky status bar
 *
 * Renders as a fixed bar pinned to the bottom of the viewport on all
 * workspace and module pages. Full-screen no-chrome pages (G-Dash,
 * Pulse-Dash, Explore) opt out by adding the CSS class `no-sticky-footer`
 * to their root element; the bar is hidden on those routes via a
 * <body>-level class toggled in FooterController.
 *
 * BUILD STAMP — update this object for each named configuration:
 *   version   : semver string shown in the bar
 *   build     : short human name for this configuration ("Pre-Demo", "v2 Launch", etc.)
 *   buildDate : ISO date of the named build
 */

const BUILD_STAMP = {
  version:   'v2.4.1',
  build:     'Pre-Demo',
  buildDate: 'Sep 30, 2026',
} as const;

export default function Footer() {
  return (
    <footer
      id="sticky-status-bar"
      style={{
        position:    'fixed',
        bottom:      0,
        left:        0,
        right:       0,
        zIndex:      50,
        height:      '26px',
        display:     'flex',
        alignItems:  'center',
        justifyContent: 'center',
        borderTop:   '1px solid hsl(var(--border) / 0.4)',
        background:  'hsl(var(--background) / 0.92)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
      }}
    >
      <span
        className="text-[9px] font-mono tracking-[0.12em] uppercase whitespace-nowrap select-none"
        style={{ color: 'hsl(var(--muted-foreground))' }}
      >
        All actions are audit-logged
        &nbsp;·&nbsp;
        ShopTrack 360 {BUILD_STAMP.version}
        &nbsp;·&nbsp;
        Build: <span style={{ color: 'hsl(var(--foreground))' }}>{BUILD_STAMP.build}</span>
        &nbsp;·&nbsp;
        {BUILD_STAMP.buildDate}
        &nbsp;·&nbsp;
        Engineered by{' '}
        <a
          href="https://shoptracksoft.com"
          target="_blank"
          rel="noopener noreferrer"
          className="transition-colors duration-200"
          style={{ color: 'hsl(var(--foreground))', textDecoration: 'none' }}
          onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--primary))'; }}
          onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--foreground))'; }}
        >
          ShopTrack Soft
        </a>
        &nbsp;·&nbsp;
        Confidential
      </span>
    </footer>
  );
}
