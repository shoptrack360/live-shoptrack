/**
 * Demo seed — tooling_certifications + employee_training
 * Run once: npx tsx src/server/db/seed-demo.ts
 * Safe to re-run: uses INSERT IGNORE so duplicates are skipped.
 */
import { db } from './client.js';
import { toolingCertifications, employeeTraining } from './schema.js';
import { sql } from 'drizzle-orm';

const TENANT_ID = 1;

// ── Tooling Certifications ────────────────────────────────────────────────────
const tools = [
  {
    tenantId:          TENANT_ID,
    toolId:            'TOOL-001',
    toolName:          'Torque Wrench — 50–250 ft·lb',
    description:       'Snap-On TECHANGLE digital torque wrench; calibrated to NIST traceable standard',
    certificationDate: '2026-01-15',
    expiryDate:        '2027-01-15',
    certifiedBy:       'R. Castillo — QA Lead',
    active:            true,
  },
  {
    tenantId:          TENANT_ID,
    toolId:            'TOOL-002',
    toolName:          'Rivet Gun — Pneumatic (Cherry Max)',
    description:       'Pneumatic rivet puller; certified per AS9100 Rev D tooling control plan',
    certificationDate: '2026-02-10',
    expiryDate:        '2027-02-10',
    certifiedBy:       'M. Torres — Tooling Supervisor',
    active:            true,
  },
  {
    tenantId:          TENANT_ID,
    toolId:            'TOOL-003',
    toolName:          'Digital Caliper — 0–12 in',
    description:       'Mitutoyo 500-196-30; calibration sticker current; resolution 0.0005 in',
    certificationDate: '2026-03-01',
    expiryDate:        '2026-12-01',
    certifiedBy:       'R. Castillo — QA Lead',
    active:            true,
  },
  {
    tenantId:          TENANT_ID,
    toolId:            'TOOL-004',
    toolName:          'Borescope — Rigid 4mm',
    description:       'Olympus IPLEX NX; used for internal bore and cavity inspection',
    certificationDate: '2025-11-20',
    expiryDate:        '2026-11-20',
    certifiedBy:       'J. Nguyen — Inspection Lead',
    active:            true,
  },
  {
    tenantId:          TENANT_ID,
    toolId:            'TOOL-005',
    toolName:          'Drill Press — Bench Top',
    description:       'JET JDP-17MF; annual PM completed; spindle runout within spec',
    certificationDate: '2026-04-05',
    expiryDate:        '2027-04-05',
    certifiedBy:       'M. Torres — Tooling Supervisor',
    active:            true,
  },
  {
    tenantId:          TENANT_ID,
    toolId:            'TOOL-006',
    toolName:          'Hardness Tester — Rockwell',
    description:       'Wilson Series 500; verified with certified test blocks before each use',
    certificationDate: '2026-01-30',
    expiryDate:        '2027-01-30',
    certifiedBy:       'R. Castillo — QA Lead',
    active:            true,
  },
  {
    tenantId:          TENANT_ID,
    toolId:            'TOOL-007',
    toolName:          'Hydraulic Press — 20-Ton',
    description:       'Enerpac P-Series; pressure gauge calibrated; safety relief valve tested',
    certificationDate: '2025-09-12',
    expiryDate:        '2026-09-12',
    certifiedBy:       'M. Torres — Tooling Supervisor',
    active:            false, // expired — intentional for demo KPI
  },
  {
    tenantId:          TENANT_ID,
    toolId:            'TOOL-008',
    toolName:          'Surface Plate — Grade A 24×36',
    description:       'Starrett granite surface plate; last certified by outside metrology lab',
    certificationDate: '2026-05-18',
    expiryDate:        '2027-05-18',
    certifiedBy:       'Precision Metrology Inc.',
    active:            true,
  },
];

