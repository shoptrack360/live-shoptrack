/**
 * seed-demo.ts
 *
 * Inserts demo rows for Tooling Certifications (8 rows) and Employee Training
 * (12 rows) on every server startup using INSERT IGNORE — safe to run
 * repeatedly; existing rows (matched by unique tool_id / training_id) are
 * silently skipped.
 *
 * All rows belong to tenant_id = 1 (ShopTrack 360 seed tenant).
 */

import { db } from './client.js';
import { toolingCertifications, employeeTraining } from './schema.js';
import { sql } from 'drizzle-orm';

// ── helpers ──────────────────────────────────────────────────────────────────

function daysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysAgo(days: number): string {
  return daysFromNow(-days);
}

// ── tooling cert demo rows ────────────────────────────────────────────────────

const toolingRows: (typeof toolingCertifications.$inferInsert)[] = [
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-001',
    toolName: 'Torque Wrench Set — 50–250 Nm',
    description: 'Snap-on TECH3FR250 series; calibrated to ASME B107.300',
    certificationDate: daysAgo(180),
    expiryDate: daysFromNow(185),   // valid — expires in ~6 months
    certifiedBy: 'R. Castillo',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-002',
    toolName: 'Digital Micrometer — 0–25 mm',
    description: 'Mitutoyo 293-831-30; resolution 0.001 mm',
    certificationDate: daysAgo(90),
    expiryDate: daysFromNow(275),   // valid
    certifiedBy: 'M. Torres',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-003',
    toolName: 'Hydraulic Press — 20-Ton',
    description: 'Enerpac P-Series; annual recertification required',
    certificationDate: daysAgo(400),
    expiryDate: daysAgo(35),        // EXPIRED
    certifiedBy: 'J. Nguyen',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-004',
    toolName: 'CMM Probe — Renishaw TP20',
    description: 'Coordinate measuring machine stylus; ISO 10360-5',
    certificationDate: daysAgo(60),
    expiryDate: daysFromNow(12),    // EXPIRING SOON (within 30 days)
    certifiedBy: 'R. Castillo',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-005',
    toolName: 'Ultrasonic Thickness Gauge',
    description: 'Olympus 38DL PLUS; calibrated per ASTM E797',
    certificationDate: daysAgo(30),
    expiryDate: daysFromNow(335),   // valid
    certifiedBy: 'S. Patel',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-006',
    toolName: 'Dial Indicator — 0.001" Resolution',
    description: 'Starrett 25-441J; used on fixture verification jigs',
    certificationDate: daysAgo(120),
    expiryDate: daysFromNow(245),   // valid
    certifiedBy: 'M. Torres',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-007',
    toolName: 'Hardness Tester — Rockwell HRC',
    description: 'Wilson Series 500; ASTM E18 compliance',
    certificationDate: daysAgo(200),
    expiryDate: daysFromNow(165),   // valid
    certifiedBy: 'J. Nguyen',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-008',
    toolName: 'Laser Alignment System',
    description: 'PRÜFTECHNIK ROTALIGN Ultra; shaft alignment',
    certificationDate: daysAgo(15),
    expiryDate: daysFromNow(350),   // valid
    certifiedBy: 'S. Patel',
    active: true,
  },
];

// ── employee training demo rows ───────────────────────────────────────────────

