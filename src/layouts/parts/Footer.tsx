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
          All actions are audit-logged &nbsp;·&nbsp; <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> v3.2.0 &nbsp;·&nbsp; Engineered by{' '}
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
          &nbsp;·&nbsp; Confidential
        </span>
      </div>
    </footer>
  );
}