// ── Employee Training ─────────────────────────────────────────────────────────
const training = [
  // Assembly
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-001',
    employeeName:   'Carlos Mendez',
    badgeNumber:    'B-1042',
    email:          'c.mendez@shoptrack360.com',
    trainingType:   'OJT',
    department:     'Assembly',
    taskNumber:     'ASY-T-014',
    courseName:     'Structural Fastener Installation — Torque & Inspect',
    completionDate: '2026-03-10',
    expiryDate:     '2028-03-10',
    instructor:     'R. Castillo',
    active:         true,
  },
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-002',
    employeeName:   'Carlos Mendez',
    badgeNumber:    'B-1042',
    email:          'c.mendez@shoptrack360.com',
    trainingType:   'Classroom',
    department:     'Assembly',
    taskNumber:     'QA-T-003',
    courseName:     'FOD Awareness & Prevention',
    completionDate: '2026-01-22',
    expiryDate:     '2027-01-22',
    instructor:     'J. Nguyen',
    active:         true,
  },
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-003',
    employeeName:   'Diana Reyes',
    badgeNumber:    'B-1078',
    email:          'd.reyes@shoptrack360.com',
    trainingType:   'OJT',
    department:     'Assembly',
    taskNumber:     'ASY-T-022',
    courseName:     'Composite Bonding — Surface Prep & Cure Monitoring',
    completionDate: '2026-04-15',
    expiryDate:     '2028-04-15',
    instructor:     'M. Torres',
    active:         true,
  },
  // Inspection / QA
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-004',
    employeeName:   'James Okafor',
    badgeNumber:    'B-0991',
    email:          'j.okafor@shoptrack360.com',
    trainingType:   'Certification',
    department:     'Quality Assurance',
    taskNumber:     'QA-T-011',
    courseName:     'AS9100 Rev D Internal Auditor',
    completionDate: '2026-02-28',
    expiryDate:     '2029-02-28',
    instructor:     'ASQ Certified Trainer',
    active:         true,
  },
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-005',
    employeeName:   'James Okafor',
    badgeNumber:    'B-0991',
    email:          'j.okafor@shoptrack360.com',
    trainingType:   'OJT',
    department:     'Quality Assurance',
    taskNumber:     'QA-T-007',
    courseName:     'Dimensional Inspection — CMM Operation',
    completionDate: '2025-11-05',
    expiryDate:     '2027-11-05',
    instructor:     'R. Castillo',
    active:         true,
  },
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-006',
    employeeName:   'Sandra Kim',
    badgeNumber:    'B-1105',
    email:          's.kim@shoptrack360.com',
    trainingType:   'OJT',
    department:     'Quality Assurance',
    taskNumber:     'QA-T-009',
    courseName:     'Receiving Inspection — Incoming Material Review',
    completionDate: '2026-06-01',
    expiryDate:     '2028-06-01',
    instructor:     'J. Nguyen',
    active:         true,
  },
  // Fabrication
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-007',
    employeeName:   'Tony Vasquez',
    badgeNumber:    'B-1033',
    email:          't.vasquez@shoptrack360.com',
    trainingType:   'OJT',
    department:     'Fabrication',
    taskNumber:     'FAB-T-005',
    courseName:     'Sheet Metal Forming — Brake Press Operation',
    completionDate: '2026-05-20',
    expiryDate:     '2028-05-20',
    instructor:     'M. Torres',
    active:         true,
  },
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-008',
    employeeName:   'Tony Vasquez',
    badgeNumber:    'B-1033',
    email:          't.vasquez@shoptrack360.com',
    trainingType:   'Classroom',
    department:     'Fabrication',
    taskNumber:     'SAF-T-002',
    courseName:     'Hazardous Materials Handling — Shop Chemicals',
    completionDate: '2025-08-14',
    expiryDate:     '2026-08-14',  // expiring soon — intentional for demo
    instructor:     'EHS Coordinator',
    active:         true,
  },
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-009',
    employeeName:   'Maria Flores',
    badgeNumber:    'B-1119',
    email:          'm.flores@shoptrack360.com',
    trainingType:   'OJT',
    department:     'Fabrication',
    taskNumber:     'FAB-T-012',
    courseName:     'CNC Mill Setup & G-Code Verification',
    completionDate: '2026-07-08',
    expiryDate:     '2028-07-08',
    instructor:     'M. Torres',
    active:         true,
  },
  // Maintenance
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-010',
    employeeName:   'Derek Huang',
    badgeNumber:    'B-0887',
    email:          'd.huang@shoptrack360.com',
    trainingType:   'Certification',
    department:     'Maintenance',
    taskNumber:     'MNT-T-001',
    courseName:     'Lockout/Tagout (LOTO) — Authorized Employee',
    completionDate: '2026-03-25',
    expiryDate:     '2027-03-25',
    instructor:     'EHS Coordinator',
    active:         true,
  },
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-011',
    employeeName:   'Derek Huang',
    badgeNumber:    'B-0887',
    email:          'd.huang@shoptrack360.com',
    trainingType:   'OJT',
    department:     'Maintenance',
    taskNumber:     'MNT-T-008',
    courseName:     'Pneumatic System PM — Compressors & Distribution',
    completionDate: '2026-06-30',
    expiryDate:     '2028-06-30',
    instructor:     'R. Castillo',
    active:         true,
  },
  {
    tenantId:       TENANT_ID,
    trainingId:     'TRN-2026-012',
    employeeName:   'Lisa Park',
    badgeNumber:    'B-1201',
    email:          'l.park@shoptrack360.com',
    trainingType:   'Classroom',
    department:     'Maintenance',
    taskNumber:     'SAF-T-006',
    courseName:     'Electrical Safety — NFPA 70E Arc Flash Awareness',
    completionDate: '2024-09-10',
    expiryDate:     '2026-09-10',  // expired — intentional for demo KPI
    instructor:     'EHS Coordinator',
    active:         false,
  },
];

async function seed() {
  console.log('Seeding demo data…');

  // Tooling certs — INSERT IGNORE via raw SQL to skip duplicates
  for (const row of tools) {
    await db.execute(sql`
      INSERT IGNORE INTO tooling_certifications
        (tenant_id, tool_id, tool_name, description, certification_date, expiry_date, certified_by, active)
      VALUES
        (${row.tenantId}, ${row.toolId}, ${row.toolName}, ${row.description ?? null},
         ${row.certificationDate ?? null}, ${row.expiryDate ?? null}, ${row.certifiedBy ?? null}, ${row.active})
    `);
  }
  console.log(`  ✓ ${tools.length} tooling certification rows`);

  // Employee training
  for (const row of training) {
    await db.execute(sql`
      INSERT IGNORE INTO employee_training
        (tenant_id, training_id, employee_name, badge_number, email, training_type,
         department, task_number, course_name, completion_date, expiry_date, instructor, active)
      VALUES
        (${row.tenantId}, ${row.trainingId}, ${row.employeeName}, ${row.badgeNumber},
         ${row.email ?? null}, ${row.trainingType}, ${row.department ?? null},
         ${row.taskNumber ?? null}, ${row.courseName ?? null}, ${row.completionDate ?? null},
         ${row.expiryDate ?? null}, ${row.instructor ?? null}, ${row.active})
    `);
  }
  console.log(`  ✓ ${training.length} employee training rows`);

  console.log('Demo seed complete.');
  process.exit(0);
}

seed().catch((err) => { console.error(err); process.exit(1); });
