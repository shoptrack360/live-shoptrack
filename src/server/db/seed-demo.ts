/**
 * Demo Data Seed
 * Inserts ~6 months of realistic fake data into tenant 1.
 * Every inserted row ID is tracked in demo_sessions for clean deletion.
 *
 * Tables seeded:
 *   task_timesheets, qa_inspections, workforce_events, safety_events,
 *   employee_training, tooling_certifications, stockroom_inventory,
 *   stockroom_movements, receiving_log
 */
import { getDatabaseCredentials } from './config.js';
import mysql, { type RowDataPacket, type ResultSetHeader } from 'mysql2/promise';

// ── Demo employees ────────────────────────────────────────────────────────────
const EMPLOYEES = [
  { name: 'Marcus Rivera',    stamp: 'MR-101', badge: 'B-1001', dept: 'Assembly' },
  { name: 'Sarah Kim',        stamp: 'SK-102', badge: 'B-1002', dept: 'Assembly' },
  { name: 'James Okafor',     stamp: 'JO-103', badge: 'B-1003', dept: 'Fabrication' },
  { name: 'Elena Vasquez',    stamp: 'EV-104', badge: 'B-1004', dept: 'Fabrication' },
  { name: 'Tyler Nguyen',     stamp: 'TN-105', badge: 'B-1005', dept: 'QA' },
  { name: 'Priya Sharma',     stamp: 'PS-106', badge: 'B-1006', dept: 'QA' },
  { name: 'Derek Holloway',   stamp: 'DH-107', badge: 'B-1007', dept: 'Assembly' },
  { name: 'Camille Fontaine', stamp: 'CF-108', badge: 'B-1008', dept: 'Receiving' },
  { name: 'Aaron Whitfield',  stamp: 'AW-109', badge: 'B-1009', dept: 'Fabrication' },
  { name: 'Nadia Petrov',     stamp: 'NP-110', badge: 'B-1010', dept: 'Assembly' },
  { name: 'Luis Castillo',    stamp: 'LC-111', badge: 'B-1011', dept: 'Fabrication' },
  { name: 'Brianna Moss',     stamp: 'BM-112', badge: 'B-1012', dept: 'QA' },
];

const QA_INSPECTORS = EMPLOYEES.filter(e => e.dept === 'QA');

const AIRCRAFT = ['SN-2201', 'SN-2202', 'SN-2203', 'SN-2204', 'SN-2205', 'SN-2206', 'SN-2207', 'SN-2208'];
const TASKS    = ['T-1001', 'T-1002', 'T-1003', 'T-1004', 'T-1005', 'T-1006', 'T-1007', 'T-1008', 'T-1009', 'T-1010'];
const WORK_ORDERS = ['WO-5001', 'WO-5002', 'WO-5003', 'WO-5004', 'WO-5005'];

const TRAINING_TYPES = ['Task Qualification', 'Safety Refresher', 'QA Procedures', 'Tool Certification', 'Composite Repair', 'Electrical Systems'];
const TOOL_NAMES = [
  { id: 'TL-001', name: 'Torque Wrench 50-250 ft-lb', desc: 'Snap-On QJDM2R250' },
  { id: 'TL-002', name: 'Digital Caliper 12"',         desc: 'Mitutoyo 500-196-30' },
  { id: 'TL-003', name: 'Rivet Gun Heavy Duty',        desc: 'Chicago Pneumatic CP4444' },
  { id: 'TL-004', name: 'Bore Scope 6mm',              desc: 'Teslong NTS300' },
  { id: 'TL-005', name: 'Pressure Gauge 0-200 PSI',    desc: 'Ashcroft 1008S' },
  { id: 'TL-006', name: 'Multimeter Digital',          desc: 'Fluke 87V' },
  { id: 'TL-007', name: 'Micrometer Set 0-3"',         desc: 'Starrett 436.1XRL' },
  { id: 'TL-008', name: 'Hydraulic Jack 10-ton',       desc: 'OTC 1514A' },
];

