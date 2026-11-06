import { useState } from 'react';
import { ChevronDown, ChevronRight, BookOpen } from 'lucide-react';
import { NEW_SECTIONS, type InstructionSection } from './InstructionsTabNewSections';

// ── Types ──────────────────────────────────────────────────────────────────────
type Section = InstructionSection;

interface InstructionsTabProps {
  adminRole?: string; // retained for future use
}

// ── All instruction sections ───────────────────────────────────────────────────
const SECTIONS: Section[] = [
  {
    id: 'onboarding',
    title: 'CSV Import Workflow — Client Onboarding',
    subtitle: 'Run imports in this exact order every time. Aircraft and Tasks must be first — all other files reference them. Out-of-order imports will cause reference errors.',
    steps: [
      {
        label: 'Step 1 — Receive the completed CSV files from the client',
        detail: 'The client will reply to the data request email with up to 9 core CSV files attached (Aircraft, Tasks, Users, Inventory, Task Planning, WO & Rev, Tooling Certs, Employee Training, and optionally Delivery Dates). Save them to a folder on your computer before proceeding. KPI baseline files (workforce-baseline, safety-baseline) are separate optional imports run after the core 9 — see the KPI Baseline Import section. The Delivery Dates file (Step 10) is optional — only needed if contracted delivery dates are being tracked.'
      },
      {
        label: 'Step 2 — Import Aircraft first',
        detail: 'Go to the Bulk Import tab. Click the ✈ Aircraft button, upload 1-aircraft.csv, review the preview, and click Import. All other files reference aircraft serial numbers — this must go in first.'
      },
      {
        label: 'Step 3 — Import Tasks second',
        detail: 'Click the 📋 Tasks button, upload 2-tasks.csv, and import. Task numbers are referenced by Task Planning and Employee Training files.'
      },
      {
        label: 'Step 4 — Import Users',
        detail: 'Click 👤 Users, upload 3-users.csv. Existing usernames are skipped automatically. New users are created with bcrypt-hashed passcodes.'
      },
      {
        label: 'Step 5 — Import Inventory',
        detail: 'Click 📦 Inventory, upload 4-inventory.csv. Existing aircraft + kit combinations are skipped. Status and stock are managed by the Inventory Tracker after import.'
      },
      {
        label: 'Step 6 — Import Task Planning',
        detail: 'Click 📊 Task Planning, upload 5-task-planning.csv. Only planned baselines are loaded — actual hours and productivity are tracked by the system.'
      },
      {
        label: 'Step 7 — Import WO & Rev',
        detail: 'Click 🔩 WO & Rev, upload 6-wo-rev.csv. WO numbers, revision levels, planned hours, and team assignments are set here; actuals are tracked by the system.'
      },
      {
        label: 'Step 8 — Import Tooling Certs',
        detail: 'Click 🔧 Tooling Certs, upload 7-tooling-certs.csv. Existing tool IDs are updated; new ones are inserted.'
      },
      {
        label: 'Step 9 — Import Employee Training',
        detail: 'Click 🎓 Employee Training, upload 8-employee-training.csv. Existing training IDs are updated; new records are inserted.'
      },
      {
        label: 'Step 10 — Import Delivery Dates (optional)',
        detail: 'If the client provided contracted delivery dates, click 📅 Delivery Dates, upload 9-delivery-dates.csv. Aircraft must already be registered from Step 2. Date format: MM-DD-YYYY. This step can be run any time — it is not required to complete the onboarding.'
      },
      {
        label: 'Step 11 — Verify using the Registry panels',
        detail: 'After all imports, go to the Bulk Import tab and scroll down to the Registry panels. Use the search and refresh controls in each panel to confirm the data loaded correctly before handing the workspace over to the client.'
      }
    ],
    footer: 'Aircraft and Tasks must always be imported before any other file. If a client sends updated files later, re-import only the files that changed — existing records are skipped or updated safely. Delivery Dates (Step 10) is independent and can be imported or re-imported at any time.'
  },
  {
    id: 'training-ids',
    title: 'Employee Training — Training ID Numbering',
    subtitle: 'System-generated IDs follow the TRN-0001 sequence by default. Clients can supply their own IDs via import. Both paths are supported in the same file.',
    steps: [
      {
        label: 'Default system-generated IDs',
        detail: 'When adding a training record through the Planning module (single or bulk mode), the system automatically assigns the next available ID in the sequence — TRN-0001, TRN-0002, and so on. The counter picks up from the highest existing TRN-NNNN number for the tenant, so IDs never repeat or reset. No manual entry is required.'
      },
      {
        label: 'Changing the ID prefix',
        detail: 'The default prefix is TRN, but it can be changed to match a client\'s own numbering scheme. In the Planning module → Employee Training tab, look for the "ID PREFIX" field in the blue bar at the top of the Add form. Change it to any combination of letters, numbers, and hyphens (e.g. ABC, CLIENT-1, 2024). The "NEXT ID →" preview updates live to show exactly what the next generated ID will be. The prefix is per-session — it resets to TRN when the page reloads.'
      },
      {
        label: 'How bulk mode assigns IDs',
        detail: 'In bulk mode, one training record is created per selected task. The system fetches a block of sequential IDs in a single call — one per task — so all records in the batch are numbered consecutively (e.g. TRN-0005 through TRN-0011 for 7 tasks). The ID range preview in the blue bar shows the full range before you submit. No gaps are left between records in the same batch.'
      },
      {
        label: 'Excel import — client provides their own IDs',
        detail: 'If the client\'s import spreadsheet includes a trainingId column with their own ID values, those values are used exactly as provided. The system does not override or reformat them. This is the correct path when a client has an existing training record numbering system they want to preserve (e.g. from a previous platform or paper-based system).'
      },
      {
        label: 'Excel import — trainingId column is blank or missing',
        detail: 'If the trainingId column is left blank or the column is not present in the spreadsheet at all, the system automatically generates TRN-NNNN IDs for those rows — picking up from the current highest TRN number for the tenant. Within a single import batch, IDs are assigned consecutively so no gaps appear between imported records. This means a client can submit a spreadsheet with no ID column at all and the system handles numbering entirely.'
      },
      {
        label: 'Mixing client IDs and system IDs in the same import',
        detail: 'A single import file can have some rows with a trainingId filled in and other rows with it blank. Rows with a value use that value; rows without a value get a system-generated TRN-NNNN ID. The two sets do not interfere with each other. This is useful when a client is migrating partial records — they can include their legacy IDs for historical records and let the system number the new ones.'
      },
      {
        label: 'Duplicate ID handling',
        detail: 'Training IDs are unique per tenant. If an import row contains a trainingId that already exists in the system for that tenant, the existing record is updated (upsert) — not duplicated. If a system-generated ID would collide with an existing record (which should not happen in normal use), the import will return an error for that row. Check the import result summary for any error rows after each import.'
      },
      {
        label: 'Editing a Training ID after the fact',
        detail: 'Training IDs can be edited on individual records from the Employee Training table in the Planning module. Click the edit icon on any row, update the Training ID field, and save. This is an admin-level action — use it only to correct a data entry error or align a record with a client\'s external system. Changing an ID does not affect any other records.'
      }
    ],
    footer: 'The TRN prefix and four-digit zero-padded format (TRN-0001) is the ShopTrack 360 default. Clients who have their own numbering convention should provide their IDs in the import spreadsheet. If they do not, TRN-NNNN is assigned automatically and is fully compliant with AS9100 traceability requirements.'
  },
  {
    id: 'onboarding-phases',
    title: 'Phase-by-Phase Onboarding Overview',
    subtitle: 'Five sequential phases from empty tenant workspace to live production environment. Each phase has a defined entry and exit condition — do not advance until the current phase is complete.',
    steps: [
      {
        label: 'Phase 1 — Pre-Onboarding (No client data yet)',
        detail: 'The tenant workspace exists but is empty. There are no users, no stamp numbers, and no training records. Nothing can be pre-populated at this stage because the client\'s employee roster is not yet known. The workspace is ready to receive data but should not be handed to the client yet. Exit condition: templates have been prepared and are ready to send.'
      },
      {
        label: 'Phase 2 — Template Distribution',
        detail: 'Send the client the protected Excel/CSV import templates. The client fills in their employee roster (stamp numbers, names, roles), tooling certifications, training qualifications, task planning baselines, WO & Rev data, and any other module data. This completed set of templates is the source of truth for the initial population. Exit condition: client has returned all completed template files.'
      },
      {
        label: 'Phase 3 — Bulk Import (The seeding event)',
        detail: 'Run the imports through Admin → Import tab in the correct order (see the CSV Import Workflow section above). This populates: the users table (stamp numbers, names, roles), employee training records (which feed the training hard block on clock-in), tooling cert records (which feed the tooling-cert module), and all other module data included in the templates. Once this step completes, stamp numbers are immediately active — trained employees can clock in and untrained ones are blocked in real time. No additional activation step is needed. If the client has historical KPI data (workforce events, safety events), run the optional workforce-baseline and safety-baseline imports after the core 9 — see the KPI Baseline Import section. Exit condition: all 9 core registry panels verified clean.'
      },
      {
        label: 'Phase 4 — Baseline Snapshot',
        detail: 'Once the initial data is clean and verified through the registry panels, take the baseline snapshot from the Admin Panel. This locks the planning baseline as a write-once reference point. Everything recorded after this point is a delta from baseline — actual hours, rework, NCRs, and productivity are all measured against it. Exit condition: baseline snapshot confirmed and saved. This step is irreversible — do not take the snapshot until the data is correct.'
      },
      {
        label: 'Phase 5 — Ongoing User Management (Post-baseline)',
        detail: 'All adds, edits, deactivations, and deletions to the user registry happen through Admin → Users tab — not through bulk import. The audit log captures every change with a timestamp and the identity of who made it. Training and tooling cert updates follow the same path: through the Admin panel (Planning tab for training, Import tab for bulk cert updates). Bulk import remains available for large data corrections but is not the primary tool for day-to-day changes after baseline.'
      },
      {
        label: 'User management options post-baseline',
        detail: 'Two distinct actions are available for users after baseline. Deactivate (Users tab → toggle inactive): the user cannot log in, but all their timesheet history is preserved and attributed to them. This is the correct action for terminated employees or suspended access — it is reversible. Hard delete (Records tab → User Registry → type username to confirm): permanently removes the row from the users table. Use this only for test accounts or data entry errors — never for real employees with timesheet history, as their records will lose the user reference.'
      },
      {
        label: 'Stamp number activation — how it works',
        detail: 'Stamp numbers become active the moment the users table row is created — either via bulk import or via Admin → Users tab → Add User. There is no separate activation step. The training hard block on clock-in checks the employee_training table against the stamp number in real time at every clock-in attempt. If a training record exists and is active for that stamp number and task, the employee is allowed through. If not, the clock-in returns HTTP 403 NOT_QUALIFIED. Admin, system, and owner roles bypass this check entirely.'
      }
    ],
    footer: 'The five-phase model is sequential — each phase depends on the previous one being complete. Phase 3 (bulk import) is the single most critical step: it seeds all the reference data that every other module depends on. Phase 4 (baseline snapshot) is write-once and irreversible — verify the data thoroughly before taking it.'
  },
  {
    id: 'qa-photo',
    title: 'QA Inspection — Approval Photo Capture & Manager Access',
    subtitle: 'Photo capture is optional and only available on APPROVED results. All photos are stored persistently and accessible to managers through the QA Activities report.',
    steps: [
      {
        label: 'Step 1 — Open the QA Tracker and select an aircraft S/N',
        detail: 'Navigate to the QA Tracker module from the Workspace Hub. Select the aircraft S/N you are inspecting from the list.'
      },
      {
        label: 'Step 2 — Fill out the inspection form',
        detail: 'Enter your inspector name, stamp number, and inspection type. Select the inspection result.'
      },
      {
        label: 'Step 3 — Set the result to APPROVED to reveal the photo section',
        detail: 'When you select APPROVED, an optional "Approval Photo" section slides into view below the result field. If the result is not APPROVED, no photo section appears.'
      },
      {
        label: 'Step 4 — Capture or attach a photo (optional)',
        detail: 'Tap "Take Photo / Choose File." On mobile, this opens your device camera (rear-facing by default). On desktop, it opens a file picker. Select or capture your approval photo.'
      },
      {
        label: 'Step 5 — Review the preview and remove if needed',
        detail: 'A 72×72 thumbnail preview appears immediately. If you want a different photo, tap the red × Remove button to clear it and choose again.'
      },
      {
        label: 'Step 6 — Submit the inspection',
        detail: 'Tap Submit Inspection. If a photo is attached, the button shows "Uploading Photo…" first, then "Submitting…". Both steps complete automatically — do not close the modal during upload.'
      },
      {
        label: 'Where photos are stored',
        detail: 'Photos are saved to persistent server storage at /shared-storage/public/assets/qa-photos/ using a unique filename (UUID). The file survives server restarts and deployments. The photo URL is saved directly on the inspection record in the database — the two are always linked.'
      },
      {
        label: 'Step 7 — View the photo in the QA Activities report (inspector & manager)',
        detail: 'After submission, the inspection appears in the QA Activities report under Reports. The Photo column shows a 36×36 thumbnail for any inspection that has a photo attached. Click the thumbnail to open the full-size image in a new browser tab. Inspections without a photo show a dash in that column.'
      },
      {
        label: 'Manager access — how to find a specific photo',
        detail: 'Managers access QA photos through the QA Activities report (Reports → QA Activities). Filter by aircraft S/N, task number, or date range to locate the inspection. The thumbnail is visible directly in the table row — no separate photo viewer or download step is needed. Clicking the thumbnail opens the full-size image in a new tab, which can be saved or shared from there.'
      },
      {
        label: 'Direct photo URL',
        detail: 'Every photo has a permanent web-accessible URL in the format /airo-assets/uploads/qa-photos/{unique-id}.jpg. This URL is stored on the inspection record and can be copied from the browser address bar when the full-size image is open. It remains valid as long as the server storage is intact.'
      }
    ],
    footer: 'Photos are stored persistently on the server and are always accessible from the QA Activities report. There is no separate photo gallery — all photos are viewed in context of their inspection record. Maximum photo size is 8 MB.'
  },
  {
    id: 'user-roles',
    title: 'User Roles & Module Access',
    subtitle: 'Eight distinct roles control module access, data visibility, and Admin Panel permissions. Roles are assigned at import or via the Users tab — one role per user.',
    steps: [
      {
        label: 'owner — Master key login only',
        detail: 'Full Admin Panel access including System Status and Owner Credentials. Cannot be created via CSV import — set via OWNER_USERNAME / OWNER_PASSCODE secrets.'
      },
      {
        label: 'admin / system — Full workspace + Admin Panel',
        detail: 'Access to all workspace modules and the full Admin Panel, except System Status and Owner Credentials. Includes the KPI Data tab (for logging workforce and safety events) and the Product Lines tab (for managing product line definitions). Suitable for internal managers and system administrators.'
      },
      {
        label: 'helpdesk — Read-only workspace + Support KB',
        detail: 'Can view workspace data and access the Support tab in the Admin Panel. Cannot create, edit, or delete any records.'
      },
      {
        label: 'tech — Task timesheets and task module',
        detail: 'Access to the task timesheet entry module. Can log hours, mark rework, and view their own task assignments. Multiple techs can clock in on the same task simultaneously (standard task, Shop NCR, Rec NCR, or WO). When the first tech clocks out with status COMPLETE, all other techs still open on that same task are automatically clocked out at the same timestamp — their hours are captured in full. The frontend shows a notice confirming how many other techs were clocked out.'
      },
      {
        label: 'qa — QA Tracker module',
        detail: 'Access to the QA Tracker. Can submit inspections, capture approval photos, and view QA Live Data.'
      },
      {
        label: 'receiving — Receiving Inspection module',
        detail: 'Access to the Receiving Inspection module (Stage 1 of inventory workflow). Can log incoming parts and flag NCRs.'
      },
      {
        label: 'stockroom — Stockroom movement module',
        detail: 'Access to the Stockroom module (Stage 2 of inventory workflow). Can log kit movements and update stock status.'
      },
      {
        label: 'kiosk — Shared device gateway credential',
        detail: 'Opens and holds the workspace open on a shared floor device — no module access on its own. The kiosk credential logs in at the gateway and keeps the workspace visible all day. Each individual worker then does their own second login at the module level (Task Timesheet, QA Tracker, etc.) using their own username and passcode. The kiosk role has no stamp number and no badge number. Module sessions clear immediately when the worker navigates away, so the next person must re-login. See the "Kiosk Mode — Shared Device Setup" section for full setup instructions.'
      },
      {
        label: 'visitor — Read-only access',
        detail: 'Read-only workspace access. Cannot clock in or submit data. Used for client previews and tours.'
      }
    ],
    footer: 'Roles are assigned during CSV import (3-users.csv) or manually in the User Access tab. A user can only hold one role at a time. The kiosk role is the only role that does not grant module access directly — it is a gateway-only credential for shared devices.'
  },
  {
    id: 'biometric-login',
    title: 'Biometric Login — Face ID / Touch ID (Passkey)',
    subtitle: 'Register a device passkey after your first normal login. Subsequent logins use Face ID or Touch ID — no passcode required.',
    steps: [
      {
        label: 'Step 1 — Log in normally with your Workspace ID and passcode',
        detail: 'Biometric registration requires an active portal session. Log in with your passcode first before registering a passkey.'
      },
      {
        label: 'Step 2 — Click "Register Passkey" in the workspace header',
        detail: 'Once logged in, you will see a "Register Passkey" button in the top-right area of the workspace header (next to Lock Session). Click it to start the registration.'
      },
      {
        label: 'Step 3 — Approve the biometric prompt on your device',
        detail: 'Your device will show a Face ID, Touch ID, or Windows Hello prompt. Approve it to register your passkey. The button will confirm "Passkey Saved" when complete.'
      },
      {
        label: 'Step 4 — Next login: enter your Workspace ID, then tap "Use Biometrics"',
        detail: 'On your next login, type your Workspace ID. A "Use Biometrics" button will appear automatically below the Authorize button. Tap it and approve the biometric prompt — no passcode needed.'
      },
      {
        label: 'Re-registering a passkey',
        detail: 'Each user can have one passkey at a time. If you register again (e.g. on a new device), the previous passkey is replaced. You can always fall back to your passcode if biometrics are unavailable.'
      }
    ],
    footer: 'Passkeys are device-bound. A passkey registered on your phone will not work on a different device. Each device needs its own registration. The passcode login always remains available as a fallback.'
  },
  {
    id: 'nightly-export',
    title: 'Nightly Compliance Export — AS9100 / FAA Records Retention',
    subtitle: 'All 11 operational tables export automatically at midnight UTC to a 90-day on-platform archive and a compliance email. No manual action required.',
    steps: [
      {
        label: 'What gets exported',
        detail: 'All 11 tracker tables are exported per active tenant: Task Timesheets, Work Orders, QA Inspections, QA Task Approvals, NCR Log, Receiving Inspection, Tooling Certifications, Employee Training, Task Planning, Stockroom Movement, and Inventory Tracker. Each table becomes its own CSV file.'
      },
      {
        label: 'When it runs',
        detail: 'The export fires automatically every night at midnight UTC (5:00 PM Pacific / 8:00 PM Eastern). No manual trigger is needed. The exact next scheduled run time is shown in the System Status tab under "Nightly Compliance Export."'
      },
      {
        label: 'Where files are stored',
        detail: 'Files are written to /private/exports/{tenantId}/YYYY-MM-DD/ on the server. Each nightly run creates a new dated folder containing one CSV per table plus a manifest.json with row counts and a timestamp. The on-platform archive is retained for 90 days — older folders are pruned automatically.'
      },
      {
        label: 'Email delivery',
        detail: 'All 11 CSV files are attached to a single compliance email sent to the address configured in the PLANNING_REPORT_EMAIL secret. The email includes a table-by-table row count summary and the AS9100 / FAA compliance statement. If PLANNING_REPORT_EMAIL is not set, files are still saved to disk — only the email is skipped.'
      },
      {
        label: 'Checking export status in the Admin Panel',
        detail: 'Go to Admin Panel → System Status tab → scroll to the "Nightly Compliance Export" card. It shows: last export date, total records exported, next scheduled run time, number of archived exports on file, and a per-table row count breakdown from the most recent run.'
      },
      {
        label: 'Compliance coverage',
        detail: 'This export satisfies two regulatory requirements: (1) AS9100 Rev D Clause 7.5 — documented information must be protected against loss of integrity and unintended alteration; (2) FAA 14 CFR Part 145 — maintenance records must be retained and retrievable independently of portal availability. Data is never stored in only one place: on-platform archive + off-platform email copy.'
      },
      {
        label: 'What to do if an export is missed',
        detail: 'If the server was restarted or offline at midnight UTC, the export for that night will not run automatically. To recover, contact your system administrator to trigger a manual export run, or verify the next night\'s automatic run completed successfully by checking the System Status card the following morning.'
      }
    ],
    footer: 'The nightly export is fully automatic — no admin action is required to keep it running. The 90-day rolling archive and dual-copy strategy (server + email) are designed to satisfy an FAA or AS9100 audit without any additional manual record-keeping.'
  },
  {
    id: 'audit-ready-statement',
    title: 'Audit-Ready Statement — AS9100 / ITAR Compliance',
    subtitle: 'Verified statement for use in client presentations, RFQs, and compliance documentation. Every claim is backed by a specific implementation in the ShopTrack 360 codebase.',
    steps: [
      {
        label: 'Official Statement (v1.1)',
        detail: 'ShopTrack 360 is built audit-ready from the ground up. We have role-based access control with bcrypt-hashed credentials, session tokens, and account lockout after failed login attempts. Every NCR moves through a locked 6-step workflow with user stamp verification at each step — no step can be signed by an unauthorized role. Task revisions are tracked by serial number with full revision history. Our receiving inspection log captures inspector identity on every entry. The audit log is enforced append-only at the database engine level — no application code, database connection, or privileged user can modify or delete an audit record once written, satisfying tamper-evident record-keeping requirements for AS9100 Section 8.5.2 and ITAR 22 CFR Part 122.\n\nFor continuous resilience and real-time analytical reporting, production tracking data is synchronized via a secure pipeline to a US-based Google BigQuery warehouse, powering live Looker Studio dashboards. Nightly compliance exports deliver a complete 11-table data workbook to designated recipients, with a 90-day rolling on-platform archive.'
      },
      {
        label: 'Role-based access control',
        detail: 'Role gates are enforced on all routes and NCR workflow steps. Each user holds exactly one role (owner, admin, qa, tech, receiving, stockroom, helpdesk, visitor). The NCR workflow enforces specific roles per step — no step can be signed by an unauthorized role.'
      },
      {
        label: 'bcrypt-hashed credentials + account lockout',
        detail: 'All passcodes are hashed with bcrypt at cost factor 12. A startup migration automatically re-hashes any plain-text passcodes found in the database. Account lockout triggers after 5 failed login attempts — the account is locked for 15 minutes.'
      },
      {
        label: 'Audit log — append-only at the database engine level',
        detail: 'The audit_log table has two MySQL BEFORE triggers installed on every server startup: audit_log_no_update and audit_log_no_delete. Both raise SQLSTATE \'45000\' to physically reject any UPDATE or DELETE at the engine level — regardless of which application, connection, or database user attempts it. This is not an application-layer restriction. Triggers are idempotent (DROP IF EXISTS + CREATE) and compatible with MySQL 5.7 and 8.x.'
      },
      {
        label: 'Nightly compliance export — dual-copy strategy',
        detail: 'All 11 tracker tables are exported nightly at midnight UTC to /private/exports/{tenantId}/YYYY-MM-DD/ on the server (90-day rolling archive) AND emailed as a single .xlsx workbook to configured recipients. Data is never stored in only one place. This satisfies AS9100 Rev D Clause 7.5 (documented information integrity) and FAA 14 CFR Part 145 (maintenance records retention).'
      },
      {
        label: 'Important — AS9100 / ITAR certification note',
        detail: 'This statement accurately describes the tamper-evident record-keeping and access control capabilities of the ShopTrack 360 platform. A full AS9100 or ITAR compliance certification requires a qualified third-party auditor and covers organizational processes beyond software alone. Do not represent the platform itself as AS9100 or ITAR certified — represent it as audit-ready and designed to satisfy those requirements.'
      }
    ],
    footer: 'Statement version 1.1 — verified against codebase October 2026. Update this section any time a compliance-relevant feature changes.'
  },
  {
    id: 'user-registry-admin',
    title: 'User Registry — Add, Edit, Reset & Manage Users',
    subtitle: 'Primary tool for managing portal accounts: add users, edit records, reset passcodes, toggle active status, and control per-module access through the Module Access Matrix.',
    steps: [
      {
        label: 'Opening the User Registry',
        detail: 'Go to Admin Panel → Users tab. The User Registry section appears at the top. Use the "+ Add User" button to expand the add form, and "▼ Show List" to expand the user table. Both panels are collapsed by default to keep the view clean.'
      },
      {
        label: 'Adding a new user',
        detail: 'Click "+ Add User" to expand the form. Fill in Username (required), Badge Number (required for all roles except Visitor and System), Stamp Number (required only for Tech and Inspector roles), Passcode (required), and Role. Click "+ Add User" to save. The new user appears at the top of the list (newest first). Passcodes are bcrypt-hashed at cost factor 12 — they are never stored in plain text.'
      },
      {
        label: 'Badge and stamp number rules',
        detail: 'Badge Number is required for all roles except Visitor and System — those roles have no badge number. Stamp Number is required only for Tech and Inspector roles. For all other roles, the Stamp # field is visible but dimmed — leave it blank. If you enter a stamp number for a non-Tech/Inspector role, it will be saved but is not used by any module gate.'
      },
      {
        label: 'Editing a user record',
        detail: 'In the user table, click "Edit" on any row. The row switches to inline edit mode — you can update Username, Badge #, Stamp #, and Role directly in the table. Passcode cannot be changed from the edit row — use "Reset Passcode" for that. Click "Save" to apply changes or "Cancel" to discard. The table refreshes automatically after a successful save.'
      },
      {
        label: 'Resetting a passcode',
        detail: 'Click "Reset Passcode" on any user row. A modal appears showing the username. Enter a new passcode and confirm it, then click "Reset." The new passcode is bcrypt-hashed and saved immediately. The user can log in with the new passcode right away — no session invalidation is needed.'
      },
      {
        label: 'Activating and deactivating users',
        detail: 'Click "Deactivate" on an active user to prevent them from logging in. The status column changes to Inactive (shown in red). Click "Activate" to restore access. Deactivated users cannot log in but their records and history are preserved. Use this instead of deleting a user when someone leaves temporarily or their access needs to be suspended.'
      },
      {
        label: 'Module Access Matrix — what it controls',
        detail: 'Below the User Registry is the Module Access Matrix. It shows a grid of all non-admin users (rows) against the 6 tracker modules (columns): Task Timesheet, QA Approval Tracker, WO Tracker, NCR Tracker, Actual Hours, and P Planning. Each cell is a toggle — ✓ means the user is approved for that module, ✗ means they are not. Admin, System, and Owner roles bypass the matrix entirely and always have full access.'
      },
      {
        label: 'Toggling module access',
        detail: 'Click any ✓ or ✗ cell in the matrix to flip it. The change saves instantly — there is no Save button. The cell shows a brief "…" spinner while the update is in flight, then refreshes. A user who is toggled off for a module will be denied at the module login gate even if they know the passcode.'
      },
      {
        label: 'How module access interacts with the login gate',
        detail: 'When a user attempts to enter a module, the ModuleLoginGate checks two things: (1) their role is allowed for that module, and (2) their module access row is approved in the matrix. Both must pass. If a user has the right role but their matrix cell is ✗, they see an access denied message. Toggling the cell to ✓ takes effect immediately — no logout or session restart is needed.'
      },
      {
        label: 'System role is hidden from the matrix',
        detail: 'The System role does not appear in the Module Access Matrix. System accounts bypass the matrix entirely and always have full workspace access. Visitor role appears in the matrix but has read-only access — no data entry is permitted.'
      }
    ],
    footer: 'All user changes (add, edit, role change, passcode reset, activate/deactivate) are written to the audit log automatically. Module access toggles are not currently audit-logged — this is a known gap.'
  },
  {
    id: 'kiosk-mode',
    title: 'Kiosk Mode — Shared Device Setup',
    subtitle: 'For clients who need a shared floor device where multiple workers clock in and out throughout the day. One kiosk credential keeps the workspace open; each worker does their own module-level login.',
    steps: [
      {
        label: 'What Kiosk Mode is for',
        detail: 'Kiosk Mode is an optional feature for clients who operate shared workstations or tablets on the shop floor. Instead of each worker logging in and out of the workspace gateway throughout the day, a single kiosk credential keeps the workspace open continuously. Each worker then does their own second login at the module level (Task Timesheet, QA Tracker, etc.) using their own username and passcode — so all records are still attributed to the correct individual. This is entirely opt-in. Clients who do not need shared devices continue using the standard 360 process unchanged.'
      },
      {
        label: 'Step 1 — Create a kiosk user in the User Registry',
        detail: 'Go to Admin Panel → Users tab → "+ Add User." Set Role to "kiosk." Give it a recognizable username (e.g. "kiosk-floor1", "station-a"). Set a passcode that the floor supervisor knows. Leave Badge # and Stamp # blank — the kiosk role does not use them. Click "+ Add User" to save. You can create one kiosk user per device or shared station.'
      },
      {
        label: 'Step 2 — Log in to the gateway with the kiosk credential',
        detail: 'On the shared device, open the workspace and log in with the kiosk username and passcode. The workspace opens normally and stays open. The left rail will show the kiosk username. The device is now in kiosk mode — the workspace will remain visible until someone explicitly logs out.'
      },
      {
        label: 'Step 3 — Workers do their own module-level login',
        detail: 'When a worker approaches the device and taps a module tile (e.g. Task Timesheet), the module login screen appears with a blank username field and an amber "KIOSK — ENTER YOUR USERNAME" label. The worker types their own username and passcode. If their credentials are valid and their role is allowed for that module, they are granted access. All records created in that session are attributed to their username and stamp number — not the kiosk credential.'
      },
      {
        label: 'Step 4 — Worker navigates away to end their session',
        detail: 'When the worker is done, they navigate back to the workspace (e.g. click "← Workspace"). The module session clears immediately — the next person who taps the same module tile will see the blank login screen again. There is no explicit logout step required. If a worker leaves a module open without navigating away, the next person will see the previous session still active — this is a user-training and policy matter, not a system restriction.'
      },
      {
        label: 'Auto-Return to Kiosk setting (Admin → System Settings)',
        detail: 'The "Auto-Return to Kiosk Session After User Logout" toggle in Admin Panel → System Settings controls what happens if someone logs out of the gateway on a kiosk device. OFF (default): after a gateway logout, the device drops to the login screen and the kiosk credential must be re-entered manually. ON: after a gateway logout, the device automatically restores the kiosk workspace — the next worker sees the workspace open and ready without any manual re-login. Toggle this ON for devices that should never show the login screen during operating hours.'
      },
      {
        label: 'What the kiosk role cannot do',
        detail: 'The kiosk credential has no module access on its own. It cannot enter any tracker module, view any data, or perform any operations. It only holds the workspace open at the gateway level. The kiosk role is not shown in the Module Access Matrix and does not appear in any tracker logs. It has no stamp number, no badge number, and no product line assignment.'
      },
      {
        label: 'Named users on their own devices are unaffected',
        detail: 'Kiosk Mode only applies to sessions where the gateway login used a kiosk-role credential. Named users who log in with their own username on their own device see the standard experience — module login pre-fills their username as always. No changes are needed for non-kiosk clients or non-kiosk devices.'
      }
    ],
    footer: 'Kiosk Mode is opt-in and off by default. No existing client sees any change unless their Admin creates a kiosk user and logs in with it. The Auto-Return toggle is also off by default — the current process is always the default.'
  },
  {
    id: 'product-line-workflow',
    title: 'Product Structure — TF-200 & QD-400 Product Lines',
    subtitle: 'Two dedicated Product Structure pages under Planning manage S/N assignment, task Rev control, and baseline records for the TF-200 and QD-400 product lines.',
    steps: [
      {
        label: 'Accessing Product Structure pages',
        detail: 'From the workspace homepage, scroll to the Planning section. Two tiles link to the product structure pages: "TF-200 Prod. Struct." and "QD-400 Prod. Struct." Both require the planner passcode to enter — the same passcode used for the Product Planning module.',
      },
      {
        label: 'Tab 1 — S/N Assignment',
        detail: 'Assign aircraft serial numbers from the registry to the product line. Only S/Ns already registered in the Aircraft Registry can be assigned. After assigning, click ⚡ Baseline to stamp all template tasks for that product line to the S/N. Status shows PENDING until baselined, then BASELINED. A baselined S/N cannot be re-baselined — it is a write-once operation.',
      },
      {
        label: 'Tab 2 — Rev Control',
        detail: 'Select a baselined S/N to view its full task list with current Rev levels. Tasks whose Rev lags behind the master task registry show a ⚠ warning. Click "Update Rev" on any task to record a new Rev level with S/N effectivity — the new Rev applies to that S/N and all higher S/Ns in the product line. The update is logged to the PS Records tab.',
      },
      {
        label: 'Tab 3 — PS Records',
        detail: 'Immutable log of every baseline stamp and Rev change for the product line. Each entry records: event type (baseline or rev_change), S/N, task number, Rev change (from → to), effective S/N, task count, who performed it, and timestamp. This log cannot be edited or deleted — it is the audit trail for product structure changes.',
      },
      {
        label: 'KPI Data tab — Admin Panel',
        detail: 'The Admin Panel has a KPI Data tab (accessible to admin, system, and owner roles). It contains two sections: Workforce Events log and Safety Events log. Each section has a "Log Event" form for entering individual events (new hires, separations, recordable incidents, near misses, etc.) and a scrollable history table. This is the ongoing entry path after the initial KPI baseline import is complete.',
      },
    ],
    footer: 'Product Structure pages are product-line-scoped — TF-200 data is completely separate from QD-400 data. The planner passcode is shared between the Product Planning module and both Product Structure pages.',
  },
  {
    id: 'registry-panels',
    title: 'Registry Panels — Verify & Manage Imported Data',
    subtitle: 'Nine read/delete panels at the bottom of the Bulk Import tab. Use these after every import to confirm data loaded correctly. New records are created via CSV import only.',
    steps: [
      {
        label: '✈ Aircraft Registry',
        detail: 'Shows: S/N, Model, Active status. Searchable by S/N or model. Delete triggers a two-step confirmation warning — any tasks, planning rows, or inventory linked to that S/N will lose their reference. New aircraft are added via the ✈ Aircraft import mode only.'
      },
      {
        label: '📋 Task Registry',
        detail: 'Shows: Task #, Rev Level, Description, Active status. Searchable by task number, rev level, or description. Use this to confirm all task numbers from 2-tasks.csv loaded correctly before importing Task Planning or Employee Training.'
      },
      {
        label: '👤 User Registry',
        detail: 'Shows: Username, Badge #, Stamp #, Role, Active status. Searchable by username, badge number, or role. Use this to verify users from 3-users.csv and confirm roles were assigned correctly.'
      },
      {
        label: '📦 Inventory Registry',
        detail: 'Shows: S/N, Item Name, Kit/Part #, PO #, Status, Stock. Searchable by S/N, item name, part number, or PO number. Use this to confirm inventory records from 4-inventory.csv loaded against the correct aircraft S/Ns.'
      },
      {
        label: '📅 Task Planning Registry',
        detail: 'Shows: Task #, Rev, Team, Planned Hours, Status. Filter by S/N using the search box. Rev reflects the rev level assigned at baseline import for that aircraft — it does not auto-update when the master task rev changes. Use this to confirm planned baselines from 5-task-planning.csv loaded correctly. Actual hours and productivity are tracked by the system — not set here.'
      },
      {
        label: '🔩 WO & Rev Registry',
        detail: 'Shows: WO #, Rev, Team, S/N, Actual Hours, Planned Hours. Searchable by WO number or S/N. Use this to confirm WO & Rev baselines from 6-wo-rev.csv. Actual hours are tracked by the system after import.'
      },
      {
        label: '🔧 Tooling Certifications Registry',
        detail: 'Shows: Tool ID, Tool Name, Cert Date, Expiry Date, Certified By, Active status. Searchable by tool ID, tool name, or certified by. Use this to confirm tooling cert records from 7-tooling-certs.csv. Existing tool IDs are updated on re-import; new ones are inserted.'
      },
      {
        label: '🎓 Employee Training Registry',
        detail: 'Shows: Training ID, Employee Name, Badge #, Training Type, Task #, Completion Date, Expiry Date. Searchable by employee name, badge number, training type, or task number. Use this to confirm training records from 8-employee-training.csv. Existing training IDs are updated on re-import.'
      },
      {
        label: '📅 Delivery Dates Registry',
        detail: 'Shows: S/N, Promise Delivery Date. Searchable by S/N. Use this to confirm contracted delivery dates from 9-delivery-dates.csv. Aircraft must already be registered before delivery dates can be set. Re-importing updates the date on existing aircraft.'
      }
    ],
    footer: 'All deletes are permanent and cannot be undone from the UI. Always verify all 9 registry panels after a full client onboarding import before handing the workspace over to the client.'
  },
  {
    id: 'owner-credentials',
    title: 'Owner Credentials & Platform Recovery',
    subtitle: 'The owner role is the master recovery key. It bypasses all tenant-level access controls and is the only role that can access System Status and Owner Credentials in the Admin Panel.',
    steps: [
      {
        label: 'Owner credentials are set via secrets — not CSV import',
        detail: 'The owner username and passcode are configured through OWNER_USERNAME and OWNER_PASSCODE in the platform secrets manager. They cannot be created, changed, or deleted through the Admin Panel UI or any CSV import. To rotate credentials, update the secrets directly.'
      },
      {
        label: 'What the owner role can access',
        detail: 'The owner role has full access to every tab in the Admin Panel — including System Status, Owner Credentials, Tenants, and all operational tabs. It is the only role that can view the System Status tab and the Owner Credentials section. Admin and system roles cannot access these areas.'
      },
      {
        label: 'Owner as a recovery mechanism',
        detail: 'The owner login remains accessible even if the database is unavailable or all admin accounts are locked out. It is validated against the OWNER_USERNAME and OWNER_PASSCODE secrets directly — not against the users table. Use it to recover access when normal admin login is not possible.'
      },
      {
        label: 'Audit log behavior for owner actions',
        detail: 'Owner actions are written to the audit log with the owner username. The audit log is append-only at the database engine level — owner actions cannot be deleted or modified after the fact, the same as all other roles.'
      },
      {
        label: 'Rotating the owner passcode',
        detail: 'To change the owner passcode, update the OWNER_PASSCODE secret in the platform secrets manager. The change takes effect immediately on the next login attempt — no server restart is required. The previous passcode is invalidated as soon as the secret is updated.'
      }
    ],
    footer: 'The owner role is a recovery mechanism as much as an access tier. Keep the credentials in a secure location outside the platform. Do not share the owner passcode with client admins — they should use admin or system roles instead.'
  },
  {
    id: 'module-overview-link',
    title: 'Module Overview — How-To Guides for Every Module',
    subtitle: 'Step-by-step how-to guides for every tracker and module in ShopTrack 360. Gated to admin and helpdesk roles.',
    steps: [
      {
        label: 'Access the Module Overview',
        detail: 'Navigate to /support-kb from the workspace. The Module Overview is available to admin and helpdesk roles only. It contains detailed how-to guides for every module — Task Timesheet, WO Tracker, QA Tracker, NCR Process, Planning, Inventory, and more.'
      },
      {
        label: 'Use it for onboarding and training',
        detail: 'Share the Module Overview with new admins and helpdesk staff during onboarding. Each section covers the purpose of the module, who uses it, step-by-step instructions, and common troubleshooting tips.'
      }
    ],
    footer: 'For a visual map of how all modules connect and depend on each other, see the System Overview diagram on the Platform Guide page.'
  },
  ...NEW_SECTIONS,
];

