# WO Planning Module — PostgreSQL Handoff Package

**Source:** ShopTrack 360 (MySQL / Drizzle ORM)  
**Target:** Neon PostgreSQL project (Drizzle ORM — already installed)  
**Prepared:** October 10, 2026  
**Status:** Complete — ready to port  
**Last updated:** October 10, 2026 (rev 3.1.2 — MFG WO fixes applied)

---

## 1. What This Module Is

The WO Planning module is a two-part system:

| Part | Route | Purpose |
|---|---|---|
| **Planning Registry** | `/planning` | Planner-gated admin tool. Manages the Aircraft, Tasks, Work Orders, Tooling Certs, Employee Training registries, and the full change-history log. |
| **WO Workflow** | `/wo-template` | Role-gated 7-step work order lifecycle. Login → create WO → sign off each step → close out with compliance email. |

Both parts have their own independent login gate (separate from the main portal auth).

---

## 2. Complete File Manifest

### Frontend — copy verbatim, no changes needed

```
src/pages/planning.tsx
src/pages/wo-template.tsx
src/components/wo-template/types.ts
src/components/wo-template/WoHeader.tsx
src/components/wo-template/WoLog.tsx
src/components/wo-template/WoLogin.tsx
src/components/wo-template/WoNewForm.tsx
src/components/wo-template/WoWorkflow.tsx
src/components/wo-template/WoTemplatePrintView.ts
```

### Content JSON — copy verbatim

```
src/content/pages/planning.json
src/content/pages/wo_template.json
```

### Backend API — copy verbatim, then apply PostgreSQL adaptations (Section 4)

```
src/server/api/wo-template/GET.ts
src/server/api/wo-template/POST.ts
src/server/api/wo-template/next-number/GET.ts
src/server/api/wo-template/seed-tracker/POST.ts
src/server/api/wo-template/[id]/sign/PUT.ts
src/server/api/wo-template/[id]/tracker-data/GET.ts

src/server/api/admin/planner-auth/POST.ts
src/server/api/admin/planning-history/GET.ts
src/server/api/admin/planning-history.ts
src/server/api/admin/aircraft/GET.ts
src/server/api/admin/aircraft/POST.ts
src/server/api/admin/aircraft/[id]/PUT.ts
src/server/api/admin/aircraft/[id]/DELETE.ts
src/server/api/admin/tasks/GET.ts
src/server/api/admin/tasks/POST.ts
src/server/api/admin/tasks/[id]/PUT.ts
src/server/api/admin/tasks/[id]/DELETE.ts
src/server/api/admin/tasks/rev-history/GET.ts
src/server/api/admin/tasks/rev-history/POST.ts
src/server/api/admin/work-orders/GET.ts
src/server/api/admin/work-orders/POST.ts
src/server/api/admin/work-orders/[id]/PUT.ts
src/server/api/admin/work-orders/[id]/DELETE.ts
src/server/api/admin/report/POST.ts
src/server/api/admin/import/task-planning-POST.ts
src/server/api/admin/import/tasks-POST.ts
src/server/api/admin/import/aircraft-POST.ts
src/server/api/admin/clear-planning-data/POST.ts
src/server/api/export/planning-history/GET.ts
src/server/api/export/tasks/GET.ts
```

### Shared server-side libs — verify these exist in the target project

```
src/server/lib/lockout.ts          (used by planner-auth)
src/server/lib/compliance-recipients.ts  (used by wo sign step 7)
src/server/email.ts                (used by wo sign step 7)
src/server/middleware/tenant.ts    (used by all handlers)
```

---

## 3. PostgreSQL Schema (Drizzle)

Replace all MySQL-specific Drizzle imports and types. The target project uses `drizzle-orm/pg-core`.

### Import line change (top of schema file)

```typescript
// MySQL (source)
import { mysqlTable, int, varchar, boolean, text, timestamp, decimal, uniqueIndex, index } from 'drizzle-orm/mysql-core';

// PostgreSQL (target)
import { pgTable, serial, varchar, boolean, text, timestamp, numeric, uniqueIndex, index, integer } from 'drizzle-orm/pg-core';
```

### Type mapping

