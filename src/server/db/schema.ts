import {
  mysqlTable,
  int,
  varchar,
  boolean,
  timestamp,
  decimal,
} from 'drizzle-orm/mysql-core';

// ── Task Timesheets ────────────────────────────────────────────────────────────
// Columns mirror the AppSheet data sheet:
// Log ID | Name | Stamp # | Aircraft # | Task # | Rework | Date/Time In | Date/Time Out | Total Hours | Status

export const taskTimesheets = mysqlTable('task_timesheets', {
  id:          int('id').primaryKey().autoincrement(),
  logId:       varchar('log_id', { length: 64 }).notNull().unique(),
  name:        varchar('name', { length: 128 }).notNull(),
  stampNumber: varchar('stamp_number', { length: 32 }).notNull(),
  aircraftNumber: varchar('aircraft_number', { length: 64 }).notNull(),
  taskNumber:  varchar('task_number', { length: 64 }).notNull(),
  taskRevLevel: varchar('task_rev_level', { length: 32 }),
  rework:      boolean('rework').notNull().default(false),
  dateTimeIn:  timestamp('date_time_in').notNull(),
  dateTimeOut: timestamp('date_time_out'),
  totalHours:  decimal('total_hours', { precision: 6, scale: 2 }),
  status:      varchar('status', { length: 32 }).notNull().default('IN PROGRESS'),
  createdAt:   timestamp('created_at').defaultNow(),
});

// ── Users (for future DB-backed auth) ─────────────────────────────────────────
export const users = mysqlTable('users', {
  id:           int('id').primaryKey().autoincrement(),
  username:     varchar('username', { length: 64 }).notNull().unique(),
  badgeNumber:  varchar('badge_number', { length: 32 }).notNull(),          // every user — employee badge #
  stampNumber:  varchar('stamp_number', { length: 32 }),                    // optional — techs & inspectors only
  passcodeHash: varchar('passcode_hash', { length: 255 }).notNull(),
  role:         varchar('role', { length: 32 }).notNull().default('tech'),
  active:       boolean('active').notNull().default(true),
  createdAt:    timestamp('created_at').defaultNow(),
});

// ── Aircraft ───────────────────────────────────────────────────────────────────
export const aircraft = mysqlTable('aircraft', {
  id:           int('id').primaryKey().autoincrement(),
  serialNumber: varchar('serial_number', { length: 64 }).notNull().unique(),
  model:        varchar('model', { length: 128 }),
  description:  varchar('description', { length: 255 }),
  active:       boolean('active').notNull().default(true),
  createdAt:    timestamp('created_at').defaultNow(),
});

// ── Tasks (with Rev Level baked in) ───────────────────────────────────────────
export const tasks = mysqlTable('tasks', {
  id:          int('id').primaryKey().autoincrement(),
  taskNumber:  varchar('task_number', { length: 32 }).notNull(),
  revLevel:    varchar('rev_level', { length: 16 }).notNull().default('Rev A'),
  description: varchar('description', { length: 255 }),
  active:      boolean('active').notNull().default(true),
  createdAt:   timestamp('created_at').defaultNow(),
});

// ── User Module Access ─────────────────────────────────────────────────────────
// Controls which tracker modules each user is approved to access
export const userModuleAccess = mysqlTable('user_module_access', {
  id:         int('id').primaryKey().autoincrement(),
  userId:     int('user_id').notNull(),
  module:     varchar('module', { length: 64 }).notNull(),   // e.g. 'timesheet', 'qa', 'wiseverse'
  approved:   boolean('approved').notNull().default(false),
  updatedAt:  timestamp('updated_at').defaultNow(),
});

// ── Work Orders ───────────────────────────────────────────────────────────────
export const workOrders = mysqlTable('work_orders', {
  id:           int('id').primaryKey().autoincrement(),
  orderNumber:  varchar('order_number', { length: 64 }).notNull(),
  customerName: varchar('customer_name', { length: 128 }),
  description:  varchar('description', { length: 255 }),
  active:       boolean('active').notNull().default(true),
  createdAt:    timestamp('created_at').defaultNow(),
});

