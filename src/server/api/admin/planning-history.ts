/**
 * Planning History — shared audit helper
 *
 * Call recordHistory() from any aircraft or task mutation handler to write
 * a row into planning_history.  All parameters are plain strings so callers
 * don't need to import the schema themselves.
 *
 * changedBy: the planner's username, passed in from the request body.
 */
import { db } from '../../db/index.js';
import { planningHistory } from '../../db/schema.js';

export type HistoryAction = 'added' | 'updated' | 'deactivated' | 'activated' | 'deleted';
export type EntityType = 'aircraft' | 'task' | 'workorder';

export interface HistoryEntry {
  entityType: EntityType;
  entityId: number;
  entityRef: string;          // human label — S/N or task number
  action: HistoryAction;
  field?: string | null;      // which field changed; null for add/delete
  oldValue?: string | null;
  newValue?: string | null;
  changedBy?: string | null;  // planner username
}

export async function recordHistory(entry: HistoryEntry): Promise<void> {
  await db.insert(planningHistory).values({
    entityType: entry.entityType,
    entityId:   entry.entityId,
    entityRef:  entry.entityRef,
    action:     entry.action,
    field:      entry.field ?? null,
    oldValue:   entry.oldValue ?? null,
    newValue:   entry.newValue ?? null,
    changedBy:  entry.changedBy ?? null,
  });
}

/**
 * Diff two records and write one history row per changed field.
 * Only fields present in `fields` are compared.
 */
export async function recordDiff(
  entityType: EntityType,
  entityId: number,
  entityRef: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: string[],
  changedBy?: string | null,
): Promise<void> {
  for (const field of fields) {
    // eslint-disable-next-line security/detect-object-injection
    const oldVal = before[field] == null ? '' : String(before[field]);
    // eslint-disable-next-line security/detect-object-injection
    const newVal = after[field]  == null ? '' : String(after[field]);
    if (oldVal === newVal) continue;

    // Determine action label for active toggle
    let action: HistoryAction = 'updated';
    if (field === 'active') {
      // eslint-disable-next-line security/detect-object-injection
      action = after[field] ? 'activated' : 'deactivated';
    }

    await recordHistory({ entityType, entityId, entityRef, action, field, oldValue: oldVal, newValue: newVal, changedBy: changedBy ?? null });
  }
}
