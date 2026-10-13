# Task Timesheet Module — PostgreSQL Handoff Package

**Source:** ShopTrack 360 (MySQL / Drizzle ORM)
**Target:** Neon PostgreSQL project (Drizzle ORM — already installed)
**Prepared:** October 13, 2026
**Status:** Complete — ready to port

---

## 1. What This Module Is

The Task Timesheet module is a four-mode clock-in/clock-out system for shop technicians. It tracks direct labor hours against aircraft serial numbers and task numbers, with built-in rework classification, pause/resume support, a QA inspection queue, and an Indirect Hours sub-panel.

| Mode | Purpose |
|---|---|
| **Task Work** | Standard clock-in against an aircraft S/N + task number. Rework toggle available. Qualification and red-tag checks enforced. |
| **Shop NCR** | Clock-in against an open Shop NCR. S/N and task auto-populate from the NCR record. `rework = true` hardcoded — no toggle. |
| **Rec NCR** | Clock-in against an open Receiving NCR. PO/Kit/Part auto-populate. `rework = true` hardcoded. |
| **Indirect Hours** | Clock-in against a category (e.g. Training, Meeting). No aircraft or task required. Separate table (`indirect_hours`). |

All four modes share the same portal auth gate (`ModuleLoginGate`) and the same active-session guard (one active clock-in at a time per stamp number, cross-table).

---

## 2. Complete File Manifest

### Frontend — copy verbatim, no changes needed

```
src/pages/timesheet.tsx
src/components/NcrClockInForm.tsx
src/components/IndirectHoursPanel.tsx
src/components/ModuleLoginGate.tsx        ← shared with other modules
src/components/ModuleLoginForm.tsx        ← shared with other modules
```

### Backend — requires PostgreSQL adapter changes (see Section 5)

```
src/server/api/timesheet/clock-in/POST.ts
src/server/api/timesheet/clock-out/POST.ts
src/server/api/timesheet/active/GET.ts
src/server/api/timesheet/GET.ts
src/server/api/timesheet/dropdowns/GET.ts
src/server/api/timesheet/ncr-dropdowns/GET.ts
src/server/api/timesheet/pivot/GET.ts
src/server/api/timesheet/pivot-wo/GET.ts
src/server/api/timesheet/tech-log/GET.ts
src/server/api/indirect-hours/clock-in/POST.ts
src/server/api/indirect-hours/clock-out/POST.ts
src/server/api/indirect-hours/active/GET.ts
src/server/api/indirect-hours/GET.ts
```

### Shared libraries — copy verbatim

```
src/server/lib/portal-sessions.ts
src/server/lib/active-session-guard.ts
src/server/lib/periodRange.ts
src/server/lib/resolve-rev.ts
```

### Content

```
src/content/pages/timesheet.json
```

### Route registration — add to `src/server/entry.ts`

```ts
import timesheetGet         from './api/timesheet/GET.js';
import timesheetClockIn     from './api/timesheet/clock-in/POST.js';
import timesheetClockOut    from './api/timesheet/clock-out/POST.js';
import timesheetActive      from './api/timesheet/active/GET.js';
import timesheetDropdowns   from './api/timesheet/dropdowns/GET.js';
import timesheetNcrDropdowns from './api/timesheet/ncr-dropdowns/GET.js';
import timesheetPivot       from './api/timesheet/pivot/GET.js';
import timesheetPivotWo     from './api/timesheet/pivot-wo/GET.js';
import timesheetTechLog     from './api/timesheet/tech-log/GET.js';
import indirectClockIn      from './api/indirect-hours/clock-in/POST.js';
import indirectClockOut     from './api/indirect-hours/clock-out/POST.js';
import indirectActive       from './api/indirect-hours/active/GET.js';
import indirectGet          from './api/indirect-hours/GET.js';

app.get('/api/timesheet',                  timesheetGet);
app.post('/api/timesheet/clock-in',        timesheetClockIn);
app.post('/api/timesheet/clock-out',       timesheetClockOut);
app.get('/api/timesheet/active',           timesheetActive);
app.get('/api/timesheet/dropdowns',        timesheetDropdowns);
app.get('/api/timesheet/ncr-dropdowns',    timesheetNcrDropdowns);
app.get('/api/timesheet/pivot',            timesheetPivot);
app.get('/api/timesheet/pivot-wo',         timesheetPivotWo);
app.get('/api/timesheet/tech-log',         timesheetTechLog);
app.post('/api/indirect-hours/clock-in',   indirectClockIn);
app.post('/api/indirect-hours/clock-out',  indirectClockOut);
app.get('/api/indirect-hours/active',      indirectActive);
app.get('/api/indirect-hours',             indirectGet);
```

