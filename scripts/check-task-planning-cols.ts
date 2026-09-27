import { db } from '../src/server/db/client.js';
import { sql } from 'drizzle-orm';

const cols = await db.execute(sql`SHOW COLUMNS FROM task_planning`);
console.log(JSON.stringify((cols[0] as any[]).map((r: any) => r.Field), null, 2));
process.exit(0);