// ── QA Task Approvals ─────────────────────────────────────────────────────────
// Columns: Log ID | Name | Stamp # | Aircraft # | Task # | NCR # | Status | Date/Time
export const qaTaskApprovals = mysqlTable('qa_task_approvals', {
  id:             int('id').primaryKey().autoincrement(),
  logId:          varchar('log_id', { length: 64 }).notNull().unique(),
  name:           varchar('name', { length: 128 }).notNull(),
  stampNumber:    varchar('stamp_number', { length: 32 }).notNull(),
  aircraftNumber: varchar('aircraft_number', { length: 64 }).notNull(),
  taskNumber:     varchar('task_number', { length: 64 }).notNull(),
  ncrNumber:      varchar('ncr_number', { length: 64 }),
  status:         varchar('status', { length: 64 }).notNull().default('Approved'),
  dateTime:       timestamp('date_time').notNull(),
  createdAt:      timestamp('created_at').defaultNow(),
});

// ── QA NCR Reports ────────────────────────────────────────────────────────────
// Columns: Aircraft S/N # | NCR Number | Task Number | Disposition | MRB Engineer | Tech Stamp | Approval date | QA Approval Stamp
export const qaNcrReports = mysqlTable('qa_ncr_reports', {
  id:              int('id').primaryKey().autoincrement(),
  aircraftNumber:  varchar('aircraft_number', { length: 64 }).notNull(),
  ncrNumber:       varchar('ncr_number', { length: 64 }).notNull().unique(),
  taskNumber:      varchar('task_number', { length: 64 }).notNull(),
  disposition:     varchar('disposition', { length: 64 }).notNull().default('Completed'),
  mrbEngineer:     varchar('mrb_engineer', { length: 128 }),
  techStamp:       varchar('tech_stamp', { length: 64 }),
  approvalDate:    timestamp('approval_date'),
  qaApprovalStamp: varchar('qa_approval_stamp', { length: 128 }),
  createdAt:       timestamp('created_at').defaultNow(),
});

// ── NCR Log ───────────────────────────────────────────────────────────────────
// Columns: Aircraft S/N # | Task | Rev | Team | Kit # | Actual Hours | Status | QA Approved
export const ncrLog = mysqlTable('ncr_log', {
  id:             int('id').primaryKey().autoincrement(),
  aircraftNumber: varchar('aircraft_number', { length: 64 }).notNull(),
  taskNumber:     varchar('task_number', { length: 64 }).notNull(),
  rev:            varchar('rev', { length: 16 }).notNull().default('A'),
  team:           varchar('team', { length: 64 }),
  kitNumber:      varchar('kit_number', { length: 64 }),
  actualHours:    decimal('actual_hours', { precision: 8, scale: 2 }),
  status:         varchar('status', { length: 64 }).notNull().default('Not Started'),
  qaApproved:     varchar('qa_approved', { length: 64 }),
  createdAt:      timestamp('created_at').defaultNow(),
});

// ── Inventory Tracker ─────────────────────────────────────────────────────────
// Columns: Aircraft S/N # | Item Name | PO Number | Item Description | Status | Stock | Kit State
export const inventoryTracker = mysqlTable('inventory_tracker', {
  id:              int('id').primaryKey().autoincrement(),
  aircraftNumber:  varchar('aircraft_number', { length: 64 }).notNull(),
  itemName:        varchar('item_name', { length: 128 }).notNull(),
  poNumber:        varchar('po_number', { length: 64 }),
  itemDescription: varchar('item_description', { length: 255 }),
  status:          varchar('status', { length: 64 }).notNull().default('In stock'),
  stock:           int('stock').notNull().default(0),
  kitState:        varchar('kit_state', { length: 64 }),
  createdAt:       timestamp('created_at').defaultNow(),
});

// ── Rec NCR Log ───────────────────────────────────────────────────────────────
// Columns: Rec NCR # | P.O # | Kit # | Discrepancy | QA Closing Sign | Date Closed
export const recNcrLog = mysqlTable('rec_ncr_log', {
  id:            int('id').primaryKey().autoincrement(),
  recNcrNumber:  varchar('rec_ncr_number', { length: 64 }).notNull().unique(),
  poNumber:      varchar('po_number', { length: 64 }).notNull(),
  kitNumber:     varchar('kit_number', { length: 64 }),
  discrepancy:   varchar('discrepancy', { length: 512 }),
  qaClosingSign: varchar('qa_closing_sign', { length: 128 }),
  dateClosed:    timestamp('date_closed'),
  createdAt:     timestamp('created_at').defaultNow(),
});