### Route — add to `src/routes.tsx`

```tsx
{ path: '/timesheet', element: <TimesheetPage /> }
```

---

## 3. Database Schema

### `task_timesheets`

This is the core table. All four clock-in modes (Task Work, Shop NCR, Rec NCR, and the resume path) write to this table.

```ts
export const taskTimesheets = pgTable('task_timesheets', {
  id:             serial('id').primaryKey(),
  tenantId:       integer('tenant_id').notNull().default(1),
  logId:          varchar('log_id', { length: 64 }).notNull().unique(),
  name:           varchar('name', { length: 128 }).notNull(),
  stampNumber:    varchar('stamp_number', { length: 32 }).notNull(),
  aircraftNumber: varchar('aircraft_number', { length: 64 }).notNull(),
  taskNumber:     varchar('task_number', { length: 64 }).notNull(),
  workOrder:      varchar('work_order', { length: 64 }),
  taskRevLevel:   varchar('task_rev_level', { length: 32 }),
  rework:         boolean('rework').notNull().default(false),
  ncrNumber:      varchar('ncr_number', { length: 32 }),
  poNumber:       varchar('po_number', { length: 64 }),
  kitNumber:      varchar('kit_number', { length: 64 }),
  partNumber:     varchar('part_number', { length: 64 }),
  dateTimeIn:     timestamp('date_time_in').notNull(),
  dateTimeOut:    timestamp('date_time_out'),
  totalHours:     numeric('total_hours', { precision: 6, scale: 2 }),
  status:         varchar('status', { length: 32 }).notNull().default('IN PROGRESS'),
  qaStatus:       varchar('qa_status', { length: 16 }).notNull().default('PENDING_QA'),
  createdAt:      timestamp('created_at').defaultNow(),
});
```

**Key column semantics:**

| Column | Notes |
|---|---|
| `logId` | Human-readable unique ID: `LOG-{timestamp}-{4-digit-rand}`. Generated on insert. |
| `stampNumber` | Empty string `''` for admin/system/owner roles — never NULL, never `'N/A'`. |
| `rework` | `true` = hours go to rework bucket in pivot reports. Auto-set for NCR modes. Auto-set if latest QA inspection for this aircraft+task was `REJECTED`. |
| `ncrNumber` | Populated for Shop NCR and Rec NCR modes. NULL for Task Work and Indirect. |
| `poNumber` / `kitNumber` / `partNumber` | Populated for Rec NCR mode only. |
| `status` | `'IN PROGRESS'` while active or paused. `'COMPLETE'` after final clock-out. |
| `dateTimeOut` | NULL = actively running. Non-null + `status = 'IN PROGRESS'` = **paused**. Non-null + `status = 'COMPLETE'` = finished. |
| `qaStatus` | `'PENDING_QA'` on insert. Set to `'COMPLETE'` by QA Tracker after inspection. |
| `taskRevLevel` | Resolved at clock-in time from the aircraft S/N. Stored for audit trail. |

### `indirect_hours`

Separate table for the Indirect Hours mode.

```ts
export const indirectHours = pgTable('indirect_hours', {
  id:          serial('id').primaryKey(),
  tenantId:    integer('tenant_id').notNull().default(1),
  logId:       varchar('log_id', { length: 64 }).notNull().unique(),
  name:        varchar('name', { length: 128 }).notNull(),
  stampNumber: varchar('stamp_number', { length: 32 }).notNull(),
  category:    varchar('category', { length: 128 }).notNull(),
  dateTimeIn:  timestamp('date_time_in').notNull(),
  dateTimeOut: timestamp('date_time_out'),
  totalHours:  numeric('total_hours', { precision: 6, scale: 2 }),
  status:      varchar('status', { length: 32 }).notNull().default('IN PROGRESS'),
  createdAt:   timestamp('created_at').defaultNow(),
});
```

### `portal_sessions`

Required for auth. Copy `src/server/lib/portal-sessions.ts` verbatim and create this table:

```ts
export const portalSessions = pgTable('portal_sessions', {
  token:     varchar('token', { length: 64 }).primaryKey(),
  tenantId:  integer('tenant_id').notNull(),
  username:  varchar('username', { length: 64 }).notNull(),
  role:      varchar('role', { length: 32 }).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});
```

