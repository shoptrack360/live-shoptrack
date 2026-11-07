import {
  mysqlTable,
  int,
  varchar,
  boolean,
  timestamp,
  decimal,
  text,
  date as dateColumn,
  index,
  uniqueIndex,
} from 'drizzle-orm/mysql-core';

// ── Tenants ───────────────────────────────────────────────────────────────────
// One row per client organisation. tenant_id = 1 is always ShopTrack 360.
// plan: 'starter' | 'professional' | 'enterprise'
export const tenants = mysqlTable('tenants', {
  id:                   int('id').primaryKey().autoincrement(),
  slug:                 varchar('slug', { length: 64 }).notNull().unique(),
  name:                 varchar('name', { length: 128 }).notNull(),
  plan:                 varchar('plan', { length: 32 }).notNull().default('starter'),
  plannedProductivity:  int('planned_productivity').notNull().default(85),
  // Counter seeds — the next-number logic uses MAX(highest existing row, seed).
  // Set these during onboarding to pick up from a client's legacy numbering.
  ncrCounterSeed:       int('ncr_counter_seed').notNull().default(0),
  rncrCounterSeed:      int('rncr_counter_seed').notNull().default(0),
  woCounterSeed:        int('wo_counter_seed').notNull().default(0),
  active:               boolean('active').notNull().default(true),
  qaEmail:              varchar('qa_email', { length: 255 }),                  // QA lead email — delivery-readiness alerts, NCR notifications, nightly export
  adminEmail:           varchar('admin_email', { length: 255 }),               // Admin contact email
  shopEmail:            varchar('shop_email', { length: 255 }),                // Shop floor — delivery-readiness alerts, NCR notifications + PDF
  systemEmail:          varchar('system_email', { length: 255 }),              // 360 Helpdesk (ShopTrack internal) — stored contact, no automated sends
  kioskAutoReturn:      boolean('kiosk_auto_return').notNull().default(false),  // ON = auto-restore kiosk workspace after named user logout; OFF = drop to gateway
  createdAt:            timestamp('created_at').defaultNow(),
});

// ── Task Timesheets ────────────────────────────────────────────────────────────
// Columns mirror the AppSheet data sheet:
// Log ID | Name | Stamp # | Aircraft # | Task # | Rework | Date/Time In | Date/Time Out | Total Hours | Status

export const taskTimesheets = mysqlTable('task_timesheets', {
  id:          int('id').primaryKey().autoincrement(),
  tenantId:    int('tenant_id').notNull().default(1),
  logId:       varchar('log_id', { length: 64 }).notNull().unique(),
  name:        varchar('name', { length: 128 }).notNull(),
  stampNumber: varchar('stamp_number', { length: 32 }).notNull(),
  aircraftNumber: varchar('aircraft_number', { length: 64 }).notNull(),
  taskNumber:  varchar('task_number', { length: 64 }).notNull(),
  workOrder:   varchar('work_order', { length: 64 }),
  taskRevLevel: varchar('task_rev_level', { length: 32 }),
  productLine: varchar('product_line', { length: 50 }),                    // flows from task_planning at clock-in
  rework:      boolean('rework').notNull().default(false),
  // NCR hours tracking — null for regular task clock-ins
  ncrNumber:   varchar('ncr_number', { length: 32 }),
  poNumber:    varchar('po_number', { length: 64 }),
  kitNumber:   varchar('kit_number', { length: 64 }),
  partNumber:  varchar('part_number', { length: 64 }),
  dateTimeIn:  timestamp('date_time_in').notNull(),
  dateTimeOut: timestamp('date_time_out'),
  // Accumulated seconds from all prior paused segments for this logical session.
  // On resume, the paused row's elapsed seconds are written here so clock-out
  // can add them to the current segment's duration.
  priorSeconds: int('prior_seconds').notNull().default(0),
  totalHours:  decimal('total_hours', { precision: 6, scale: 2 }),
  status:      varchar('status', { length: 32 }).notNull().default('IN PROGRESS'),
  qaStatus:    varchar('qa_status', { length: 16 }).notNull().default('PENDING_QA'),
  createdAt:   timestamp('created_at').defaultNow(),
}, (t) => [index('idx_task_timesheets_tenant').on(t.tenantId)]);

// ── Users (for future DB-backed auth) ─────────────────────────────────────────
export const users = mysqlTable('users', {
  id:           int('id').primaryKey().autoincrement(),
  tenantId:     int('tenant_id').notNull().default(1),
  username:     varchar('username', { length: 64 }).notNull().unique(),
  badgeNumber:  varchar('badge_number', { length: 32 }).notNull(),
  stampNumber:  varchar('stamp_number', { length: 32 }),
  passcodeHash: varchar('passcode_hash', { length: 255 }).notNull(),
  role:         varchar('role', { length: 32 }).notNull().default('tech'),
  active:       boolean('active').notNull().default(true),
  hireDate:     varchar('hire_date', { length: 32 }),                       // added by migrate-kpi-events
  department:   varchar('department', { length: 128 }),                     // added by migrate-kpi-events
  productLines: varchar('product_lines', { length: 200 }),                  // comma-separated, e.g. "TF-200,TF-500"; null = all lines
  createdAt:    timestamp('created_at').defaultNow(),
}, (t) => [index('idx_users_tenant').on(t.tenantId)]);

// ── Aircraft ───────────────────────────────────────────────────────────────────
export const aircraft = mysqlTable('aircraft', {
  id:                   int('id').primaryKey().autoincrement(),
  tenantId:             int('tenant_id').notNull().default(1),
  serialNumber:         varchar('serial_number', { length: 64 }).notNull().unique(),
  model:                varchar('model', { length: 128 }),
  description:          varchar('description', { length: 255 }),
  productLine:          varchar('product_line', { length: 50 }),            // e.g. "TF-200"
  active:               boolean('active').notNull().default(true),
  promiseDeliveryDate:  varchar('promise_delivery_date', { length: 16 }),
  deliveryDate:         varchar('delivery_date', { length: 10 }),              // YYYY-MM-DD — from import, used in delivery-readiness
  createdAt:            timestamp('created_at').defaultNow(),
}, (t) => [index('idx_aircraft_tenant').on(t.tenantId)]);

// ── Tasks (with Rev Level baked in) ───────────────────────────────────────────
export const tasks = mysqlTable('tasks', {
  id:          int('id').primaryKey().autoincrement(),
  tenantId:    int('tenant_id').notNull().default(1),
  taskNumber:  varchar('task_number', { length: 32 }).notNull(),
  revLevel:    varchar('rev_level', { length: 16 }).notNull().default('Rev A'),
  description: varchar('description', { length: 255 }),
  active:      boolean('active').notNull().default(true),
  createdAt:   timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_tasks_tenant').on(t.tenantId),
  uniqueIndex('uq_tasks_tenant_number').on(t.tenantId, t.taskNumber),
]);

// ── User Module Access ─────────────────────────────────────────────────────────
// Controls which tracker modules each user is approved to access
export const userModuleAccess = mysqlTable('user_module_access', {
  id:         int('id').primaryKey().autoincrement(),
  tenantId:   int('tenant_id').notNull().default(1),
  userId:     int('user_id').notNull(),
  module:     varchar('module', { length: 64 }).notNull(),
  approved:   boolean('approved').notNull().default(false),
  updatedAt:  timestamp('updated_at').defaultNow(),
}, (t) => [index('idx_user_module_access_tenant').on(t.tenantId)]);

