import { db } from '../src/server/db/client';
import { aircraft } from '../src/server/db/schema';
import { eq, asc, inArray } from 'drizzle-orm';

async function main() {
  // 1. Find all rows
  const rows = await db.select({ id: aircraft.id, sn: aircraft.serialNumber, active: aircraft.active })
    .from(aircraft)
    .where(eq(aircraft.tenantId, 1))
    .orderBy(asc(aircraft.serialNumber));

  console.log('Before — total rows:', rows.length);
  console.log('All S/Ns:', rows.map(r => r.sn).join(', '));

  // 2. Identify junk rows: prefixed "S/N XXXX" duplicates + TEST-9999
  const junkIds = rows
    .filter(r => r.sn.startsWith('S/N ') || r.sn === 'TEST-9999')
    .map(r => r.id);

  console.log('Junk IDs to delete:', junkIds);

  if (junkIds.length > 0) {
    await db.delete(aircraft).where(inArray(aircraft.id, junkIds));
    console.log(`Deleted ${junkIds.length} junk rows.`);
  }

  // 3. Set all remaining rows to active = true
  await db.update(aircraft)
    .set({ active: true })
    .where(eq(aircraft.tenantId, 1));

  // 4. Verify final state
  const final = await db.select({ sn: aircraft.serialNumber, active: aircraft.active })
    .from(aircraft)
    .where(eq(aircraft.tenantId, 1))
    .orderBy(asc(aircraft.serialNumber));

  console.log('\nAfter — total rows:', final.length);
  console.log('All S/Ns:', final.map(r => r.sn).join(', '));
  console.log('All active:', final.every(r => r.active));

  process.exit(0);
}
main();