const trainingRows: (typeof employeeTraining.$inferInsert)[] = [
  // Quality Assurance
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-001',
    employeeName: 'Ana Reyes',
    badgeNumber: 'B-1042',
    email: 'a.reyes@shoptrack360.com',
    trainingType: 'Certification',
    department: 'Quality Assurance',
    taskNumber: 'QA-101',
    courseName: 'AS9100D Internal Auditor',
    completionDate: daysAgo(45),
    expiryDate: daysFromNow(320),
    instructor: 'R. Castillo',
    active: true,
  },
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-002',
    employeeName: 'Derek Holt',
    badgeNumber: 'B-1078',
    email: 'd.holt@shoptrack360.com',
    trainingType: 'On-the-Job',
    department: 'Quality Assurance',
    taskNumber: 'QA-204',
    courseName: 'First Article Inspection (FAI) — AS9102',
    completionDate: daysAgo(10),
    expiryDate: daysFromNow(355),
    instructor: 'M. Torres',
    active: true,
  },
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-003',
    employeeName: 'Priya Nair',
    badgeNumber: 'B-1055',
    email: 'p.nair@shoptrack360.com',
    trainingType: 'Refresher',
    department: 'Quality Assurance',
    taskNumber: 'QA-101',
    courseName: 'AS9100D Internal Auditor',
    completionDate: daysAgo(380),
    expiryDate: daysAgo(15),        // EXPIRED
    instructor: 'R. Castillo',
    active: true,
  },
  // Manufacturing
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-004',
    employeeName: 'Carlos Mendez',
    badgeNumber: 'B-2011',
    email: 'c.mendez@shoptrack360.com',
    trainingType: 'Certification',
    department: 'Manufacturing',
    taskNumber: 'MFG-310',
    courseName: 'CNC Mill Operation — Haas VF-2',
    completionDate: daysAgo(60),
    expiryDate: daysFromNow(305),
    instructor: 'J. Nguyen',
    active: true,
  },
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-005',
    employeeName: 'Tanya Brooks',
    badgeNumber: 'B-2034',
    email: 't.brooks@shoptrack360.com',
    trainingType: 'On-the-Job',
    department: 'Manufacturing',
    taskNumber: 'MFG-415',
    courseName: 'Composite Layup — Wet Process',
    completionDate: daysAgo(25),
    expiryDate: daysFromNow(340),
    instructor: 'S. Patel',
    active: true,
  },
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-006',
    employeeName: 'Luis Vargas',
    badgeNumber: 'B-2067',
    email: 'l.vargas@shoptrack360.com',
    trainingType: 'Refresher',
    department: 'Manufacturing',
    taskNumber: 'MFG-310',
    courseName: 'CNC Mill Operation — Haas VF-2',
    completionDate: daysAgo(5),
    expiryDate: daysFromNow(20),    // EXPIRING SOON
    instructor: 'J. Nguyen',
    active: true,
  },
  // Engineering
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-007',
    employeeName: 'Sarah Kim',
    badgeNumber: 'B-3008',
    email: 's.kim@shoptrack360.com',
    trainingType: 'Certification',
    department: 'Engineering',
    taskNumber: 'ENG-502',
    courseName: 'GD&T — ASME Y14.5 Fundamentals',
    completionDate: daysAgo(90),
    expiryDate: daysFromNow(275),
    instructor: 'M. Torres',
    active: true,
  },
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-008',
    employeeName: 'Omar Farouk',
    badgeNumber: 'B-3021',
    email: 'o.farouk@shoptrack360.com',
    trainingType: 'On-the-Job',
    department: 'Engineering',
    taskNumber: 'ENG-610',
    courseName: 'DFM Review Process',
    completionDate: daysAgo(120),
    expiryDate: daysFromNow(245),
    instructor: 'R. Castillo',
    active: true,
  },
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-009',
    employeeName: 'Mei Lin',
    badgeNumber: 'B-3045',
    email: 'm.lin@shoptrack360.com',
    trainingType: 'Certification',
    department: 'Engineering',
    taskNumber: 'ENG-502',
    courseName: 'GD&T — ASME Y14.5 Fundamentals',
    completionDate: daysAgo(200),
    expiryDate: daysFromNow(165),
    instructor: 'M. Torres',
    active: true,
  },
  // Operations
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-010',
    employeeName: 'James Okafor',
    badgeNumber: 'B-4003',
    email: 'j.okafor@shoptrack360.com',
    trainingType: 'Certification',
    department: 'Operations',
    taskNumber: 'OPS-701',
    courseName: 'Forklift Operator — OSHA 29 CFR 1910.178',
    completionDate: daysAgo(30),
    expiryDate: daysFromNow(335),
    instructor: 'S. Patel',
    active: true,
  },
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-011',
    employeeName: 'Rachel Gomez',
    badgeNumber: 'B-4019',
    email: 'r.gomez@shoptrack360.com',
    trainingType: 'Refresher',
    department: 'Operations',
    taskNumber: 'OPS-701',
    courseName: 'Forklift Operator — OSHA 29 CFR 1910.178',
    completionDate: daysAgo(370),
    expiryDate: daysAgo(5),         // EXPIRED
    instructor: 'S. Patel',
    active: true,
  },
  {
    tenantId: 1,
    trainingId: 'DEMO-TRN-012',
    employeeName: 'Kevin Tran',
    badgeNumber: 'B-4031',
    email: 'k.tran@shoptrack360.com',
    trainingType: 'On-the-Job',
    department: 'Operations',
    taskNumber: 'OPS-820',
    courseName: 'Receiving Inspection Procedure',
    completionDate: daysAgo(15),
    expiryDate: daysFromNow(350),
    instructor: 'J. Nguyen',
    active: true,
  },
];

// ── main export ───────────────────────────────────────────────────────────────

export async function seedDemoData(): Promise<void> {
  try {
    // INSERT IGNORE via raw SQL so duplicate unique keys are silently skipped
    for (const row of toolingRows) {
      await db.execute(sql`
        INSERT IGNORE INTO tooling_certifications
          (tenant_id, tool_id, tool_name, description,
           certification_date, expiry_date, certified_by, active)
        VALUES
          (${row.tenantId}, ${row.toolId}, ${row.toolName}, ${row.description ?? null},
           ${row.certificationDate ?? null}, ${row.expiryDate ?? null},
           ${row.certifiedBy ?? null}, ${row.active ? 1 : 0})
      `);
    }

    for (const row of trainingRows) {
      await db.execute(sql`
        INSERT IGNORE INTO employee_training
          (tenant_id, training_id, employee_name, badge_number, email,
           training_type, department, task_number, course_name,
           completion_date, expiry_date, instructor, active)
        VALUES
          (${row.tenantId}, ${row.trainingId}, ${row.employeeName}, ${row.badgeNumber},
           ${row.email ?? null}, ${row.trainingType}, ${row.department ?? null},
           ${row.taskNumber ?? null}, ${row.courseName ?? null},
           ${row.completionDate ?? null}, ${row.expiryDate ?? null},
           ${row.instructor ?? null}, ${row.active ? 1 : 0})
      `);
    }

    console.log('[seed-demo] Demo data seeded (INSERT IGNORE — duplicates skipped).');
  } catch (err) {
    console.error('[seed-demo] Demo seed failed (non-fatal):', err);
  }
}