### Dependency tables (must exist — used for qualification and dropdown lookups)

The clock-in handler reads from these tables. They are owned by the Planning module. If the Planning module is not being ported, create stub tables or remove the checks (see Section 6).

```
aircraft          — serial_number, active
tasks             — task_number, rev_level, active
employee_training — employee_name, task_number, active
tooling_certifications — tool_id, tool_name, expiry_date, active
ncr_workflow      — ncr_number, aircraft_sn, task_number, ncr_status, superseded_by
rec_ncr_forms     — rec_ncr_number, po_number, kit_number, part_number, ncr_status, superseded_by
qa_inspections    — inspection_type, aircraft_sn, task_number, result, tenant_id
```

---

## 4. Business Logic — Critical Rules

These rules are enforced in the backend. Do not change them without explicit instruction.

### One active session at a time (cross-table)

`src/server/lib/active-session-guard.ts` checks `task_timesheets`, `indirect_hours`, and `wo_tracker` before every clock-in. A tech with a stamp number cannot clock in to anything if they have an active row (status = `IN PROGRESS` + `dateTimeOut IS NULL`) in any of those three tables.

- **Paused rows do not block new clock-ins.** A paused row has `dateTimeOut` set — the guard ignores it.
- **Admin/system/owner** have no stamp number. The guard falls back to checking by `name` instead.
- Returns HTTP 409 with `code: 'ALREADY_CLOCKED_IN'` when blocked.

### One paused row at a time

`clock-out/POST.ts` enforces a separate rule: a tech may only have one paused row at a time. Attempting to pause a second task while one is already paused returns HTTP 409 with `code: 'ALREADY_PAUSED'`.

### Pause vs. complete

Clock-out accepts `status: 'IN PROGRESS'` (pause) or `status: 'COMPLETE'`. Pause sets `dateTimeOut` and `totalHours` but leaves `status = 'IN PROGRESS'`. Complete sets `status = 'COMPLETE'` and `qaStatus = 'PENDING_QA'`.

### Resume creates a new row

Resume is not an update to the paused row. The frontend calls `POST /api/timesheet/clock-in` again with the same `name`, `stampNumber`, `aircraftNumber`, and `taskNumber`. The backend detects the paused row and inherits its `rework` value. A new row is inserted with a new `logId` and a fresh `dateTimeIn`.

### Auto-rework from QA rejection

On every Task Work clock-in (not NCR, not resume), the backend queries `qa_inspections` for the most recent inspection of that `aircraftSN` + `taskNumber`. If the result is `REJECTED`, `rework` is forced to `true` regardless of what the frontend sent. This is intentional — do not remove it.

### NCR modes always rework

Shop NCR and Rec NCR clock-ins hardcode `rework = true`. There is no toggle for these modes.

### Qualification check (Task Work only)

Before inserting, the backend checks `employee_training` for a row matching `employeeName` + `taskNumber` + `active = true`. The comparison is **case-insensitive** — `LOWER(employee_name) = LOWER(?)` — so `john smith` matches a record stored as `John Smith` or `JOHN SMITH`. Returns HTTP 403 with `code: 'NOT_QUALIFIED'` if no match. Skipped for accounts named `admin` or `system`.

### Red-tag check (Task Work only)

Before inserting, the backend fetches all active tooling certifications and checks for expired `expiryDate` values. If any tool is expired, clock-in is blocked with HTTP 403 and `code: 'RED_TAGGED_TOOLS'`. Skipped for `admin` and `system` accounts.

### Stamp field display

The stamp field in the UI is **read-only** — it is sourced from the portal session, never typed by the user.

- Regular techs see `••••` (masked).
- Admin/system/owner see `no stamp` (dimmed, italic).
- The backend never stores `'N/A'` as a stamp value. Admin roles send `stampNumber: ''`.

### Active sessions query

`GET /api/timesheet/active` returns only rows where `status = 'IN PROGRESS'` AND `dateTimeOut IS NULL`. Paused rows (dateTimeOut set) are intentionally excluded — they are shown separately via the full `GET /api/timesheet` list.

---

## 5. PostgreSQL Adapter Changes

The source code uses the Drizzle MySQL adapter. When porting to Neon PostgreSQL, make these changes in every backend file.

### Schema imports

