import { db } from '../src/server/db/client';
import { aircraft } from '../src/server/db/schema';
import { eq, asc } from 'drizzle-orm';

async function main() {
  const rows = await db.select({ sn: aircraft.serialNumber, active: aircraft.active })
    .from(aircraft)
    .where(eq(aircraft.tenantId, 1))
    .orderBy(asc(aircraft.serialNumber));
  console.log('Total:', rows.length);
  console.log('All S/Ns:', rows.map(r => r.sn).join(', '));
  const act   = rows.filter(r => r.active);
  const inact = rows.filter(r => !r.active);
  console.log('Active  :', act.length,   act.map(r => r.sn).join(', '));
  console.log('Inactive:', inact.length, inact.map(r => r.sn).join(', '));
  process.exit(0);
}
main();