// ── Category definitions ───────────────────────────────────────────────────────
interface Category {
  label: string;
  color: string;       // CSS var token, e.g. '--primary'
  sectionIds: string[];
}

const CATEGORIES: Category[] = [
  {
    label: 'Getting Started',
    color: '--primary',
    sectionIds: ['user-roles', 'biometric-login'],
  },
  {
    label: 'Daily Operations',
    color: '--portal-status-green',
    sectionIds: ['qa-photo', 'qa-tracker-guide', 'ncr-workflow'],
  },
  {
    label: 'Planning & Management',
    color: '--portal-status-purple',
    sectionIds: ['kpis-dashboard-guide', 'gdash-pulse-guide'],
  },
  {
    label: 'Administration',
    color: '--portal-status-amber',
    sectionIds: ['user-registry-admin', 'registry-panels', 'product-line-workflow'],
  },
  {
    label: 'Onboarding & Setup',
    color: '--portal-status-cyan',
    sectionIds: ['onboarding', 'onboarding-phases', 'training-ids', 'kpi-baseline-import'],
  },
  {
    label: 'Compliance & Security',
    color: '--portal-status-red',
    sectionIds: ['nightly-export', 'audit-ready-statement'],
  },
  {
    label: 'Module Overview',
    color: '--portal-status-cyan',
    sectionIds: ['module-overview-link'],
  },
  {
    label: 'Owner — Platform Credentials & Recovery',
    color: '--portal-status-rose',
    sectionIds: ['owner-credentials'],
  },
];