```ts
// MySQL (source)
import { mysqlTable, int, varchar, boolean, timestamp, decimal } from 'drizzle-orm/mysql-core';

// PostgreSQL (target)
import { pgTable, serial, integer, varchar, boolean, timestamp, numeric } from 'drizzle-orm/pg-core';
```

### Primary key / auto-increment

```ts
// MySQL
id: int('id').primaryKey().autoincrement()

// PostgreSQL
id: serial('id').primaryKey()
```

### Integer foreign keys

```ts
// MySQL
tenantId: int('tenant_id').notNull().default(1)

// PostgreSQL
tenantId: integer('tenant_id').notNull().default(1)
```

### Decimal / numeric

```ts
// MySQL
totalHours: decimal('total_hours', { precision: 6, scale: 2 })

// PostgreSQL
totalHours: numeric('total_hours', { precision: 6, scale: 2 })
```

### Insert result — `insertId`

MySQL returns `result[0].insertId`. PostgreSQL does not. Use `.returning()` instead:

```ts
// MySQL (source)
const result = await db.insert(taskTimesheets).values({ ... });
const insertId = Number(result[0].insertId);
const [row] = await db.select().from(taskTimesheets).where(eq(taskTimesheets.id, insertId)).limit(1);

// PostgreSQL (target)
const [row] = await db.insert(taskTimesheets).values({ ... }).returning();
```

Apply this pattern to every insert in:
- `clock-in/POST.ts` (three insert paths: task, shop-ncr, rec-ncr)
- `indirect-hours/clock-in/POST.ts`

### Boolean coercion

Drizzle's MySQL adapter returns `0` / `1` for `TINYINT(1)` boolean columns. PostgreSQL returns native `true` / `false`. Remove any explicit `Boolean(row.rework)` coercions — they are harmless but unnecessary on PostgreSQL.

### Raw SQL in `active-session-guard.ts`

`active-session-guard.ts` uses `db.execute(sql.raw(...))` with string interpolation. This works on both adapters but the result shape differs:

```ts
// MySQL: result is [rows[], fields[]] — rows at result[0]
// PostgreSQL: result is { rows: [...] }

// The existing extractRows() helper already handles both shapes — keep it as-is.
function extractRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0];
  if (Array.isArray(result)) return result;
  return (result as { rows?: Record<string, unknown>[] }).rows ?? [];
}
```

---

## 6. Porting Without the Planning Module

If the Planning module (`aircraft`, `tasks`, `employee_training`, `tooling_certifications`) is not being ported, the Task Work clock-in will fail because it queries those tables. Two options:

**Option A — Stub the tables.** Create empty `aircraft`, `tasks`, `employee_training`, and `tooling_certifications` tables with the minimum columns the queries reference. The dropdown will return empty lists and qualification checks will block all clock-ins until data is seeded.

**Option B — Remove the checks.** In `clock-in/POST.ts`, delete the qualification check block (lines 182–205) and the red-tag check block (lines 207–223). Also remove the `dropdowns/GET.ts` handler or replace it with a static response. The NCR modes and Indirect Hours mode are unaffected.

The NCR modes depend on `ncr_workflow` and `rec_ncr_forms` (owned by the NCR module). If the NCR module is not being ported, the Shop NCR and Rec NCR tabs will show empty dropdowns and clock-ins will return 404.

---

## 7. API Reference

### `POST /api/timesheet/clock-in`

**Headers:** `X-Portal-Token: <token>` (required for role resolution)

**Body — Task Work mode:**
```json
{
  "name": "john smith",
  "stampNumber": "1234",
  "aircraftNumber": "S/N 1052",
  "taskNumber": "01-0300",
  "taskRevLevel": "Rev B",
  "rework": false
}
```

**Body — Shop NCR mode:**
```json
{
  "mode": "shop-ncr",
  "name": "john smith",
  "stampNumber": "1234",
  "ncrNumber": "NCR-26-0001"
}
```

**Body — Rec NCR mode:**
```json
{
  "mode": "rec-ncr",
  "name": "john smith",
  "stampNumber": "1234",
  "recNcrNumber": "RNCR-0001"
}
```

**Success:** `201` — returns the inserted `task_timesheets` row as JSON.

**Error codes:**

| Status | `code` | Meaning |
|---|---|---|
| 400 | — | Missing required fields |
| 403 | `NOT_QUALIFIED` | Tech has no training record for this task |
| 403 | `RED_TAGGED_TOOLS` | One or more tools are expired |
| 403 | `READ_ONLY` | Visitor/demo role — clock-in not permitted |
| 404 | — | NCR not found or not active |
| 409 | `ALREADY_CLOCKED_IN` | Active session exists (cross-table guard) |
| 500 | — | Unexpected server error |