| MySQL | PostgreSQL Drizzle |
|---|---|
| `int('id').primaryKey().autoincrement()` | `serial('id').primaryKey()` |
| `int('tenant_id').notNull().default(1)` | `integer('tenant_id').notNull().default(1)` |
| `int('...')` (non-PK) | `integer('...')` |
| `boolean('...')` | `boolean('...')` |
| `varchar('...', { length: N })` | `varchar('...', { length: N })` ✅ same |
| `text('...')` | `text('...')` ✅ same |
| `timestamp('...')` | `timestamp('...')` ✅ same |
| `decimal('...', { precision, scale })` | `numeric('...', { precision, scale })` |
| `mysqlTable(...)` | `pgTable(...)` |

---

### Table: `aircraft`

```typescript
export const aircraft = pgTable('aircraft', {
  id:                  serial('id').primaryKey(),
  tenantId:            integer('tenant_id').notNull().default(1),
  serialNumber:        varchar('serial_number', { length: 64 }).notNull().unique(),
  model:               varchar('model', { length: 128 }),
  description:         varchar('description', { length: 255 }),
  active:              boolean('active').notNull().default(true),
  promiseDeliveryDate: varchar('promise_delivery_date', { length: 16 }),
  createdAt:           timestamp('created_at').defaultNow(),
}, (t) => [index('idx_aircraft_tenant').on(t.tenantId)]);
```

---

### Table: `tasks`

```typescript
export const tasks = pgTable('tasks', {
  id:          serial('id').primaryKey(),
  tenantId:    integer('tenant_id').notNull().default(1),
  taskNumber:  varchar('task_number', { length: 32 }).notNull(),
  revLevel:    varchar('rev_level', { length: 16 }).notNull().default('Rev A'),
  description: varchar('description', { length: 255 }),
  active:      boolean('active').notNull().default(true),
  createdAt:   timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_tasks_tenant').on(t.tenantId),
  uniqueIndex('uq_tasks_tenant_number').on(t.tenantId, t.taskNumber),
]);
```

---

### Table: `work_orders`

```typescript
export const workOrders = pgTable('work_orders', {
  id:           serial('id').primaryKey(),
  tenantId:     integer('tenant_id').notNull().default(1),
  orderNumber:  varchar('order_number', { length: 64 }).notNull(),
  customerName: varchar('customer_name', { length: 128 }),
  description:  varchar('description', { length: 255 }),
  active:       boolean('active').notNull().default(true),
  createdAt:    timestamp('created_at').defaultNow(),
}, (t) => [index('idx_work_orders_tenant').on(t.tenantId)]);
```

---

### Table: `planning_history`

```typescript
export const planningHistory = pgTable('planning_history', {
  id:         serial('id').primaryKey(),
  tenantId:   integer('tenant_id').notNull().default(1),
  entityType: varchar('entity_type', { length: 16 }).notNull(),
  entityId:   integer('entity_id').notNull(),
  entityRef:  varchar('entity_ref', { length: 128 }).notNull(),
  action:     varchar('action', { length: 32 }).notNull(),
  field:      varchar('field', { length: 64 }),
  oldValue:   varchar('old_value', { length: 255 }),
  newValue:   varchar('new_value', { length: 255 }),
  changedBy:  varchar('changed_by', { length: 64 }),
  changedAt:  timestamp('changed_at').defaultNow(),
}, (t) => [index('idx_planning_history_tenant').on(t.tenantId)]);
```

---

### Table: `task_rev_history`

```typescript
export const taskRevHistory = pgTable('task_rev_history', {
  id:                serial('id').primaryKey(),
  tenantId:          integer('tenant_id').notNull().default(1),
  taskNumber:        varchar('task_number', { length: 32 }).notNull(),
  revLevel:          varchar('rev_level', { length: 16 }).notNull(),
  effectiveFromSn:   varchar('effective_from_sn', { length: 64 }).notNull().default('0'),
  changedBy:         varchar('changed_by', { length: 64 }),
  createdAt:         timestamp('created_at').defaultNow(),
}, (t) => [
  index('idx_task_rev_history_tenant').on(t.tenantId),
  index('idx_task_rev_history_task').on(t.taskNumber),
]);
```

