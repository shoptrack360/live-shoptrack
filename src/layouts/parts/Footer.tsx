export default function Footer() {
  return (
    <footer
      className="shrink-0"
      style={{
        borderTop: '1px solid hsl(var(--border) / 0.5)',
        background: 'hsl(var(--background))',
      }}
    >
      <div className="max-w-5xl mx-auto px-8 py-1 flex items-center justify-center">
        <span
          className="text-[9px] font-mono tracking-[0.12em] uppercase whitespace-nowrap"
          style={{ color: 'hsl(var(--muted-foreground))' }}
        >
          All actions are audit-logged &nbsp;·&nbsp; <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> v3.3.0 &nbsp;·&nbsp; Engineered by{' '}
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
          &nbsp;·&nbsp; Confidential &nbsp;·&nbsp;{' '}
          <a
            href="https://cloud.google.com/security/products/ssl-certificates"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-[3px] transition-opacity duration-200 hover:opacity-80"
            style={{ color: 'hsl(var(--muted-foreground))', textDecoration: 'none' }}
          >
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ display: 'inline', verticalAlign: 'middle' }}>
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="#4285F4"/>
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="url(#gcp-grad-f)" opacity="0.6"/>
              <path d="M12 6.5l1.5 3h3l-2.5 2 1 3L12 13l-3 1.5 1-3L7.5 9.5h3z" fill="white" opacity="0.9"/>
              <defs>
                <linearGradient id="gcp-grad-f" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#4285F4"/>
                  <stop offset="33%" stopColor="#34A853"/>
                  <stop offset="66%" stopColor="#FBBC04"/>
                  <stop offset="100%" stopColor="#EA4335"/>
                </linearGradient>
              </defs>
            </svg>
            <span style={{ fontSize: '9px', fontFamily: 'monospace', letterSpacing: '0.12em', textTransform: 'uppercase' }}>Secured by Google Cloud</span>
          </a>
        </span>
      </div>
    </footer>
  );
}