---

### `POST /api/timesheet/clock-out`

**Headers:** `X-Portal-Token: <token>`

**Body:**
```json
{
  "id": 42,
  "status": "IN PROGRESS"
}
```
`status` must be `"IN PROGRESS"` (pause) or `"COMPLETE"`.

**Success:** `200` — returns the updated row.

**Error codes:**

| Status | `code` | Meaning |
|---|---|---|
| 400 | — | Missing `id`, or row already clocked out |
| 404 | — | Row not found |
| 409 | `ALREADY_PAUSED` | Tech already has a paused row |
| 500 | — | Unexpected server error |

---

### `GET /api/timesheet/active`

Returns all rows where `status = 'IN PROGRESS'` AND `dateTimeOut IS NULL` for the current tenant. No auth required (read-only). Used to populate the active sessions panel on page load and after each clock-in.

---

### `GET /api/timesheet`

Returns all rows for the current tenant, ordered by `dateTimeIn DESC`. Used for the full log table and QA queue.

---

### `GET /api/timesheet/dropdowns`

Returns aircraft serial numbers and task numbers for the Task Work clock-in form.

**Query params:**
- `?aircraftSN=S/N%201052` — optional. When provided, resolves S/N-specific rev levels for each task via `resolveRevForSN()`.

**Response:**
```json
{
  "aircraft": ["S/N 1001", "S/N 1052"],
  "tasks": ["01-0300  (Rev B)", "02-0100  (Rev A)"],
  "resolvedRevLevels": { "01-0300": "Rev B" }
}
```

Task display format: `"TASK-NUMBER  (Rev X)"`. The frontend splits on the last `(` to extract the bare task number and rev level before sending to clock-in.

---

### `GET /api/timesheet/ncr-dropdowns`

Returns active Shop NCRs and Rec NCRs for the NCR clock-in dropdowns.

**Response:**
```json
{
  "shopNcrs": [
    { "ncrNumber": "NCR-26-0001", "aircraftSN": "S/N 1052", "taskNumber": "01-0300", "display": "NCR-26-0001 | S/N: S/N 1052 | Task: 01-0300" }
  ],
  "recNcrs": [
    { "recNcrNumber": "RNCR-0001", "poNumber": "PO-12345", "kitNumber": "KIT-001", "partNumber": "ABC-123", "display": "RNCR-0001 | PO: PO-12345 | Part: ABC-123" }
  ]
}
```

Filters: `ncr_status IN ('OPEN', 'STEP4_SIGNED')` AND `superseded_by IS NULL`.

---

### `GET /api/timesheet/pivot`

Returns the Task Actuals pivot table — hours grouped by aircraft + task, split into Standard (rework=false) and Rework (rework=true) columns.

**Query params:**
- `?period=daily` — today only
- `?period=weekly` — current week
- `?period=monthly` — current month
- (no param) — all time

**Pivot filter:** `WHERE (dateTimeOut IS NULL OR status = 'COMPLETE')` — excludes paused partial rows to prevent double-counting.

**Response:**
```json
{
  "rows": [
    { "aircraftNumber": "S/N 1052", "taskNumber": "01-0300", "hoursNo": 4.5, "hoursYes": 1.25, "grandTotal": 5.75 }
  ],
  "totals": { "hoursNo": 4.5, "hoursYes": 1.25, "grandTotal": 5.75 },
  "recordCount": 12
}
```

---

### `POST /api/indirect-hours/clock-in`

**Headers:** `X-Portal-Token: <token>`

**Body:**
```json
{
  "name": "john smith",
  "stampNumber": "1234",
  "category": "Training"
}
```

Admin bypass: when `isAdminRole` and `stampNumber` is empty, the guard runs by `name` via `checkActiveSessionsByName`.

**Success:** `201` — returns the inserted `indirect_hours` row.

---

### `POST /api/indirect-hours/clock-out`

**Body:**
```json
{ "id": 7 }
```

Always sets `status = 'COMPLETE'`. No pause mode for indirect hours.

---

## 8. Frontend Architecture

### Page: `src/pages/timesheet.tsx`

The page is wrapped in `<ModuleLoginGate>`. Until the user authenticates, the gate renders the login form. After auth, the gate calls `onAuth(username, stampNumber, role)` and the page renders.

