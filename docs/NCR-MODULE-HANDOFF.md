# NCR & Receiving Inspection Module — PostgreSQL Handoff Package

**Source:** ShopTrack 360 (MySQL / Drizzle ORM)  
**Target:** Neon PostgreSQL project (Drizzle ORM — already installed)  
**Prepared:** October 10, 2026  
**Status:** Complete — ready to port

---

## 1. What This Module Is

The NCR & Receiving Inspection module is a three-part system:

| Part | Route | Purpose |
|---|---|---|
| **NCR Workflow** | `/ncr` | Role-gated 6-step non-conformance lifecycle. Login → create NCR → sign off each step → QA close-out with compliance email. Supports Shop NCRs and Receiving NCRs (RNCRs). |
| **Receiving Inspection** | `/receiving` | Inspector-gated intake log. Every received part gets an RI#. FAIL → auto-creates RNCR. HOLD → manual RNCR panel. PASS → no NCR action. |
| **QA Tracker** | `/qa-tracker` | Unified QA inspection queue. Pulls PENDING_QA records from 4 sources (tasks, WO steps, shop NCRs, rec NCRs). Inspector submits APPROVED/REJECTED result; NCR/REC_NCR results fire compliance email. |

All three parts share the same database tables and sequential numbering library.

---

## 2. Complete File Manifest

### Frontend — copy verbatim, no changes needed

```
src/pages/ncr.tsx
src/pages/receiving.tsx
src/pages/qa-tracker.tsx

src/components/ncr/types.ts
src/components/ncr/NcrHeader.tsx
src/components/ncr/NcrLogin.tsx
src/components/ncr/NcrLog.tsx
src/components/ncr/NcrNewFormShop.tsx
src/components/ncr/NcrNewFormRec.tsx
src/components/ncr/NcrWorkflow.tsx
src/components/ncr/NcrSupersede.tsx
src/components/ncr/NcrPrintView.tsx
```

### Backend — requires PostgreSQL adaptations (see Section 5)

```
src/server/api/ncr/auth/POST.ts
src/server/api/ncr/next-number/GET.ts
src/server/api/ncr/workflow/GET.ts
src/server/api/ncr/workflow/POST.ts
src/server/api/ncr/workflow/[id]/sign/PUT.ts
src/server/api/ncr/workflow/[id]/email/POST.ts
src/server/api/ncr/workflow/[id]/supersede/POST.ts

src/server/api/receiving/log/GET.ts
src/server/api/receiving/log/POST.ts
src/server/api/receiving/po-lookup/GET.ts
src/server/api/receiving/rncr/POST.ts

src/server/api/qa/queue/GET.ts
src/server/api/qa/inspect/POST.ts
src/server/api/qa/inspect/photo/POST.ts   (file upload — copy as-is)
src/server/api/qa/pending-ncr/GET.ts
```

### Shared libs — copy verbatim, then adapt (see Section 5)

```
src/server/lib/ncr-sequence.ts           ← atomic counter — needs PG rewrite
src/server/lib/compliance-recipients.ts  ← copy verbatim, update addresses
src/server/lib/lockout.ts                ← copy verbatim (used by ncr/auth)
```

### Content JSON — copy verbatim

```
src/content/pages/ncr.json
src/content/pages/receiving.json
src/content/pages/qa_tracker.json
```

---

## 3. PostgreSQL Schema (all 5 tables)

Run these `CREATE TABLE` statements in order. The Drizzle schema definitions follow each one.

### 3.1 `ncr_sequences` — atomic sequential counters

```sql
CREATE TABLE ncr_sequences (
  tenant_id  VARCHAR(36)  NOT NULL,
  year       INTEGER      NOT NULL,
  prefix     VARCHAR(8)   NOT NULL,
  last_seq   INTEGER      NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, year, prefix)
);
```

**Drizzle (pgTable):**
```ts
import { pgTable, varchar, integer, uniqueIndex } from 'drizzle-orm/pg-core';

export const ncrSequences = pgTable('ncr_sequences', {
  tenantId: varchar('tenant_id', { length: 36 }).notNull(),
  year:     integer('year').notNull(),
  prefix:   varchar('prefix', { length: 8 }).notNull(),
  lastSeq:  integer('last_seq').notNull().default(0),
}, (t) => [
  uniqueIndex('uq_ncr_sequences_pk').on(t.tenantId, t.year, t.prefix),
]);
```

---

### 3.2 `ncr_workflow` — shop NCRs