---

### Table: `wo_templates`

```typescript
export const woTemplates = pgTable('wo_templates', {
  id:                      serial('id').primaryKey(),
  tenantId:                integer('tenant_id').notNull().default(1),
  woNumber:                varchar('wo_number', { length: 32 }).notNull().unique(),
  workOrderNumber:         varchar('work_order_number', { length: 64 }),
  woType:                  varchar('wo_type', { length: 32 }).notNull().default('mro'),
  aircraftSN:              varchar('aircraft_sn', { length: 64 }),
  assemblyNumber:          varchar('assembly_number', { length: 128 }),
  assemblyRevLevel:        varchar('assembly_rev_level', { length: 32 }),
  taskNumber:              varchar('task_number', { length: 64 }),
  revLevel:                varchar('rev_level', { length: 16 }),
  serialNumberEffectivity: varchar('serial_number_effectivity', { length: 64 }),
  mroManager:              varchar('mro_manager', { length: 128 }),
  plannedDate:             varchar('planned_date', { length: 32 }),
  targetCompletionDate:    varchar('target_completion_date', { length: 32 }),
  initiatedBy:             varchar('initiated_by', { length: 128 }).notNull(),
  woDescription:           text('wo_description'),
  step1SignedBy:           varchar('step1_signed_by', { length: 128 }),
  step1SignedAt:           timestamp('step1_signed_at'),
  scopeNotes:              text('scope_notes'),
  estimatedHours:          varchar('estimated_hours', { length: 16 }),
  plannedSteps:            text('planned_steps'),
  maintenanceManual:       varchar('maintenance_manual', { length: 256 }),
  maintenanceManualNumber: varchar('maintenance_manual_number', { length: 128 }),
  chapters:                text('chapters'),
  drawings:                text('drawings'),
  specialTooling:          text('special_tooling'),
  step2SignedBy:           varchar('step2_signed_by', { length: 128 }),
  step2SignedAt:           timestamp('step2_signed_at'),
  parts:                   text('parts'),
  partsNotes:              text('parts_notes'),
  materialCertsRequired:   varchar('material_certs_required', { length: 8 }),
  step3SignedBy:           varchar('step3_signed_by', { length: 128 }),
  step3SignedAt:           timestamp('step3_signed_at'),
  stepExecutions:          text('step_executions'),
  completionNotes:         text('completion_notes'),
  actualHours:             varchar('actual_hours', { length: 16 }),
  techStamp:               varchar('tech_stamp', { length: 64 }),
  step4SignedBy:           varchar('step4_signed_by', { length: 128 }),
  step4SignedAt:           timestamp('step4_signed_at'),
  qa1Result:               varchar('qa1_result', { length: 16 }),
  qa1Notes:                text('qa1_notes'),
  qa1Stamp:                varchar('qa1_stamp', { length: 64 }),
  step5SignedBy:           varchar('step5_signed_by', { length: 128 }),
  step5SignedAt:           timestamp('step5_signed_at'),
  qaFinalResult:           varchar('qa_final_result', { length: 16 }),
  qaFinalNotes:            text('qa_final_notes'),
  qaFinalStamp:            varchar('qa_final_stamp', { length: 64 }),
  step6SignedBy:           varchar('step6_signed_by', { length: 128 }),
  step6SignedAt:           timestamp('step6_signed_at'),
  closeOutNotes:           text('close_out_notes'),
  supervisorStamp:         varchar('supervisor_stamp', { length: 64 }),
  step7SignedBy:           varchar('step7_signed_by', { length: 128 }),
  step7SignedAt:           timestamp('step7_signed_at'),
  currentStep:             integer('current_step').notNull().default(1),
  woStatus:                varchar('wo_status', { length: 32 }).notNull().default('OPEN'),
  createdAt:               timestamp('created_at').defaultNow(),
}, (t) => [index('idx_wo_templates_tenant').on(t.tenantId)]);
```

---

### Table: `wo_tracker`

