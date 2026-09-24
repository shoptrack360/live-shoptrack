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
      { name: 'total_hours',    type: 'FLOAT',   mode: 'NULLABLE' },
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
        total_hours: num(r.total_hours), status: str(r.status), created_at: ts(r.created_at),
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

  // qa_ncr_reports
  {
    bqTableId: 'qa_ncr_reports',
    schema: { fields: [
      { name: 'id',               type: 'INTEGER' },
      { name: 'aircraft_number',  type: 'STRING' },
      { name: 'ncr_number',       type: 'STRING' },
      { name: 'task_number',      type: 'STRING' },
      { name: 'disposition',      type: 'STRING' },
      { name: 'mrb_engineer',     type: 'STRING', mode: 'NULLABLE' },
      { name: 'tech_stamp',       type: 'STRING', mode: 'NULLABLE' },
      { name: 'approval_date',    type: 'TIMESTAMP', mode: 'NULLABLE' },
      { name: 'qa_approval_stamp',type: 'STRING', mode: 'NULLABLE' },
      { name: 'created_at',       type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM qa_ncr_reports WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `qancr-${r.id}`,
      json: {
        id: num(r.id), aircraft_number: str(r.aircraft_number), ncr_number: str(r.ncr_number),
        task_number: str(r.task_number), disposition: str(r.disposition),
        mrb_engineer: str(r.mrb_engineer), tech_stamp: str(r.tech_stamp),
        approval_date: ts(r.approval_date), qa_approval_stamp: str(r.qa_approval_stamp),
        created_at: ts(r.created_at),
      },
    }),
  },

  // ncr_log
  {
    bqTableId: 'ncr_log',
    schema: { fields: [
      { name: 'id',             type: 'INTEGER' },
      { name: 'aircraft_number',type: 'STRING' },
      { name: 'task_number',    type: 'STRING' },
      { name: 'rev',            type: 'STRING' },
      { name: 'team',           type: 'STRING', mode: 'NULLABLE' },
      { name: 'kit_number',     type: 'STRING', mode: 'NULLABLE' },
      { name: 'actual_hours',   type: 'FLOAT',  mode: 'NULLABLE' },
      { name: 'status',         type: 'STRING' },
      { name: 'qa_approved',    type: 'STRING', mode: 'NULLABLE' },
      { name: 'created_at',     type: 'TIMESTAMP', mode: 'NULLABLE' },
    ]},
    mysqlQuery: `SELECT * FROM ncr_log WHERE created_at > ? ORDER BY created_at ASC LIMIT 500`,
    toRow: (r) => ({
      insertId: `ncrl-${r.id}`,
      json: {
        id: num(r.id), aircraft_number: str(r.aircraft_number), task_number: str(r.task_number),
        rev: str(r.rev), team: str(r.team), kit_number: str(r.kit_number),
        actual_hours: num(r.actual_hours), status: str(r.status),
        qa_approved: str(r.qa_approved), created_at: ts(r.created_at),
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
];
