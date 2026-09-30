/**
 * migrate-demo-tenant.ts
 *
 * Ensures tenant ID 2 (slug "demo") exists and is seeded with enough data
 * for a visitor sandbox session. Safe to run on every startup — all inserts
 * use INSERT IGNORE so duplicates are silently skipped.
 *
 * Demo tenant data mirrors tenant 1 but uses tenant_id = 2 throughout.
 * Visitor-created rows are tagged with a session_token column added to the
 * relevant tables by this migration so they can be wiped on session expiry.
 */

import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateDemoTenant(): Promise<void> {
  try {
    // ── 1. Ensure demo tenant row exists ─────────────────────────────────────
    await db.execute(sql`
      INSERT IGNORE INTO tenants (id, slug, name, plan, planned_productivity, active)
      VALUES (2, 'demo', 'ShopTrack 360 — Live Demo', 'enterprise', 85, 1)
    `);

    // ── 2. Add session_token column to tables that visitors can write to ──────
    // Each column is added only if it doesn't already exist (information_schema check).
    const tablesNeedingToken = [
      'task_timesheets',
      'wo_timesheets',
      'qa_task_approvals',
      'ncr_log',
      'rec_ncr_log',
      'receiving_inspection',
      'inventory_tracker',
      'tooling_certifications',
      'employee_training',
      'task_planning',
      'team_hours',
      'aircraft_summary',
      'work_orders',
      'wo_tracker',
      'qa_inspections',
      'ncr_workflow',
      'rec_ncr_forms',
      'wo_templates',
    ];

    for (const table of tablesNeedingToken) {
      const [rows] = await db.execute(sql`
        SELECT COUNT(*) AS cnt
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME   = ${table}
          AND COLUMN_NAME  = 'session_token'
      `);
      const cnt = ((rows as unknown) as { cnt: number }[])[0]?.cnt ?? 0;
      if (Number(cnt) === 0) {
        await db.execute(sql.raw(
          `ALTER TABLE \`${table}\` ADD COLUMN \`session_token\` VARCHAR(64) NULL DEFAULT NULL`
        ));
        console.log(`[migrate-demo-tenant] Added session_token to ${table}`);
      }
    }

    // ── 3. Seed demo aircraft for tenant 2 ───────────────────────────────────
    const demoAircraft = [
      { sn: 'S/N 1050', model: 'Regional Turboprop', desc: 'Primary MRO aircraft — active maintenance program' },
      { sn: 'S/N 1051', model: 'Regional Turboprop', desc: 'Secondary MRO aircraft — phase inspection' },
      { sn: 'S/N 1053', model: 'Regional Turboprop', desc: 'Line maintenance aircraft' },
      { sn: 'S/N 1054', model: 'Regional Turboprop', desc: 'Heavy check aircraft' },
    ];
    for (const a of demoAircraft) {
      await db.execute(sql`
        INSERT IGNORE INTO aircraft (tenant_id, serial_number, model, description, active)
        VALUES (2, ${a.sn}, ${a.model}, ${a.desc}, 1)
      `);
    }

    // ── 4. Seed demo tasks for tenant 2 ──────────────────────────────────────
    const demoTasks = [
      { num: '01-0300', rev: 'Rev A', desc: 'Initial inspection — section 1 panel removal' },
      { num: '01-0400', rev: 'Rev A', desc: 'Structural fastener inspection' },
      { num: '01-0500', rev: 'Rev B', desc: 'Corrosion treatment — forward section' },
      { num: '01-0600', rev: 'Rev A', desc: 'Seal replacement — access panels' },
      { num: '01-0700', rev: 'Rev A', desc: 'Wiring harness inspection — zone 1' },
      { num: '02-0100', rev: 'Rev C', desc: 'Engine mount inspection' },
      { num: '02-0200', rev: 'Rev A', desc: 'Fuel system leak check' },
      { num: '02-0300', rev: 'Rev B', desc: 'Hydraulic line inspection — main gear' },
      { num: '02-0400', rev: 'Rev A', desc: 'Landing gear actuator check' },
      { num: '02-0500', rev: 'Rev A', desc: 'Brake assembly inspection' },
      { num: '03-0100', rev: 'Rev A', desc: 'Avionics bay inspection' },
      { num: '03-0120', rev: 'Rev B', desc: 'Flight management system check' },
      { num: '04-0100', rev: 'Rev A', desc: 'Interior cabin inspection' },
      { num: '05-0100', rev: 'Rev A', desc: 'Final airworthiness inspection' },
    ];
    for (const t of demoTasks) {
      await db.execute(sql`
        INSERT IGNORE INTO tasks (tenant_id, task_number, rev_level, description, active)
        VALUES (2, ${t.num}, ${t.rev}, ${t.desc}, 1)
      `);
    }

    // ── 5. Seed demo users for tenant 2 ──────────────────────────────────────
    // Plain bcrypt hash of "demo123" at cost 12 — pre-computed so startup is fast
    const demoHash = '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBpj2ByHBqFbGi';
    const demoUsers = [
      { username: 'demo_tech1',    badge: 'D-1001', stamp: 'DT1',  role: 'tech'      },
      { username: 'demo_tech2',    badge: 'D-1002', stamp: 'DT2',  role: 'tech'      },
      { username: 'demo_qa',       badge: 'D-2001', stamp: 'DQA',  role: 'qa'        },
      { username: 'demo_receiving',badge: 'D-3001', stamp: 'DRC',  role: 'receiving' },
    ];
    for (const u of demoUsers) {
      await db.execute(sql`
        INSERT IGNORE INTO users
          (tenant_id, username, badge_number, stamp_number, passcode_hash, role, active)
        VALUES (2, ${u.username}, ${u.badge}, ${u.stamp}, ${demoHash}, ${u.role}, 1)
      `);
    }

    // ── 6. Seed task_planning rows for tenant 2 ───────────────────────────────
    const planningRows = [
      { ac: 'S/N 1050', task: '01-0300', team: 'Team 5', actual: '0:00:23', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',  rework: '0:00:00', nonRework: '0:00:23', planned: '0:15:00', prod: '2.56%'  },
      { ac: 'S/N 1050', task: '01-0400', team: 'Team 5', actual: '0:02:38', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',  rework: '0:00:00', nonRework: '0:02:38', planned: '1:00:00', prod: '4.39%'  },
      { ac: 'S/N 1050', task: '01-0500', team: 'Team 5', actual: '0:02:02', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',  rework: '0:00:00', nonRework: '0:02:02', planned: '0:45:00', prod: '4.52%'  },
      { ac: 'S/N 1050', task: '01-0600', team: 'Team 5', actual: '0:01:02', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',  rework: '0:00:39', nonRework: '0:00:23', planned: '1:05:00', prod: '1.59%'  },
      { ac: 'S/N 1050', task: '02-0100', team: 'Team 5', actual: '0:01:35', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',  rework: '0:00:00', nonRework: '0:01:35', planned: '0:15:00', prod: '10.56%' },
      { ac: 'S/N 1050', task: '02-0200', team: 'Team 5', actual: '0:06:27', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',  rework: '0:00:00', nonRework: '0:06:27', planned: '1:00:00', prod: '10.75%' },
      { ac: 'S/N 1050', task: '02-0300', team: 'Team 5', actual: '0:05:22', status: 'In Progress',    qaStatus: 'Not Started', qaState: null,       rework: '0:03:36', nonRework: '0:01:46', planned: '0:45:00', prod: null     },
      { ac: 'S/N 1050', task: '03-0100', team: 'Team 5', actual: '0:20:36', status: 'In Progress',    qaStatus: 'Not Started', qaState: null,       rework: '0:01:22', nonRework: '0:19:14', planned: '1:00:00', prod: null     },
      { ac: 'S/N 1050', task: '03-0120', team: 'Team 5', actual: '0:02:36', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',  rework: '0:00:00', nonRework: '0:02:36', planned: '1:05:00', prod: '4.00%'  },
      { ac: 'S/N 1050', task: '04-0100', team: 'Team 4', actual: '0:00:00', status: 'Not Started',    qaStatus: 'Not Started', qaState: null,       rework: '0:00:00', nonRework: '0:00:00', planned: '0:15:00', prod: null     },
      { ac: 'S/N 1050', task: '05-0100', team: 'Team 3', actual: '0:00:00', status: 'Not Started',    qaStatus: 'Not Started', qaState: null,       rework: '0:00:00', nonRework: '0:00:00', planned: '1:00:00', prod: null     },
      { ac: 'S/N 1051', task: '01-0300', team: 'Team 5', actual: '0:03:01', status: 'In Progress',    qaStatus: 'Not Started', qaState: null,       rework: '0:00:00', nonRework: '0:03:01', planned: '0:15:00', prod: null     },
      { ac: 'S/N 1051', task: '01-0400', team: 'Team 5', actual: '0:00:25', status: 'Not Started',    qaStatus: 'Not Started', qaState: null,       rework: '0:00:00', nonRework: '0:00:25', planned: '1:00:00', prod: null     },
    ];
    for (const r of planningRows) {
      await db.execute(sql`
        INSERT IGNORE INTO task_planning
          (tenant_id, aircraft_number, task_number, team, actual_hours, status,
           qa_status, qa_state, rework_hours, non_rework_hours, planned_hours,
           productivity, planned_productivity, target)
        VALUES
          (2, ${r.ac}, ${r.task}, ${r.team}, ${r.actual}, ${r.status},
           ${r.qaStatus}, ${r.qaState ?? null}, ${r.rework}, ${r.nonRework}, ${r.planned},
           ${r.prod ?? null}, '90.00%', '90.00%')
      `);
    }

    // ── 7. Seed team_hours for tenant 2 ──────────────────────────────────────
    const teamHoursData = [
      { team: 'Team 5', ac: 'S/N 1050', actual: '1:15:15', planned: '10:45:00' },
      { team: 'Team 4', ac: 'S/N 1050', actual: '0:02:27', planned: '3:50:00'  },
      { team: 'Team 3', ac: 'S/N 1050', actual: '0:00:00', planned: '6:25:00'  },
      { team: 'Team 5', ac: 'S/N 1051', actual: '0:06:21', planned: '8:55:00'  },
      { team: 'Team 4', ac: 'S/N 1051', actual: '0:00:00', planned: '3:50:00'  },
      { team: 'Team 3', ac: 'S/N 1051', actual: '0:00:00', planned: '7:30:00'  },
      { team: 'Team 5', ac: 'S/N 1053', actual: '0:00:51', planned: '7:55:00'  },
      { team: 'Team 4', ac: 'S/N 1053', actual: '0:00:00', planned: '4:05:00'  },
      { team: 'Team 5', ac: 'S/N 1054', actual: '122:30:02', planned: '7:55:00' },
    ];
    for (const r of teamHoursData) {
      await db.execute(sql`
        INSERT IGNORE INTO team_hours (tenant_id, team, aircraft_number, actual_hours, planned_hours)
        VALUES (2, ${r.team}, ${r.ac}, ${r.actual}, ${r.planned})
      `);
    }

    // ── 8. Seed aircraft_summary for tenant 2 ────────────────────────────────
    await db.execute(sql`
      INSERT IGNORE INTO aircraft_summary
        (tenant_id, aircraft_number, productivity_per_sn, ncr_count,
         qa_inspector, mfg_eng, mrb_eng, mfg_eng_plan, correction_by, qa_approval, closed_ncrs,
         inv_in_stock, inv_temp_unavailable, inv_repurchase_needed,
         inv_stock_room, inv_moved_to_shop, inv_quarantine, promise_delivery_date)
      VALUES
        (2, 'S/N 1050', '5.43%', 2, 0, 0, 0, 0, 1, 1, 1,
         10, 2, 1, 8, 3, 2, '05-10-2026'),
        (2, 'S/N 1051', NULL, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '05-10-2026'),
        (2, 'S/N 1053', NULL, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '05-10-2026'),
        (2, 'S/N 1054', NULL, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '05-10-2026')
    `);

    // ── 9. Seed work_orders for tenant 2 ─────────────────────────────────────
    const demoWOs = [
      { num: 'ST-001', desc: 'Assembly work order — multi-step build sequence' },
      { num: 'ST-002', desc: 'Rework order — corrective action sequence' },
      { num: 'ST-005', desc: 'Process work order — multi-technician flow' },
    ];
    for (const w of demoWOs) {
      await db.execute(sql`
        INSERT IGNORE INTO work_orders (tenant_id, order_number, customer_name, description, active)
        VALUES (2, ${w.num}, 'ShopTrack Demo', ${w.desc}, 1)
      `);
    }

    // ── 10. Seed tooling certs for tenant 2 ──────────────────────────────────
    const toolingData = [
      { id: 'DEMO2-TOOL-001', name: 'Torque Wrench Set — 50–250 Nm', cert: '2026-03-01', expiry: '2027-03-01', by: 'R. Castillo' },
      { id: 'DEMO2-TOOL-002', name: 'Digital Micrometer — 0–25 mm',  cert: '2026-07-01', expiry: '2027-07-01', by: 'M. Torres'   },
      { id: 'DEMO2-TOOL-003', name: 'Hydraulic Press — 20-Ton',       cert: '2025-05-01', expiry: '2026-05-01', by: 'J. Nguyen'  },
    ];
    for (const t of toolingData) {
      await db.execute(sql`
        INSERT IGNORE INTO tooling_certifications
          (tenant_id, tool_id, tool_name, certification_date, expiry_date, certified_by, active)
        VALUES (2, ${t.id}, ${t.name}, ${t.cert}, ${t.expiry}, ${t.by}, 1)
      `);
    }

    // ── 11. Seed employee training for tenant 2 ───────────────────────────────
    const trainingData = [
      { id: 'DEMO2-TRN-001', emp: 'Ana Reyes',    badge: 'D-B1042', type: 'Certification', dept: 'Quality Assurance', course: 'AS9100D Internal Auditor',          comp: '2026-08-15', exp: '2027-08-15', inst: 'R. Castillo' },
      { id: 'DEMO2-TRN-002', emp: 'Carlos Mendez',badge: 'D-B2011', type: 'Certification', dept: 'Manufacturing',     course: 'CNC Mill Operation — Haas VF-2',    comp: '2026-07-01', exp: '2027-07-01', inst: 'J. Nguyen'   },
      { id: 'DEMO2-TRN-003', emp: 'Priya Nair',   badge: 'D-B1055', type: 'Refresher',     dept: 'Quality Assurance', course: 'AS9100D Internal Auditor',          comp: '2025-09-15', exp: '2026-09-15', inst: 'R. Castillo' },
    ];
    for (const t of trainingData) {
      await db.execute(sql`
        INSERT IGNORE INTO employee_training
          (tenant_id, training_id, employee_name, badge_number, training_type,
           department, course_name, completion_date, expiry_date, instructor, active)
        VALUES (2, ${t.id}, ${t.emp}, ${t.badge}, ${t.type},
                ${t.dept}, ${t.course}, ${t.comp}, ${t.exp}, ${t.inst}, 1)
      `);
    }

    console.log('[migrate-demo-tenant] Demo tenant 2 ready.');
  } catch (err) {
    console.error('[migrate-demo-tenant] Failed (non-fatal):', err);
  }
}