// ── Receiving Inspection ──────────────────────────────────────────────────────
// Columns: Log ID | Name | Stamp # | P.O # | Kit # | Rec NCR # | Status | Date/Time
export const receivingInspection = mysqlTable('receiving_inspection', {
  id:           int('id').primaryKey().autoincrement(),
  logId:        varchar('log_id', { length: 64 }).notNull().unique(),
  name:         varchar('name', { length: 128 }).notNull(),
  stampNumber:  varchar('stamp_number', { length: 32 }).notNull(),
  poNumber:     varchar('po_number', { length: 64 }).notNull(),
  kitNumber:    varchar('kit_number', { length: 64 }),
  recNcrNumber: varchar('rec_ncr_number', { length: 64 }),
  status:       varchar('status', { length: 64 }).notNull().default('Approved - move to Stockroom'),
  dateTime:     timestamp('date_time').notNull(),
  createdAt:    timestamp('created_at').defaultNow(),
});

// ── Planning History (audit log) ───────────────────────────────────────────────
// Every mutation to aircraft, tasks, or work orders after the baseline is recorded here.
// entityType: 'aircraft' | 'task' | 'workorder'
// action:     'added' | 'updated' | 'deactivated' | 'activated' | 'deleted'
// field:      which column changed (null for add/delete events)
// changedBy:  username of the planner who made the change
export const planningHistory = mysqlTable('planning_history', {
  id:          int('id').primaryKey().autoincrement(),
  entityType:  varchar('entity_type', { length: 16 }).notNull(),   // 'aircraft' | 'task' | 'workorder'
  entityId:    int('entity_id').notNull(),
  entityRef:   varchar('entity_ref', { length: 128 }).notNull(),   // S/N or task number — human label
  action:      varchar('action', { length: 32 }).notNull(),        // 'added' | 'updated' | 'deactivated' | 'activated' | 'deleted'
  field:       varchar('field', { length: 64 }),                   // null for add/delete
  oldValue:    varchar('old_value', { length: 255 }),
  newValue:    varchar('new_value', { length: 255 }),
  changedBy:   varchar('changed_by', { length: 64 }),              // planner username
  changedAt:   timestamp('changed_at').defaultNow(),
});

// ── NCR Forms ─────────────────────────────────────────────────────────────────
export const ncrForms = mysqlTable('ncr_forms', {
  id:                   int('id').primaryKey().autoincrement(),
  ncrNumber:            varchar('ncr_number', { length: 64 }).notNull(),
  date:                 varchar('date', { length: 16 }),
  aircraftSN:           varchar('aircraft_sn', { length: 64 }).notNull(),
  taskNumber:           varchar('task_number', { length: 64 }),
  workOrder:            varchar('work_order', { length: 64 }),
  initiatedBy:          varchar('initiated_by', { length: 128 }).notNull(),
  // Section 1
  ncDescription:        varchar('nc_description', { length: 1024 }),
  ncType:               varchar('nc_type', { length: 64 }),
  severity:             varchar('severity', { length: 32 }),
  // Section 2
  disposition:          varchar('disposition', { length: 64 }),
  mrbEngineer:          varchar('mrb_engineer', { length: 128 }),
  dispositionNotes:     varchar('disposition_notes', { length: 1024 }),
  // Section 3
  rootCauseCategory:    varchar('root_cause_category', { length: 64 }),
  rootCauseDescription: varchar('root_cause_description', { length: 1024 }),
  // Section 4
  correctiveAction:     varchar('corrective_action', { length: 1024 }),
  responsibleParty:     varchar('responsible_party', { length: 128 }),
  dueDate:              varchar('due_date', { length: 16 }),
  completionDate:       varchar('completion_date', { length: 16 }),
  // Section 5
  techStamp:            varchar('tech_stamp', { length: 64 }),
  qaApprovalStamp:      varchar('qa_approval_stamp', { length: 64 }),
  approvalDate:         varchar('approval_date', { length: 16 }),
  ncrStatus:            varchar('ncr_status', { length: 32 }).default('Open'),
  createdAt:            timestamp('created_at').defaultNow(),
});