// ── Collapsible section ────────────────────────────────────────────────────────
function InstructionSection({ section, accentVar }: { section: Section; accentVar: string }) {
  const [open, setOpen] = useState(false);
  const accent = `hsl(var(${accentVar}))`;

  return (
    <div style={{ background: 'hsl(var(--card))' }}>
      {/* Row trigger */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-3 px-5 py-3 text-left transition-colors"
        style={{ background: open ? `hsl(var(${accentVar}) / 0.06)` : 'transparent' }}>

        {/* Left accent bar */}
        <div
          className="w-0.5 self-stretch rounded-full flex-shrink-0"
          style={{ background: open ? accent : 'hsl(var(--border))' }}
        />

        {/* Title */}
        <div className="flex-1 min-w-0">
          <p className="text-[12.5px] font-semibold leading-snug" style={{ color: 'hsl(var(--foreground))' }}>
            {section.title}
          </p>
          <p className="text-[10.5px] mt-0.5 leading-none" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {section.subtitle.length > 90 ? section.subtitle.slice(0, 90) + '…' : section.subtitle}
          </p>
        </div>

        {/* Chevron */}
        <span className="flex-shrink-0 transition-transform" style={{ color: accent }}>
          {open
            ? <ChevronDown size={14} strokeWidth={2.5} />
            : <ChevronRight size={14} strokeWidth={2} style={{ color: 'hsl(var(--muted-foreground))' }} />}
        </span>
      </button>

      {/* Expanded body */}
      {open && (
        <div
          className="px-5 pb-5 pt-1"
          style={{ borderTop: `1px solid hsl(var(${accentVar}) / 0.12)` }}>

          <p className="text-[11.5px] pt-3 pb-3 leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {section.subtitle}
          </p>

          <ol className="space-y-2">
            {section.steps.map((s, i) => (
              <li
                key={i}
                className="flex gap-3 rounded-md px-3 py-2.5"
                style={{ background: 'hsl(var(--muted) / 0.3)', border: '1px solid hsl(var(--border))' }}>
                {/* Step number pill */}
                <span
                  className="flex-shrink-0 w-5 h-5 rounded-sm flex items-center justify-center text-[9px] font-bold mt-0.5"
                  style={{ background: `hsl(var(${accentVar}) / 0.15)`, color: accent }}>
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-[11.5px] font-semibold mb-0.5 leading-snug" style={{ color: 'hsl(var(--foreground))' }}>
                    {s.label}
                  </p>
                  <p className="text-[11px] leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {s.detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          {section.footer && (
            <div
              className="mt-3 flex gap-2.5 rounded-md px-3 py-2.5"
              style={{ background: `hsl(var(${accentVar}) / 0.06)`, border: `1px solid hsl(var(${accentVar}) / 0.18)` }}>
              <span
                className="flex-shrink-0 text-[9px] font-bold font-mono px-1.5 py-0.5 rounded-sm h-fit mt-0.5 tracking-widest"
                style={{ background: `hsl(var(${accentVar}) / 0.15)`, color: accent }}>
                NOTE
              </span>
              <p className="text-[11px] leading-relaxed" style={{ color: 'hsl(var(--foreground))' }}>
                {section.footer}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Category block ─────────────────────────────────────────────────────────────
function CategoryBlock({ category, sections }: { category: Category; sections: Section[] }) {
  const accent = `hsl(var(${category.color}))`;
  return (
    <div className="overflow-hidden rounded-xl"
      style={{ border: `1px solid hsl(var(${category.color}) / 0.28)` }}>

      {/* Category header bar */}
      <div
        className="flex items-center gap-2.5 px-4 py-2"
        style={{
          background: `hsl(var(${category.color}) / 0.1)`,
          borderBottom: `1px solid hsl(var(${category.color}) / 0.2)`,
        }}>
        <div className="w-[3px] h-3.5 rounded-full flex-shrink-0" style={{ background: accent }} />
        <p
          className="text-[10.5px] font-semibold tracking-[0.18em] uppercase"
          style={{ color: accent, fontFamily: 'var(--font-mono, monospace)' }}>
          {category.label}
        </p>
        <span
          className="ml-auto text-[9px] font-mono px-1.5 py-0.5 rounded-sm"
          style={{ background: `hsl(var(${category.color}) / 0.12)`, color: `hsl(var(${category.color}) / 0.8)` }}>
          {sections.length} {sections.length === 1 ? 'section' : 'sections'}
        </span>
      </div>

      {/* Sections */}
      {sections.length === 0 ? null : (
        <div className="flex flex-col" style={{ background: 'hsl(var(--card))' }}>
          {sections.map((s, idx) => (
            <div key={s.id} style={idx > 0 ? { borderTop: '1px solid hsl(var(--border))' } : {}}>
              <InstructionSection section={s} accentVar={category.color} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main export ────────────────────────────────────────────────────────────────
export default function InstructionsTab({ adminRole }: InstructionsTabProps) {
  const sectionMap = Object.fromEntries(SECTIONS.map((s) => [s.id, s]));

  return (
    <div className="flex flex-col gap-4 max-w-3xl">

      {/* Page header */}
      <div
        className="flex items-center gap-3 rounded-xl px-4 py-3"
        style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))' }}>
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ background: 'hsl(var(--primary) / 0.12)' }}>
          <BookOpen size={15} style={{ color: 'hsl(var(--primary))' }} />
        </div>
        <div>
          <p className="text-[13px] font-bold leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
            Operations Manual
          </p>
          <p className="text-[10.5px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
            <span style={{ color: 'hsl(var(--accent))' }}>360</span>
            {' '}— Admin &amp; operational reference. Select a category to expand.
          </p>
        </div>
      </div>

      {/* Category blocks */}
      {CATEGORIES.map((cat) => {
        const sections = cat.sectionIds
          .map((id) => sectionMap[id])
          .filter(Boolean) as Section[];
        if (sections.length === 0) return null;
        return <CategoryBlock key={cat.label} category={cat} sections={sections} />;
      })}
    </div>
  );
}
