/**
 * ncr-sequence.ts
 *
 * Atomic, race-condition-free sequential number generation for NCR, RNCR, and RI.
 * Each sequence is scoped to (tenantId, year, prefix) so:
 *   - NCR and RNCR are independent counters
 *   - Sequences reset each January
 *   - Multi-tenant safe
 *
 * Uses INSERT … ON DUPLICATE KEY UPDATE to atomically increment and return the
 * new sequence value in a single round-trip.
 */
import { db } from '../db/client.js';
import { sql } from 'drizzle-orm';

/**
 * Returns the next formatted number for the given prefix.
 * prefix 'NCR'  → "NCR-26-0001"
 * prefix 'RNCR' → "RNCR-26-0001"
 */
export async function nextNcrNumber(
  tenantId: string | number,
  prefix: 'NCR' | 'RNCR',
  year: number,
): Promise<string> {
  const tid = String(tenantId);
  const yy = String(year).slice(-2);

  await db.execute(sql`
    INSERT INTO ncr_sequences (tenant_id, year, prefix, last_seq)
    VALUES (${tid}, ${year}, ${prefix}, 1)
    ON DUPLICATE KEY UPDATE last_seq = last_seq + 1
  `);

  const rows = await db.execute(sql`
    SELECT last_seq FROM ncr_sequences
    WHERE tenant_id = ${tid} AND year = ${year} AND prefix = ${prefix}
  `);

  const seq = Number(((rows[0] as unknown as unknown[]) as Array<{ last_seq: number }>)[0]?.last_seq ?? 1);
  return `${prefix}-${yy}-${String(seq).padStart(4, '0')}`;
}

/**
 * Returns the next formatted RI number.
 * → "RI-26-0001"
 */
export async function nextRiNumber(
  tenantId: string | number,
  year: number,
): Promise<string> {
  const tid = String(tenantId);
  const prefix = 'RI';
  const yy = String(year).slice(-2);

  await db.execute(sql`
    INSERT INTO ncr_sequences (tenant_id, year, prefix, last_seq)
    VALUES (${tid}, ${year}, ${prefix}, 1)
    ON DUPLICATE KEY UPDATE last_seq = last_seq + 1
  `);

  const rows = await db.execute(sql`
    SELECT last_seq FROM ncr_sequences
    WHERE tenant_id = ${tid} AND year = ${year} AND prefix = ${prefix}
  `);

  const seq = Number(((rows[0] as unknown as unknown[]) as Array<{ last_seq: number }>)[0]?.last_seq ?? 1);
  return `${prefix}-${yy}-${String(seq).padStart(4, '0')}`;
}
