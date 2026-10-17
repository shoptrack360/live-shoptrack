import { useState } from 'react';

// ── Types ──────────────────────────────────────────────────────────────────────
interface Section {
  id: string;
  icon: string;
  title: string;
  subtitle: string;
  steps: { label: string; detail: string }[];
  footer?: string;
  ownerOnly?: boolean;
}

interface InstructionsTabProps {
  adminRole?: string;
}

// ── All instruction sections ───────────────────────────────────────────────────
const SECTIONS: Section[] = [
  {
    id: 'onboarding',
    icon: '📥',
    title: 'Client Onboarding — CSV Import Workflow',
    subtitle: 'Follow this order every time you onboard a new client. Importing out of order may cause reference errors.',
    steps: [
      {
        label: 'Step 1 — Receive the completed CSV files from the client',
        detail: 'The client will reply to the data request email with up to 9 completed CSV files attached. Save them to a folder on your computer before proceeding. The Delivery Dates file (Step 10) is optional — only needed if contracted delivery dates are being tracked.'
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
    id: 'onboarding-phases',
    icon: '🚀',
    title: 'Client Onboarding — Phase-by-Phase Overview',
    subtitle: 'The five-phase onboarding model covers everything from an empty tenant workspace to a live, fully-seeded production environment. Each phase has a clear entry condition and exit condition — do not advance until the current phase is complete.',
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
        detail: 'Run the imports through Admin → Import tab in the correct order (see the CSV Import Workflow section above). This populates: the users table (stamp numbers, names, roles), employee training records (which feed the training hard block on clock-in), tooling cert records (which feed the tooling-cert module), and all other module data included in the templates. Once this step completes, stamp numbers are immediately active — trained employees can clock in and untrained ones are blocked in real time. No additional activation step is needed. Exit condition: all 9 registry panels verified clean.'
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
    icon: '📸',
    title: 'QA Inspection — Approval Photo Capture, Storage & Manager Access',
    subtitle: 'The photo capture step is optional and only appears when an inspection result is set to APPROVED. Photos are stored on the server and always accessible to managers through the QA Activities report.',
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
    icon: '👥',
    title: 'User Roles & Module Access',
    subtitle: 'Each role controls which modules and features a user can access after login.',
    steps: [
      {
        label: 'owner — Master key login only',
        detail: 'Full Admin Panel access including System Status and Owner Credentials. Cannot be created via CSV import — set via OWNER_USERNAME / OWNER_PASSCODE secrets.'
      },
      {
        label: 'admin / system — Full workspace + Admin Panel',
        detail: 'Access to all workspace modules and the full Admin Panel, except System Status and Owner Credentials. Suitable for internal managers and system administrators.'
      },
      {
        label: 'helpdesk — Read-only workspace + Support KB',
        detail: 'Can view workspace data and access the Support tab in the Admin Panel. Cannot create, edit, or delete any records.'
      },
      {
        label: 'tech — Task timesheets and task module',
        detail: 'Access to the task timesheet entry module. Can log hours, mark rework, and view their own task assignments.'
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
        label: 'visitor — Demo sandbox (session-scoped)',
        detail: 'Full module access but all data is session-scoped and does not persist. Used for demos and client previews. Data resets on logout.'
      }
    ],
    footer: 'Roles are assigned during CSV import (3-users.csv) or manually in the User Access tab. A user can only hold one role at a time.'
  },
  {
    id: 'owner-system-status',
    icon: '🔑',
    title: 'Owner Credentials & System Status Tab',
    subtitle: 'The Owner role is a master-key login that exists outside the database. It is the only role that can access the System Status tab and the SystemStatusGate inside it. Owner credentials are set via server secrets — they cannot be created, edited, or reset from the Admin Panel.',
    steps: [
      {
        label: 'What the Owner role is',
        detail: 'The Owner login is not a database user. It is a master-key bypass controlled by two server secrets: OWNER_USERNAME and OWNER_PASSCODE. When those credentials are entered at the portal login screen, the system returns a session with role: owner. This account is always active regardless of what is in the database — it cannot be deactivated, deleted, or modified from the Admin Panel.'
      },
      {
        label: 'How to log in as Owner',
        detail: 'Go to the portal login screen (the Workspace Hub at /). Enter the OWNER_USERNAME as the Workspace ID and the OWNER_PASSCODE as the passcode. The system will authenticate against the server secrets directly — no database lookup occurs. On success, you are logged in with the owner role and full Admin Panel access.'
      },
      {
        label: 'What the Owner role can access',
        detail: 'Owner has full access to all workspace modules and all Admin Panel tabs, including the System Status tab. The System Status tab is hidden from all other roles — it is only visible when the active session role is owner. Admin and System roles can access all other Admin Panel tabs but cannot see System Status.'
      },
      {
        label: 'Accessing the System Status tab',
        detail: 'Log in as Owner, then go to Admin Panel → System Status tab. The tab only appears in the tab bar when the session role is owner. Inside the tab, a second gate (SystemStatusGate) requires you to enter system credentials before the status dashboard is shown. This is a two-layer check: outer layer = owner session, inner layer = system passcode.'
      },
      {
        label: 'The SystemStatusGate — inner credential check',
        detail: 'Once inside the System Status tab, a credential prompt appears before the dashboard loads. Enter the username and passcode for a system-role account. This is a separate DB user with role: system — it is not the same as the Owner credentials. The gate calls POST /api/admin/admin-auth and accepts admin, system, or owner roles. On success, the full System Status dashboard is revealed.'
      },
      {
        label: 'What System Status shows',
        detail: 'The System Status dashboard displays: server health, database connection status, nightly compliance export status (last run, next scheduled run, per-table row counts, archive count), active tenant information, and environment configuration. It is the primary tool for verifying that the nightly export is running correctly and that all backend services are healthy.'
      },
      {
        label: 'Changing Owner credentials',
        detail: 'Owner credentials are set and changed exclusively through server secrets — OWNER_USERNAME and OWNER_PASSCODE. They cannot be changed from the Admin Panel UI. To update them, go to Settings → Secrets and update the two values. The change takes effect immediately on the next login attempt — no server restart is required. OWNER_USERNAME must be unique and must not match any database admin username.'
      },
      {
        label: 'Security note — Owner credentials',
        detail: 'Because the Owner login bypasses the database entirely, it is not subject to account lockout, rate limiting on failed attempts, or the bcrypt re-hash migration. Treat the OWNER_USERNAME and OWNER_PASSCODE secrets with the same care as a root password. Do not share them with users who only need admin or system access — create a database user with the admin or system role for those cases instead.'
      }
    ],
    footer: 'The Owner role is intentionally outside the database so it remains accessible even if the database is unavailable or all admin accounts are locked out. It is a recovery mechanism as much as an access tier — use it accordingly.',
    ownerOnly: true,
  },
  {
    id: 'biometric-login',
    icon: '🪪',
    title: 'Biometric Login — Face ID / Touch ID (Passkey)',
    subtitle: 'Passkeys let you log in with Face ID or Touch ID instead of typing your passcode. Each user registers their own passkey from their own device after logging in normally.',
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
    icon: '🗄️',
    title: 'Nightly Compliance Export — AS9100 / FAA Records Retention',
    subtitle: 'Every night at midnight UTC, ShopTrack 360 automatically exports all 11 operational tracker tables to CSV, saves them to a 90-day on-platform archive, and emails them to the configured compliance address. No manual action is required — the system runs on its own.',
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
    icon: '🛡️',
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
    icon: '👤',
    title: 'User Registry — Add, Edit, Reset & Manage Users',
    subtitle: 'The User Registry in the Users tab is the primary tool for managing portal accounts. It covers adding new users, editing existing records, resetting passcodes, toggling active status, and controlling per-module access through the Module Access Matrix.',
    steps: [
      {
        label: 'Opening the User Registry',
        detail: 'Go to Admin Panel → Users tab. The User Registry section appears at the top. Use the "+ Add User" button to expand the add form, and "▼ Show List" to expand the user table. Both panels are collapsed by default to keep the view clean.'
      },
      {
        label: 'Adding a new user',
        detail: 'Click "+ Add User" to expand the form. Fill in Username (required), Badge Number (required for all roles except Demo, Visitor, and System), Stamp Number (required only for Tech and Inspector roles), Passcode (required), and Role. Click "+ Add User" to save. The new user appears at the top of the list (newest first). Passcodes are bcrypt-hashed at cost factor 12 — they are never stored in plain text.'
      },
      {
        label: 'Badge and stamp number rules',
        detail: 'Badge Number is required for all roles except Demo, Visitor, and System — those three roles have no badge number. Stamp Number is required only for Tech and Inspector roles. For all other roles, the Stamp # field is visible but dimmed — leave it blank. If you enter a stamp number for a non-Tech/Inspector role, it will be saved but is not used by any module gate.'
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
        detail: 'The System role does not appear in the Module Access Matrix. System accounts bypass the matrix entirely and always have full workspace access. Demo and Visitor roles appear in the matrix but their access is session-scoped — data they create does not persist after logout regardless of matrix state.'
      }
    ],
    footer: 'All user changes (add, edit, role change, passcode reset, activate/deactivate) are written to the audit log automatically. Module access toggles are not currently audit-logged — this is a known gap.'
  },
  {
    id: 'registry-panels',
    icon: '🗂',
    title: 'Registry Panels — Verify & Manage Imported Data',
    subtitle: 'All 9 registry panels live at the bottom of the Bulk Import tab. Each panel lets you search, refresh, and delete records for its data type. Use these after every import to confirm data loaded correctly. All panels are read + delete only — new records are created exclusively via CSV import.',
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
  }
];

// ── Collapsible section ────────────────────────────────────────────────────────
function InstructionSection({ section }: { section: Section }) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className="rounded-lg border overflow-hidden"
      style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--card))' }}>

      {/* Header — full-row tap target */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-4 py-4 text-left gap-3"
        style={{ background: open ? 'hsl(var(--primary) / 0.08)' : 'transparent' }}>

        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xl flex-shrink-0">{section.icon}</span>
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
              {section.title}
            </p>
            <p className="text-xs mt-0.5 leading-snug" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {section.steps.length} steps
            </p>
          </div>
        </div>

        <span
          className="text-sm flex-shrink-0 font-bold px-3 py-1 rounded"
          style={{
            background: open ? 'hsl(var(--primary))' : 'hsl(var(--muted))',
            color: open ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))'
          }}>
          {open ? 'Hide ▲' : 'Show ▼'}
        </span>
      </button>

      {/* Body */}
      {open && (
        <div
          className="px-4 pb-5 border-t"
          style={{ borderColor: 'hsl(var(--primary) / 0.12)' }}>

          <p className="text-sm pt-4 pb-3 leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {section.subtitle}
          </p>

          <ol className="space-y-2">
            {section.steps.map((s, i) => (
              <li
                key={i}
                className="rounded-md p-3"
                style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))' }}>
                <p className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>
                  {s.label}
                </p>
                <p className="text-sm leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {s.detail}
                </p>
              </li>
            ))}
          </ol>

          {section.footer && (
            <div
              className="mt-4 rounded-md px-4 py-3"
              style={{ background: 'hsl(var(--primary) / 0.07)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
              <p className="text-sm leading-relaxed" style={{ color: 'hsl(var(--foreground))' }}>
                <span className="font-bold" style={{ color: 'hsl(var(--primary))' }}>Note: </span>
                {section.footer}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Main export ────────────────────────────────────────────────────────────────
export default function InstructionsTab({ adminRole }: InstructionsTabProps) {
  const visibleSections = SECTIONS.filter((s) => !s.ownerOnly || adminRole === 'owner');
  return (
    <div className="space-y-3 max-w-3xl">
      <p className="text-sm pb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
        All operational guides for <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> admin workflows. Tap any section to expand.
      </p>
      {visibleSections.map((s) => (
        <InstructionSection key={s.id} section={s} />
      ))}
    </div>
  );
}
