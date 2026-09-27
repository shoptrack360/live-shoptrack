/**
 * Seed two test red-tagged tool records with expired certification dates.
 * Run once: npx tsx scripts/seed-red-tag-test.ts
 */
import { db } from '../src/server/db/client.js';
import { toolingCertifications } from '../src/server/db/schema.js';
import { eq } from 'drizzle-orm';

const TEST_TOOLS = [
  {
    tenantId:          1,
    toolId:            'TRQ-0042',
    toolName:          'Torque Wrench 42 Nm',
    description:       'Test red-tag seed — expired calibration',
    certificationDate: '01/15/2026',
    expiryDate:        '06/30/2026',   // expired ~3 months ago
    certifiedBy:       'QA Lab',
    active:            true,
  },
  {
    tenantId:          1,
    toolId:            'CMM-007',
    toolName:          'CMM Probe Set 007',
    description:       'Test red-tag seed — expired calibration',
    certificationDate: '03/01/2026',
    expiryDate:        '09/01/2026',   // expired ~4 weeks ago
    certifiedBy:       'Metrology',
    active:            true,
  },
];

async function main() {
  for (const tool of TEST_TOOLS) {
    // Upsert by toolId — safe to re-run
    const existing = await db
      .select({ id: toolingCertifications.id })
      .from(toolingCertifications)
      .where(eq(toolingCertifications.toolId, tool.toolId));

    if (existing.length > 0) {
      await db
        .update(toolingCertifications)
        .set({ expiryDate: tool.expiryDate, active: true })
        .where(eq(toolingCertifications.toolId, tool.toolId));
      console.log(`Updated: ${tool.toolId}`);
    } else {
      await db.insert(toolingCertifications).values(tool);
      console.log(`Inserted: ${tool.toolId}`);
    }
  }
  console.log('Done — red-tag test records seeded.');
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