// ── Work Orders ───────────────────────────────────────────────────────────────
export const workOrders = mysqlTable('work_orders', {
  id:           int('id').primaryKey().autoincrement(),
  tenantId:     int('tenant_id').notNull().default(1),
  orderNumber:  varchar('order_number', { length: 64 }).notNull(),
  customerName: varchar('customer_name', { length: 128 }),
  description:  varchar('description', { length: 255 }),
  productLine:  varchar('product_line', { length: 50 }),                    // e.g. "TF-200"
  revLevel:     varchar('rev_level', { length: 32 }),
  active:       boolean('active').notNull().default(true),
  createdAt:    timestamp('created_at').defaultNow(),
}, (t) => [index('idx_work_orders_tenant').on(t.tenantId)]);

// ── WO Timesheets ─────────────────────────────────────────────────────────────
// Step-level time entries for work orders (WO Planner tracker)
// Columns: Log ID | Name | Stamp # | Work Order # | Step # | Rework | Date/Time In | Date/Time Out | Total Hours | Status
export const woTimesheets = mysqlTable('wo_timesheets', {
  id:          int('id').primaryKey().autoincrement(),
  tenantId:    int('tenant_id').notNull().default(1),
  logId:       varchar('log_id', { length: 64 }).notNull().unique(),
  name:        varchar('name', { length: 128 }).notNull(),
  stampNumber: varchar('stamp_number', { length: 32 }).notNull(),
  workOrder:   varchar('work_order', { length: 64 }).notNull(),
  stepNumber:  varchar('step_number', { length: 32 }).notNull(),
  rework:      boolean('rework').notNull().default(false),
  dateTimeIn:  timestamp('date_time_in').notNull(),
  dateTimeOut: timestamp('date_time_out'),
  totalHours:  decimal('total_hours', { precision: 8, scale: 2 }),
  status:      varchar('status', { length: 32 }).notNull().default('COMPLETED'),
  createdAt:   timestamp('created_at').defaultNow(),
}, (t) => [index('idx_wo_timesheets_tenant').on(t.tenantId)]);

// ── Indirect Hours ────────────────────────────────────────────────────────────
// Non-aircraft, non-task time entries: cleaning, training, general shop activities
// Columns: Log ID | Name | Stamp # | Category | Date/Time In | Date/Time Out | Total Hours
export const indirectHours = mysqlTable('indirect_hours', {
  id:          int('id').primaryKey().autoincrement(),
  tenantId:    int('tenant_id').notNull().default(1),
  logId:       varchar('log_id', { length: 64 }).notNull().unique(),
  name:        varchar('name', { length: 128 }).notNull(),
  stampNumber: varchar('stamp_number', { length: 32 }).notNull(),
  category:    varchar('category', { length: 64 }).notNull(),
  dateTimeIn:  timestamp('date_time_in').notNull(),
  dateTimeOut: timestamp('date_time_out'),
  totalHours:  decimal('total_hours', { precision: 8, scale: 6 }),
  status:      varchar('status', { length: 32 }).notNull().default('IN PROGRESS'),
  createdAt:   timestamp('created_at').defaultNow(),
}, (t) => [index('idx_indirect_hours_tenant').on(t.tenantId)]);

// ── QA Task Approvals ─────────────────────────────────────────────────────────
// Columns: Log ID | Name | Stamp # | Aircraft # | Task # | NCR # | Status | Date/Time
export const qaTaskApprovals = mysqlTable('qa_task_approvals', {
  id:             int('id').primaryKey().autoincrement(),
  tenantId:       int('tenant_id').notNull().default(1),
  logId:          varchar('log_id', { length: 64 }).notNull().unique(),
  name:           varchar('name', { length: 128 }).notNull(),
  stampNumber:    varchar('stamp_number', { length: 32 }).notNull(),
  aircraftNumber: varchar('aircraft_number', { length: 64 }).notNull(),
  taskNumber:     varchar('task_number', { length: 64 }).notNull(),
  ncrNumber:      varchar('ncr_number', { length: 64 }),
  status:         varchar('status', { length: 64 }).notNull().default('Approved'),
  dateTime:       timestamp('date_time').notNull(),
  createdAt:      timestamp('created_at').defaultNow(),
}, (t) => [index('idx_qa_task_approvals_tenant').on(t.tenantId)]);

// ── QA NCR Reports ────────────────────────────────────────────────────────────
// Full 6-step NCR conformance workflow
export const qaNcrReports = mysqlTable('qa_ncr_reports', {
  id:               int('id').primaryKey().autoincrement(),
  logId:            varchar('log_id', { length: 64 }).notNull().unique(),
  ncrNumber:        varchar('ncr_number', { length: 64 }).notNull().unique(),
  aircraftNumber:   varchar('aircraft_number', { length: 64 }).notNull(),
  poNumber:         varchar('po_number', { length: 64 }),
  taskNumber:       varchar('task_number', { length: 64 }).notNull().default(''),
  dwgNumber:        varchar('dwg_number', { length: 64 }),
  kitNumber:        varchar('kit_number', { length: 64 }),
  partNumber:       varchar('part_number', { length: 64 }),
  reportedBy:       varchar('reported_by', { length: 128 }),
  reportedDate:     dateColumn('reported_date'),
  description:      text('description'),
  step1Date:        dateColumn('step1_date'),
  step1By:          varchar('step1_by', { length: 128 }),
  mrbEngineer:      varchar('mrb_engineer', { length: 128 }),
  step2Date:        dateColumn('step2_date'),
  step2By:          varchar('step2_by', { length: 128 }),
  disposition:      varchar('disposition', { length: 255 }),
  step3Date:        dateColumn('step3_date'),
  step3By:          varchar('step3_by', { length: 128 }),
  writtenPlan:      text('written_plan'),
  correctiveAction: text('corrective_action'),
  step4Date:        dateColumn('step4_date'),
  step4By:          varchar('step4_by', { length: 128 }),
  correctionBy:     varchar('correction_by', { length: 128 }),
  step5Date:        dateColumn('step5_date'),
  step5By:          varchar('step5_by', { length: 128 }),
  qaApproval:       varchar('qa_approval', { length: 64 }),
  step6Date:        dateColumn('step6_date'),
  step6By:          varchar('step6_by', { length: 128 }),
  sentByEmail:      boolean('sent_by_email').notNull().default(false),
  emailCount:       int('email_count').notNull().default(0),
  status:           varchar('status', { length: 32 }).notNull().default('Open'),
  createdAt:        timestamp('created_at').defaultNow(),
});

// ── NCR Log ───────────────────────────────────────────────────────────────────
// Columns: Aircraft S/N # | NCR # | Generating Document | ME Planning # |
//          Discrepancy | Technician Closing Sig | QA Closing Sign Off | Date Closed
export const ncrLog = mysqlTable('ncr_log', {
  id:               int('id').primaryKey().autoincrement(),
  tenantId:         int('tenant_id').notNull().default(1),
  aircraftNumber:   varchar('aircraft_number', { length: 64 }).notNull(),
  ncrNumber:        varchar('ncr_number', { length: 64 }).notNull().unique(),
  generatingDoc:    varchar('generating_doc', { length: 128 }),
  mePlanningNumber: varchar('me_planning_number', { length: 64 }),
  discrepancy:      text('discrepancy'),
  techClosingSig:   varchar('tech_closing_sig', { length: 128 }),
  qaClosingSign:    varchar('qa_closing_sign', { length: 128 }),
  dateClosed:       dateColumn('date_closed'),
  createdAt:        timestamp('created_at').defaultNow(),
}, (t) => [index('idx_ncr_log_tenant').on(t.tenantId)]);