```sql
CREATE TABLE ncr_workflow (
  id                    SERIAL PRIMARY KEY,
  tenant_id             INTEGER      NOT NULL DEFAULT 1,
  ncr_number            VARCHAR(32)  NOT NULL UNIQUE,
  aircraft_sn           VARCHAR(64)  NOT NULL,
  task_number           VARCHAR(64)  NOT NULL,
  work_order            VARCHAR(64),
  nc_description        TEXT,
  nc_type               VARCHAR(64),
  severity              VARCHAR(32),
  step1_signed_by       VARCHAR(128),
  step1_signed_at       TIMESTAMP,
  nc_detailed_desc      TEXT,
  step2_signed_by       VARCHAR(128),
  step2_signed_at       TIMESTAMP,
  disposition           VARCHAR(64),
  disposition_notes     TEXT,
  root_cause_category   VARCHAR(64),
  root_cause_description TEXT,
  step3_signed_by       VARCHAR(128),
  step3_signed_at       TIMESTAMP,
  corrective_action     TEXT,
  responsible_party     VARCHAR(128),
  due_date              VARCHAR(16),
  step4_signed_by       VARCHAR(128),
  step4_signed_at       TIMESTAMP,
  tech_stamp            VARCHAR(64),
  step5_signed_by       VARCHAR(128),
  step5_signed_at       TIMESTAMP,
  qa_approval_stamp     VARCHAR(64),
  step6_signed_by       VARCHAR(128),
  step6_signed_at       TIMESTAMP,
  current_step          INTEGER      NOT NULL DEFAULT 1,
  ncr_status            VARCHAR(32)  NOT NULL DEFAULT 'OPEN',
  supersedes            VARCHAR(32),
  superseded_by         VARCHAR(32),
  initiated_by          VARCHAR(128) NOT NULL,
  source                VARCHAR(16)  NOT NULL DEFAULT 'shop',
  linked_ri_id          VARCHAR(36),
  created_at            TIMESTAMP    DEFAULT NOW()
);
CREATE INDEX idx_ncr_workflow_tenant ON ncr_workflow(tenant_id);
```

**Drizzle (pgTable):**
```ts
import { pgTable, serial, integer, varchar, text, timestamp, index } from 'drizzle-orm/pg-core';

export const ncrWorkflow = pgTable('ncr_workflow', {
  id:                   serial('id').primaryKey(),
  tenantId:             integer('tenant_id').notNull().default(1),
  ncrNumber:            varchar('ncr_number', { length: 32 }).notNull().unique(),
  aircraftSN:           varchar('aircraft_sn', { length: 64 }).notNull(),
  taskNumber:           varchar('task_number', { length: 64 }).notNull(),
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
  currentStep:          integer('current_step').notNull().default(1),
  ncrStatus:            varchar('ncr_status', { length: 32 }).notNull().default('OPEN'),
  supersedes:           varchar('supersedes', { length: 32 }),
  supersededBy:         varchar('superseded_by', { length: 32 }),
  initiatedBy:          varchar('initiated_by', { length: 128 }).notNull(),
  source:               varchar('source', { length: 16 }).notNull().default('shop'),
  linkedRiId:           varchar('linked_ri_id', { length: 36 }),
  createdAt:            timestamp('created_at').defaultNow(),
}, (t) => [index('idx_ncr_workflow_tenant').on(t.tenantId)]);
```

---

### 3.3 `rec_ncr_forms` — receiving NCRs (RNCRs)

```sql
CREATE TABLE rec_ncr_forms (
  id                    SERIAL PRIMARY KEY,
  tenant_id             INTEGER      NOT NULL DEFAULT 1,
  rec_ncr_number        VARCHAR(32)  NOT NULL UNIQUE,
  po_number             VARCHAR(64)  NOT NULL,
  kit_number            VARCHAR(64)  NOT NULL DEFAULT '',
  part_number           VARCHAR(64)  NOT NULL,
  part_description      VARCHAR(255),
  lot_number            VARCHAR(64),
  serial_number         VARCHAR(64),
  quantity              INTEGER      NOT NULL DEFAULT 1,
  initiated_by          VARCHAR(128) NOT NULL,
  nc_type               VARCHAR(64),
  severity              VARCHAR(32),
  nc_description        TEXT,
  step1_signed_by       VARCHAR(128),
  step1_signed_at       TIMESTAMP,
  nc_detailed_desc      TEXT,
  step2_signed_by       VARCHAR(128),
  step2_signed_at       TIMESTAMP,
  disposition           VARCHAR(64),
  disposition_notes     TEXT,
  root_cause_category   VARCHAR(64),
  root_cause_description TEXT,
  step3_signed_by       VARCHAR(128),
  step3_signed_at       TIMESTAMP,
  corrective_action     TEXT,
  responsible_party     VARCHAR(128),
  due_date              VARCHAR(16),
  step4_signed_by       VARCHAR(128),
  step4_signed_at       TIMESTAMP,
  tech_stamp            VARCHAR(64),
  step5_signed_by       VARCHAR(128),
  step5_signed_at       TIMESTAMP,
  qa_approval_stamp     VARCHAR(64),
  step6_signed_by       VARCHAR(128),
  step6_signed_at       TIMESTAMP,
  current_step          INTEGER      NOT NULL DEFAULT 1,
  ncr_status            VARCHAR(32)  NOT NULL DEFAULT 'OPEN',
  supersedes            VARCHAR(32),
  superseded_by         VARCHAR(32),
  created_at            TIMESTAMP    DEFAULT NOW()
);
CREATE INDEX idx_rec_ncr_forms_tenant ON rec_ncr_forms(tenant_id);
```