**Mode tabs:** Task Work | Shop NCR | Rec NCR | Indirect Hours. Controlled by `mode` state (`'task' | 'shop-ncr' | 'rec-ncr' | 'indirect'`).

**Deep-link support:** `?mode=shop-ncr&ncr=NCR-26-0001` pre-selects the Shop NCR tab and pre-fills the NCR dropdown. Used by the NCR module to link directly to a clock-in for a specific NCR.

**Active sessions panel:** Polls `GET /api/timesheet/active` on mount and after each clock-in/clock-out. Renders one `ActiveCard` per active row. Maximum two cards visible at once (one active + one paused).

**`ActiveCard` handles both active and paused states.** There is no separate `PausedCard` component — do not add one. The card detects `isPaused = row.dateTimeOut !== null` and adjusts its display and button states accordingly.

**Button layout:** Three-button segmented control — `Pause | Resume | Complete`. Rendered as `grid-cols-3`.
- Pause: disabled when `isPaused`.
- Resume: disabled when not `isPaused`. Calls `POST /api/timesheet/clock-in` (creates a new row).
- Complete: two-step confirm. First click shows `CONFIRM?` with a pulsing animation. Second click (or blur to cancel) submits.

**QA queue:** Rendered below the active sessions panel. Pulls rows where `status = 'COMPLETE'` and `qaStatus = 'PENDING_QA'`. Inspector submits APPROVED or REJECTED via `POST /api/timesheet/qa`.

**`sessionRole` prop pattern:** `TimesheetPage` reads `sessionRole` from `sessionStorage` and passes it as a prop to `NcrClockInForm` and `IndirectHoursPanel`. Components derive `isAdminRole` from the prop — they do not read `sessionStorage` themselves for the role.

### Component: `src/components/NcrClockInForm.tsx`

Handles both `shop-ncr` and `rec-ncr` modes. Accepts `ncrMode`, `onSuccess`, `isReadOnly`, `prefillNcr`, and `sessionRole` props.

Fetches `GET /api/timesheet/ncr-dropdowns` on mount. When a Shop NCR is selected, auto-populates Aircraft S/N and Task # in a read-only info panel. When a Rec NCR is selected, auto-populates PO/Kit/Part.

The rework badge is always shown (no toggle) — all NCR hours are rework.

### Component: `src/components/IndirectHoursPanel.tsx`

Standalone panel for the Indirect Hours mode. Has its own active sessions list (from `GET /api/indirect-hours/active`), clock-in form (category dropdown), and clock-out. No pause mode — indirect hours are always clocked out as COMPLETE.

Accepts `sessionRole` prop. Admin/system/owner skip the stamp requirement.

### Component: `src/components/ModuleLoginGate.tsx`

Shared across all modules (Timesheet, WO Tracker, NCR). Handles:
- Fresh login via `ModuleLoginForm` → `POST /api/portal/auth`
- Cached session restore from `sessionStorage` / `localStorage` (`lst_portal_token`)
- `onAuth(username, stampNumber, role)` callback — all three values normalized to lowercase before being passed

**Critical:** The cached-session restore path calls `onAuth(portal.toLowerCase(), stamp, role)` — the `.toLowerCase()` on the username is applied here, not just on fresh login. This was the root cause of mobile showing stale `"Admin"` values.

---

## 9. Auth & Session Pattern

### Portal token flow

1. User submits passcode on `ModuleLoginGate`.
2. `POST /api/portal/auth` validates credentials, issues a token via `issuePortalToken(tenantId, username, role)`, and returns `{ token, username, role, stampNumber }`.
3. Token is written to both `sessionStorage` and `localStorage` under `lst_portal_token`.
4. Username written to `lst_portal_user` (`.toLowerCase()`). Stamp to `lst_portal_stamp`. Role to `lst_portal_role`.
5. Every subsequent API call sends `X-Portal-Token: <token>` header.
6. Backend calls `validatePortalToken(rawHeader)` — synchronous, reads in-memory cache.

### `validatePortalToken` rules

- Takes one argument: the raw header value (string or unknown).
- Returns `PortalSession | null`. Never throws.
- Do NOT `await` it — it is synchronous.
- Do NOT pass `tenantId` as a second argument — it takes only the token.
- Always normalize the header to string first: `Array.isArray(raw) ? raw[0] : (raw ?? '')`.