// ── Inventory Tracker ─────────────────────────────────────────────────────────
// Columns: Kit ID | Aircraft S/N # | Item Name | PO Number | Item Description | Status | Stock | Kit State
// Qty columns track units by location; status is system-calculated from qty values:
//   qtyStockRoom > 0                          → "In Stock"
//   qtyStockRoom = 0 AND (qtyShop|qtyStaging) → "Temporarily Unavailable"
//   all qty = 0                               → "Re-purchase Needed"
export const inventoryTracker = mysqlTable('inventory_tracker', {
  id:              int('id').primaryKey().autoincrement(),
  partNumber:      varchar('part_number', { length: 64 }).notNull(), // kit identifier (not MRP part #)
  aircraftNumber:  varchar('aircraft_number', { length: 64 }).notNull(),
  itemName:        varchar('item_name', { length: 128 }).notNull(),
  poNumber:        varchar('po_number', { length: 64 }),
  itemDescription: varchar('item_description', { length: 255 }),
  status:          varchar('status', { length: 64 }).notNull().default('In stock'),
  stock:           int('stock').notNull().default(0),
  kitState:        varchar('kit_state', { length: 64 }),
  woNumber:        varchar('wo_number', { length: 64 }),
  qtyImported:     int('qty_imported').notNull().default(0),
  qtyStockRoom:    int('qty_stock_room').notNull().default(0),
  qtyShop:         int('qty_shop').notNull().default(0),
  qtyStaging:      int('qty_staging').notNull().default(0),
  qtyQuarantine:   int('qty_quarantine').notNull().default(0),
  createdAt:       timestamp('created_at').defaultNow(),
}, (t) => [
  uniqueIndex('uq_inventory_key').on(t.partNumber, t.aircraftNumber),
]);

// ── Rec NCR Log ───────────────────────────────────────────────────────────────
// Columns: Rec NCR # | P.O # | Kit # | Discrepancy | QA Closing Sign | Date Closed
export const recNcrLog = mysqlTable('rec_ncr_log', {
  id:            int('id').primaryKey().autoincrement(),
  tenantId:      int('tenant_id').notNull().default(1),
  recNcrNumber:  varchar('rec_ncr_number', { length: 64 }).notNull().unique(),
  poNumber:      varchar('po_number', { length: 64 }).notNull(),
  kitNumber:     varchar('kit_number', { length: 64 }),
  discrepancy:   varchar('discrepancy', { length: 512 }),
  qaClosingSign: varchar('qa_closing_sign', { length: 128 }),
  dateClosed:    timestamp('date_closed'),
  createdAt:     timestamp('created_at').defaultNow(),
}, (t) => [index('idx_rec_ncr_log_tenant').on(t.tenantId)]);

// ── Receiving Inspection ──────────────────────────────────────────────────────
// Columns: Log ID | Name | Stamp # | P.O # | Kit # | Rec NCR # | Status | Quantity | Date/Time
export const receivingInspection = mysqlTable('receiving_inspection', {
  id:           int('id').primaryKey().autoincrement(),
  tenantId:     int('tenant_id').notNull().default(1),
  logId:        varchar('log_id', { length: 64 }).notNull().unique(),
  name:         varchar('name', { length: 128 }).notNull(),
  stampNumber:  varchar('stamp_number', { length: 32 }).notNull(),
  poNumber:     varchar('po_number', { length: 64 }).notNull(),
  kitNumber:    varchar('kit_number', { length: 64 }),
  recNcrNumber: varchar('rec_ncr_number', { length: 64 }),
  status:       varchar('status', { length: 64 }).notNull().default('Approved - move to Stockroom'),
  quantity:     int('quantity').notNull().default(1),
  dateTime:     timestamp('date_time').notNull(),
  createdAt:    timestamp('created_at').defaultNow(),
}, (t) => [index('idx_receiving_inspection_tenant').on(t.tenantId)]);

// ── Stockroom Movement ────────────────────────────────────────────────────────
// Stage 2 audit log: every movement from Stock Room → shelf/shop/staging
export const stockroomMovement = mysqlTable('stockroom_movement', {
  id:          int('id').primaryKey().autoincrement(),
  tenantId:    int('tenant_id').notNull().default(1),
  inventoryId: int('inventory_id').notNull(),
  action:      varchar('action', { length: 32 }).notNull(), // confirm-shelf | move-to-shop | move-to-staging
  quantity:    int('quantity').notNull().default(0),
  movedBy:     varchar('moved_by', { length: 128 }).notNull(),
  dateTime:    timestamp('date_time').notNull(),
  createdAt:   timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_stockroom_movement_tenant').on(t.tenantId),
  index('idx_stockroom_movement_inventory').on(t.inventoryId),
]);


// ── Product Structures ────────────────────────────────────────────────────────
// One row per (tenant, productLine, aircraftNumber) — the live PS assignment.
// baselinedAt is set when the first baseline stamp is run for this S/N.
export const productStructures = mysqlTable('product_structures', {
  id:              int('id').primaryKey().autoincrement(),
  tenantId:        int('tenant_id').notNull().default(1),
  productLine:     varchar('product_line', { length: 50 }).notNull(),   // 'TF-200' | 'QD-400'
  aircraftNumber:  varchar('aircraft_number', { length: 64 }).notNull(),
  model:           varchar('model', { length: 64 }),
  baselinedAt:     timestamp('baselined_at'),
  baselinedBy:     varchar('baselined_by', { length: 64 }),
  taskCount:       int('task_count').notNull().default(0),
  status:          varchar('status', { length: 32 }).notNull().default('pending'), // 'pending' | 'baselined'
  createdAt:       timestamp('created_at').defaultNow(),
  updatedAt:       timestamp('updated_at').defaultNow().onUpdateNow(),
}, (t) => [
  index('idx_product_structures_tenant').on(t.tenantId),
  uniqueIndex('idx_product_structures_unique').on(t.tenantId, t.productLine, t.aircraftNumber),
]);

// ── PS Records (immutable baseline + rev-change log) ─────────────────────────
// Every baseline stamp and every rev-effectivity change writes a row here.
// eventType: 'baseline' | 'rev_change' | 'import_snapshot'
export const psRecords = mysqlTable('ps_records', {
  id:              int('id').primaryKey().autoincrement(),
  tenantId:        int('tenant_id').notNull().default(1),
  eventType:       varchar('event_type', { length: 32 }).notNull(),
  productLine:     varchar('product_line', { length: 50 }),
  aircraftNumber:  varchar('aircraft_number', { length: 64 }),
  taskNumber:      varchar('task_number', { length: 64 }),
  fromRev:         varchar('from_rev', { length: 32 }),
  toRev:           varchar('to_rev', { length: 32 }),
  effectiveSn:     varchar('effective_sn', { length: 64 }),  // S/N from which new rev is effective
  taskCount:       int('task_count'),
  snapshotJson:    text('snapshot_json'),                    // full task list JSON for baseline/import events
  performedBy:     varchar('performed_by', { length: 64 }),
  notes:           varchar('notes', { length: 255 }),
  createdAt:       timestamp('created_at').defaultNow(),
}, (t) => [index('idx_ps_records_tenant').on(t.tenantId)]);

// ── Planning History (audit log) ───────────────────────────────────────────────
// Every mutation to aircraft, tasks, or work orders after the baseline is recorded here.
export const planningHistory = mysqlTable('planning_history', {
  id:          int('id').primaryKey().autoincrement(),
  tenantId:    int('tenant_id').notNull().default(1),
  entityType:  varchar('entity_type', { length: 16 }).notNull(),
  entityId:    int('entity_id').notNull(),
  entityRef:   varchar('entity_ref', { length: 128 }).notNull(),
  action:      varchar('action', { length: 32 }).notNull(),
  field:       varchar('field', { length: 64 }),
  oldValue:    varchar('old_value', { length: 255 }),
  newValue:    varchar('new_value', { length: 255 }),
  changedBy:   varchar('changed_by', { length: 64 }),
  changedAt:   timestamp('changed_at').defaultNow(),
}, (t) => [index('idx_planning_history_tenant').on(t.tenantId)]);

