import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Parse a datetime string from MySQL/Drizzle as UTC.
 * MySQL returns datetimes without a timezone suffix (e.g. "2026-11-11 16:42:00").
 * Without the "Z", JavaScript's Date constructor treats the string as LOCAL time,
 * which produces a wrong timestamp on any client not running UTC.
 * This helper appends "Z" when no timezone info is present so the value is
 * always interpreted as UTC — matching how it was stored.
 */
export function toUtc(s: string | null | undefined): Date {
  if (!s) return new Date(NaN);
  // Already has timezone info (Z, +HH:MM, -HH:MM, or T...Z form)
  if (/[Zz]$/.test(s) || /[+-]d{2}:d{2}$/.test(s)) return new Date(s);
  // MySQL "YYYY-MM-DD HH:MM:SS" or ISO without Z — force UTC
  return new Date(s.replace(' ', 'T') + 'Z');
}