### Role normalization

All role checks use `.toLowerCase()`. Tokens issued before the auth fix may carry `'Admin'` (capital A). The backend normalizes at every check point — never assume the role is already lowercase.

### Admin/system/owner stamp rule

These roles never have a stamp number. The backend enforces this:
- `POST /api/portal/auth` returns `stampNumber: null` for these roles.
- `ModuleLoginGate` clears any stale stamp from `sessionStorage` on login for these roles.
- Clock-in handlers accept an empty `stampNumber` when `isAdminRole` is true.
- The active-session guard falls back to name-based checking for these roles.

---

## 10. Name & Username Normalization — Complete Audit

All user-visible names and usernames are normalized to **lowercase** throughout the system. This eliminates mobile autocapitalize failures, badge-entry casing mismatches, and qualification lookup failures caused by case differences between what was entered at user creation and what was typed at clock-in.

### Why lowercase everywhere

Shop floor techs type on tablets and phones. Mobile keyboards autocapitalize the first letter of every field by default. Enforcing case-sensitive matching would cause `NOT_QUALIFIED` errors for fully trained techs whose name was stored as `John Smith` but typed as `john smith` (or vice versa). Normalizing to lowercase at every write point and comparing case-insensitively at every lookup point eliminates this entire class of failure.

### `name` field — written to `task_timesheets`, `indirect_hours`, `wo_tracker`

Every insert of a `name` value calls `.trim().toLowerCase()` before writing:

- `clock-in/POST.ts` — all three modes (Task Work, Shop NCR, Rec NCR): `String(name).trim().toLowerCase()`
- `indirect-hours/clock-in/POST.ts` — `name.trim().toLowerCase()`
- `wo-tracker/start/POST.ts` — `String(name).trim().toLowerCase()`

### `employeeName` field — written to `employee_training`

- `admin/employee-training/POST.ts` — `employeeName.trim().toLowerCase()` on insert
- `admin/employee-training/[id]/PUT.ts` — `employeeName.trim().toLowerCase()` on update

### Qualification lookup — `clock-in/POST.ts`

The qualification check uses `LOWER()` on both sides so it matches regardless of how the name was originally stored:

```ts
sql`LOWER(${employeeTraining.employeeName}) = LOWER(${String(name).trim()})`
```

### `GET /api/training/qualified`

Same `LOWER()` pattern on both sides:

```ts
sql`LOWER(${employeeTraining.employeeName}) = LOWER(${name})`
```

### Name-based active session guard — `active-session-guard.ts`

`checkActiveSessionsByName` lowercases the input name before building the SQL query, and uses `LOWER(name)` in the `WHERE` clause:

```sql
AND LOWER(name) = '${safeName}'   -- safeName is already .toLowerCase()
```

Applied in all three table checks: `task_timesheets`, `indirect_hours`, `wo_tracker`.

### `lst_portal_user` — sessionStorage reads and writes

Every read and write of `lst_portal_user` in the Timesheet module applies `.toLowerCase()`. The following locations were audited and confirmed normalized:

**Writes (sessionStorage.setItem):**
- `ModuleLoginGate.tsx` line 273 — fresh login path
- `ModuleLoginGate.tsx` line 274 — fresh login path (second write)
- `ModuleLoginGate.tsx` line 420 — cached session restore path
- `ModuleLoginGate.tsx` line 422 — `onAuth(portal.toLowerCase(), ...)` call

**Reads (sessionStorage.getItem):**
- `timesheet.tsx` — `ClockInForm` initial state: `(sessionStorage.getItem('lst_portal_user') ?? '').toLowerCase()`
- `NcrClockInForm.tsx` line 105 — same pattern
- `IndirectHoursPanel.tsx` — same pattern

### Summary table

| Location | Field | Normalization |
|---|---|---|
| `clock-in/POST.ts` (all 3 modes) | `name` written to DB | `.trim().toLowerCase()` on insert |
| `indirect-hours/clock-in/POST.ts` | `name` written to DB | `.trim().toLowerCase()` on insert |
| `wo-tracker/start/POST.ts` | `name` written to DB | `.trim().toLowerCase()` on insert |
| `employee-training/POST.ts` | `employeeName` written to DB | `.trim().toLowerCase()` on insert |
| `employee-training/[id]/PUT.ts` | `employeeName` written to DB | `.trim().toLowerCase()` on update |
| `clock-in/POST.ts` qualification check | `employeeName` lookup | `LOWER()` on both sides |
| `training/qualified/GET.ts` | `employeeName` lookup | `LOWER()` on both sides |
| `active-session-guard.ts` (all 3 tables) | `name` lookup | `LOWER(name)` in SQL + input lowercased |
| `ModuleLoginGate.tsx` | `lst_portal_user` writes | `.toLowerCase()` on every write |
| All clock-in form components | `lst_portal_user` reads | `.toLowerCase()` on every read |