// ── Tooling Certifications ────────────────────────────────────────────────────
export const toolingCertifications = mysqlTable('tooling_certifications', {
  id:                  int('id').primaryKey().autoincrement(),
  tenantId:            int('tenant_id').notNull().default(1),
  toolId:              varchar('tool_id', { length: 64 }).notNull().unique(),
  toolName:            varchar('tool_name', { length: 128 }).notNull(),
  description:         varchar('description', { length: 255 }),
  certificationDate:   varchar('certification_date', { length: 16 }),
  expiryDate:          varchar('expiry_date', { length: 16 }),
  certifiedBy:         varchar('certified_by', { length: 128 }),
  active:              boolean('active').notNull().default(true),
  createdAt:           timestamp('created_at').defaultNow(),
}, (t) => [index('idx_tooling_certifications_tenant').on(t.tenantId)]);

// ── Employee Training ─────────────────────────────────────────────────────────
export const employeeTraining = mysqlTable('employee_training', {
  id:             int('id').primaryKey().autoincrement(),
  tenantId:       int('tenant_id').notNull().default(1),
  trainingId:     varchar('training_id', { length: 64 }).notNull().unique(),
  employeeName:   varchar('employee_name', { length: 128 }).notNull(),
  badgeNumber:    varchar('badge_number', { length: 32 }).notNull(),
  email:          varchar('email', { length: 255 }),
  trainingType:   varchar('training_type', { length: 128 }).notNull(),
  department:     varchar('department', { length: 128 }),
  taskNumber:     varchar('task_number', { length: 64 }),
  mfgWo:          varchar('mfg_wo', { length: 64 }),
  courseName:     varchar('course_name', { length: 255 }),
  completionDate: varchar('completion_date', { length: 16 }),
  expiryDate:     varchar('expiry_date', { length: 16 }),
  instructor:     varchar('instructor', { length: 128 }),
  active:         boolean('active').notNull().default(true),
  createdAt:      timestamp('created_at').defaultNow(),
}, (t) => [index('idx_employee_training_tenant').on(t.tenantId)]);

// ── NCR Workflow (new — shop NCRs) ────────────────────────────────────────────
export const ncrWorkflow = mysqlTable('ncr_workflow', {
  id:                   int('id').primaryKey().autoincrement(),
  tenantId:             int('tenant_id').notNull().default(1),
  ncrNumber:            varchar('ncr_number', { length: 32 }).notNull().unique(),
  ncrOrigin:            varchar('ncr_origin', { length: 32 }).default('aircraft_work'),
  aircraftSN:           varchar('aircraft_sn', { length: 64 }).notNull(),
  taskNumber:           varchar('task_number', { length: 64 }),
  workOrder:            varchar('work_order', { length: 64 }),
  ncDescription:        text('nc_description'),
  ncType:               varchar('nc_type', { length: 64 }),
  severity:             varchar('severity', { length: 32 }),
  step1SignedBy:        varchar('step1_signed_by', { length: 128 }),
  step1SignedAt:        timestamp('step1_signed_at'),
  ncDetailedDesc:       text('nc_detailed_desc'),
  step2SignedBy:        varchar('step2_signed_by', { length: 128 }),
  step2SignedAt:        timestamp('step2_signed_at'),
  disposition:          varchar('disposition', { length: 64 }),
  dispositionNotes:     text('disposition_notes'),
  rootCauseCategory:    varchar('root_cause_category', { length: 64 }),
  rootCauseDescription: text('root_cause_description'),
  step3SignedBy:        varchar('step3_signed_by', { length: 128 }),
  step3SignedAt:        timestamp('step3_signed_at'),
  correctiveAction:     text('corrective_action'),
  responsibleParty:     varchar('responsible_party', { length: 128 }),
  dueDate:              varchar('due_date', { length: 16 }),
  step4SignedBy:        varchar('step4_signed_by', { length: 128 }),
  step4SignedAt:        timestamp('step4_signed_at'),
  techStamp:            varchar('tech_stamp', { length: 64 }),
  step5SignedBy:        varchar('step5_signed_by', { length: 128 }),
  step5SignedAt:        timestamp('step5_signed_at'),
  qaApprovalStamp:      varchar('qa_approval_stamp', { length: 64 }),
  step6SignedBy:        varchar('step6_signed_by', { length: 128 }),
  step6SignedAt:        timestamp('step6_signed_at'),
  currentStep:          int('current_step').notNull().default(1),
  ncrStatus:            varchar('ncr_status', { length: 32 }).notNull().default('OPEN'),
  supersedes:           varchar('supersedes', { length: 32 }),
  supersededBy:         varchar('superseded_by', { length: 32 }),
  initiatedBy:          varchar('initiated_by', { length: 128 }).notNull(),
  source:               varchar('source', { length: 16 }).notNull().default('shop'),
  linkedRiId:           varchar('linked_ri_id', { length: 36 }),
  photoUrls:            text('photo_urls'),
  createdAt:            timestamp('created_at').defaultNow(),
}, (t) => [index('idx_ncr_workflow_tenant').on(t.tenantId)]);

// ── Rec NCR Forms (new — receiving NCRs) ──────────────────────────────────────
export const recNcrForms = mysqlTable('rec_ncr_forms', {
  id:                   int('id').primaryKey().autoincrement(),
  tenantId:             int('tenant_id').notNull().default(1),
  recNcrNumber:         varchar('rec_ncr_number', { length: 32 }).notNull().unique(),
  poNumber:             varchar('po_number', { length: 64 }).notNull(),
  recPath:              varchar('rec_path', { length: 16 }).notNull().default('kit'), // 'kit' | 'part'
  kitNumber:            varchar('kit_number', { length: 64 }),   // required when recPath='kit'
  partNumber:           varchar('part_number', { length: 64 }),  // required when recPath='part'
  partDescription:      varchar('part_description', { length: 255 }),
  lotNumber:            varchar('lot_number', { length: 64 }),
  serialNumber:         varchar('serial_number', { length: 64 }),
  quantity:             int('quantity').notNull().default(1),
  initiatedBy:          varchar('initiated_by', { length: 128 }).notNull(),
  ncType:               varchar('nc_type', { length: 64 }),
  severity:             varchar('severity', { length: 32 }),
  ncDescription:        text('nc_description'),
  step1SignedBy:        varchar('step1_signed_by', { length: 128 }),
  step1SignedAt:        timestamp('step1_signed_at'),
  ncDetailedDesc:       text('nc_detailed_desc'),
  step2SignedBy:        varchar('step2_signed_by', { length: 128 }),
  step2SignedAt:        timestamp('step2_signed_at'),
  disposition:          varchar('disposition', { length: 64 }),
  dispositionNotes:     text('disposition_notes'),
  rootCauseCategory:    varchar('root_cause_category', { length: 64 }),
  rootCauseDescription: text('root_cause_description'),
  step3SignedBy:        varchar('step3_signed_by', { length: 128 }),
  step3SignedAt:        timestamp('step3_signed_at'),
  correctiveAction:     text('corrective_action'),
  responsibleParty:     varchar('responsible_party', { length: 128 }),
  dueDate:              varchar('due_date', { length: 16 }),
  step4SignedBy:        varchar('step4_signed_by', { length: 128 }),
  step4SignedAt:        timestamp('step4_signed_at'),
  techStamp:            varchar('tech_stamp', { length: 64 }),
  step5SignedBy:        varchar('step5_signed_by', { length: 128 }),
  step5SignedAt:        timestamp('step5_signed_at'),
  qaApprovalStamp:      varchar('qa_approval_stamp', { length: 64 }),
  step6SignedBy:        varchar('step6_signed_by', { length: 128 }),
  step6SignedAt:        timestamp('step6_signed_at'),
  currentStep:          int('current_step').notNull().default(1),
  ncrStatus:            varchar('ncr_status', { length: 32 }).notNull().default('OPEN'),
  supersedes:           varchar('supersedes', { length: 32 }),
  supersededBy:         varchar('superseded_by', { length: 32 }),
  createdAt:            timestamp('created_at').defaultNow(),
}, (t) => [index('idx_rec_ncr_forms_tenant').on(t.tenantId)]);