const PARTS = [
  { part: 'P-4401', desc: 'Aileron Hinge Bracket',   qty: 12 },
  { part: 'P-4402', desc: 'Fuel Line Assembly 36"',   qty: 8  },
  { part: 'P-4403', desc: 'Rudder Cable 1/8" x 20ft', qty: 6  },
  { part: 'P-4404', desc: 'Landing Gear Pin Set',     qty: 15 },
  { part: 'P-4405', desc: 'Avionics Connector D-Sub', qty: 24 },
  { part: 'P-4406', desc: 'Composite Panel 24x36"',   qty: 4  },
  { part: 'P-4407', desc: 'Hydraulic Fitting AN-6',   qty: 30 },
  { part: 'P-4408', desc: 'Inspection Cover Plate',   qty: 10 },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
function rnd<T>(arr: T[]): T { return arr[Math.floor(Math.random() * arr.length)]; }
function rndInt(min: number, max: number): number { return Math.floor(Math.random() * (max - min + 1)) + min; }

/** Returns a Date offset by `daysAgo` days from now, at a random shop hour */
function shopDate(daysAgo: number, hourOffset = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(6 + hourOffset, rndInt(0, 59), 0, 0);
  return d;
}

function fmtDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function fmtTs(d: Date): string {
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

async function track(conn: mysql.Connection, tableName: string, id: number): Promise<void> {
  await conn.execute('INSERT INTO demo_sessions (table_name, row_id) VALUES (?, ?)', [tableName, id]);
}

// ── Main seed function ────────────────────────────────────────────────────────
export async function seedDemoData(): Promise<Record<string, number>> {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host, port: creds.port, user: creds.user,
    password: creds.password, database: creds.database,
    ssl: { rejectUnauthorized: false },
  });

  const counts: Record<string, number> = {};

  try {
    // ── 1. task_timesheets (~300 rows over 180 days) ─────────────────────────
    let tsCount = 0;
    for (let day = 180; day >= 1; day--) {
      // 3-6 entries per working day (skip ~30% of days as weekends/holidays)
      if (Math.random() < 0.28) continue;
      const entriesPerDay = rndInt(3, 6);
      for (let e = 0; e < entriesPerDay; e++) {
        const emp = rnd(EMPLOYEES.filter(em => em.dept !== 'QA'));
        const aircraft = rnd(AIRCRAFT);
        const task = rnd(TASKS);
        const wo = rnd(WORK_ORDERS);
        const isRework = Math.random() < 0.12;
        const hoursWorked = (rndInt(8, 48) / 10); // 0.8 – 4.8 hrs
        const dateIn = shopDate(day, e);
        const dateOut = new Date(dateIn.getTime() + hoursWorked * 3600 * 1000);
        const statuses = ['COMPLETE', 'COMPLETE', 'COMPLETE', 'REWORK', 'APPROVED'];
        const status = isRework ? 'REWORK' : rnd(statuses);
        const qaStatuses = ['APPROVED', 'APPROVED', 'APPROVED', 'REJECTED', 'PENDING_QA'];
        const qaStatus = status === 'REWORK' ? 'REJECTED' : rnd(qaStatuses);
        const logId = `DEMO-TS-${day}-${e}-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;

        const [res] = await conn.execute<ResultSetHeader>(
          `INSERT INTO task_timesheets
            (tenant_id, log_id, name, stamp_number, aircraft_number, task_number, work_order,
             rework, date_time_in, date_time_out, total_hours, status, qa_status)
           VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [logId, emp.name, emp.stamp, aircraft, task, wo,
           isRework ? 1 : 0, fmtTs(dateIn), fmtTs(dateOut),
           hoursWorked.toFixed(2), status, qaStatus]
        );
        await track(conn, 'task_timesheets', res.insertId);
        tsCount++;
      }
    }
    counts['task_timesheets'] = tsCount;

    // ── 2. qa_inspections (~120 rows) ────────────────────────────────────────
    // Fetch the demo timesheet log IDs we just inserted
    const [tsRows] = await conn.execute<RowDataPacket[]>(
      `SELECT ts.id, ts.log_id, ts.aircraft_number, ts.task_number
         FROM task_timesheets ts
         JOIN demo_sessions ds ON ds.table_name = 'task_timesheets' AND ds.row_id = ts.id
        WHERE ts.tenant_id = 1
        ORDER BY RAND() LIMIT 120`
    );

    let qaCount = 0;
    for (const row of tsRows) {
      const inspector = rnd(QA_INSPECTORS);
      const results = ['PASS', 'PASS', 'PASS', 'PASS', 'FAIL', 'REWORK'];
      const result = rnd(results);
      const inspId = `DEMO-QA-${row.id}-${Math.random().toString(36).slice(2,7)}`;
      const [res] = await conn.execute<ResultSetHeader>(
        `INSERT INTO qa_inspections
           (tenant_id, inspection_id, inspector_name, inspector_stamp, inspection_type,
            aircraft_sn, task_number, result, ncr_required, source_id, created_at)
         VALUES (1, ?, ?, ?, 'task', ?, ?, ?, ?, ?, NOW())`,
        [inspId, inspector.name, inspector.stamp,
         row.aircraft_number, row.task_number, result,
         result === 'FAIL' ? 1 : 0, row.log_id]
      );
      await track(conn, 'qa_inspections', res.insertId);
      qaCount++;
    }
    counts['qa_inspections'] = qaCount;

    // ── 3. workforce_events (~25 rows over 180 days) ─────────────────────────
    const wfTypes = ['new_hire', 'new_hire', 'voluntary', 'involuntary', 'retirement'];
    const wfNames = [
      'Jordan Blake', 'Sofia Reyes', 'Marcus Webb', 'Tanya Osei', 'Kevin Larson',
      'Amara Singh', 'Chris Deluca', 'Fatima Al-Hassan', 'Ryan Kowalski', 'Mei-Ling Zhao',
      'Samuel Adeyemi', 'Olivia Tran', 'Nathan Bergström', 'Isabelle Moreau', 'Darius Patel',
      'Yuki Tanaka', 'Caleb Okonkwo', 'Leila Nazari', 'Ethan Drummond', 'Zara Oduya',
      'Patrick Hennessy', 'Aisha Kamara', 'Tobias Gruber', 'Valentina Cruz', 'Kwame Asante',
    ];
    let wfCount = 0;
    for (let i = 0; i < 25; i++) {
      const evType = rnd(wfTypes);
      const evDate = fmtDate(shopDate(rndInt(5, 175)));
      const empName = wfNames[i];
      const dept = rnd(['Assembly', 'Fabrication', 'QA', 'Receiving', 'Engineering']);
      const badge = `B-20${String(50 + i).padStart(2, '0')}`;
      const [res] = await conn.execute<ResultSetHeader>(
        `INSERT INTO workforce_events (tenant_id, event_type, employee_name, badge_number, department, event_date, notes)
         VALUES (1, ?, ?, ?, ?, ?, ?)`,
        [evType, empName, badge, dept, evDate,
         evType === 'new_hire' ? 'Demo hire — onboarding complete' :
         evType === 'voluntary' ? 'Voluntary resignation — personal reasons' :
         evType === 'retirement' ? 'Retirement after 22 years of service' :
         'Involuntary separation — performance']
      );
      await track(conn, 'workforce_events', res.insertId);
      wfCount++;
    }
    counts['workforce_events'] = wfCount;

    // ── 4. safety_events (~20 rows) ──────────────────────────────────────────
    const safetyTypes = ['near_miss', 'near_miss', 'first_aid', 'recordable', 'training_complete', 'training_complete', 'training_complete'];
    let sfCount = 0;
    for (let i = 0; i < 20; i++) {
      const evType = rnd(safetyTypes);
      const emp = rnd(EMPLOYEES);
      const evDate = fmtDate(shopDate(rndInt(5, 175)));
      const daysLost = evType === 'recordable' ? rndInt(1, 5) : null;
      const resolved = evType === 'training_complete' ? 1 : (Math.random() < 0.7 ? 1 : 0);
      const descs: Record<string, string> = {
        near_miss: 'Near miss — tool dropped from elevated work platform; no injury',
        first_aid: 'Minor laceration on right hand — bandaged on site, returned to work',
        recordable: 'Strain injury during component lift — reported per OSHA 300 log',
        training_complete: 'Annual safety refresher training completed — all modules passed',
      };
      const [res] = await conn.execute<ResultSetHeader>(
        `INSERT INTO safety_events (tenant_id, event_type, employee_name, badge_number, event_date, description, days_lost, resolved)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?)`,
        [evType, emp.name, emp.badge, evDate, descs[evType] ?? 'Safety event recorded', daysLost, resolved]
      );
      await track(conn, 'safety_events', res.insertId);
      sfCount++;
    }
    counts['safety_events'] = sfCount;

    // ── 5. employee_training (~30 rows) ──────────────────────────────────────
    let etCount = 0;
    for (let i = 0; i < 30; i++) {
      const emp = rnd(EMPLOYEES);
      const tType = rnd(TRAINING_TYPES);
      const task = rnd(TASKS);
      const compDate = fmtDate(shopDate(rndInt(10, 160)));
      const expDate = fmtDate(new Date(new Date(compDate).getTime() + 365 * 24 * 3600 * 1000));
      const trainId = `DEMO-TR-${i}-${Math.random().toString(36).slice(2,7)}`;
      const [res] = await conn.execute<ResultSetHeader>(
        `INSERT INTO employee_training
           (tenant_id, training_id, employee_name, badge_number, training_type, department,
            task_number, completion_date, expiry_date, instructor, active)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [trainId, emp.name, emp.badge, tType, emp.dept, task, compDate, expDate,
         rnd(['J. Martinez', 'S. Kim', 'T. Nguyen', 'P. Sharma'])]
      );
      await track(conn, 'employee_training', res.insertId);
      etCount++;
    }
    counts['employee_training'] = etCount;

    // ── 6. tooling_certifications (~8 rows) ──────────────────────────────────
    let tcCount = 0;
    for (const tool of TOOL_NAMES) {
      const certDate = fmtDate(shopDate(rndInt(30, 120)));
      const expDate  = fmtDate(new Date(new Date(certDate).getTime() + 365 * 24 * 3600 * 1000));
      // Use INSERT IGNORE to skip if tool_id already exists
      const [res] = await conn.execute<ResultSetHeader>(
        `INSERT IGNORE INTO tooling_certifications
           (tenant_id, tool_id, tool_name, description, certification_date, expiry_date, certified_by, active)
         VALUES (1, ?, ?, ?, ?, ?, ?, 1)`,
        [`DEMO-${tool.id}`, tool.name, tool.desc, certDate, expDate,
         rnd(['J. Martinez', 'A. Whitfield', 'D. Holloway'])]
      );
      if (res.affectedRows > 0) {
        await track(conn, 'tooling_certifications', res.insertId);
        tcCount++;
      }
    }
    counts['tooling_certifications'] = tcCount;

    // ── 7. stockroom_inventory + stockroom_movements (~8 parts) ──────────────
    let invCount = 0;
    let movCount = 0;
    for (const part of PARTS) {
      // Check if part already exists
      const [existing] = await conn.execute<RowDataPacket[]>(
        'SELECT id FROM stockroom_inventory WHERE tenant_id = 1 AND part_number = ?',
        [part.part]
      );
      let invId: number;
      if (existing.length === 0) {
        const [res] = await conn.execute<ResultSetHeader>(
          `INSERT INTO stockroom_inventory (tenant_id, part_number, part_description, quantity_on_hand, reorder_threshold)
           VALUES (1, ?, ?, ?, 3)`,
          [part.part, part.desc, part.qty]
        );
        invId = res.insertId;
        await track(conn, 'stockroom_inventory', invId);
        invCount++;
      } else {
        invId = (existing[0] as RowDataPacket).id as number;
      }

      // 2-4 movements per part
      let runningQty = 0;
      const movCount2 = rndInt(2, 4);
      for (let m = 0; m < movCount2; m++) {
        const mvType = rnd(['RECEIVE', 'RECEIVE', 'ISSUE', 'ADJUSTMENT']);
        const qty = mvType === 'ISSUE' ? -rndInt(1, 3) : rndInt(2, 6);
        runningQty = Math.max(0, runningQty + qty);
        const [mRes] = await conn.execute<ResultSetHeader>(
          `INSERT INTO stockroom_movements
             (tenant_id, part_number, movement_type, quantity, quantity_after, performed_by, created_at)
           VALUES (1, ?, ?, ?, ?, ?, ?)`,
          [part.part, mvType, Math.abs(qty), runningQty,
           rnd(EMPLOYEES).name,
           fmtTs(shopDate(rndInt(5, 150)))]
        );
        await track(conn, 'stockroom_movements', mRes.insertId);
        movCount++;
      }
    }
    counts['stockroom_inventory'] = invCount;
    counts['stockroom_movements'] = movCount;

    // ── 8. receiving_log (~15 rows) ───────────────────────────────────────────
    let rlCount = 0;
    for (let i = 0; i < 15; i++) {
      const part = rnd(PARTS);
      const inspector = rnd(EMPLOYEES.filter(e => e.dept === 'Receiving' || e.dept === 'QA'));
      const result = Math.random() < 0.85 ? 'PASS' : 'FAIL';
      const logId = `DEMO-RI-${i}-${Math.random().toString(36).slice(2,7)}`;
      const riNum = `RI-DEMO-${String(100 + i).padStart(3, '0')}`;
      const poNum = `PO-${String(8000 + i).padStart(5, '0')}`;
      const [res] = await conn.execute<ResultSetHeader>(
        `INSERT INTO receiving_log
           (tenant_id, log_id, ri_number, inspector_name, inspector_stamp, po_number,
            part_number, part_description, quantity, result, created_at)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [logId, riNum, inspector.name, inspector.stamp, poNum,
         part.part, part.desc, rndInt(1, 5), result,
         fmtTs(shopDate(rndInt(5, 150)))]
      );
      await track(conn, 'receiving_log', res.insertId);
      rlCount++;
    }
    counts['receiving_log'] = rlCount;

  } finally {
    await conn.end();
  }

  return counts;
}

