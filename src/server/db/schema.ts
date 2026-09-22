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