**Drizzle (pgTable):**
```ts
export const recNcrForms = pgTable('rec_ncr_forms', {
  id:                   serial('id').primaryKey(),
  tenantId:             integer('tenant_id').notNull().default(1),
  recNcrNumber:         varchar('rec_ncr_number', { length: 32 }).notNull().unique(),
  poNumber:             varchar('po_number', { length: 64 }).notNull(),
  kitNumber:            varchar('kit_number', { length: 64 }).notNull().default(''),
  partNumber:           varchar('part_number', { length: 64 }).notNull(),
  partDescription:      varchar('part_description', { length: 255 }),
  lotNumber:            varchar('lot_number', { length: 64 }),
  serialNumber:         varchar('serial_number', { length: 64 }),
  quantity:             integer('quantity').notNull().default(1),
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
  currentStep:          integer('current_step').notNull().default(1),
  ncrStatus:            varchar('ncr_status', { length: 32 }).notNull().default('OPEN'),
  supersedes:           varchar('supersedes', { length: 32 }),
  supersededBy:         varchar('superseded_by', { length: 32 }),
  createdAt:            timestamp('created_at').defaultNow(),
}, (t) => [index('idx_rec_ncr_forms_tenant').on(t.tenantId)]);
```

---

### 3.4 `receiving_log` — receiving inspection records

```sql
CREATE TABLE receiving_log (
  id               SERIAL PRIMARY KEY,
  tenant_id        INTEGER      NOT NULL DEFAULT 1,
  log_id           VARCHAR(64)  NOT NULL UNIQUE,
  ri_number        VARCHAR(32),
  inspector_name   VARCHAR(128) NOT NULL,
  inspector_stamp  VARCHAR(32)  NOT NULL,
  po_number        VARCHAR(64)  NOT NULL,
  kit_number       VARCHAR(64),
  part_number      VARCHAR(64)  NOT NULL,
  part_description VARCHAR(255),
  quantity         INTEGER      NOT NULL DEFAULT 1,
  lot_number       VARCHAR(64),
  serial_number    VARCHAR(64),
  condition_notes  TEXT,
  result           VARCHAR(8)   NOT NULL,   -- 'PASS' | 'FAIL' | 'HOLD'
  rncr_number      VARCHAR(32),
  created_at       TIMESTAMP    DEFAULT NOW()
);
CREATE INDEX idx_receiving_log_tenant ON receiving_log(tenant_id);
```

**Drizzle (pgTable):**
```ts
export const receivingLog = pgTable('receiving_log', {
  id:              serial('id').primaryKey(),
  tenantId:        integer('tenant_id').notNull().default(1),
  logId:           varchar('log_id', { length: 64 }).notNull().unique(),
  riNumber:        varchar('ri_number', { length: 32 }),
  inspectorName:   varchar('inspector_name', { length: 128 }).notNull(),
  inspectorStamp:  varchar('inspector_stamp', { length: 32 }).notNull(),
  poNumber:        varchar('po_number', { length: 64 }).notNull(),
  kitNumber:       varchar('kit_number', { length: 64 }),
  partNumber:      varchar('part_number', { length: 64 }).notNull(),
  partDescription: varchar('part_description', { length: 255 }),
  quantity:        integer('quantity').notNull().default(1),
  lotNumber:       varchar('lot_number', { length: 64 }),
  serialNumber:    varchar('serial_number', { length: 64 }),
  conditionNotes:  text('condition_notes'),
  result:          varchar('result', { length: 8 }).notNull(),
  rncrNumber:      varchar('rncr_number', { length: 32 }),
  createdAt:       timestamp('created_at').defaultNow(),
}, (t) => [index('idx_receiving_log_tenant').on(t.tenantId)]);
```