// ── WO Templates ─────────────────────────────────────────────────────────────
export const woTemplates = mysqlTable('wo_templates', {
  id:                   int('id').primaryKey().autoincrement(),
  tenantId:             int('tenant_id').notNull().default(1),
  woNumber:             varchar('wo_number', { length: 32 }).notNull().unique(),
  workOrderNumber:      varchar('work_order_number', { length: 64 }),
  woType:               varchar('wo_type', { length: 32 }).notNull().default('mro'),
  aircraftSN:           varchar('aircraft_sn', { length: 64 }),
  assemblyNumber:       varchar('assembly_number', { length: 128 }),
  assemblyRevLevel:     varchar('assembly_rev_level', { length: 32 }),
  taskNumber:           varchar('task_number', { length: 64 }),
  revLevel:             varchar('rev_level', { length: 16 }),
  serialNumberEffectivity: varchar('serial_number_effectivity', { length: 64 }),
  mroManager:           varchar('mro_manager', { length: 128 }),
  plannedDate:          varchar('planned_date', { length: 32 }),
  targetCompletionDate: varchar('target_completion_date', { length: 32 }),
  initiatedBy:          varchar('initiated_by', { length: 128 }).notNull(),
  woDescription:        text('wo_description'),
  step1SignedBy:        varchar('step1_signed_by', { length: 128 }),
  step1SignedAt:        timestamp('step1_signed_at'),
  scopeNotes:           text('scope_notes'),
  estimatedHours:       varchar('estimated_hours', { length: 16 }),
  plannedSteps:         text('planned_steps'),
  maintenanceManual:    varchar('maintenance_manual', { length: 256 }),
  maintenanceManualNumber: varchar('maintenance_manual_number', { length: 128 }),
  chapters:             text('chapters'),
  drawings:             text('drawings'),
  specialTooling:       text('special_tooling'),
  step2SignedBy:        varchar('step2_signed_by', { length: 128 }),
  step2SignedAt:        timestamp('step2_signed_at'),
  parts:                text('parts'),
  partsNotes:           text('parts_notes'),
  materialCertsRequired: varchar('material_certs_required', { length: 8 }),
  step3SignedBy:        varchar('step3_signed_by', { length: 128 }),
  step3SignedAt:        timestamp('step3_signed_at'),
  stepExecutions:       text('step_executions'),
  completionNotes:      text('completion_notes'),
  actualHours:          varchar('actual_hours', { length: 16 }),
  techStamp:            varchar('tech_stamp', { length: 64 }),
  step4SignedBy:        varchar('step4_signed_by', { length: 128 }),
  step4SignedAt:        timestamp('step4_signed_at'),
  qa1Result:            varchar('qa1_result', { length: 16 }),
  qa1Notes:             text('qa1_notes'),
  qa1Stamp:             varchar('qa1_stamp', { length: 64 }),
  step5SignedBy:        varchar('step5_signed_by', { length: 128 }),
  step5SignedAt:        timestamp('step5_signed_at'),
  qaFinalResult:        varchar('qa_final_result', { length: 16 }),
  qaFinalNotes:         text('qa_final_notes'),
  qaFinalStamp:         varchar('qa_final_stamp', { length: 64 }),
  step6SignedBy:        varchar('step6_signed_by', { length: 128 }),
  step6SignedAt:        timestamp('step6_signed_at'),
  closeOutNotes:        text('close_out_notes'),
  supervisorStamp:      varchar('supervisor_stamp', { length: 64 }),
  step7SignedBy:        varchar('step7_signed_by', { length: 128 }),
  step7SignedAt:        timestamp('step7_signed_at'),
  currentStep:          int('current_step').notNull().default(1),
  woStatus:             varchar('wo_status', { length: 32 }).notNull().default('OPEN'),
  createdAt:            timestamp('created_at').defaultNow(),
}, (t) => [index('idx_wo_templates_tenant').on(t.tenantId)]);

// ── WO Tracker ────────────────────────────────────────────────────────────────
export const woTracker = mysqlTable('wo_tracker', {
  id:             int('id').primaryKey().autoincrement(),
  tenantId:       int('tenant_id').notNull().default(1),
  logId:          varchar('log_id', { length: 64 }).notNull().unique(),
  name:           varchar('name', { length: 128 }).notNull(),
  stampNumber:    varchar('stamp_number', { length: 32 }).notNull(),
  workOrderNumber: varchar('work_order_number', { length: 64 }).notNull(),
  aircraftSN:     varchar('aircraft_sn', { length: 64 }),
  stepNumber:     varchar('step_number', { length: 64 }).notNull(),
  rework:         boolean('rework').notNull().default(false),
  // NCR linkage — reserved for future WO-level NCR hours tracking
  ncrNumber:      varchar('ncr_number', { length: 32 }),
  dateTimeIn:     timestamp('date_time_in').notNull(),
  dateTimeOut:    timestamp('date_time_out'),
  totalHours:     decimal('total_hours', { precision: 10, scale: 6 }),
  status:         varchar('status', { length: 32 }).notNull().default('IN PROGRESS'),
  qaStatus:       varchar('qa_status', { length: 16 }).notNull().default('PENDING_QA'),
  createdAt:      timestamp('created_at').defaultNow(),
}, (t) => [index('idx_wo_tracker_tenant').on(t.tenantId)]);

// ── QA Inspections ────────────────────────────────────────────────────────────
export const qaInspections = mysqlTable('qa_inspections', {
  id:               int('id').primaryKey().autoincrement(),
  tenantId:         int('tenant_id').notNull().default(1),
  inspectionId:     varchar('inspection_id', { length: 64 }).notNull().unique(),
  inspectorName:    varchar('inspector_name', { length: 128 }).notNull(),
  inspectorStamp:   varchar('inspector_stamp', { length: 32 }).notNull(),
  inspectionType:   varchar('inspection_type', { length: 16 }).notNull(),
  aircraftSN:       varchar('aircraft_sn', { length: 64 }),
  taskNumber:       varchar('task_number', { length: 64 }),
  workOrderNumber:  varchar('work_order_number', { length: 64 }),
  stepNumber:       varchar('step_number', { length: 64 }),
  result:           varchar('result', { length: 16 }).notNull(),
  ncrRequired:      boolean('ncr_required').notNull().default(false),
  ncrType:          varchar('ncr_type', { length: 16 }),
  notes:            text('notes'),
  photoUrl:         varchar('photo_url', { length: 512 }),
  createdAt:        timestamp('created_at').defaultNow(),
}, (t) => [index('idx_qa_inspections_tenant').on(t.tenantId)]);

