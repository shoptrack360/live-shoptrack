/**
 * BigQuery table definitions — schema + row mapper for each MySQL table.
 * Each entry maps a MySQL table name → BQ schema + a function that converts
 * a raw DB row into a BQ-ready JSON object.
 */

import type { BqRow } from './bq-client.js';

export interface TableDef {
  /** BigQuery table ID (snake_case) */
  bqTableId: string;
  /** BigQuery schema fields */
  schema: { fields: Array<{ name: string; type: string; mode?: string }> };
  /** MySQL query to fetch rows newer than a given timestamp */
  mysqlQuery: string;
  /** Convert a raw MySQL row to a BQ insertAll row */
  toRow: (row: Record<string, unknown>) => BqRow;
}

function ts(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

// BQ DATE fields require YYYY-MM-DD (no time component)
function dt(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  const s = String(val);
  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // Try parsing M/D/YYYY or similar
  const d = new Date(s);
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
}

function str(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  return String(val);
}

function num(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  return isNaN(n) ? null : n;
}

function bool(val: unknown): boolean | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'boolean') return val;
  if (val === 1 || val === '1') return true;
  if (val === 0 || val === '0') return false;
  return null;
}

// ── Table definitions ──────────────────────────────────────────────────────────

export const TABLE_DEFS: TableDef[] = [

  // task_timesheets
  {
    bqTableId: 'task_timesheets',
    schema: { fields: [
      { name: 'id',             type: 'INTEGER' },
      { name: 'log_id',         type: 'STRING' },
      { name: 'name',           type: 'STRING' },
      { name: 'stamp_number',   type: 'STRING' },
      { name: 'aircraft_number',type: 'STRING' },
      { name: 'task_number',    type: 'STRING' },
      { name: 'work_order',     type: 'STRING',  mode: 'NULLABLE' },
      { name: 'task_rev_level', type: 'STRING',  mode: 'NULLABLE' },
      { name: 'rework',         type: 'BOOLEAN' },
      { name: 'date_time_in',   type: 'TIMESTAMP' },
      { name: 'date_time_out',  type: 'TIMESTAMP', mode: 'NULLABLE' },
      { name: 'total_hours',    type: 'STRING',  mode: 'NULLABLE' }, // HH:MM:SS string
      { name: 'status',         type: 'STRING' },
      { name: 'created_at',     type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM task_timesheets WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `ts-${r.id}`,
      json: {
        id: num(r.id), log_id: str(r.log_id), name: str(r.name),
        stamp_number: str(r.stamp_number), aircraft_number: str(r.aircraft_number),
        task_number: str(r.task_number), work_order: str(r.work_order),
        task_rev_level: str(r.task_rev_level), rework: bool(r.rework),
        date_time_in: ts(r.date_time_in), date_time_out: ts(r.date_time_out),
        total_hours: str(r.total_hours), status: str(r.status), created_at: ts(r.created_at),
      },
    }),
  },

  // users
  {
    bqTableId: 'users',
    schema: { fields: [
      { name: 'id',           type: 'INTEGER' },
      { name: 'username',     type: 'STRING' },
      { name: 'badge_number', type: 'STRING' },
      { name: 'stamp_number', type: 'STRING', mode: 'NULLABLE' },
      { name: 'role',         type: 'STRING' },
      { name: 'active',       type: 'BOOLEAN' },
      { name: 'created_at',   type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT id, username, badge_number, stamp_number, role, active, created_at FROM users WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `usr-${r.id}`,
      json: {
        id: num(r.id), username: str(r.username), badge_number: str(r.badge_number),
        stamp_number: str(r.stamp_number), role: str(r.role),
        active: bool(r.active), created_at: ts(r.created_at),
      },
    }),
  },

  // aircraft
  {
    bqTableId: 'aircraft',
    schema: { fields: [
      { name: 'id',            type: 'INTEGER' },
      { name: 'serial_number', type: 'STRING' },
      { name: 'model',         type: 'STRING', mode: 'NULLABLE' },
      { name: 'description',   type: 'STRING', mode: 'NULLABLE' },
      { name: 'active',        type: 'BOOLEAN' },
      { name: 'created_at',    type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM aircraft WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `ac-${r.id}`,
      json: {
        id: num(r.id), serial_number: str(r.serial_number), model: str(r.model),
        description: str(r.description), active: bool(r.active), created_at: ts(r.created_at),
      },
    }),
  },

  // tasks
  {
    bqTableId: 'tasks',
    schema: { fields: [
      { name: 'id',          type: 'INTEGER' },
      { name: 'task_number', type: 'STRING' },
      { name: 'rev_level',   type: 'STRING' },
      { name: 'description', type: 'STRING', mode: 'NULLABLE' },
      { name: 'active',      type: 'BOOLEAN' },
      { name: 'created_at',  type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM tasks WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `tsk-${r.id}`,
      json: {
        id: num(r.id), task_number: str(r.task_number), rev_level: str(r.rev_level),
        description: str(r.description), active: bool(r.active), created_at: ts(r.created_at),
      },
    }),
  },

  // work_orders
  {
    bqTableId: 'work_orders',
    schema: { fields: [
      { name: 'id',            type: 'INTEGER' },
      { name: 'order_number',  type: 'STRING' },
      { name: 'customer_name', type: 'STRING', mode: 'NULLABLE' },
      { name: 'description',   type: 'STRING', mode: 'NULLABLE' },
      { name: 'active',        type: 'BOOLEAN' },
      { name: 'created_at',    type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM work_orders WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `wo-${r.id}`,
      json: {
        id: num(r.id), order_number: str(r.order_number), customer_name: str(r.customer_name),
        description: str(r.description), active: bool(r.active), created_at: ts(r.created_at),
      },
    }),
  },

  // user_module_access
  {
    bqTableId: 'user_module_access',
    schema: { fields: [
      { name: 'id',         type: 'INTEGER' },
      { name: 'user_id',    type: 'INTEGER' },
      { name: 'module',     type: 'STRING' },
      { name: 'approved',   type: 'BOOLEAN' },
      { name: 'updated_at', type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM user_module_access WHERE updated_at > ? ORDER BY updated_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `uma-${r.id}`,
      json: {
        id: num(r.id), user_id: num(r.user_id), module: str(r.module),
        approved: bool(r.approved), updated_at: ts(r.updated_at),
      },
    }),
  },

  // qa_task_approvals
  {
    bqTableId: 'qa_task_approvals',
    schema: { fields: [
      { name: 'id',             type: 'INTEGER' },
      { name: 'log_id',         type: 'STRING' },
      { name: 'name',           type: 'STRING' },
      { name: 'stamp_number',   type: 'STRING' },
      { name: 'aircraft_number',type: 'STRING' },
      { name: 'task_number',    type: 'STRING' },
      { name: 'ncr_number',     type: 'STRING', mode: 'NULLABLE' },
      { name: 'status',         type: 'STRING' },
      { name: 'date_time',      type: 'TIMESTAMP' },
      { name: 'created_at',     type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM qa_task_approvals WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `qa-${r.id}`,
      json: {
        id: num(r.id), log_id: str(r.log_id), name: str(r.name),
        stamp_number: str(r.stamp_number), aircraft_number: str(r.aircraft_number),
        task_number: str(r.task_number), ncr_number: str(r.ncr_number),
        status: str(r.status), date_time: ts(r.date_time), created_at: ts(r.created_at),
      },
    }),
  },

  // qa_ncr_reports — full 6-step NCR conformance workflow (matches AppSheet schema)
  {
    bqTableId: 'qa_ncr_reports',
    schema: { fields: [
      { name: 'id',               type: 'INTEGER' },
      { name: 'log_id',           type: 'STRING' },
      { name: 'ncr_number',       type: 'STRING' },
      { name: 'aircraft_number',  type: 'STRING' },
      { name: 'po_number',        type: 'STRING',    mode: 'NULLABLE' },
      { name: 'task_number',      type: 'STRING' },
      { name: 'dwg_number',       type: 'STRING',    mode: 'NULLABLE' },
      { name: 'kit_number',       type: 'STRING',    mode: 'NULLABLE' },
      { name: 'part_number',      type: 'STRING',    mode: 'NULLABLE' },
      { name: 'reported_by',      type: 'STRING',    mode: 'NULLABLE' },
      { name: 'reported_date',    type: 'DATE',      mode: 'NULLABLE' },
      { name: 'description',      type: 'STRING',    mode: 'NULLABLE' },
      // Step 1 — Mfg Engineer Investigation
      { name: 'step1_date',       type: 'DATE',      mode: 'NULLABLE' },
      { name: 'step1_by',         type: 'STRING',    mode: 'NULLABLE' },
      { name: 'mrb_engineer',     type: 'STRING',    mode: 'NULLABLE' },
      // Step 2 — MRB Disposition
      { name: 'step2_date',       type: 'DATE',      mode: 'NULLABLE' },
      { name: 'step2_by',         type: 'STRING',    mode: 'NULLABLE' },
      { name: 'disposition',      type: 'STRING',    mode: 'NULLABLE' },
      // Step 3 — Written Plan / Corrective Action
      { name: 'step3_date',       type: 'DATE',      mode: 'NULLABLE' },
      { name: 'step3_by',         type: 'STRING',    mode: 'NULLABLE' },
      { name: 'written_plan',     type: 'STRING',    mode: 'NULLABLE' },
      { name: 'corrective_action',type: 'STRING',    mode: 'NULLABLE' },
      // Step 4 — Correction Made
      { name: 'step4_date',       type: 'DATE',      mode: 'NULLABLE' },
      { name: 'step4_by',         type: 'STRING',    mode: 'NULLABLE' },
      { name: 'correction_by',    type: 'STRING',    mode: 'NULLABLE' },
      // Step 5 — QA Approval
      { name: 'step5_date',       type: 'DATE',      mode: 'NULLABLE' },
      { name: 'step5_by',         type: 'STRING',    mode: 'NULLABLE' },
      { name: 'qa_approval',      type: 'STRING',    mode: 'NULLABLE' },
      // Step 6 — Final Sign-off / Email
      { name: 'step6_date',       type: 'DATE',      mode: 'NULLABLE' },
      { name: 'step6_by',         type: 'STRING',    mode: 'NULLABLE' },
      { name: 'sent_by_email',    type: 'BOOLEAN',   mode: 'NULLABLE' },
      { name: 'email_count',      type: 'INTEGER',   mode: 'NULLABLE' },
      { name: 'status',           type: 'STRING' },
      { name: 'created_at',       type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM qa_ncr_reports WHERE created_at > ? AND tenant_id = 1 ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `qancr-${r.id}`,
      json: {
        id:               num(r.id),
        log_id:           str(r.log_id),
        ncr_number:       str(r.ncr_number),
        aircraft_number:  str(r.aircraft_number),
        po_number:        str(r.po_number),
        task_number:      str(r.task_number),
        dwg_number:       str(r.dwg_number),
        kit_number:       str(r.kit_number),
        part_number:      str(r.part_number),
        reported_by:      str(r.reported_by),
        reported_date:    dt(r.reported_date),
        description:      str(r.description),
        step1_date:       dt(r.step1_date),
        step1_by:         str(r.step1_by),
        mrb_engineer:     str(r.mrb_engineer),
        step2_date:       dt(r.step2_date),
        step2_by:         str(r.step2_by),
        disposition:      str(r.disposition),
        step3_date:       dt(r.step3_date),
        step3_by:         str(r.step3_by),
        written_plan:     str(r.written_plan),
        corrective_action:str(r.corrective_action),
        step4_date:       dt(r.step4_date),
        step4_by:         str(r.step4_by),
        correction_by:    str(r.correction_by),
        step5_date:       dt(r.step5_date),
        step5_by:         str(r.step5_by),
        qa_approval:      str(r.qa_approval),
        step6_date:       dt(r.step6_date),
        step6_by:         str(r.step6_by),
        sent_by_email:    bool(r.sent_by_email),
        email_count:      num(r.email_count),
        status:           str(r.status),
        created_at:       ts(r.created_at),
      },
    }),
  },

  // ncr_log — schema matches MySQL ncr_log table (schema.ts lines 187-198)
  {
    bqTableId: 'ncr_log',
    schema: { fields: [
      { name: 'id',                type: 'INTEGER' },
      { name: 'aircraft_number',   type: 'STRING' },
      { name: 'ncr_number',        type: 'STRING' },
      { name: 'generating_doc',    type: 'STRING', mode: 'NULLABLE' },
      { name: 'me_planning_number',type: 'STRING', mode: 'NULLABLE' },
      { name: 'discrepancy',       type: 'STRING', mode: 'NULLABLE' },
      { name: 'tech_closing_sig',  type: 'STRING', mode: 'NULLABLE' },
      { name: 'qa_closing_sign',   type: 'STRING', mode: 'NULLABLE' },
      { name: 'date_closed',       type: 'DATE',   mode: 'NULLABLE' },
      { name: 'created_at',        type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM ncr_log WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `ncrl-${r.id}`,
      json: {
        id:                 num(r.id),
        aircraft_number:    str(r.aircraft_number),
        ncr_number:         str(r.ncr_number),
        generating_doc:     str(r.generating_doc),
        me_planning_number: str(r.me_planning_number),
        discrepancy:        str(r.discrepancy),
        tech_closing_sig:   str(r.tech_closing_sig),
        qa_closing_sign:    str(r.qa_closing_sign),
        date_closed:        dt(r.date_closed),
        created_at:         ts(r.created_at),
      },
    }),
  },

  // inventory_tracker
  {
    bqTableId: 'inventory_tracker',
    schema: { fields: [
      { name: 'id',              type: 'INTEGER' },
      { name: 'aircraft_number', type: 'STRING' },
      { name: 'item_name',       type: 'STRING' },
      { name: 'po_number',       type: 'STRING', mode: 'NULLABLE' },
      { name: 'item_description',type: 'STRING', mode: 'NULLABLE' },
      { name: 'status',          type: 'STRING' },
      { name: 'stock',           type: 'INTEGER' },
      { name: 'kit_state',       type: 'STRING', mode: 'NULLABLE' },
      { name: 'created_at',      type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM inventory_tracker WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `inv-${r.id}`,
      json: {
        id: num(r.id), aircraft_number: str(r.aircraft_number), item_name: str(r.item_name),
        po_number: str(r.po_number), item_description: str(r.item_description),
        status: str(r.status), stock: num(r.stock), kit_state: str(r.kit_state),
        created_at: ts(r.created_at),
      },
    }),
  },

  // rec_ncr_log
  {
    bqTableId: 'rec_ncr_log',
    schema: { fields: [
      { name: 'id',             type: 'INTEGER' },
      { name: 'rec_ncr_number', type: 'STRING' },
      { name: 'po_number',      type: 'STRING' },
      { name: 'kit_number',     type: 'STRING', mode: 'NULLABLE' },
      { name: 'discrepancy',    type: 'STRING', mode: 'NULLABLE' },
      { name: 'qa_closing_sign',type: 'STRING', mode: 'NULLABLE' },
      { name: 'date_closed',    type: 'TIMESTAMP', mode: 'NULLABLE' },
      { name: 'created_at',     type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM rec_ncr_log WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `rncrl-${r.id}`,
      json: {
        id: num(r.id), rec_ncr_number: str(r.rec_ncr_number), po_number: str(r.po_number),
        kit_number: str(r.kit_number), discrepancy: str(r.discrepancy),
        qa_closing_sign: str(r.qa_closing_sign), date_closed: ts(r.date_closed),
        created_at: ts(r.created_at),
      },
    }),
  },

  // receiving_inspection
  {
    bqTableId: 'receiving_inspection',
    schema: { fields: [
      { name: 'id',            type: 'INTEGER' },
      { name: 'log_id',        type: 'STRING' },
      { name: 'name',          type: 'STRING' },
      { name: 'stamp_number',  type: 'STRING' },
      { name: 'po_number',     type: 'STRING' },
      { name: 'kit_number',    type: 'STRING', mode: 'NULLABLE' },
      { name: 'rec_ncr_number',type: 'STRING', mode: 'NULLABLE' },
      { name: 'status',        type: 'STRING' },
      { name: 'date_time',     type: 'TIMESTAMP' },
      { name: 'created_at',    type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM receiving_inspection WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `ri-${r.id}`,
      json: {
        id: num(r.id), log_id: str(r.log_id), name: str(r.name),
        stamp_number: str(r.stamp_number), po_number: str(r.po_number),
        kit_number: str(r.kit_number), rec_ncr_number: str(r.rec_ncr_number),
        status: str(r.status), date_time: ts(r.date_time), created_at: ts(r.created_at),
      },
    }),
  },

  // planning_history
  {
    bqTableId: 'planning_history',
    schema: { fields: [
      { name: 'id',          type: 'INTEGER' },
      { name: 'entity_type', type: 'STRING' },
      { name: 'entity_id',   type: 'INTEGER' },
      { name: 'entity_ref',  type: 'STRING' },
      { name: 'action',      type: 'STRING' },
      { name: 'field',       type: 'STRING', mode: 'NULLABLE' },
      { name: 'old_value',   type: 'STRING', mode: 'NULLABLE' },
      { name: 'new_value',   type: 'STRING', mode: 'NULLABLE' },
      { name: 'changed_by',  type: 'STRING', mode: 'NULLABLE' },
      { name: 'changed_at',  type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM planning_history WHERE changed_at > ? ORDER BY changed_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `ph-${r.id}`,
      json: {
        id: num(r.id), entity_type: str(r.entity_type), entity_id: num(r.entity_id),
        entity_ref: str(r.entity_ref), action: str(r.action), field: str(r.field),
        old_value: str(r.old_value), new_value: str(r.new_value),
        changed_by: str(r.changed_by), changed_at: ts(r.changed_at),
      },
    }),
  },

  // tooling_certifications
  {
    bqTableId: 'tooling_certifications',
    schema: { fields: [
      { name: 'id',                 type: 'INTEGER' },
      { name: 'tool_id',            type: 'STRING' },
      { name: 'tool_name',          type: 'STRING' },
      { name: 'description',        type: 'STRING', mode: 'NULLABLE' },
      { name: 'certification_date', type: 'STRING', mode: 'NULLABLE' },
      { name: 'expiry_date',        type: 'STRING', mode: 'NULLABLE' },
      { name: 'certified_by',       type: 'STRING', mode: 'NULLABLE' },
      { name: 'active',             type: 'BOOLEAN' },
      { name: 'created_at',         type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM tooling_certifications WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `tc-${r.id}`,
      json: {
        id: num(r.id), tool_id: str(r.tool_id), tool_name: str(r.tool_name),
        description: str(r.description), certification_date: str(r.certification_date),
        expiry_date: str(r.expiry_date), certified_by: str(r.certified_by),
        active: bool(r.active), created_at: ts(r.created_at),
      },
    }),
  },

  // task_planning  ── G-Dash / Looker Studio source ──────────────────────────
  // Hours stored as HH:MM:SS strings (Text/None in Looker) — Looker computes
  // the (calc) Duration fields from these via calculated fields.
  // productivity / planned_productivity / target stored as "90.00%" strings —
  // Looker reads as Percent.
  {
    bqTableId: 'task_planning',
    schema: { fields: [
      { name: 'id',               type: 'INTEGER' },
      { name: 'tenant_id',        type: 'INTEGER' },
      { name: 'aircraft_number',  type: 'STRING' },           // Aircraft S/N #
      { name: 'task_number',      type: 'STRING' },
      { name: 'rev_level',        type: 'STRING',  mode: 'NULLABLE' }, // per-aircraft rev (e.g. "Rev B")
      { name: 'team',             type: 'STRING',  mode: 'NULLABLE' },
      { name: 'actual_hours',          type: 'STRING',  mode: 'NULLABLE' }, // Text — HH:MM:SS
      { name: 'rework_hours',          type: 'STRING',  mode: 'NULLABLE' }, // Text — HH:MM:SS
      { name: 'non_rework_hours',      type: 'STRING',  mode: 'NULLABLE' }, // Text — HH:MM:SS
      { name: 'planned_hours',         type: 'STRING',  mode: 'NULLABLE' }, // Text — HH:MM:SS
      { name: 'status',                type: 'STRING',  mode: 'NULLABLE' },
      { name: 'qa_status',             type: 'STRING',  mode: 'NULLABLE' }, // QA Status — Text
      { name: 'qa_state',              type: 'STRING',  mode: 'NULLABLE' }, // QA State  — Text
      { name: 'productivity',          type: 'STRING',  mode: 'NULLABLE' }, // Actual — "90.00%"
      { name: 'planned_productivity',  type: 'STRING',  mode: 'NULLABLE' }, // Planned — "90.00%"
      { name: 'target',                type: 'STRING',  mode: 'NULLABLE' }, // Target — "90.00%"
      { name: 'created_at',            type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM task_planning WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `tp-${r.id}`,
      json: {
        id: num(r.id), tenant_id: num(r.tenant_id),
        aircraft_number: str(r.aircraft_number), task_number: str(r.task_number),
        rev_level: str(r.rev_level),
        team: str(r.team),
        actual_hours:         str(r.actual_hours),
        rework_hours:         str(r.rework_hours),
        non_rework_hours:     str(r.non_rework_hours),
        planned_hours:        str(r.planned_hours),
        status: str(r.status), qa_status: str(r.qa_status), qa_state: str(r.qa_state),
        productivity:         str(r.productivity),
        planned_productivity: str(r.planned_productivity),
        target:               str(r.target),
        created_at: ts(r.created_at),
      },
    }),
  },

  // team_hours  ── Puls-Dash / Looker Studio source ───────────────────────────
  {
    bqTableId: 'team_hours',
    schema: { fields: [
      { name: 'id',              type: 'INTEGER' },
      { name: 'tenant_id',       type: 'INTEGER' },
      { name: 'team',            type: 'STRING' },
      { name: 'aircraft_number', type: 'STRING' },
      { name: 'actual_hours',    type: 'STRING' },   // stored as HH:MM:SS string
      { name: 'planned_hours',   type: 'STRING' },   // stored as HH:MM:SS string
      { name: 'created_at',      type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM team_hours WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `th-${r.id}`,
      json: {
        id: num(r.id), tenant_id: num(r.tenant_id),
        team: str(r.team), aircraft_number: str(r.aircraft_number),
        actual_hours: str(r.actual_hours), planned_hours: str(r.planned_hours),
        created_at: ts(r.created_at),
      },
    }),
  },

  // workforce_events
  {
    bqTableId: 'workforce_events',
    schema: { fields: [
      { name: 'id',            type: 'INTEGER' },
      { name: 'tenant_id',     type: 'INTEGER' },
      { name: 'event_type',    type: 'STRING' },
      { name: 'employee_name', type: 'STRING' },
      { name: 'badge_number',  type: 'STRING',    mode: 'NULLABLE' },
      { name: 'department',    type: 'STRING',    mode: 'NULLABLE' },
      { name: 'event_date',    type: 'STRING' },
      { name: 'notes',         type: 'STRING',    mode: 'NULLABLE' },
      { name: 'created_at',    type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM workforce_events WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `we-${r.id}`,
      json: {
        id: num(r.id), tenant_id: num(r.tenant_id),
        event_type: str(r.event_type), employee_name: str(r.employee_name),
        badge_number: str(r.badge_number), department: str(r.department),
        event_date: str(r.event_date), notes: str(r.notes),
        created_at: ts(r.created_at),
      },
    }),
  },

  // safety_events
  {
    bqTableId: 'safety_events',
    schema: { fields: [
      { name: 'id',            type: 'INTEGER' },
      { name: 'tenant_id',     type: 'INTEGER' },
      { name: 'event_type',    type: 'STRING' },
      { name: 'employee_name', type: 'STRING' },
      { name: 'badge_number',  type: 'STRING',    mode: 'NULLABLE' },
      { name: 'event_date',    type: 'STRING' },
      { name: 'description',   type: 'STRING',    mode: 'NULLABLE' },
      { name: 'days_lost',     type: 'INTEGER',   mode: 'NULLABLE' },
      { name: 'resolved',      type: 'BOOLEAN' },
      { name: 'created_at',    type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM safety_events WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `se-${r.id}`,
      json: {
        id: num(r.id), tenant_id: num(r.tenant_id),
        event_type: str(r.event_type), employee_name: str(r.employee_name),
        badge_number: str(r.badge_number), event_date: str(r.event_date),
        description: str(r.description),
        days_lost: r.days_lost != null ? num(r.days_lost) : null,
        resolved: bool(r.resolved), created_at: ts(r.created_at),
      },
    }),
  },

  // employee_training
  {
    bqTableId: 'employee_training',
    schema: { fields: [
      { name: 'id',              type: 'INTEGER' },
      { name: 'training_id',     type: 'STRING' },
      { name: 'employee_name',   type: 'STRING' },
      { name: 'badge_number',    type: 'STRING' },
      { name: 'training_type',   type: 'STRING' },
      { name: 'completion_date', type: 'STRING', mode: 'NULLABLE' },
      { name: 'expiry_date',     type: 'STRING', mode: 'NULLABLE' },
      { name: 'instructor',      type: 'STRING', mode: 'NULLABLE' },
      { name: 'active',          type: 'BOOLEAN' },
      { name: 'created_at',      type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM employee_training WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `et-${r.id}`,
      json: {
        id: num(r.id), training_id: str(r.training_id), employee_name: str(r.employee_name),
        badge_number: str(r.badge_number), training_type: str(r.training_type),
        completion_date: str(r.completion_date), expiry_date: str(r.expiry_date),
        instructor: str(r.instructor), active: bool(r.active), created_at: ts(r.created_at),
      },
    }),
  },
  // ncr_workflow (New Shop NCRs)
  {
    bqTableId: "ncr_workflow",
    schema: { fields: [
      { name: "id",                   type: "INTEGER" },
      { name: "ncr_number",           type: "STRING" },
      { name: "ncr_origin",           type: "STRING", mode: "NULLABLE" },
      { name: "aircraft_sn",          type: "STRING" },
      { name: "task_number",          type: "STRING", mode: "NULLABLE" },
      { name: "work_order",           type: "STRING", mode: "NULLABLE" },
      { name: "nc_description",       type: "STRING", mode: "NULLABLE" },
      { name: "nc_type",              type: "STRING", mode: "NULLABLE" },
      { name: "severity",             type: "STRING", mode: "NULLABLE" },
      { name: "current_step",         type: "INTEGER" },
      { name: "ncr_status",           type: "STRING" },
      { name: "initiated_by",         type: "STRING" },
      { name: "created_at",           type: "TIMESTAMP", mode: "NULLABLE" },
    ]},
    mysqlQuery: "SELECT * FROM ncr_workflow WHERE created_at > ? AND tenant_id = 1 ORDER BY created_at ASC LIMIT 500",
    toRow: (r) => ({
      insertId: `ncrw-${r.id}`,
      json: {
        id: num(r.id), ncr_number: str(r.ncr_number), ncr_origin: str(r.ncr_origin),
        aircraft_sn: str(r.aircraft_sn), task_number: str(r.task_number), work_order: str(r.work_order),
        nc_description: str(r.nc_description), nc_type: str(r.nc_type), severity: str(r.severity),
        current_step: num(r.current_step), ncr_status: str(r.ncr_status), initiated_by: str(r.initiated_by),
        created_at: ts(r.created_at),
      },
    }),
  },

  // rec_ncr_forms (New Receiving NCRs)
  {
    bqTableId: "rec_ncr_forms",
    schema: { fields: [
      { name: "id",                   type: "INTEGER" },
      { name: "rec_ncr_number",       type: "STRING" },
      { name: "po_number",            type: "STRING" },
      { name: "rec_path",             type: "STRING" },
      { name: "kit_number",           type: "STRING", mode: "NULLABLE" },
      { name: "part_number",          type: "STRING", mode: "NULLABLE" },
      { name: "part_description",     type: "STRING", mode: "NULLABLE" },
      { name: "quantity",             type: "INTEGER" },
      { name: "initiated_by",         type: "STRING" },
      { name: "nc_type",              type: "STRING", mode: "NULLABLE" },
      { name: "severity",             type: "STRING", mode: "NULLABLE" },
      { name: "nc_description",       type: "STRING", mode: "NULLABLE" },
      { name: "current_step",         type: "INTEGER" },
      { name: "ncr_status",           type: "STRING" },
      { name: "created_at",           type: "TIMESTAMP", mode: "NULLABLE" },
    ]},
    mysqlQuery: "SELECT * FROM rec_ncr_forms WHERE created_at > ? AND tenant_id = 1 ORDER BY created_at ASC LIMIT 500",
    toRow: (r) => ({
      insertId: `rncrf-${r.id}`,
      json: {
        id: num(r.id), rec_ncr_number: str(r.rec_ncr_number), po_number: str(r.po_number), rec_path: str(r.rec_path),
        kit_number: str(r.kit_number), part_number: str(r.part_number), part_description: str(r.part_description),
        quantity: num(r.quantity), initiated_by: str(r.initiated_by), nc_type: str(r.nc_type), severity: str(r.severity),
        nc_description: str(r.nc_description), current_step: num(r.current_step), ncr_status: str(r.ncr_status),
        created_at: ts(r.created_at),
      },
    }),
  },

  // receiving_log (Live Receiving Inspections)
  {
    bqTableId: "receiving_log",
    schema: { fields: [
      { name: "id",              type: "INTEGER" },
      { name: "log_id",          type: "STRING" },
      { name: "ri_number",       type: "STRING", mode: "NULLABLE" },
      { name: "inspector_name",  type: "STRING" },
      { name: "inspector_stamp", type: "STRING" },
      { name: "po_number",       type: "STRING" },
      { name: "kit_number",      type: "STRING", mode: "NULLABLE" },
      { name: "part_number",     type: "STRING", mode: "NULLABLE" },
      { name: "part_description",type: "STRING", mode: "NULLABLE" },
      { name: "quantity",        type: "INTEGER" },
      { name: "result",          type: "STRING" },
      { name: "rncr_number",     type: "STRING", mode: "NULLABLE" },
      { name: "created_at",      type: "TIMESTAMP", mode: "NULLABLE" },
    ]},
    mysqlQuery: "SELECT * FROM receiving_log WHERE created_at > ? AND tenant_id = 1 ORDER BY created_at ASC LIMIT 500",
    toRow: (r) => ({ 
      insertId: `recl-${r.id}`,
      json: {
        id: num(r.id), log_id: str(r.log_id), ri_number: str(r.ri_number), inspector_name: str(r.inspector_name),
        inspector_stamp: str(r.inspector_stamp), po_number: str(r.po_number), kit_number: str(r.kit_number),
        part_number: str(r.part_number), part_description: str(r.part_description), quantity: num(r.quantity),
        result: str(r.result), rncr_number: str(r.rncr_number), created_at: ts(r.created_at),
      },
    }),
  },
];