---

### 3.5 `qa_inspections` — QA inspection audit trail

```sql
CREATE TABLE qa_inspections (
  id               SERIAL PRIMARY KEY,
  tenant_id        INTEGER      NOT NULL DEFAULT 1,
  inspection_id    VARCHAR(64)  NOT NULL UNIQUE,
  inspector_name   VARCHAR(128) NOT NULL,
  inspector_stamp  VARCHAR(32)  NOT NULL,
  inspection_type  VARCHAR(16)  NOT NULL,  -- 'TASK'|'WO_STEP'|'NCR'|'REC_NCR'
  aircraft_sn      VARCHAR(64),
  task_number      VARCHAR(64),
  work_order_number VARCHAR(64),
  step_number      VARCHAR(8),
  result           VARCHAR(16)  NOT NULL,  -- 'APPROVED'|'REJECTED'
  ncr_required     BOOLEAN      NOT NULL DEFAULT FALSE,
  ncr_type         VARCHAR(16),            -- 'SHOP'|'RECEIVING'|NULL
  notes            TEXT,
  photo_url        VARCHAR(512),
  created_at       TIMESTAMP    DEFAULT NOW()
);
CREATE INDEX idx_qa_inspections_tenant ON qa_inspections(tenant_id);
```

**Drizzle (pgTable):**
```ts
import { boolean } from 'drizzle-orm/pg-core';

export const qaInspections = pgTable('qa_inspections', {
  id:               serial('id').primaryKey(),
  tenantId:         integer('tenant_id').notNull().default(1),
  inspectionId:     varchar('inspection_id', { length: 64 }).notNull().unique(),
  inspectorName:    varchar('inspector_name', { length: 128 }).notNull(),
  inspectorStamp:   varchar('inspector_stamp', { length: 32 }).notNull(),
  inspectionType:   varchar('inspection_type', { length: 16 }).notNull(),
  aircraftSN:       varchar('aircraft_sn', { length: 64 }),
  taskNumber:       varchar('task_number', { length: 64 }),
  workOrderNumber:  varchar('work_order_number', { length: 64 }),
  stepNumber:       varchar('step_number', { length: 8 }),
  result:           varchar('result', { length: 16 }).notNull(),
  ncrRequired:      boolean('ncr_required').notNull().default(false),
  ncrType:          varchar('ncr_type', { length: 16 }),
  notes:            text('notes'),
  photoUrl:         varchar('photo_url', { length: 512 }),
  createdAt:        timestamp('created_at').defaultNow(),
}, (t) => [index('idx_qa_inspections_tenant').on(t.tenantId)]);
```

---

## 4. Dependent Tables (already in WO Handoff — do not re-create)

The NCR module reads from these tables but does not own them. They are documented in `WO-MODULE-HANDOFF.md`:

- `users` — NCR auth reads `role`, `passcode_hash`, `stamp_number`, `active`
- `task_timesheets` — QA queue source 1
- `wo_tracker` — QA queue source 2
- `audit_log` — NCR create events are written here

If the WO module is already ported, these tables exist. If not, create them first.

---

## 5. Code Adaptations Required

### 5.1 `ncr-sequence.ts` — atomic counter rewrite (CRITICAL)

The MySQL version uses `INSERT … ON DUPLICATE KEY UPDATE`. PostgreSQL uses `ON CONFLICT DO UPDATE`. **This is the most important change in the entire port.**

Replace the entire file with:

```ts
// src/server/lib/ncr-sequence.ts  (PostgreSQL version)
import { db } from '../db/client.js';
import { sql } from 'drizzle-orm';

export async function nextNcrNumber(
  tenantId: string | number,
  prefix: 'NCR' | 'RNCR',
  year: number,
): Promise<string> {
  const tid = String(tenantId);
  const yy = String(year).slice(-2);

  // Atomic upsert — PostgreSQL syntax
  const result = await db.execute(sql`
    INSERT INTO ncr_sequences (tenant_id, year, prefix, last_seq)
    VALUES (${tid}, ${year}, ${prefix}, 1)
    ON CONFLICT (tenant_id, year, prefix)
    DO UPDATE SET last_seq = ncr_sequences.last_seq + 1
    RETURNING last_seq
  `);

  const seq = Number((result as unknown as Array<{ last_seq: number }>)[0]?.last_seq ?? 1);
  return `${prefix}-${yy}-${String(seq).padStart(4, '0')}`;
}

export async function nextRiNumber(
  tenantId: string | number,
  year: number,
): Promise<string> {
  const tid = String(tenantId);
  const prefix = 'RI';
  const yy = String(year).slice(-2);

  const result = await db.execute(sql`
    INSERT INTO ncr_sequences (tenant_id, year, prefix, last_seq)
    VALUES (${tid}, ${year}, ${prefix}, 1)
    ON CONFLICT (tenant_id, year, prefix)
    DO UPDATE SET last_seq = ncr_sequences.last_seq + 1
    RETURNING last_seq
  `);

  const seq = Number((result as unknown as Array<{ last_seq: number }>)[0]?.last_seq ?? 1);
  return `${prefix}-${yy}-${String(seq).padStart(4, '0')}`;
}
```