// ── Datastream Sync Log ───────────────────────────────────────────────────────
// Tracks every export batch and Datastream webhook event per table.
// Used by the Phase 2 Sync Status panel in /admin.
export const datastreamSyncLog = mysqlTable('datastream_sync_log', {
  id:          int('id').primaryKey().autoincrement(),
  tableName:   varchar('table_name', { length: 64 }).notNull(),   // e.g. 'task_timesheets'
  eventType:   varchar('event_type', { length: 32 }).notNull(),   // 'export' | 'webhook' | 'error'
  rowCount:    int('row_count'),                                   // rows returned / affected
  sinceFilter: varchar('since_filter', { length: 32 }),           // ?since= value used, if any
  statusCode:  int('status_code'),                                 // HTTP status of the export
  message:     varchar('message', { length: 512 }),               // error message or note
  triggeredBy: varchar('triggered_by', { length: 64 }),           // 'datastream' | 'manual' | 'webhook'
  createdAt:   timestamp('created_at').defaultNow(),
});

// ── NCR Sequences ─────────────────────────────────────────────────────────────
// Atomic per-(tenant, year, prefix) counters for NCR, RNCR, and RI numbering.
// prefix values: 'NCR' | 'RNCR' | 'RI'
export const ncrSequences = mysqlTable('ncr_sequences', {
  tenantId: varchar('tenant_id', { length: 36 }).notNull(),
  year:     int('year').notNull(),
  prefix:   varchar('prefix', { length: 8 }).notNull(),
  lastSeq:  int('last_seq').notNull().default(0),
}, (t) => [
  uniqueIndex('uq_ncr_sequences_pk').on(t.tenantId, t.year, t.prefix),
]);

// ── Receiving Log (new — full intake tracker) ─────────────────────────────────
export const receivingLog = mysqlTable('receiving_log', {
  id:              int('id').primaryKey().autoincrement(),
  tenantId:        int('tenant_id').notNull().default(1),
  logId:           varchar('log_id', { length: 64 }).notNull().unique(),
  riNumber:        varchar('ri_number', { length: 32 }),
  inspectorName:   varchar('inspector_name', { length: 128 }).notNull(),
  inspectorStamp:  varchar('inspector_stamp', { length: 32 }).notNull(),
  poNumber:        varchar('po_number', { length: 64 }).notNull(),
  kitNumber:       varchar('kit_number', { length: 64 }),
  partNumber:      varchar('part_number', { length: 64 }),            // nullable — kit-only receipts leave this null
  partDescription: varchar('part_description', { length: 255 }),
  quantity:        int('quantity').notNull().default(1),
  lotNumber:       varchar('lot_number', { length: 64 }),
  serialNumber:    varchar('serial_number', { length: 64 }),
  conditionNotes:  text('condition_notes'),
  result:          varchar('result', { length: 16 }).notNull(),
  rncrNumber:      varchar('rncr_number', { length: 32 }),
  stockedAt:       timestamp('stocked_at'),   // set when inspector confirms Move to Stockroom
  createdAt:       timestamp('created_at').defaultNow(),
}, (t) => [index('idx_receiving_log_tenant').on(t.tenantId)]);

// ── Stockroom Inventory ───────────────────────────────────────────────────────
// One row per part number (per tenant). quantity_on_hand is the live bin count.
// reorder_threshold defaults to 3 — flag fires when qty < threshold.
// location is nullable now; MRP import will populate it later.
// Identity rule: exactly ONE of part_number or kit_number is set — never both, never neither.
export const stockroomInventory = mysqlTable('stockroom_inventory', {
  id:                int('id').primaryKey().autoincrement(),
  tenantId:          int('tenant_id').notNull().default(1),
  partNumber:        varchar('part_number', { length: 64 }),   // nullable — kit rows leave this null
  kitNumber:         varchar('kit_number', { length: 64 }),    // nullable — part rows leave this null
  partDescription:   varchar('part_description', { length: 255 }),
  quantityOnHand:    int('quantity_on_hand').notNull().default(0),
  reorderThreshold:  int('reorder_threshold').notNull().default(3),
  location:          varchar('location', { length: 128 }),   // MRP-ready; nullable
  updatedAt:         timestamp('updated_at').defaultNow(),
  createdAt:         timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_stockroom_inventory_tenant').on(t.tenantId),
  // Partial unique indexes enforced at DB level via migration — Drizzle doesn't support
  // conditional unique indexes, so we use a single nullable-aware unique on each column.
  index('idx_stockroom_inventory_part').on(t.tenantId, t.partNumber),
  index('idx_stockroom_inventory_kit').on(t.tenantId, t.kitNumber),
]);

// ── Stockroom Movements ───────────────────────────────────────────────────────
// Immutable audit log of every inventory transaction.
// movement_type: RECEIVE | ISSUE | ADJUSTMENT | COUNT | RETURN
// reference_* fields are all optional — populated when the context is known.
// Identity rule: exactly ONE of part_number or kit_number is set — mirrors inventory.
export const stockroomMovements = mysqlTable('stockroom_movements', {
  id:             int('id').primaryKey().autoincrement(),
  tenantId:       int('tenant_id').notNull().default(1),
  partNumber:     varchar('part_number', { length: 64 }),   // nullable — kit movements leave this null
  kitNumber:      varchar('kit_number', { length: 64 }),    // nullable — part movements leave this null
  movementType:   varchar('movement_type', { length: 16 }).notNull(), // RECEIVE|ISSUE|ADJUSTMENT|COUNT|RETURN
  quantity:       int('quantity').notNull(),
  quantityAfter:  int('quantity_after').notNull(),
  referencePo:    varchar('reference_po', { length: 64 }),
  referenceRiId:  varchar('reference_ri_id', { length: 64 }),
  referenceWo:    varchar('reference_wo', { length: 64 }),
  referenceTask:  varchar('reference_task', { length: 64 }),
  referenceAcSn:  varchar('reference_ac_sn', { length: 64 }),
  performedBy:    varchar('performed_by', { length: 128 }).notNull(),
  notes:          varchar('notes', { length: 512 }),
  createdAt:      timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_stockroom_movements_tenant').on(t.tenantId),
  index('idx_stockroom_movements_part').on(t.tenantId, t.partNumber),
  index('idx_stockroom_movements_created').on(t.createdAt),
]);

// ── NCR Forms ─────────────────────────────────────────────────────────────────
export const ncrForms = mysqlTable('ncr_forms', {
  id:                   int('id').primaryKey().autoincrement(),
  tenantId:             int('tenant_id').notNull().default(1),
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
}, (t) => [index('idx_ncr_forms_tenant').on(t.tenantId)]);

// ── Task Rev History ──────────────────────────────────────────────────────────
// One row per rev change event for a task.
// effective_from_sn is stored as a bare numeric string (e.g. "1052") so that
// numeric comparison can find the correct rev for any given aircraft S/N:
//   the active rev for S/N X = the row with the highest effective_from_sn <= X.
// The seed row for every task uses effective_from_sn = '0' so it applies to
// all aircraft until a real rev change is recorded.
export const taskRevHistory = mysqlTable('task_rev_history', {
  id:               int('id').primaryKey().autoincrement(),
  tenantId:         int('tenant_id').notNull().default(1),
  taskNumber:       varchar('task_number', { length: 32 }).notNull(),
  revLevel:         varchar('rev_level', { length: 16 }).notNull(),
  effectiveFromSn:  varchar('effective_from_sn', { length: 32 }).notNull(), // bare number, e.g. "1052"
  changedBy:        varchar('changed_by', { length: 64 }),
  createdAt:        timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_task_rev_history_tenant').on(t.tenantId),
  index('idx_task_rev_history_task').on(t.taskNumber),
]);

