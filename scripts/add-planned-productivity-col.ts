import { db } from '../src/server/db/client.js';
import { sql } from 'drizzle-orm';

// Add planned_productivity column to task_planning if it doesn't exist
const cols = await db.execute(sql`SHOW COLUMNS FROM task_planning`);
const fields = (cols[0] as any[]).map((r: any) => r.Field);

if (fields.includes('planned_productivity')) {
  console.log('Column planned_productivity already exists — nothing to do.');
} else {
  await db.execute(sql`
    ALTER TABLE task_planning
    ADD COLUMN planned_productivity VARCHAR(16) NULL DEFAULT NULL
    AFTER productivity
  `);
  console.log('Column planned_productivity added successfully.');
}

process.exit(0);