---

### 5.2 `receiving/log/POST.ts` — insertId → returning()

MySQL returns `insertId` from an insert. PostgreSQL requires `.returning()`.

**Find:**
```ts
const [insertResult] = await db.insert(receivingLog).values({ ... });
const insertId = Number((insertResult as { insertId: number }).insertId);
```

**Replace with:**
```ts
const [inserted] = await db.insert(receivingLog).values({ ... }).returning({ id: receivingLog.id });
const insertId = inserted.id;
```

Apply the same pattern to the `ncrWorkflow` insert inside the FAIL branch:
```ts
const [ncrInserted] = await db.insert(ncrWorkflow).values({ ... }).returning({ id: ncrWorkflow.id });
const ncrId = ncrInserted.id;
```

---

### 5.3 `ncr/workflow/POST.ts` — insertId → returning()

**Find (shop NCR insert):**
```ts
const [result] = await db.insert(ncrWorkflow).values({ ... });
const insertId = Number((result as { insertId: number }).insertId);
```

**Replace with:**
```ts
const [inserted] = await db.insert(ncrWorkflow).values({ ... }).returning({ id: ncrWorkflow.id });
const insertId = inserted.id;
```

**Find (rec NCR insert):**
```ts
const [result] = await db.insert(recNcrForms).values({ ... });
return res.status(201).json({ ok: true, id: (result as { insertId: number }).insertId });
```

**Replace with:**
```ts
const [inserted] = await db.insert(recNcrForms).values({ ... }).returning({ id: recNcrForms.id });
return res.status(201).json({ ok: true, id: inserted.id });
```

---

### 5.4 `ncr/workflow/[id]/supersede/POST.ts` — insertId → returning()

Two inserts (one for `rec`, one for `shop`). Replace both:

```ts
// rec branch
const [inserted] = await db.insert(recNcrForms).values({ ... }).returning({ id: recNcrForms.id });
return res.status(201).json({ ok: true, id: inserted.id });

// shop branch
const [inserted] = await db.insert(ncrWorkflow).values({ ... }).returning({ id: ncrWorkflow.id });
return res.status(201).json({ ok: true, id: inserted.id });
```

---

### 5.5 `receiving/rncr/POST.ts` — remove legacy number generator

