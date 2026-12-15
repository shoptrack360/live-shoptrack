/**
 * Compute a date range for a given period string.
 * All period boundaries are anchored to America/Los_Angeles (PDT/PST) midnight
 * so that "daily" and "weekly" filters match the user's calendar day, not UTC.
 *
 * Returns { from: Date, to: Date } where `to` is always "now".
 * Returns null when period is unrecognised or not provided.
 */

/**
 * Return a Date representing midnight (00:00:00.000) of a given
 * calendar date in the America/Los_Angeles timezone, expressed as UTC.
 *
 * We derive the offset by formatting `now` with the LA timezone and
 * comparing it to UTC — this works correctly across PST (UTC-8) and
 * PDT (UTC-7) without any external library.
 */
function laStartOfDay(date: Date): Date {
  // Format the date in LA time to get the local calendar date
  const laDateStr = date.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); // "YYYY-MM-DD"
  // Build midnight LA time as an ISO string and parse it
  // "YYYY-MM-DDT00:00:00" interpreted in LA timezone via the offset trick:
  // We create a UTC date for that calendar midnight, then adjust by the LA offset.
  const [year, month, day] = laDateStr.split('-').map(Number);

  // Determine the LA UTC offset at that midnight by formatting a reference point
  const ref = new Date(Date.UTC(year, month - 1, day, 12, 0, 0)); // noon UTC same day
  const laHourRaw = ref.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hour12: false });
  // hour12:false returns "24" at midnight in some environments — normalise to 0
  const laHour = Number(laHourRaw) % 24;
  // laHour is the LA hour when it's noon UTC; offset = 12 - laHour (hours behind UTC)
  const offsetHours = 12 - laHour;
  // Midnight LA = offsetHours:00 UTC on the same calendar date
  return new Date(Date.UTC(year, month - 1, day, offsetHours, 0, 0, 0));
}

export function getPeriodRange(period: string | undefined): { from: Date; to: Date } | null {
  if (!period) return null;

  const now = new Date();

  if (period === 'last7') {
    // Rolling 7 days back from now (not calendar-week-anchored)
    const from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return { from, to: now };
  }

  if (period === 'daily') {
    // Start of today in LA time
    const from = laStartOfDay(now);
    return { from, to: now };
  }

  if (period === 'weekly') {
    // Monday 00:00:00 LA time of the current week
    const todayMidnightLA = laStartOfDay(now);
    // What day of week is it in LA?
    const laDayStr = now.toLocaleDateString('en-US', {
      timeZone: 'America/Los_Angeles',
      weekday: 'short',
    }); // "Mon", "Tue", etc.
    const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    // eslint-disable-next-line security/detect-object-injection
    const dayOfWeek = dayMap[laDayStr] ?? now.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const from = new Date(todayMidnightLA.getTime() + diffToMonday * 24 * 60 * 60 * 1000);
    return { from, to: now };
  }

  if (period === 'cum-monthly') {
    // First day of current month at midnight LA time
    const laDateStr = now.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
    const [year, month] = laDateStr.split('-').map(Number);
    const ref = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0));
    const laHour = Number(ref.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hour12: false })) % 24;
    const offsetHours = 12 - laHour;
    const from = new Date(Date.UTC(year, month - 1, 1, offsetHours, 0, 0, 0));
    return { from, to: now };
  }

  if (period === 'cum-yearly') {
    // Jan 1 of current year at midnight LA time
    const laDateStr = now.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
    const [year] = laDateStr.split('-').map(Number);
    const ref = new Date(Date.UTC(year, 0, 1, 12, 0, 0));
    const laHour = Number(ref.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hour12: false })) % 24;
    const offsetHours = 12 - laHour;
    const from = new Date(Date.UTC(year, 0, 1, offsetHours, 0, 0, 0));
    return { from, to: now };
  }

  return null;
}