// ── Task Planning (G-Dash source) ─────────────────────────────────────────────
// Columns: Aircraft S/N # | Task | Team | Actual Hours | Status | QA Status |
//          QA State | Rework Hours | Non-rework Hours | Planned Hours |
//          Productivity per Task | Planned Productivity | Target
export const taskPlanning = mysqlTable('task_planning', {
  id:                   int('id').primaryKey().autoincrement(),
  tenantId:             int('tenant_id').notNull().default(1),
  aircraftNumber:       varchar('aircraft_number', { length: 64 }).notNull(),
  taskNumber:           varchar('task_number', { length: 32 }).notNull(),
  revLevel:             varchar('rev_level', { length: 32 }),               // per-aircraft rev (e.g. "Rev B")
  team:                 varchar('team', { length: 64 }),
  productLine:          varchar('product_line', { length: 50 }),            // e.g. "TF-200", "TF-500"
  actualHours:          varchar('actual_hours', { length: 16 }).notNull().default('0:00:00'),
  status:               varchar('status', { length: 64 }).notNull().default('Not Started'),
  qaStatus:             varchar('qa_status', { length: 64 }).notNull().default('Not Started'),
  qaState:              varchar('qa_state', { length: 64 }),
  reworkHours:          varchar('rework_hours', { length: 16 }).notNull().default('0:00:00'),
  nonReworkHours:       varchar('non_rework_hours', { length: 16 }).notNull().default('0:00:00'),
  plannedHours:         varchar('planned_hours', { length: 16 }).notNull().default('0:00:00'),
  productivity:         varchar('productivity', { length: 16 }),
  plannedProductivity:  varchar('planned_productivity', { length: 16 }),
  target:               varchar('target', { length: 16 }).notNull().default('90.00%'),
  estimatedHours:       decimal('estimated_hours', { precision: 8, scale: 2 }),  // dashboard use only — from import
  createdAt:            timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_task_planning_tenant').on(t.tenantId),
  uniqueIndex('uq_task_planning_key').on(t.tenantId, t.aircraftNumber, t.taskNumber),
]);

// ── Team Hours / WO & Rev (Template #6) ──────────────────────────────────────
// Dual-purpose table:
//   Legacy rows: keyed on (tenantId, team, aircraftNumber) — old team-hours import
//   WO & Rev rows: keyed on (tenantId, woNumber) — new WO & Rev import (Template #6)
// woNumber format: MFG-XXXX
// team and aircraftNumber are optional on WO & Rev rows.
export const teamHours = mysqlTable('team_hours', {
  id:                  int('id').primaryKey().autoincrement(),
  tenantId:            int('tenant_id').notNull().default(1),
  woNumber:            varchar('wo_number', { length: 32 }),
  revLevel:            varchar('rev_level', { length: 32 }),
  team:                varchar('team', { length: 64 }),
  aircraftNumber:      varchar('aircraft_number', { length: 64 }),
  actualHours:         varchar('actual_hours', { length: 16 }).notNull().default('0:00:00'),
  plannedHours:        varchar('planned_hours', { length: 16 }).notNull().default('0:00:00'),
  target:              varchar('target', { length: 16 }),
  plannedProductivity: varchar('planned_productivity', { length: 16 }),
  createdAt:           timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_team_hours_tenant').on(t.tenantId),
  index('idx_team_hours_wo_number').on(t.tenantId, t.woNumber),
]);

// ── Aircraft Summary (KPI dashboard source) ───────────────────────────────────
// Columns: Aircraft S/N # | Productivity per S/N | # of NCRs | QA Inspector |
//          Mfg Eng | MRB Eng | Mfg Eng Plan | Correction By | QA Approval |
//          Closed NCRs | In stock | Temporarily unavailable | Re-purchase needed |
//          Stock Room | Moved to Shop | Quarantine | Promise Delivery Date
// One row per aircraft S/N; 50 aircraft (1050–1099).
export const aircraftSummary = mysqlTable('aircraft_summary', {
  id:                    int('id').primaryKey().autoincrement(),
  tenantId:              int('tenant_id').notNull().default(1),
  aircraftNumber:        varchar('aircraft_number', { length: 64 }).notNull().unique(),
  productivityPerSn:     varchar('productivity_per_sn', { length: 16 }),
  ncrCount:              int('ncr_count').notNull().default(0),
  qaInspector:           int('qa_inspector').notNull().default(0),
  mfgEng:                int('mfg_eng').notNull().default(0),
  mrbEng:                int('mrb_eng').notNull().default(0),
  mfgEngPlan:            int('mfg_eng_plan').notNull().default(0),
  correctionBy:          int('correction_by').notNull().default(0),
  qaApproval:            int('qa_approval').notNull().default(0),
  closedNcrs:            int('closed_ncrs').notNull().default(0),
  invInStock:            int('inv_in_stock').notNull().default(0),
  invTempUnavailable:    int('inv_temp_unavailable').notNull().default(0),
  invRepurchaseNeeded:   int('inv_repurchase_needed').notNull().default(0),
  invStockRoom:          int('inv_stock_room').notNull().default(0),
  invShop:               int('inv_shop').notNull().default(0),
  invStaging:            int('inv_staging').notNull().default(0),
  invMovedToShop:        int('inv_moved_to_shop').notNull().default(0),
  invQuarantine:         int('inv_quarantine').notNull().default(0),
  promiseDeliveryDate:   varchar('promise_delivery_date', { length: 16 }).notNull().default('05-10-2026'),
  totalActualHours:      decimal('total_actual_hours',  { precision: 10, scale: 2 }).notNull().default('0'),
  totalReworkHours:      decimal('total_rework_hours',  { precision: 10, scale: 2 }).notNull().default('0'),
  totalPlannedHours:     decimal('total_planned_hours', { precision: 10, scale: 2 }).notNull().default('0'),
  createdAt:             timestamp('created_at').defaultNow(),
  updatedAt:             timestamp('updated_at').defaultNow(),
}, (t) => [index('idx_aircraft_summary_tenant').on(t.tenantId)]);

// ── WO Steps (dynamic planning layer on top of fixed WO workflow) ─────────────
// Each row is one user-defined step attached to a wo_templates record.
// stepNumber is auto-assigned server-side; reorder swaps values between rows.
export const woSteps = mysqlTable('wo_steps', {
  id:             int('id').primaryKey().autoincrement(),
  woId:           int('wo_id').notNull(),
  stepNumber:     int('step_number').notNull().default(1),
  title:          varchar('title', { length: 255 }).notNull(),
  description:    text('description'),
  team:           varchar('team', { length: 64 }),
  estimatedHours: int('estimated_hours'),
  status:         varchar('status', { length: 32 }).notNull().default('planned'),
  assignedTo:     varchar('assigned_to', { length: 128 }),
  notes:          text('notes'),
  tenantId:       int('tenant_id').notNull().default(1),
  createdAt:      timestamp('created_at').defaultNow(),
  updatedAt:      timestamp('updated_at').defaultNow(),
}, (t) => [
  index('idx_wo_steps_wo_id').on(t.woId),
  index('idx_wo_steps_tenant').on(t.tenantId, t.woId),
]);

// ── Super-admin users ─────────────────────────────────────────────────────────
// Separate table from shop-floor users — no role escalation possible.
// super_admin accounts are global (no tenant_id) and can manage all tenants.
export const superAdmins = mysqlTable('super_admins', {
  id:           int('id').primaryKey().autoincrement(),
  username:     varchar('username', { length: 64 }).notNull().unique(),
  passcodeHash: varchar('passcode_hash', { length: 255 }).notNull(),
  active:       boolean('active').notNull().default(true),
  createdAt:    timestamp('created_at').defaultNow(),
});