// ── Clear demo data ───────────────────────────────────────────────────────────
export async function clearDemoData(): Promise<Record<string, number>> {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host, port: creds.port, user: creds.user,
    password: creds.password, database: creds.database,
    ssl: { rejectUnauthorized: false },
  });

  const counts: Record<string, number> = {};

  try {
    // Get all tracked rows grouped by table
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT table_name, row_id FROM demo_sessions ORDER BY id DESC'
    );

    // Group by table
    const byTable: Record<string, number[]> = {};
    for (const row of rows) {
      const t = row.table_name as string;
      if (!byTable[t]) byTable[t] = [];
      byTable[t].push(row.row_id as number);
    }

    // Delete from each table
    for (const [table, ids] of Object.entries(byTable)) {
      if (ids.length === 0) continue;
      const placeholders = ids.map(() => '?').join(',');
      const [res] = await conn.execute<ResultSetHeader>(
        `DELETE FROM \`${table}\` WHERE id IN (${placeholders})`,
        ids
      );
      counts[table] = res.affectedRows;
    }

    // Clear the tracking table
    await conn.execute('DELETE FROM demo_sessions');
    counts['demo_sessions_cleared'] = rows.length;

  } finally {
    await conn.end();
  }

  return counts;
}

// ── Status check ──────────────────────────────────────────────────────────────
export async function getDemoStatus(): Promise<{ active: boolean; rowCount: number; seededAt: string | null }> {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host, port: creds.port, user: creds.user,
    password: creds.password, database: creds.database,
    ssl: { rejectUnauthorized: false },
  });

  try {
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT COUNT(*) as cnt, MIN(seeded_at) as seeded_at FROM demo_sessions'
    );
    const cnt = (rows[0].cnt as number) ?? 0;
    const seededAt = (rows[0].seeded_at as string | null) ?? null;
    return { active: cnt > 0, rowCount: cnt, seededAt };
  } finally {
    await conn.end();
  }
}
