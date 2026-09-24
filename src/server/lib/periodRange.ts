/**
 * Compute a date range for a given period string.
 * Weeks start Monday 00:00:00 local time (America/Phoenix, UTC-7).
 *
 * Returns { from: Date, to: Date } where `to` is always "now".
 * Returns null when period is unrecognised or not provided.
 */
export function getPeriodRange(period: string | undefined): { from: Date; to: Date } | null {
  if (!period) return null;

  const now = new Date();

  if (period === 'daily') {
    // Start of today in UTC (midnight local MST = 07:00 UTC)
    const from = new Date(now);
    from.setHours(0, 0, 0, 0);
    return { from, to: now };
  }

  if (period === 'weekly') {
    // Monday 00:00:00 of the current week
    const from = new Date(now);
    from.setHours(0, 0, 0, 0);
    const day = from.getDay(); // 0=Sun, 1=Mon … 6=Sat
    const diffToMonday = day === 0 ? -6 : 1 - day;
    from.setDate(from.getDate() + diffToMonday);
    return { from, to: now };
  }

  if (period === 'cum-monthly') {
    const from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return { from, to: now };
  }

  if (period === 'cum-yearly') {
    const from = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    return { from, to: now };
  }

  return null;
}
