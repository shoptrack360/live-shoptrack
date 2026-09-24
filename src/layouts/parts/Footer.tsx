export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      className="shrink-0"
      style={{
        borderTop: '1px solid hsl(var(--border) / 0.4)',
        background: 'hsl(var(--background))',
      }}
    >
      <div className="max-w-5xl mx-auto px-8 py-3 flex items-center justify-between">
        <span
          className="text-[10px] font-mono tracking-[0.18em] uppercase"
          style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}
        >
          Live-ShopTrack
        </span>
        <span
          className="text-[10px] font-mono"
          style={{ color: 'hsl(var(--muted-foreground) / 0.35)' }}
        >
          © {currentYear} · Internal Operations Portal · All rights reserved
        </span>
        <span
          className="text-[10px] font-mono tracking-[0.12em] uppercase"
          style={{ color: 'hsl(var(--primary) / 0.4)' }}
        >
          Confidential
        </span>
      </div>
    </footer>
  );
}
