import {
  mysqlTable,
  int,
  varchar,
  boolean,
  timestamp,
  decimal,
  text,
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
  workOrder:   varchar('work_order', { length: 64 }),
  taskRevLevel: varchar('task_rev_level', { length: 32 }),
  rework:      boolean('rework').notNull().default(false),
  dateTimeIn:  timestamp('date_time_in').notNull(),
  dateTimeOut: timestamp('date_time_out'),
  totalHours:  decimal('total_hours', { precision: 6, scale: 2 }),
  status:      varchar('status', { length: 32 }).notNull().default('IN PROGRESS'),
  qaStatus:    varchar('qa_status', { length: 16 }).notNull().default('PENDING_QA'),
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

// ── Tooling Certifications ────────────────────────────────────────────────────
// Columns: Tool ID | Tool Name | Description | Certification Date | Expiry Date | Certified By | Active
export const toolingCertifications = mysqlTable('tooling_certifications', {
  id:                  int('id').primaryKey().autoincrement(),
  toolId:              varchar('tool_id', { length: 64 }).notNull().unique(),
  toolName:            varchar('tool_name', { length: 128 }).notNull(),
  description:         varchar('description', { length: 255 }),
  certificationDate:   varchar('certification_date', { length: 16 }),
  expiryDate:          varchar('expiry_date', { length: 16 }),
  certifiedBy:         varchar('certified_by', { length: 128 }),
  active:              boolean('active').notNull().default(true),
  createdAt:           timestamp('created_at').defaultNow(),
});

// ── Employee Training ─────────────────────────────────────────────────────────
// Columns: Training ID | Employee Name | Badge # | Email | Training Type | Department
//          | Task # | Course Name | Completion Date | Expiry Date | Instructor | Active
export const employeeTraining = mysqlTable('employee_training', {
  id:             int('id').primaryKey().autoincrement(),
  trainingId:     varchar('training_id', { length: 64 }).notNull().unique(),
  employeeName:   varchar('employee_name', { length: 128 }).notNull(),
  badgeNumber:    varchar('badge_number', { length: 32 }).notNull(),
  email:          varchar('email', { length: 255 }),
  trainingType:   varchar('training_type', { length: 128 }).notNull(),
  department:     varchar('department', { length: 128 }),
  taskNumber:     varchar('task_number', { length: 64 }),
  courseName:     varchar('course_name', { length: 255 }),
  completionDate: varchar('completion_date', { length: 16 }),
  expiryDate:     varchar('expiry_date', { length: 16 }),
  instructor:     varchar('instructor', { length: 128 }),
  active:         boolean('active').notNull().default(true),
  createdAt:      timestamp('created_at').defaultNow(),
});

// ── NCR Workflow (new — shop NCRs) ────────────────────────────────────────────
// NCR # | Aircraft S/N | Task # | WO # | Initiated By | NC Type | Severity
// | Disposition | Root Cause | Corrective Action | Step | Status
// | Supersedes | Superseded By | Created At
// Steps: 1=Condition Report, 2=NC Description, 3=Disposition+RootCause,
//        4=CorrectiveAction, 5=TechSignOff, 6=QASignOff
// Status colours: red(step1 open) amber(steps2-4) blue(step4 signed) green(step6 signed)
export const ncrWorkflow = mysqlTable('ncr_workflow', {
  id:                   int('id').primaryKey().autoincrement(),
  ncrNumber:            varchar('ncr_number', { length: 32 }).notNull().unique(),   // NCR-0001 …
  // Step 1 — Condition Report (Inspector)
  aircraftSN:           varchar('aircraft_sn', { length: 64 }).notNull(),
  taskNumber:           varchar('task_number', { length: 64 }).notNull(),
  workOrder:            varchar('work_order', { length: 64 }),
  ncDescription:        text('nc_description'),
  ncType:               varchar('nc_type', { length: 64 }),
  severity:             varchar('severity', { length: 32 }),
  step1SignedBy:        varchar('step1_signed_by', { length: 128 }),
  step1SignedAt:        timestamp('step1_signed_at'),
  // Step 2 — NC Description (Manufacturing Engineer)
  ncDetailedDesc:       text('nc_detailed_desc'),
  step2SignedBy:        varchar('step2_signed_by', { length: 128 }),
  step2SignedAt:        timestamp('step2_signed_at'),
  // Step 3 — Disposition + Root Cause (MRB Engineer)
  disposition:          varchar('disposition', { length: 64 }),
  dispositionNotes:     text('disposition_notes'),
  rootCauseCategory:    varchar('root_cause_category', { length: 64 }),
  rootCauseDescription: text('root_cause_description'),
  step3SignedBy:        varchar('step3_signed_by', { length: 128 }),
  step3SignedAt:        timestamp('step3_signed_at'),
  // Step 4 — Corrective Action (Manufacturing Engineer)
  correctiveAction:     text('corrective_action'),
  responsibleParty:     varchar('responsible_party', { length: 128 }),
  dueDate:              varchar('due_date', { length: 16 }),
  step4SignedBy:        varchar('step4_signed_by', { length: 128 }),
  step4SignedAt:        timestamp('step4_signed_at'),
  // Step 5 — Tech Sign-Off
  techStamp:            varchar('tech_stamp', { length: 64 }),
  step5SignedBy:        varchar('step5_signed_by', { length: 128 }),
  step5SignedAt:        timestamp('step5_signed_at'),
  // Step 6 — QA Sign-Off
  qaApprovalStamp:      varchar('qa_approval_stamp', { length: 64 }),
  step6SignedBy:        varchar('step6_signed_by', { length: 128 }),
  step6SignedAt:        timestamp('step6_signed_at'),
  // Workflow state
  currentStep:          int('current_step').notNull().default(1),
  ncrStatus:            varchar('ncr_status', { length: 32 }).notNull().default('OPEN'),
  // Supersession
  supersedes:           varchar('supersedes', { length: 32 }),      // NCR-XXXX this one replaces
  supersededBy:         varchar('superseded_by', { length: 32 }),   // NCR-XXXX that replaced this one
  initiatedBy:          varchar('initiated_by', { length: 128 }).notNull(),
  createdAt:            timestamp('created_at').defaultNow(),
});

// ── Rec NCR Forms (new — receiving NCRs) ──────────────────────────────────────
// RNCR # | PO # | Kit # | Part # | Part Description | Lot # | Serial # | Quantity
// | Initiated By | NC Type | Severity | Disposition | Root Cause | Corrective Action
// | Tech/QA Sign-Off | Step | Status | Supersedes | Superseded By | Created At
export const recNcrForms = mysqlTable('rec_ncr_forms', {
  id:                   int('id').primaryKey().autoincrement(),
  recNcrNumber:         varchar('rec_ncr_number', { length: 32 }).notNull().unique(), // RNCR-0001 …
  // Header
  poNumber:             varchar('po_number', { length: 64 }).notNull(),
  kitNumber:            varchar('kit_number', { length: 64 }).notNull(),
  partNumber:           varchar('part_number', { length: 64 }).notNull(),
  partDescription:      varchar('part_description', { length: 255 }),
  lotNumber:            varchar('lot_number', { length: 64 }),
  serialNumber:         varchar('serial_number', { length: 64 }),
  quantity:             int('quantity').notNull().default(1),
  initiatedBy:          varchar('initiated_by', { length: 128 }).notNull(),
  ncType:               varchar('nc_type', { length: 64 }),
  severity:             varchar('severity', { length: 32 }),
  // Step 1 — Condition Report
  ncDescription:        text('nc_description'),
  step1SignedBy:        varchar('step1_signed_by', { length: 128 }),
  step1SignedAt:        timestamp('step1_signed_at'),
  // Step 2 — NC Description
  ncDetailedDesc:       text('nc_detailed_desc'),
  step2SignedBy:        varchar('step2_signed_by', { length: 128 }),
  step2SignedAt:        timestamp('step2_signed_at'),
  // Step 3 — Disposition + Root Cause
  disposition:          varchar('disposition', { length: 64 }),
  dispositionNotes:     text('disposition_notes'),
  rootCauseCategory:    varchar('root_cause_category', { length: 64 }),
  rootCauseDescription: text('root_cause_description'),
  step3SignedBy:        varchar('step3_signed_by', { length: 128 }),
  step3SignedAt:        timestamp('step3_signed_at'),
  // Step 4 — Corrective Action
  correctiveAction:     text('corrective_action'),
  responsibleParty:     varchar('responsible_party', { length: 128 }),
  dueDate:              varchar('due_date', { length: 16 }),
  step4SignedBy:        varchar('step4_signed_by', { length: 128 }),
  step4SignedAt:        timestamp('step4_signed_at'),
  // Step 5 — Tech Sign-Off
  techStamp:            varchar('tech_stamp', { length: 64 }),
  step5SignedBy:        varchar('step5_signed_by', { length: 128 }),
  step5SignedAt:        timestamp('step5_signed_at'),
  // Step 6 — QA Sign-Off
  qaApprovalStamp:      varchar('qa_approval_stamp', { length: 64 }),
  step6SignedBy:        varchar('step6_signed_by', { length: 128 }),
  step6SignedAt:        timestamp('step6_signed_at'),
  // Workflow state
  currentStep:          int('current_step').notNull().default(1),
  ncrStatus:            varchar('ncr_status', { length: 32 }).notNull().default('OPEN'),
  // Supersession
  supersedes:           varchar('supersedes', { length: 32 }),
  supersededBy:         varchar('superseded_by', { length: 32 }),
  createdAt:            timestamp('created_at').defaultNow(),
});

// ── WO Templates ─────────────────────────────────────────────────────────────
// 7-step Work Order planning template.
// WO number series: WOT-0001, WOT-0002, …
// Print available at steps 5 (QA Inspection #1), 7 (QA Final Sign-Off), and close-out.
// Compliance email fires on step 7 (Supervisor Close-Out → CLOSED).
export const woTemplates = mysqlTable('wo_templates', {
  id:                   int('id').primaryKey().autoincrement(),
  woNumber:             varchar('wo_number', { length: 32 }).notNull().unique(), // WOT-0001 …
  // Header
  workOrderNumber:      varchar('work_order_number', { length: 64 }).notNull(),
  aircraftSN:           varchar('aircraft_sn', { length: 64 }).notNull(),
  taskNumber:           varchar('task_number', { length: 64 }).notNull(),
  revLevel:             varchar('rev_level', { length: 16 }),
  serialNumberEffectivity: varchar('serial_number_effectivity', { length: 64 }),
  mroManager:           varchar('mro_manager', { length: 128 }),
  plannedDate:          varchar('planned_date', { length: 32 }),
  initiatedBy:          varchar('initiated_by', { length: 128 }).notNull(),
  // Step 1 — WO Initiation
  woDescription:        text('wo_description'),
  step1SignedBy:        varchar('step1_signed_by', { length: 128 }),
  step1SignedAt:        timestamp('step1_signed_at'),
  // Step 2 — Planning Review (scope + steps + references)
  scopeNotes:           text('scope_notes'),
  estimatedHours:       varchar('estimated_hours', { length: 16 }),
  plannedSteps:         text('planned_steps'),          // JSON: [{seq, description}]
  maintenanceManual:    varchar('maintenance_manual', { length: 256 }),
  maintenanceManualNumber: varchar('maintenance_manual_number', { length: 128 }),
  chapters:             text('chapters'),               // JSON: [{seq, description}]
  drawings:             text('drawings'),               // JSON: [{seq, description}]
  specialTooling:       text('special_tooling'),        // JSON: [{seq, description}] (tools list)
  step2SignedBy:        varchar('step2_signed_by', { length: 128 }),
  step2SignedAt:        timestamp('step2_signed_at'),
  // Step 3 — Parts & Materials (optional, structured)
  parts:                text('parts'),                  // JSON: [{seq, partNumber, description, quantity}]
  partsNotes:           text('parts_notes'),            // free-text notes (optional)
  materialCertsRequired: varchar('material_certs_required', { length: 8 }),
  step3SignedBy:        varchar('step3_signed_by', { length: 128 }),
  step3SignedAt:        timestamp('step3_signed_at'),
  // Step 4 — Tech Execution (per planned step)
  stepExecutions:       text('step_executions'),        // JSON: [{seq, description, techNotes, techStamp, qaStamp}]
  completionNotes:      text('completion_notes'),
  actualHours:          varchar('actual_hours', { length: 16 }),
  techStamp:            varchar('tech_stamp', { length: 64 }),
  step4SignedBy:        varchar('step4_signed_by', { length: 128 }),
  step4SignedAt:        timestamp('step4_signed_at'),
  // Step 5 — QA Inspection #1  (print unlocks here)
  qa1Result:            varchar('qa1_result', { length: 16 }),   // 'PASS' | 'FAIL'
  qa1Notes:             text('qa1_notes'),
  qa1Stamp:             varchar('qa1_stamp', { length: 64 }),
  step5SignedBy:        varchar('step5_signed_by', { length: 128 }),
  step5SignedAt:        timestamp('step5_signed_at'),
  // Step 6 — QA Final Sign-Off  (print unlocks here)
  qaFinalResult:        varchar('qa_final_result', { length: 16 }),  // 'APPROVED' | 'REJECTED'
  qaFinalNotes:         text('qa_final_notes'),
  qaFinalStamp:         varchar('qa_final_stamp', { length: 64 }),
  step6SignedBy:        varchar('step6_signed_by', { length: 128 }),
  step6SignedAt:        timestamp('step6_signed_at'),
  // Step 7 — Supervisor Close-Out  (print + compliance email)
  closeOutNotes:        text('close_out_notes'),
  supervisorStamp:      varchar('supervisor_stamp', { length: 64 }),
  step7SignedBy:        varchar('step7_signed_by', { length: 128 }),
  step7SignedAt:        timestamp('step7_signed_at'),
  // Workflow state
  currentStep:          int('current_step').notNull().default(1),
  woStatus:             varchar('wo_status', { length: 32 }).notNull().default('OPEN'),
  // OPEN → STEP4_SIGNED → QA1_PASSED | QA1_FAILED → FINAL_APPROVED | FINAL_REJECTED → CLOSED
  createdAt:            timestamp('created_at').defaultNow(),
});

// ── WO Tracker ────────────────────────────────────────────────────────────────
// Columns: Log ID | Name | Stamp # | WO # | Aircraft S/N (opt) | Step | Rework | Date/Time In | Date/Time Out | Total Hours | Status | QA Status
export const woTracker = mysqlTable('wo_tracker', {
  id:             int('id').primaryKey().autoincrement(),
  logId:          varchar('log_id', { length: 64 }).notNull().unique(),
  name:           varchar('name', { length: 128 }).notNull(),
  stampNumber:    varchar('stamp_number', { length: 32 }).notNull(),
  workOrderNumber: varchar('work_order_number', { length: 64 }).notNull(),
  aircraftSN:     varchar('aircraft_sn', { length: 64 }),               // optional
  stepNumber:     varchar('step_number', { length: 64 }).notNull(),
  rework:         boolean('rework').notNull().default(false),
  dateTimeIn:     timestamp('date_time_in').notNull(),
  dateTimeOut:    timestamp('date_time_out'),
  totalHours:     decimal('total_hours', { precision: 10, scale: 6 }),
  status:         varchar('status', { length: 32 }).notNull().default('IN PROGRESS'),
  qaStatus:       varchar('qa_status', { length: 16 }).notNull().default('PENDING_QA'),
  createdAt:      timestamp('created_at').defaultNow(),
});

// ── QA Inspections ────────────────────────────────────────────────────────────
// One record per QA inspection event — links to task_timesheets or wo_tracker
// inspection_type: 'TASK' | 'WO_STEP'
// result: 'APPROVED' | 'REJECTED'
// ncr_type: 'SHOP' | 'RECEIVING' | null
export const qaInspections = mysqlTable('qa_inspections', {
  id:               int('id').primaryKey().autoincrement(),
  inspectionId:     varchar('inspection_id', { length: 64 }).notNull().unique(),
  inspectorName:    varchar('inspector_name', { length: 128 }).notNull(),
  inspectorStamp:   varchar('inspector_stamp', { length: 32 }).notNull(),
  inspectionType:   varchar('inspection_type', { length: 16 }).notNull(),   // 'TASK' | 'WO_STEP'
  aircraftSN:       varchar('aircraft_sn', { length: 64 }),
  taskNumber:       varchar('task_number', { length: 64 }),
  workOrderNumber:  varchar('work_order_number', { length: 64 }),
  stepNumber:       varchar('step_number', { length: 64 }),
  result:           varchar('result', { length: 16 }).notNull(),             // 'APPROVED' | 'REJECTED'
  ncrRequired:      boolean('ncr_required').notNull().default(false),
  ncrType:          varchar('ncr_type', { length: 16 }),                     // 'SHOP' | 'RECEIVING' | null
  notes:            text('notes'),
  createdAt:        timestamp('created_at').defaultNow(),
});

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

// ── Receiving Log (new — full intake tracker) ─────────────────────────────────
// Every received item is anchored to a PO. Kit is optional; Part # is required.
// result: 'PASS' | 'FAIL' | 'HOLD'
// rncr_number: populated when a RNCR is opened from this record
export const receivingLog = mysqlTable('receiving_log', {
  id:              int('id').primaryKey().autoincrement(),
  logId:           varchar('log_id', { length: 64 }).notNull().unique(),
  inspectorName:   varchar('inspector_name', { length: 128 }).notNull(),
  inspectorStamp:  varchar('inspector_stamp', { length: 32 }).notNull(),
  poNumber:        varchar('po_number', { length: 64 }).notNull(),          // required — nothing received without PO
  kitNumber:       varchar('kit_number', { length: 64 }),                   // optional
  partNumber:      varchar('part_number', { length: 64 }).notNull(),
  partDescription: varchar('part_description', { length: 255 }),
  quantity:        int('quantity').notNull().default(1),
  lotNumber:       varchar('lot_number', { length: 64 }),
  serialNumber:    varchar('serial_number', { length: 64 }),
  conditionNotes:  text('condition_notes'),
  result:          varchar('result', { length: 8 }).notNull(),              // 'PASS' | 'FAIL' | 'HOLD'
  rncrNumber:      varchar('rncr_number', { length: 32 }),                  // set when RNCR opened
  createdAt:       timestamp('created_at').defaultNow(),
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