```typescript
export const woTracker = pgTable('wo_tracker', {
  id:              serial('id').primaryKey(),
  tenantId:        integer('tenant_id').notNull().default(1),
  logId:           varchar('log_id', { length: 64 }).notNull().unique(),
  name:            varchar('name', { length: 128 }).notNull(),
  stampNumber:     varchar('stamp_number', { length: 32 }).notNull(),
  workOrderNumber: varchar('work_order_number', { length: 64 }).notNull(),
  aircraftSN:      varchar('aircraft_sn', { length: 64 }),
  stepNumber:      varchar('step_number', { length: 64 }).notNull(),
  rework:          boolean('rework').notNull().default(false),
  dateTimeIn:      timestamp('date_time_in').notNull(),
  dateTimeOut:     timestamp('date_time_out'),
  totalHours:      numeric('total_hours', { precision: 10, scale: 6 }),
  status:          varchar('status', { length: 32 }).notNull().default('IN PROGRESS'),
  qaStatus:        varchar('qa_status', { length: 16 }).notNull().default('PENDING_QA'),
  createdAt:       timestamp('created_at').defaultNow(),
}, (t) => [index('idx_wo_tracker_tenant').on(t.tenantId)]);
```

---

### Table: `qa_inspections`

```typescript
export const qaInspections = pgTable('qa_inspections', {
  id:              serial('id').primaryKey(),
  tenantId:        integer('tenant_id').notNull().default(1),
  inspectionId:    varchar('inspection_id', { length: 64 }).notNull().unique(),
  inspectorName:   varchar('inspector_name', { length: 128 }).notNull(),
  inspectorStamp:  varchar('inspector_stamp', { length: 32 }).notNull(),
  inspectionType:  varchar('inspection_type', { length: 16 }).notNull(),
  aircraftSN:      varchar('aircraft_sn', { length: 64 }),
  taskNumber:      varchar('task_number', { length: 64 }),
  workOrderNumber: varchar('work_order_number', { length: 64 }),
  stepNumber:      varchar('step_number', { length: 64 }),
  result:          varchar('result', { length: 16 }).notNull(),
  ncrRequired:     boolean('ncr_required').notNull().default(false),
  ncrType:         varchar('ncr_type', { length: 16 }),
  notes:           text('notes'),
  photoUrl:        varchar('photo_url', { length: 512 }),
  createdAt:       timestamp('created_at').defaultNow(),
}, (t) => [index('idx_qa_inspections_tenant').on(t.tenantId)]);
```

---

### Table: `wo_mfg_counter` (atomic MFG-XXXX sequence)

```typescript
export const woMfgCounter = pgTable('wo_mfg_counter', {
  tenantId:   integer('tenant_id').primaryKey(),
  lastNumber: integer('last_number').notNull().default(0),
});
```

---

## 4. PostgreSQL-Specific Code Adaptations

These are the only places where SQL syntax differs. Everything else copies verbatim.

---

### 4a. `wo-template/POST.ts` — WO number sync into `work_orders`

**MySQL (source):**
```typescript
await db.execute(
  sql`INSERT IGNORE INTO work_orders (tenant_id, order_number, description, active)
      VALUES (${tenant.id}, ${woNumber}, ${woDescription?.trim() || null}, true)`
);
```

**PostgreSQL (target):**
```typescript
await db.execute(
  sql`INSERT INTO work_orders (tenant_id, order_number, description, active)
      VALUES (${tenant.id}, ${woNumber}, ${woDescription?.trim() || null}, true)
      ON CONFLICT (tenant_id, order_number) DO NOTHING`
);
```

> **Note:** This requires a unique constraint on `(tenant_id, order_number)` in the `work_orders` table. Add it to the schema:
> ```typescript
> uniqueIndex('uq_work_orders_tenant_number').on(t.tenantId, t.orderNumber)
> ```

---

### 4b. `wo-template/next-number/GET.ts` — MFG counter atomic increment

**MySQL (source):**
```typescript
await db.execute(
  sql`INSERT INTO wo_mfg_counter (tenant_id, last_number)
      VALUES (${tenant.id}, 1)
      ON DUPLICATE KEY UPDATE last_number = last_number + 1`
);
const rows = await db.execute(
  sql`SELECT last_number FROM wo_mfg_counter WHERE tenant_id = ${tenant.id}`
) as unknown as Array<{ last_number: number }>;
```