---

## 11. Pivot Report Logic

### Task Actuals pivot (`GET /api/timesheet/pivot`)

Groups `task_timesheets` rows by `aircraftNumber + taskNumber`. Splits hours into:
- `hoursNo` — standard hours (`rework = false`)
- `hoursYes` — rework hours (`rework = true`)
- `grandTotal` — sum of both

**Filter:** `WHERE (dateTimeOut IS NULL OR status = 'COMPLETE')` — this intentionally excludes paused rows (which have `dateTimeOut` set but `status = 'IN PROGRESS'`). Paused rows would be double-counted once the task resumes and completes as a new row.

**Period filter:** Uses `getPeriodRange(period)` from `src/server/lib/periodRange.ts`. For `daily`, active sessions (no `dateTimeOut`) are always included regardless of `dateTimeIn` so a tech clocked in since yesterday still appears in today's view.

### WO Actuals pivot (`GET /api/timesheet/pivot-wo`)

Same structure as Task Actuals but groups by `workOrder + taskNumber`. Used for the WO-level hours breakdown.

---

## 12. Content File

`src/content/pages/timesheet.json` contains all user-visible strings for the timesheet page (field labels, placeholders, button text). Copy it verbatim. The page imports it via `virtual:content`:

```ts
import { timesheet } from 'virtual:content';
```

Field references in JSX use direct member access: `{timesheet.form.fields.nameLabel}`, `{timesheet.activeSessions.elapsedLabel}`, etc.

---

## 13. Known Constraints and Decisions

| Decision | Rationale |
|---|---|
| `PausedCard` was removed — do not re-add | `ActiveCard` handles both states. A separate card caused state management complexity and was removed intentionally. |
| Resume calls `clock-in` POST, not a dedicated resume endpoint | Keeps the backend simple. The clock-in handler detects the paused row and inherits `rework`. |
| `'N/A'` is never stored as a stamp value | Admin roles send `stampNumber: ''`. Storing `'N/A'` would pollute stamp-based queries. |
| Auto-rework from QA rejection is intentional | If a task was previously rejected by QA, the next clock-in is automatically classified as rework. Do not remove without explicit instruction. |
| Indirect hours have no pause mode | Indirect hours (meetings, training, etc.) are not expected to be paused and resumed. Clock-out always sets COMPLETE. |
| `validatePortalToken` is synchronous | It reads an in-memory cache loaded from DB on startup. No `await` needed or allowed. |
| Cross-table active session guard | A tech cannot be clocked in to Timesheet, Indirect, and WO Tracker simultaneously. The guard checks all three tables on every clock-in. |
| All `name` and `employeeName` values are stored lowercase | Mobile keyboards autocapitalize by default. Normalizing to lowercase on every write and comparing case-insensitively on every lookup prevents `NOT_QUALIFIED` failures caused by casing mismatches between user creation and clock-in. |

---

## 14. Checklist for the Receiving Developer

- [ ] Copy all files listed in Section 2
- [ ] Apply PostgreSQL schema changes from Section 3
- [ ] Apply adapter changes from Section 5 (imports, `serial`, `integer`, `numeric`, `.returning()`)
- [ ] Register all routes in `src/server/entry.ts`
- [ ] Add `/timesheet` to `src/routes.tsx`
- [ ] Create `portal_sessions` table and copy `portal-sessions.ts`
- [ ] Copy `active-session-guard.ts` — verify `extractRows()` helper is intact
- [ ] Decide on Planning module dependency (Section 6) — stub tables or remove checks
- [ ] Decide on NCR module dependency — stub tables or disable NCR tabs
- [ ] Run `drizzle-kit push` (or generate + apply migration)
- [ ] Smoke test: clock in as a tech, pause, resume, complete
- [ ] Smoke test: clock in as admin (no stamp required)
- [ ] Smoke test: attempt second clock-in while active — expect 409
- [ ] Smoke test: attempt second pause while paused — expect 409
- [ ] Verify pivot report excludes paused rows
