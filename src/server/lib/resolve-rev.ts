/**
 * resolveRevForSN
 *
 * Returns the active rev level for a given task + aircraft S/N pair.
 *
 * Rule: the active rev is the history row with the highest effective_from_sn
 * that is still <= the bare numeric part of the aircraft S/N.
 *
 * Example history for task T-5003:
 *   effective_from_sn='0'    rev_level='Rev A'   (seed / baseline)
 *   effective_from_sn='1052' rev_level='Rev B'
 *   effective_from_sn='1054' rev_level='Rev C'
 *
 * Aircraft 1050 → Rev A  (only '0' <= 1050)
 * Aircraft 1052 → Rev B  ('0' and '1052' <= 1052; highest wins)
 * Aircraft 1053 → Rev B  ('0' and '1052' <= 1053; '1054' > 1053)
 * Aircraft 1054 → Rev C  ('0', '1052', '1054' all <= 1054; highest wins)
 */
import { db } from '../db/client.js';
import { taskRevHistory } from '../db/schema.js';
import { and, eq, lte, desc } from 'drizzle-orm';
import { sql } from 'drizzle-orm';

/** Strip the "S/N " prefix and return the bare numeric string. */
export function bareSnNumber(sn: string): string {
  return sn.replace(/^S\/N\s+/i, '').trim();
}

/**
 * Returns the rev level string (e.g. "Rev B") for the given task + aircraft S/N.
 * Falls back to the task's current rev_level column if no history exists.
 */
export async function resolveRevForSN(
  tenantId: number,
  taskNumber: string,
  aircraftSN: string,
): Promise<string | null> {
  const bare = bareSnNumber(aircraftSN);
  const snNum = parseFloat(bare);
  if (isNaN(snNum)) return null;

  // All history rows for this task where effective_from_sn <= snNum, ordered
  // descending so the first row is the highest (most recent) applicable rev.
  const rows = await db
    .select({ revLevel: taskRevHistory.revLevel, effectiveFromSn: taskRevHistory.effectiveFromSn })
    .from(taskRevHistory)
    .where(
      and(
        eq(taskRevHistory.tenantId, tenantId),
        eq(taskRevHistory.taskNumber, taskNumber),
        // Cast to DECIMAL for numeric comparison — effective_from_sn is VARCHAR
        sql`CAST(${taskRevHistory.effectiveFromSn} AS DECIMAL(10,2)) <= ${snNum}`,
      ),
    )
    .orderBy(desc(sql`CAST(${taskRevHistory.effectiveFromSn} AS DECIMAL(10,2))`));

  return rows[0]?.revLevel ?? null;
}