**PostgreSQL (target):**
```typescript
const rows = await db.execute(
  sql`INSERT INTO wo_mfg_counter (tenant_id, last_number)
      VALUES (${tenant.id}, 1)
      ON CONFLICT (tenant_id) DO UPDATE SET last_number = wo_mfg_counter.last_number + 1
      RETURNING last_number`
) as unknown as Array<{ last_number: number }>;
```

> The `RETURNING` clause makes this a single atomic round-trip — no separate SELECT needed.

---

### 4c. `wo-template/POST.ts` — insertId extraction

MySQL returns `insertId` on insert. PostgreSQL does not. Use `RETURNING id` instead.

**MySQL (source):**
```typescript
const result = await (db.insert(woTemplates) as any).values({ ... });
const insertId = result[0]?.insertId ?? result.insertId;
res.status(201).json({ ok: true, id: insertId });
```

**PostgreSQL (target):**
```typescript
const result = await db.insert(woTemplates).values({ ... }).returning({ id: woTemplates.id });
const insertId = result[0]?.id;
res.status(201).json({ ok: true, id: insertId });
```

---

### 4d. All other `INSERT` handlers (aircraft, tasks, work-orders POST)

Same pattern — replace any `insertId` extraction with `.returning({ id: table.id })`.

---

### 4e. `getTenant` — multi-tenancy

The source project uses `getTenant(res)` from `src/server/middleware/tenant.ts`. If the target project is single-tenant (no `X-Tenant-ID` header routing), replace every `getTenant(res)` call with a hardcoded `const tenant = { id: 1 }` or adapt to the target's tenant pattern.

---

## 5. Route Registration

Add all of the following to `src/server/entry.ts` in the target project:

```typescript
// WO Template
import woTemplateGet        from './api/wo-template/GET.js';
import woTemplatePost       from './api/wo-template/POST.js';
import woTemplateNextNumber from './api/wo-template/next-number/GET.js';
import woTemplateSeed       from './api/wo-template/seed-tracker/POST.js';
import woTemplateSign       from './api/wo-template/[id]/sign/PUT.js';
import woTemplateTracker    from './api/wo-template/[id]/tracker-data/GET.js';

app.get('/api/wo-template',                       woTemplateGet);
app.post('/api/wo-template',                      woTemplatePost);
app.get('/api/wo-template/next-number',           woTemplateNextNumber);
app.post('/api/wo-template/seed-tracker',         woTemplateSeed);
app.put('/api/wo-template/:id/sign',              woTemplateSign);
app.get('/api/wo-template/:id/tracker-data',      woTemplateTracker);

// Planning Registry
import plannerAuth          from './api/admin/planner-auth/POST.js';
import planningHistoryGet   from './api/admin/planning-history/GET.js';
import aircraftGet          from './api/admin/aircraft/GET.js';
import aircraftPost         from './api/admin/aircraft/POST.js';
import aircraftPut          from './api/admin/aircraft/[id]/PUT.js';
import aircraftDelete       from './api/admin/aircraft/[id]/DELETE.js';
import tasksGet             from './api/admin/tasks/GET.js';
import tasksPost            from './api/admin/tasks/POST.js';
import tasksPut             from './api/admin/tasks/[id]/PUT.js';
import tasksDelete          from './api/admin/tasks/[id]/DELETE.js';
import taskRevHistoryGet    from './api/admin/tasks/rev-history/GET.js';
import taskRevHistoryPost   from './api/admin/tasks/rev-history/POST.js';
import workOrdersGet        from './api/admin/work-orders/GET.js';
import workOrdersPost       from './api/admin/work-orders/POST.js';
import workOrdersPut        from './api/admin/work-orders/[id]/PUT.js';
import workOrdersDelete     from './api/admin/work-orders/[id]/DELETE.js';
import adminReport          from './api/admin/report/POST.js';

app.post('/api/admin/planner-auth',               plannerAuth);
app.get('/api/admin/planning-history',            planningHistoryGet);
app.get('/api/admin/aircraft',                    aircraftGet);
app.post('/api/admin/aircraft',                   aircraftPost);
app.put('/api/admin/aircraft/:id',                aircraftPut);
app.delete('/api/admin/aircraft/:id',             aircraftDelete);
app.get('/api/admin/tasks',                       tasksGet);
app.post('/api/admin/tasks',                      tasksPost);
app.put('/api/admin/tasks/:id',                   tasksPut);
app.delete('/api/admin/tasks/:id',                tasksDelete);
app.get('/api/admin/tasks/rev-history',           taskRevHistoryGet);
app.post('/api/admin/tasks/rev-history',          taskRevHistoryPost);
app.get('/api/admin/work-orders',                 workOrdersGet);
app.post('/api/admin/work-orders',                workOrdersPost);
app.put('/api/admin/work-orders/:id',             workOrdersPut);
app.delete('/api/admin/work-orders/:id',          workOrdersDelete);
app.post('/api/admin/report',                     adminReport);
```