The `getNextRncrNumber()` function in this file uses a raw `MAX()` query against `rec_ncr_forms`. On the PostgreSQL site, use `nextNcrNumber()` from `ncr-sequence.ts` instead (same as the MySQL site's `receiving/log/POST.ts` already does for auto-RNCR).

**Replace the entire `getNextRncrNumber()` function and its call with:**
```ts
import { nextNcrNumber } from '../../../lib/ncr-sequence.js';

// Inside the handler, replace:
const recNcrNumber = await getNextRncrNumber();
// With:
const year = new Date().getFullYear();
const recNcrNumber = await nextNcrNumber(String(source.tenantId), 'RNCR', year);
```

---

### 5.6 `ncr/workflow/[id]/sign/PUT.ts` — remove legacy log sync

The Step 6 sign handler syncs to legacy `ncr_log` / `rec_ncr_log` tables using `INSERT IGNORE`. These tables do not exist on the PostgreSQL site. Remove the entire legacy sync block (lines 189–222 in the source). The compliance email send (`void sendNcrClosureEmail(...)`) stays.

**Remove this block entirely:**
```ts
if (step === 6) {
  try {
    if (type === 'rec') {
      // ... INSERT IGNORE INTO rec_ncr_log ...
    } else {
      // ... INSERT IGNORE INTO ncr_log ...
    }
  } catch (syncErr) { ... }

  void sendNcrClosureEmail(...);
}
```

**Replace with just:**
```ts
if (step === 6) {
  void sendNcrClosureEmail(type, id, signedBy, stampNumber, now);
}
```

---

### 5.7 `ncr/next-number/GET.ts` — remove legacy table queries

This endpoint queries `ncr_forms` and `rec_ncr_log` (legacy AppSheet tables) to find the max existing number. These tables do not exist on the PostgreSQL site.

The PostgreSQL site uses `ncr_sequences` as the single source of truth. Replace the entire handler body with a direct sequence lookup:

```ts
export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const type = (req.query.type as string) || 'shop';
    const year = new Date().getFullYear();
    const prefix = type === 'rec' ? 'RNCR' : 'NCR';

    // Peek at current counter without incrementing
    const rows = await db
      .select({ lastSeq: ncrSequences.lastSeq })
      .from(ncrSequences)
      .where(
        and(
          eq(ncrSequences.tenantId, String(tenant.id)),
          eq(ncrSequences.year, year),
          eq(ncrSequences.prefix, prefix),
        )
      )
      .limit(1);

    const yy = String(year).slice(-2);
    const next = (rows[0]?.lastSeq ?? 0) + 1;
    const number = `${prefix}-${yy}-${String(next).padStart(4, '0')}`;
    return res.json({ number });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get next number', message: String(err) });
  }
}
```

Add the needed imports: `ncrSequences` from schema, `and`, `eq` from drizzle-orm.

---

### 5.8 `qa/inspect/POST.ts` — tinyint(1) → boolean

The `ncrRequired` field is `boolean` in PostgreSQL (not `tinyint(1)`). The Drizzle schema already uses `boolean()` in the target schema above, so no handler change is needed — just confirm the schema column is `boolean`, not `integer`.

---

### 5.9 DB client import path

All backend files use:
```ts
import { db } from '../../../db/index.js';   // (relative depth varies)
```

Confirm the PostgreSQL site's `db/index.js` wrapper exports the Neon/Drizzle client. The `db/client.ts` and `db/config.ts` files are TREAT AS IMMUTABLE — use the `index.js` wrapper only.

---

## 6. Route Registration

Add all of the following to `src/server/entry.ts` (import + register):

```ts
// ── NCR auth rate limiter (reuse existing authLimiter) ──
app.use('/api/ncr/auth', authLimiter);

// ── NCR Workflow ──────────────────────────────────────────
import ncrAuthPost           from './api/ncr/auth/POST.js';
import ncrNextNumberGet      from './api/ncr/next-number/GET.js';
import ncrWorkflowGet        from './api/ncr/workflow/GET.js';
import ncrWorkflowPost       from './api/ncr/workflow/POST.js';
import ncrWorkflowEmailPost  from './api/ncr/workflow/[id]/email/POST.js';
import ncrWorkflowSignPut    from './api/ncr/workflow/[id]/sign/PUT.js';
import ncrWorkflowSupersedePost from './api/ncr/workflow/[id]/supersede/POST.js';

app.post('/api/ncr/auth',                    ncrAuthPost);
app.get( '/api/ncr/next-number',             ncrNextNumberGet);
app.get( '/api/ncr/workflow',                ncrWorkflowGet);
app.post('/api/ncr/workflow',                ncrWorkflowPost);
app.post('/api/ncr/workflow/:id/email',      ncrWorkflowEmailPost);
app.put( '/api/ncr/workflow/:id/sign',       ncrWorkflowSignPut);
app.post('/api/ncr/workflow/:id/supersede',  ncrWorkflowSupersedePost);

// ── Receiving Inspection ──────────────────────────────────
import receivingLogGet      from './api/receiving/log/GET.js';
import receivingLogPost     from './api/receiving/log/POST.js';
import receivingPoLookupGet from './api/receiving/po-lookup/GET.js';
import receivingRncrPost    from './api/receiving/rncr/POST.js';

app.get( '/api/receiving/log',        receivingLogGet);
app.post('/api/receiving/log',        receivingLogPost);
app.get( '/api/receiving/po-lookup',  receivingPoLookupGet);
app.post('/api/receiving/rncr',       receivingRncrPost);

// ── QA Tracker ────────────────────────────────────────────
import qaQueueGet      from './api/qa/queue/GET.js';
import qaInspectPost   from './api/qa/inspect/POST.js';
import qaInspectPhotoPost from './api/qa/inspect/photo/POST.js';
import qaPendingNcrGet from './api/qa/pending-ncr/GET.js';

app.get( '/api/qa/queue',         qaQueueGet);
app.post('/api/qa/inspect',       qaInspectPost);
app.post('/api/qa/inspect/photo', qaInspectPhotoPost);
app.get( '/api/qa/pending-ncr',   qaPendingNcrGet);
```

---

## 7. Secrets Required

| Secret name | Used by | Notes |
|---|---|---|
| `OWNER_USERNAME` | `ncr/auth/POST.ts` | Master key bypass — same as portal auth |
| `OWNER_PASSCODE` | `ncr/auth/POST.ts` | Master key bypass |
| `COMPLIANCE_RECIPIENTS_1` | `compliance-recipients.ts` | Comma-separated email list OR update the hardcoded addresses in the file |

The `COMPLIANCE_RECIPIENTS_1` secret is read in `compliance-recipients.ts`. On the source site the file has two hardcoded addresses (`admin@shoptracksoft.com`, `Mike@shoptracksoft.com`). Update these for the target client before going live.

---

## 8. Business Logic Reference

### 8.1 NCR 6-Step Workflow

Both `ncr_workflow` (shop) and `rec_ncr_forms` (rec) share the identical step structure:

| Step | Role | Signs | Status after |
|---|---|---|---|
| 1 | Inspector | `step1_signed_by/at` | `currentStep = 2` |
| 2 | Mfg Engineer | `step2_signed_by/at` | `currentStep = 3` |
| 3 | MRB Engineer | `step3_signed_by/at` | `currentStep = 4` |
| 4 | Mfg Plan | `step4_signed_by/at` | `currentStep = 5`, `ncrStatus = 'STEP4_SIGNED'` |
| 5 | Tech (stamp) | `step5_signed_by/at`, `tech_stamp` | `currentStep = 6` |
| 6 | QA (stamp) | `step6_signed_by/at`, `qa_approval_stamp` | `currentStep = 7`, `ncrStatus = 'CLOSED'` → fires compliance email |

Step 6 can also be signed via `POST /api/qa/inspect` (QA Tracker path) with `result = 'APPROVED'` → `CLOSED` or `result = 'REJECTED'` → `REJECTED`.

### 8.2 Sequential Numbering

All numbers are scoped to `(tenantId, year, prefix)`:

| Number | Prefix | Format | Assigned by |
|---|---|---|---|
| Shop NCR | `NCR` | `NCR-26-0001` | `ncr/workflow POST` (server-side) |
| Receiving NCR | `RNCR` | `RNCR-26-0001` | `receiving/log POST` (auto on FAIL) or `receiving/rncr POST` (manual) |
| Receiving Inspection | `RI` | `RI-26-0001` | `receiving/log POST` (every record) |

The `nextNcrNumber()` / `nextRiNumber()` functions in `ncr-sequence.ts` are the single source of truth. They are atomic — no race conditions.

### 8.3 Auto-RNCR on Receiving FAIL

When `POST /api/receiving/log` receives `result = 'FAIL'`:
1. RI# is assigned and the `receiving_log` row is inserted.
2. An RNCR# is assigned via `nextNcrNumber(tenantId, 'RNCR', year)`.
3. A new `ncr_workflow` row is inserted with `source = 'receiving'`, `linkedRiId = String(insertId)`, `currentStep = 1`, `ncrStatus = 'OPEN'`.
4. The `receiving_log` row is back-filled with `rncrNumber`.
5. Response includes `{ record, autoNcr: { id, ncrNumber } }`.

HOLD result: no auto-RNCR. The frontend shows a manual "Open RNCR" panel that calls `POST /api/receiving/rncr`.

### 8.4 Supersession

A superseded NCR can spawn a new one via `POST /api/ncr/workflow/:id/supersede`:
- Original: `ncrStatus = 'SUPERSEDED'`, `supersededBy = newNumber`
- New: `supersedes = originalNumber`, `currentStep = 1`, `ncrStatus = 'OPEN'`
- The new NCR number must be passed by the caller (pre-fetched from `/api/ncr/next-number`).

### 8.5 QA Queue Sources

`GET /api/qa/queue` returns a unified array from 4 sources:

| Source | Table | Filter |
|---|---|---|
| `TASK` | `task_timesheets` | `status = 'COMPLETE'` AND `qa_status = 'PENDING_QA'` |
| `WO_STEP` | `wo_tracker` | `status = 'COMPLETE'` AND `qa_status = 'PENDING_QA'` |
| `NCR` | `ncr_workflow` | `current_step = 6` AND `ncr_status ≠ 'CLOSED'` |
| `REC_NCR` | `rec_ncr_forms` | `current_step = 6` AND `ncr_status ≠ 'CLOSED'` |

### 8.6 Compliance Email

Sent automatically on two paths:
1. `PUT /api/ncr/workflow/:id/sign` — when `step = 6` (direct workflow sign-off)
2. `POST /api/qa/inspect` — when `inspectionType = 'NCR'` or `'REC_NCR'` (QA Tracker path)

Both paths call `sendNcrClosureEmail()` as a non-fatal `void` — email failure never blocks the sign/inspect response.

On-demand email (any step) is available via `POST /api/ncr/workflow/:id/email` with `mode: 'step4'` (sections 1–4 summary) or `mode: 'step6'` (full closed record).

### 8.7 NCR Auth Roles

`POST /api/ncr/auth` allows these roles only:
```
inspector | manufacturing_engineer | mrb_engineer | qa | admin
```

The `users` table is shared with the portal auth. The NCR module does NOT have its own user table — it reads from the same `users` table as the main portal.

Session is stored in `sessionStorage` under key `ncr_session` as `{ username, role, stampNumber }`.

---

## 9. Content Key Audit

The following content keys are consumed by the frontend pages. Confirm all keys exist in the target site's content JSON files before testing.

### `src/content/pages/ncr.json`
```json
{
  "pageTitle": "NCR Workflow",
  "tabShop": "Shop NCR",
  "tabRec": "Receiving NCR"
}
```
Used in: `src/pages/ncr.tsx` — `ncrContent.pageTitle`, `ncrContent.tabShop`, `ncrContent.tabRec`

### `src/content/pages/receiving.json`
Used in: `src/pages/receiving.tsx` — `receiving.meta.pageTitle`, `receiving.meta.brandLabel`

Verify the full key list by running:
```bash
grep -n 'receiving\.' src/pages/receiving.tsx
```

### `src/content/pages/qa_tracker.json`
Used in: `src/pages/qa-tracker.tsx`

Verify:
```bash
grep -n 'qa_tracker\.' src/pages/qa-tracker.tsx
```

---

## 10. Migration Startup Hooks

On the source site, three migration functions run at server startup in `entry.ts`:

```ts
import { migrateReceiving }    from './db/migrate-receiving.js';
import { migrateNcr }          from './db/migrate-ncr.js';
import { migrateNcrSequences } from './db/migrate-ncr-sequences.js';
```

These are MySQL-specific `CREATE TABLE IF NOT EXISTS` guards. On the PostgreSQL site, **do not copy these files**. Run the `CREATE TABLE` statements from Section 3 directly against the Neon database once, then remove any startup migration calls for these tables.

---

## 11. 14-Step Port Checklist

- [ ] 1. Create all 5 tables in Neon (Section 3) — confirm with `\dt` in psql
- [ ] 2. Add Drizzle schema definitions to `src/server/db/schema.ts`
- [ ] 3. Rewrite `ncr-sequence.ts` with PostgreSQL `ON CONFLICT … RETURNING` (Section 5.1)
- [ ] 4. Copy all frontend files verbatim (Section 2 — Frontend)
- [ ] 5. Copy all backend handler files (Section 2 — Backend)
- [ ] 6. Apply `insertId → returning()` in `receiving/log/POST.ts` (Section 5.2)
- [ ] 7. Apply `insertId → returning()` in `ncr/workflow/POST.ts` (Section 5.3)
- [ ] 8. Apply `insertId → returning()` in `ncr/workflow/[id]/supersede/POST.ts` (Section 5.4)
- [ ] 9. Replace `getNextRncrNumber()` in `receiving/rncr/POST.ts` (Section 5.5)
- [ ] 10. Remove legacy log sync block from `ncr/workflow/[id]/sign/PUT.ts` (Section 5.6)
- [ ] 11. Replace `ncr/next-number/GET.ts` handler body (Section 5.7)
- [ ] 12. Register all routes in `entry.ts` (Section 6)
- [ ] 13. Set `OWNER_USERNAME`, `OWNER_PASSCODE`, and compliance email addresses (Section 7)
- [ ] 14. Smoke test: login → create shop NCR → sign all 6 steps → verify CLOSED status and compliance email received

---

## 12. Key Differences vs. WO Module Port

| Concern | WO Module | NCR Module |
|---|---|---|
| Sequential numbering | `wo_mfg_counter` table (single counter) | `ncr_sequences` table (multi-key: tenant × year × prefix) |
| Atomic counter syntax | `INSERT … ON DUPLICATE KEY UPDATE` | Same — rewrite to `ON CONFLICT DO UPDATE … RETURNING` |
| Legacy table sync | None | Step 6 sign syncs to `ncr_log` / `rec_ncr_log` — **remove entirely** on PG site |
| Auto-record creation | None | FAIL receiving log auto-creates RNCR in `ncr_workflow` |
| Auth table | Own `wo_template_session` key | Shared `users` table (same as portal) |
| `insertId` occurrences | 2 (WO create, MFG counter) | 5 (NCR create ×2, supersede ×2, receiving log) |
