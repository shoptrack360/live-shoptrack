/**
 * Shared lookup helper for stockroom inventory rows.
 *
 * Identity rule: exactly ONE of partNumber or kitNumber is set on each row.
 * Callers pass whichever identifier they have; this returns the matching row or null.
 */
import { db } from '../../db/index.js';
import { stockroomInventory } from '../../db/schema.js';
import { eq, and, isNull } from 'drizzle-orm';

type InventoryRow = typeof stockroomInventory.$inferSelect;

export async function lookupInventory(
  tenantId: number,
  partNumber: string | null | undefined,
  kitNumber: string | null | undefined,
): Promise<InventoryRow | null> {
  if (kitNumber && kitNumber.trim()) {
    const [row] = await db
      .select()
      .from(stockroomInventory)
      .where(and(
        eq(stockroomInventory.tenantId, tenantId),
        eq(stockroomInventory.kitNumber, kitNumber.trim()),
        isNull(stockroomInventory.partNumber),
      ))
      .limit(1);
    return row ?? null;
  }
  if (partNumber && partNumber.trim()) {
    const [row] = await db
      .select()
      .from(stockroomInventory)
      .where(and(
        eq(stockroomInventory.tenantId, tenantId),
        eq(stockroomInventory.partNumber, partNumber.trim()),
        isNull(stockroomInventory.kitNumber),
      ))
      .limit(1);
    return row ?? null;
  }
  return null;
}

/** Returns a display label for error messages: "Kit KIT-001" or "Part ABC-123" */
export function itemLabel(partNumber?: string | null, kitNumber?: string | null): string {
  if (kitNumber) return `Kit "${kitNumber}"`;
  if (partNumber) return `Part "${partNumber}"`;
  return 'item';
}