> **Order matters:** Register `/api/wo-template/next-number` and `/api/wo-template/seed-tracker` **before** `/api/wo-template/:id/sign` and `/api/wo-template/:id/tracker-data`, otherwise Express will try to match `next-number` as an `:id` param.

---

## 6. Route Registration (Frontend)

Add both pages to `src/routes.tsx`:

```typescript
import PlanningPage    from './pages/planning';
import WoTemplatePage  from './pages/wo-template';

// Inside the routes array:
{ path: '/planning',    element: <PlanningPage /> },
{ path: '/wo-template', element: <WoTemplatePage /> },
```

Add nav links in `src/layouts/parts/Header.tsx` as appropriate for the target site's nav structure.

---

## 7. Content JSON

The two content files drive all copy on both pages. After copying them, run a content key audit (check every key accessed in JSX against the JSON) before going live. The keys used are:

**`planning.json` keys used in JSX:**
- `gateTitle`, `gateSubtitle`, `gateVerifying`, `gateAuthorize`, `gateBack`
- `tabAircraftIcon`, `tabAircraftLabel`
- `tabTasksIcon`, `tabTasksLabel`
- `tabWorkOrdersIcon`, `tabWorkOrdersLabel`
- `tabRecordsIcon`, `tabRecordsLabel`
- `moduleLabel`, `lockSession`, `footerNote`, `seoTitle`

**`wo_template.json` keys used in JSX:**
- `srHeading`
- `footer.brand`, `footer.auditNote`, `footer.confidential`

---

## 8. Secrets Required

These secrets must be configured in the target project:

| Secret | Used by | Purpose |
|---|---|---|
| `OWNER_USERNAME` | `planner-auth/POST.ts` | Master key bypass for planner login |
| `OWNER_PASSCODE` | `planner-auth/POST.ts` | Master key bypass for planner login |
| `COMPLIANCE_RECIPIENTS_1` | `wo-template/[id]/sign/PUT.ts` | Closure email recipients (Step 7) |

The email skill must also be installed in the target project for Step 7 closure emails to fire.

---

## 9. WO Workflow — Business Logic Summary

For the Airo session on the target project, here is what the 7-step workflow does:

| Step | Role | Action | Status transition |
|---|---|---|---|
| 1 | Inspector / Mfg Engineer / Admin | WO Initiation — description, aircraft S/N | stays OPEN |
| 2 | Mfg Engineer | Planning Review — scope, hours, steps, manual, drawings, tooling | stays OPEN |
| 3 | Mfg Engineer | Parts & Materials — parts list, certs required | stays OPEN |
| 4 | Technician / Mfg Engineer | Tech Execution — step-by-step execution, actual hours, tech stamp | → STEP4_SIGNED |
| 5 | QA Inspector | QA Inspection #1 — PASS/FAIL + QA stamp | → QA1_PASSED or QA1_FAILED |
| 6 | QA Inspector | QA Final Sign-Off — APPROVED/REJECTED + final stamp | → FINAL_APPROVED or FINAL_REJECTED (MRO) / CLOSED (MFG) |
| 7 | Admin / Supervisor | Close-Out — close-out notes, supervisor stamp | → CLOSED + compliance email fires (MRO only) |

### MFG vs MRO differences