// ── Audit Log ─────────────────────────────────────────────────────────────────
// Immutable append-only record of every significant write in the system.
// old_value / new_value are JSON strings (VARCHAR 4096 — enough for any row diff).
// ── Portal Sessions (DB-backed — survives server restarts) ───────────────────
export const portalSessions = mysqlTable('portal_sessions', {
  token:      varchar('token', { length: 64 }).primaryKey(),
  tenantId:   int('tenant_id').notNull(),
  username:   varchar('username', { length: 128 }).notNull(),
  role:       varchar('role', { length: 32 }).notNull(),
  expiresAt:  timestamp('expires_at').notNull(),
  createdAt:  timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_portal_sessions_expires').on(t.expiresAt),
]);

// ── Baseline Snapshots ────────────────────────────────────────────────────────
// Write-once. Captures the full state of aircraft, tasks, work_orders,
// task_planning, and team_hours at the moment the admin clicks "Save Baseline".
// Never updated or deleted — permanent historical reference.
export const baselineSnapshots = mysqlTable('baseline_snapshots', {
  id:          int('id').primaryKey().autoincrement(),
  tenantId:    int('tenant_id').notNull().default(1),
  label:       varchar('label', { length: 128 }).notNull(),
  createdBy:   varchar('created_by', { length: 64 }).notNull().default('admin'),
  snapshotAt:  timestamp('snapshot_at').defaultNow(),
  // Row counts — stored flat for fast list queries
  aircraftCount:    int('aircraft_count').notNull().default(0),
  tasksCount:       int('tasks_count').notNull().default(0),
  workOrdersCount:  int('work_orders_count').notNull().default(0),
  taskPlanningCount: int('task_planning_count').notNull().default(0),
  teamHoursCount:   int('team_hours_count').notNull().default(0),
  // Full JSON payload — TEXT (up to 65 KB); use MEDIUMTEXT for large datasets
  payload: text('payload').notNull(),
}, (t) => [index('idx_baseline_snapshots_tenant').on(t.tenantId)]);

// ── Workforce Events ──────────────────────────────────────────────────────────
// Admin-entered workforce activity: new hires, separations, retirements, etc.
// Populated via the Admin KPI Data tab or the workforce-baseline bulk import.
export const workforceEvents = mysqlTable('workforce_events', {
  id:           int('id').primaryKey().autoincrement(),
  tenantId:     int('tenant_id').notNull().default(1),
  eventType:    varchar('event_type', { length: 32 }).notNull(),
  employeeName: varchar('employee_name', { length: 128 }).notNull(),
  badgeNumber:  varchar('badge_number', { length: 32 }),
  department:   varchar('department', { length: 128 }),
  eventDate:    varchar('event_date', { length: 32 }).notNull(),
  notes:        text('notes'),
  createdAt:    timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_workforce_events_tenant').on(t.tenantId),
  index('idx_workforce_events_date').on(t.tenantId, t.eventDate),
]);

// ── Safety Events ─────────────────────────────────────────────────────────────
// Admin-entered safety/OSHA activity: recordables, near misses, training, etc.
// Populated via the Admin KPI Data tab or the safety-baseline bulk import.
export const safetyEvents = mysqlTable('safety_events', {
  id:           int('id').primaryKey().autoincrement(),
  tenantId:     int('tenant_id').notNull().default(1),
  eventType:    varchar('event_type', { length: 32 }).notNull(),
  employeeName: varchar('employee_name', { length: 128 }).notNull(),
  badgeNumber:  varchar('badge_number', { length: 32 }),
  eventDate:    varchar('event_date', { length: 32 }).notNull(),
  description:  text('description'),
  daysLost:     int('days_lost'),
  resolved:     int('resolved').notNull().default(0),
  createdAt:    timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_safety_events_tenant').on(t.tenantId),
  index('idx_safety_events_date').on(t.tenantId, t.eventDate),
]);

// ── performance_metrics ───────────────────────────────────────────────────────
// One row per metric per tenant — upserted in place, no history.
export const performanceMetrics = mysqlTable('performance_metrics', {
  id:         int('id').primaryKey().autoincrement(),
  tenantId:   int('tenant_id').notNull().default(1),
  metricKey:  varchar('metric_key', { length: 64 }).notNull(),
  actual:     varchar('actual',     { length: 64 }).notNull().default(''),
  target:     varchar('target',     { length: 64 }).notNull().default(''),
  trend:      varchar('trend',      { length: 64 }).notNull().default(''),
  updatedAt:  timestamp('updated_at').notNull().defaultNow(),
}, t => [
  uniqueIndex('uq_perf_metric').on(t.tenantId, t.metricKey),
  index('idx_perf_metrics_tenant').on(t.tenantId),
]);

// ── Tenant Product Lines ──────────────────────────────────────────────────────
// Canonical list of product lines per tenant (e.g. "TF-200", "TF-500").
// Drives dropdowns in Admin Users tab, import templates, and module filters.
// Managed via Admin → System Status tab → Product Lines config section.
export const tenantProductLines = mysqlTable('tenant_product_lines', {
  id:                   int('id').primaryKey().autoincrement(),
  tenantId:             int('tenant_id').notNull().default(1),
  name:                 varchar('name', { length: 50 }).notNull(),
  sortOrder:            int('sort_order').notNull().default(0),
  active:               boolean('active').notNull().default(true),
  targetAircraftInFlow: int('target_aircraft_in_flow').notNull().default(10), // Mfg plan: how many a/c in flow at all times
  createdAt:            timestamp('created_at').defaultNow(),
}, (t) => [
  uniqueIndex('uq_tenant_product_line').on(t.tenantId, t.name),
  index('idx_tenant_product_lines_tenant').on(t.tenantId),
]);

// ── Delivery Events ───────────────────────────────────────────────────────────
// One row per aircraft S/N per tenant. Tracks scheduled delivery date, actual
// delivery stamp (when all open items close), and missed-delivery flag.
// Written by the delivery-readiness cron and the QA approval close-out logic.
export const deliveryEvents = mysqlTable('delivery_events', {
  id:                  int('id').primaryKey().autoincrement(),
  tenantId:            int('tenant_id').notNull().default(1),
  aircraftSn:          varchar('aircraft_sn', { length: 64 }).notNull(),
  scheduledDate:       varchar('scheduled_date', { length: 10 }),              // YYYY-MM-DD from aircraft.delivery_date
  actualDeliveryDate:  varchar('actual_delivery_date', { length: 10 }),        // stamped when all items close
  missedDelivery:      int('missed_delivery').notNull().default(0),            // 1 = missed
  missedDate:          varchar('missed_date', { length: 10 }),                 // next calendar day after scheduled_date
  createdAt:           timestamp('created_at').defaultNow(),
  updatedAt:           timestamp('updated_at').defaultNow(),
}, (t) => [
  index('idx_delivery_events_tenant').on(t.tenantId),
  uniqueIndex('uq_delivery_events_sn').on(t.tenantId, t.aircraftSn),
]);

export const auditLog = mysqlTable('audit_log', {
  id:         int('id').primaryKey().autoincrement(),
  tenantId:   int('tenant_id').notNull().default(1),
  userId:     int('user_id'),
  username:   varchar('username', { length: 128 }).notNull(),
  action:     varchar('action', { length: 64 }).notNull(),
  entityType: varchar('entity_type', { length: 64 }),
  entityId:   varchar('entity_id', { length: 64 }),
  oldValue:   varchar('old_value', { length: 4096 }),
  newValue:   varchar('new_value', { length: 4096 }),
  ipAddress:  varchar('ip_address', { length: 64 }),
  userAgent:  varchar('user_agent', { length: 512 }),
  createdAt:  timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_audit_log_tenant').on(t.tenantId),
  index('idx_audit_log_created').on(t.createdAt),
]);
