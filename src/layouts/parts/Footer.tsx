interface FooterProps {
  companyName?: string;
}

export default function Footer({ companyName }: FooterProps = {}) {
  return (
    <footer
      className="shrink-0"
      style={{
        borderTop: '1px solid hsl(var(--border) / 0.5)',
        background: 'hsl(var(--background))',
      }}
    >
      {/* Primary row — always visible */}
      <div className="max-w-5xl mx-auto px-8 py-1 flex items-center justify-between gap-4">
        <span
          className="text-[10px] font-mono tracking-[0.18em] uppercase shrink-0"
          style={{ color: 'hsl(var(--primary))' }}
        >
          Live-ShopTrack
        </span>
        <span
          className="text-[10px] font-mono text-center"
          style={{ color: 'hsl(var(--muted-foreground))' }}
        >
          All actions are audit-logged · ShopTrack Live v2.4.1
        </span>
        <span
          className="text-[10px] font-mono tracking-[0.12em] uppercase shrink-0"
          style={{ color: 'hsl(var(--muted-foreground))' }}
        >
          Confidential
        </span>
      </div>

      {/* Tenant branding row — visible when a company name is present */}
      <div
        className="max-w-5xl mx-auto px-8 pb-1.5 flex items-center justify-between gap-4"
        style={{ borderTop: '1px solid hsl(var(--border) / 0.2)' }}
      >
        {/* Left: tenant ownership */}
        <span
          className="text-[9px] font-mono tracking-[0.12em]"
          style={{ color: 'hsl(var(--muted-foreground))' }}
        >
          {companyName ? (
            <>
              &copy; {new Date().getFullYear()}{' '}
              <span style={{ color: 'hsl(var(--primary))' }}>{companyName}</span>{' '}
              Operations Portal
            </>
          ) : (
            <>&copy; {new Date().getFullYear()} ShopTrack Live Operations Portal</>
          )}
        </span>

        {/* Right: permanent engineering compliance stamp */}
        <span
          className="text-[9px] font-mono tracking-[0.14em] uppercase flex items-center gap-1.5 shrink-0"
          style={{ color: 'hsl(var(--muted-foreground))' }}
        >
          Engineered by{' '}
          <a
            href="https://shoptracksoft.com"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors duration-200"
            style={{
              color: 'hsl(var(--foreground))',
              border: '1px solid hsl(var(--border))',
              background: 'hsl(var(--card))',
              padding: '1px 6px',
              borderRadius: '4px',
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--primary))';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--foreground))';
            }}
          >
            ShopTrack Soft
          </a>
        </span>
      </div>
    </footer>
  );
}
