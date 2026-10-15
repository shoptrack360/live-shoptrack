/**
 * BrandName
 *
 * Renders "ShopTrack 360" with the logo-matched color split:
 *   ShopTrack → primary (sky/cyan blue  #0ea5e9)
 *   360       → accent  (orange/amber   #e9520e)
 *
 * Usage:
 *   <BrandName />                    → "ShopTrack 360"
 *   <BrandName className="text-sm" /> → inherits size/weight from parent
 */
export default function BrandName({ className }: { className?: string }) {
  return (
    <span className={className}>
      <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>
      {' '}
      <span style={{ color: 'hsl(var(--accent))' }}>360</span>
    </span>
  );
}