- **MRO type** (`MRO-XXXX` numbering): 7-step workflow. Includes Aircraft S/N, MRO Manager, Serial Number Effectivity, Target Completion Date. Step 7 → `CLOSED` + compliance email.
- **MFG type** (`MFG-XXXX` numbering): 6-step workflow (no Step 7). Includes Assembly Number, Assembly Rev Level; no MRO-specific fields. Step 6 → `CLOSED` + compliance email fires at step 6.
- **`WO_STEP_ROLE_GATES`**: Steps 1 and 4 include `manufacturing_engineer` — MFG shops often have no separate tech or inspector role, so the ME who planned the WO can also initiate and execute it.
- **WoLog row display**: MFG rows show `MFG` badge (secondary color) + S/N, Assembly #, Rev. MRO rows show `MRO` badge (primary color) + Aircraft S/N, Task #.
- **WoLog search**: includes `assemblyNumber` so MFG WOs are findable by assembly number.
- **SignButton compliance notice**: shows on MFG step 6 AND MRO step 7 (both are closure steps).
- **Print** unlocks after Step 5, 6, or 7 sign-off. MFG final print uses `'step6'` mode.
- **Tracker data panel**: pulls live `wo_tracker` and `qa_inspections` rows for the WO number — requires those tables to exist in the target DB.

---

## 10. Step-by-Step Porting Checklist

Hand this list to the Airo session on the target project:

- [ ] **1. Add schema tables** — paste all 9 table definitions from Section 3 into the target `schema.ts`
- [ ] **2. Run migration** — `npm run db:push` or equivalent to create the tables in Neon
- [ ] **3. Copy frontend files** — all 9 files from Section 2 frontend list
- [ ] **4. Copy content JSON** — `planning.json` and `wo_template.json`; register in `schemas.ts` via `content_scaffold` if the target uses the content system
- [ ] **5. Copy backend files** — all handler files from Section 2 backend list
- [ ] **6. Apply PostgreSQL adaptations** — 5 targeted changes from Section 4
- [ ] **7. Register routes** — add all entries from Section 5 to `entry.ts` (order matters)
- [ ] **8. Register frontend routes** — add both paths to `routes.tsx` (Section 6)
- [ ] **9. Add nav links** — update `Header.tsx` for the target site
- [ ] **10. Configure secrets** — `OWNER_USERNAME`, `OWNER_PASSCODE`, `COMPLIANCE_RECIPIENTS_1`
- [ ] **11. Verify shared libs** — confirm `lockout.ts`, `compliance-recipients.ts`, `email.ts`, `tenant.ts` exist or adapt
- [ ] **12. HTTP check** — hit `GET /api/wo-template` and `GET /api/admin/aircraft` and confirm 200
- [ ] **13. Content key audit** — verify all keys in Section 7 exist in the copied JSON files
- [ ] **14. End-to-end smoke test** — log in to `/planning`, add one aircraft; log in to `/wo-template`, create a WO, sign Step 1

### MFG-specific verification (rev 3.1.2)

After the smoke test, verify MFG WO behaviour specifically:

- [ ] **15. Create a MFG WO** — type selector shows MRO/MFG cards; MFG form shows Assembly Number, Assembly Rev Level, Aircraft S/N, Planned Date; no MRO-specific fields
- [ ] **16. WoLog MFG row** — row shows `MFG` badge in secondary color + S/N, Asm #, Rev (not `WO #` / `Task`)
- [ ] **17. WoLog search** — searching by assembly number finds the MFG WO
- [ ] **18. Step 1 sign as `manufacturing_engineer`** — should be permitted (role gate includes ME)
- [ ] **19. Step 4 sign as `manufacturing_engineer`** — should be permitted (no separate tech role required)
- [ ] **20. Step 6 sign** — compliance email notice appears in confirm dialog; on APPROVED → status `CLOSED`; closure email fires
- [ ] **21. No Step 7** — WO is fully closed after Step 6; no Section 7 block visible for MFG WOs

---

*This document was generated from live source files on ShopTrack 360 (commit 9ff71a2, rev 3.1.1). All schema definitions and code patterns are exact — not approximated.*
