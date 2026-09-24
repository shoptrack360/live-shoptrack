export default function Footer() {
  return (
    <footer
      className="shrink-0"
      style={{
        borderTop: '1px solid hsl(var(--border) / 0.5)',
        background: 'hsl(var(--background))',
      }}
    >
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
    </footer>
  );
}
