/**
 * Additional instruction sections injected into InstructionsTab.
 * Kept in a separate file to avoid apostrophe escaping issues in the main TSX.
 */

export interface InstructionStep {
  label: string;
  detail: string;
}

export interface InstructionSection {
  id: string;
  title: string;
  subtitle: string;
  steps: InstructionStep[];
  footer?: string;
}

export const NEW_SECTIONS: InstructionSection[] = [
  {
    id: 'kpi-baseline-import',
    title: 'KPI Baseline Import \u2014 Workforce & Safety Historical Data',
    subtitle: 'Two additional import modes load historical KPI data for the Workforce Attrition and Safety & OSHA dashboard tabs. These are one-time baseline loads \u2014 ongoing events are entered individually via Admin \u2192 KPI Data.',
    steps: [
      {
        label: 'Workforce Baseline import (workforce-baseline)',
        detail: 'Use this mode to bulk-load historical workforce events (hires, separations, retirements) before the client goes live. Required columns: eventType (new_hire | voluntary | involuntary | retirement | role_change), employeeName, eventDate (MM-DD-YYYY). Optional: badgeNumber, department, notes. Max 2,000 rows per import. This populates the workforce_events table, which drives the Workforce Attrition KPI tab.',
      },
      {
        label: 'Safety Baseline import (safety-baseline)',
        detail: 'Use this mode to bulk-load historical safety and OSHA events before go-live. Required columns: eventType (recordable | lost_time | first_aid | near_miss | training_complete | property_damage), employeeName, eventDate (MM-DD-YYYY). Optional: badgeNumber, description, daysLost, resolved (0 or 1). Max 2,000 rows. This populates the safety_events table, which drives the Safety & OSHA KPI tab.',
      },
      {
        label: 'When to run these imports',
        detail: 'Run workforce-baseline and safety-baseline after the core 9-step onboarding import is complete. They are not required for the platform to function \u2014 the KPI tabs will show live data from day one even with no historical baseline. The baseline imports are only needed if the client wants historical trend data to appear from the start.',
      },
      {
        label: 'Ongoing event entry after go-live',
        detail: 'After the baseline is loaded, do not use bulk import for new events. All ongoing workforce and safety events are entered one at a time through Admin \u2192 KPI Data tab. The KPI Data tab has a Log Event form for each event type and a scrollable history table. Bulk import is for initial data load only.',
      },
      {
        label: 'eventDate format',
        detail: 'Both import modes require dates in MM-DD-YYYY format (e.g. 03-15-2026). The import parser converts this to YYYY-MM-DD for storage. If the client provides dates in a different format, convert them before uploading. Malformed dates will cause that row to be skipped and reported in the import result summary.',
      },
    ],
    footer: 'After running either KPI baseline import, navigate to the KPIs Dashboard \u2192 Workforce Attrition or Safety & OSHA tab to verify the data loaded correctly.',
  },
  {
    id: 'kpi-data-tab',
    title: 'Admin KPI Data Tab — Logging Workforce & Safety Events',
    subtitle: 'The KPI Data tab (Admin → KPI Data) is where ongoing workforce and safety events are entered after go-live. Each event is logged individually — bulk import is for initial baseline load only.',
    steps: [
      {
        label: 'Accessing the KPI Data tab',
        detail: 'Log in to the Admin Panel (admin, system, or owner role required). Click the KPI Data tab. The tab has two sub-sections: Workforce Events and Safety Events. Each has a Log Event form at the top and a scrollable history table below.',
      },
      {
        label: 'Logging a Workforce Event',
        detail: 'Required fields: Event Type (new_hire, voluntary, involuntary, retirement, role_change), Employee Name, Event Date (MM-DD-YYYY). Optional fields: Badge Number, Department, Notes. Click Log Event to save. The event is written to the workforce_events table and immediately reflected in the Workforce Attrition KPI tab on the next poll (within 60 seconds).',
      },
      {
        label: 'Workforce event types',
        detail: 'new_hire: a new employee has joined. voluntary: employee resigned voluntarily. involuntary: employee was terminated or laid off. retirement: employee retired. role_change: employee changed role or department (does not affect headcount, but is logged for audit purposes).',
      },
      {
        label: 'Logging a Safety Event',
        detail: 'Required fields: Event Type (recordable, lost_time, first_aid, near_miss, training_complete, property_damage), Employee Name, Event Date (MM-DD-YYYY). Optional fields: Badge Number, Description, Days Lost (for lost_time events), Resolved (checkbox — check when the event has been formally closed). Click Log Event to save. The event is written to the safety_events table and immediately reflected in the Safety & OSHA KPI tab.',
      },
      {
        label: 'Safety event types',
        detail: 'recordable: an OSHA-recordable injury or illness. lost_time: a recordable that resulted in days away from work (enter Days Lost). first_aid: a minor injury treated with first aid only — not OSHA-recordable. near_miss: a close call with no injury. training_complete: a safety training session was completed (increments Training Completions YTD). property_damage: equipment or facility damage with no injury.',
      },
      {
        label: 'Deleting an event',
        detail: 'Each row in the history table has a delete button (trash icon). Deleting an event is permanent and immediately removes it from the KPI calculations. Use this only to correct data entry errors — not to remove legitimate events.',
      },
      {
        label: 'When to use bulk import instead',
        detail: 'The KPI Data tab is for ongoing event entry after go-live. If you need to load historical data (e.g. the past 12 months of hires and separations before the client went live), use the workforce-baseline or safety-baseline bulk import modes in the Import tab instead. See the KPI Baseline Import section for details.',
      },
    ],
    footer: 'All KPI Data tab entries are tenant-scoped. Events entered for one tenant are never visible to another. The history table shows the 100 most recent events; older events are retained in the database and still count toward KPI calculations.',
  },
  {
    id: 'ncr-workflow',
    title: 'NCR Workflow \u2014 Shop NCR & Receiving NCR',
    subtitle: 'Two types of Non-Conformance Reports: Shop NCR (manufacturing defects) and Receiving NCR (incoming parts). Both follow a locked 6-step workflow with named signatories at each step.',
    steps: [
      {
        label: 'Shop NCR vs Receiving NCR',
        detail: 'Shop NCRs (NCR-XXXX) are opened for defects found during manufacturing or assembly. Receiving NCRs (RNCR-XXXX) are opened for defects found on incoming parts during receiving inspection. Both types follow the same 6-step workflow but are tracked in separate tables and use separate number sequences.',
      },
      {
        label: 'Step 1 \u2014 Initiation',
        detail: 'The NCR is opened with: aircraft S/N, task number, work order (optional), drawing number, kit number, part number, PO number, description of the non-conformance, and the initiating employee name. The NCR is assigned a unique sequential number (NCR-XXXX or RNCR-XXXX) and status is set to OPEN.',
      },
      {
        label: 'Step 2 \u2014 MRB Review',
        detail: 'The Material Review Board engineer reviews the NCR and records their name, date, and disposition (Use As Is, Rework, Scrap, Return to Vendor, etc.). This step must be completed before corrective action can begin.',
      },
      {
        label: 'Step 3 \u2014 Corrective Action Plan',
        detail: 'The written corrective action plan is documented \u2014 what will be done to correct the non-conformance and prevent recurrence. Signed by the responsible party with date.',
      },
      {
        label: 'Step 4 \u2014 Correction Execution',
        detail: 'The corrective action is carried out. Workers can clock NCR hours against an open NCR from the Task Timesheet module (shop-ncr or rec-ncr clock mode). These hours are linked to the NCR number and appear in the Actual Hours report.',
      },
      {
        label: 'Step 5 \u2014 QA Verification',
        detail: 'A QA inspector verifies that the corrective action was completed correctly. Records their name and date. This step confirms the work meets the required standard before closure.',
      },
      {
        label: 'Step 6 \u2014 Closure (QA Inspection)',
        detail: 'The final QA inspection closes the NCR. The inspector submits an APPROVED or REJECTED result through the QA Tracker. APPROVED sets status to CLOSED and triggers a compliance email. REJECTED sets status to REJECTED \u2014 the NCR must be re-addressed and re-inspected. Re-inspection after rejection is fully supported; the QA Tracker allows multiple inspections on the same NCR.',
      },
      {
        label: 'Supersession',
        detail: 'If an NCR needs to be replaced by a new NCR, use the Supersede function. The old NCR is marked VOID and linked to the new NCR. Hours clocked against the old NCR remain attached to it and do not automatically transfer to the superseding NCR.',
      },
      {
        label: 'NCR number sequences and counter seeds',
        detail: 'NCR numbers auto-increment from the higher of: the current MAX in the database, or the ncrCounterSeed set on the tenant. Counter seeds are configured in Admin \u2192 Tenants and allow legacy numbering to continue from where a client\'s previous system left off.',
      },
    ],
    footer: 'NCR closure emails are sent automatically to the configured compliance recipients when Step 6 is completed. The email includes the full NCR summary: aircraft S/N, task, disposition, corrective action, inspector name, and result.',
  },
  {
    id: 'qa-tracker-guide',
    title: 'QA Tracker \u2014 Queue, Search, and Inspection Log',
    subtitle: 'The QA Tracker is where QA inspectors review completed task timesheet rows, submit inspection results, and view inspection history. Three tabs: Queue, Search, Inspection Log.',
    steps: [
      {
        label: 'Queue tab \u2014 pending inspections',
        detail: 'The Queue tab shows all task timesheet rows with qaStatus = PENDING_QA, grouped by aircraft S/N. A row enters the queue automatically when a worker clocks out with status COMPLETE. The inspector selects a row, chooses a result (APPROVED, REJECTED, or CONDITIONAL), optionally adds notes and a photo, and submits.',
      },
      {
        label: 'APPROVED result',
        detail: 'The task row qaStatus is set to APPROVED. The worker\'s next clock-in on the same aircraft+task will not auto-flag rework (unless a prior COMPLETE row exists for a different reason).',
      },
      {
        label: 'REJECTED result',
        detail: 'The task row qaStatus is set to REJECTED. The next time the worker clocks in on the same aircraft+task, the rework toggle is automatically checked. The worker completes the rework and clocks out again \u2014 the new row enters the QA queue for re-inspection.',
      },
      {
        label: 'Re-inspection after rejection',
        detail: 'After a REJECTED result, the worker performs rework and clocks out again. The new COMPLETE row enters the queue as a fresh PENDING_QA item. The inspector inspects the new row. Both the original rejection and the new approval are recorded in the qa_inspections table, giving a full inspection history for that task.',
      },
      {
        label: 'CONDITIONAL result',
        detail: 'Used when the work is acceptable with conditions \u2014 a minor deviation that is documented but does not require rework. The qaStatus is set to CONDITIONAL. The inspector should add a note describing the condition. CONDITIONAL rows do not trigger rework on the next clock-in.',
      },
      {
        label: 'Search tab',
        detail: 'Search completed inspections by aircraft S/N, task number, or date range. Shows the full inspection record including inspector name, stamp, result, notes, and photo (if captured).',
      },
      {
        label: 'Inspection Log tab',
        detail: 'A chronological log of all inspections from the qa_inspections table, newest first. Includes all inspection types: TASK, WO_STEP, NCR, and REC_NCR. Use this for a full audit trail of all QA activity.',
      },
      {
        label: 'Admin and system role bypass',
        detail: 'Admin, system, and owner roles can submit inspections without a QA role. This allows managers to inspect in an emergency or to correct a stuck queue item. The bypass is logged in the audit trail.',
      },
    ],
    footer: 'QA inspection results feed directly into the KPIs Dashboard Performance tab: First Pass % is computed from the ratio of APPROVED results to total inspections.',
  },
  {
    id: 'kpis-dashboard-guide',
    title: 'KPIs Dashboard \u2014 Performance, Workforce Attrition, Safety & OSHA',
    subtitle: 'The KPIs Dashboard (/kpis-dash) shows three tabs of live operational metrics, polled every 60 seconds. All values are tenant-scoped.',
    steps: [
      {
        label: 'Performance Scorecard tab',
        detail: 'Four live KPI cards: Productivity % (planned hours / actual hours x 100), First Pass % (QA approvals / total inspections), Rework Hours (sum of total_hours where rework = true on COMPLETE timesheets), and Open NCRs (count of OPEN ncr_workflow rows). All four are polled every 60 seconds from GET /api/portal/kpis. The same values power the left rail gauges on the workspace homepage.',
      },
      {
        label: 'Workforce Attrition tab',
        detail: 'Four KPI cards: Current Headcount (active users with role = tech), New Hires YTD (workforce_events with eventType = new_hire, current year), Separations YTD (voluntary + involuntary + retirement events), and Annual Attrition Rate (separations / headcount x 100). A department breakdown grid shows headcount by department. Industry average benchmark (18.2%) is shown for context.',
      },
      {
        label: 'Safety & OSHA tab',
        detail: 'Four KPI cards: Recordables YTD (safety_events with eventType = recordable), Days Without Incident (days since the last recordable or lost_time event \u2014 shows "\u2014" if no such event exists yet), Near Misses YTD, and Training Completions YTD. An OSHA benchmark table shows industry reference rates for context.',
      },
      {
        label: 'Data entry for Workforce and Safety KPIs',
        detail: 'Workforce and safety events are entered one at a time through Admin \u2192 KPI Data tab. For initial historical data load, use the workforce-baseline and safety-baseline bulk import modes (see KPI Baseline Import section).',
      },
      {
        label: 'Poll interval and refresh',
        detail: 'All three tabs poll their respective API endpoints every 60 seconds. The last-refreshed timestamp is shown in the tab header. If the poll fails, the last known values are retained \u2014 no error is shown to avoid false alarms on brief network interruptions.',
      },
    ],
    footer: 'The KPIs Dashboard is designed for management review. For real-time overhead display, use the G-Dash (/gdash) or Pulse Dash (/metrics) monitors instead.',
  },
  {
    id: 'gdash-pulse-guide',
    title: 'G-Dash & Pulse Dash \u2014 Overhead Real-Time Monitors',
    subtitle: 'Two overhead display monitors designed for large screens on the shop floor. Both poll every 60 seconds and use localStorage token persistence so they stay visible after a browser restart.',
    steps: [
      {
        label: 'G-Dash (/gdash) \u2014 Operations overview',
        detail: 'The G-Dash shows a real-time overview of all active operations: MetricsSummary (productivity, rework, NCRs), TechLog (active and recent timesheets), NCR Log, QA NCR status, QA Activities, Receiving NCR log, and Tooling Cert status. A flash indicator briefly highlights any panel that received new data since the last poll.',
      },
      {
        label: 'Pulse Dash (/metrics) \u2014 Per-aircraft metrics grid',
        detail: 'The Pulse Dash shows a grid of per-aircraft metric cards: productivity, task status breakdown, QA approval rate, inventory bucket counts, total hours, and contracted delivery date. Data is polled every 60 seconds from GET /api/metrics/summary.',
      },
      {
        label: 'Product line filter \u2014 ?line= URL parameter',
        detail: 'Both monitors support a ?line= URL parameter to filter all data to a single product line. Example: /gdash?line=TF-200 shows only data for aircraft in the TF-200 product line. Bookmark the filtered URL on the overhead display so it always shows the correct line.',
      },
      {
        label: 'localStorage token persistence',
        detail: 'Unlike other modules that use sessionStorage (tab-scoped), the G-Dash and Pulse Dash use localStorage for the portal token. This means the monitors stay authenticated across browser restarts \u2014 important for overhead displays that may be rebooted overnight.',
      },
      {
        label: 'Setting up an overhead display',
        detail: 'Log in to the workspace on the overhead display browser. Navigate to /gdash or /metrics. Optionally append ?line=YOUR_LINE to filter by product line. Bookmark the URL. The monitor will stay authenticated via localStorage and auto-refresh every 60 seconds. No further interaction is needed.',
      },
      {
        label: 'Sticky header',
        detail: 'Both monitors have a sticky header (intentional exception to the standard module header pattern). The header stays visible while scrolling through long data tables, keeping the module name, last-refresh time, and product line filter visible at all times.',
      },
    ],
    footer: 'G-Dash and Pulse Dash are accessible to any valid portal token holder. If these monitors should be restricted to management roles, contact the platform administrator.',
  },
  {
    id: 'product-line-workflow',
    title: 'Multi-Product Line Setup — Step-by-Step Workflow',
    subtitle: 'Configure product lines, tag aircraft, assign users, and verify that each role sees only their authorized aircraft. Run these steps in order for a clean multi-line environment.',
    steps: [
      {
        label: 'Step 1 — Define your product lines in the Product Lines tab',
        detail: 'Go to Admin Panel → Product Lines tab. Click "+ Add Product Line" and enter the name of each line (e.g. TF-200, TF-300, Legacy). Each line must be marked Active before it appears in dropdowns elsewhere. Add all lines before proceeding — you can always add more later, but tagging aircraft is easier when all lines exist up front.',
      },
      {
        label: 'Step 2 — Tag each aircraft S/N to its product line',
        detail: 'Go to Admin Panel → Import tab → scroll down to the Aircraft Registry panel and click Manage Aircraft. Each row now shows a "Product Line" column. Click the assign link on any row to open the inline editor. If product lines were defined in Step 1, a dropdown appears — select the correct line. If no lines are configured yet, a free-text input appears instead. Save with the checkmark. Repeat for every aircraft. Aircraft with no product line assigned are visible to all users regardless of their line assignment.',
      },
      {
        label: 'Step 3 — Assign product lines to users',
        detail: 'Go to Admin Panel → Users tab → open the user table. Each user row has a "Product Lines" chip area. Click Edit on a user, then use the product line chip selector to assign one or more lines. A user assigned to TF-200 will only see TF-200 aircraft in the Task Timesheet, WO Tracker, and Planning modules. Leave the field blank (or assign all lines) to give a user unrestricted access across all lines — this is the correct setting for admin, system, and manager roles.',
      },
      {
        label: 'Step 4 — Verify the session storage value on login',
        detail: 'When a user logs in, the portal writes their assigned product lines to sessionStorage under the key lst_portal_product_lines as a comma-separated string (e.g. "TF-200,TF-300"). Users with no line restriction have this key absent or null. You can verify this in the browser DevTools → Application → Session Storage → your domain. This is the value that all module aircraft filters read at runtime — if it is correct here, the filters will be correct everywhere.',
      },
      {
        label: 'Step 5 — Test the Task Timesheet filter',
        detail: 'Log in as a user assigned to a single product line (e.g. TF-200 only). Open the Task Timesheet module. The aircraft S/N dropdown should show only TF-200 aircraft. If aircraft from other lines appear, confirm the user product line assignment was saved in Step 3 and that those aircraft were tagged in Step 2. Aircraft with no product line tag are always visible to all users — tag them to restrict them.',
      },
      {
        label: 'Step 6 — Test the WO Tracker and Planning module filters',
        detail: 'Still logged in as the single-line user, open the WO Tracker and Planning modules. Both read the same lst_portal_product_lines session key and apply the same aircraft filter. Confirm only TF-200 aircraft appear in each module S/N selectors and data tables.',
      },
      {
        label: 'Step 7 — Verify admin and manager roles see all lines',
        detail: 'Log in as an admin or system role user who has no product line restriction. Open the Task Timesheet, WO Tracker, and Planning modules. All aircraft from all product lines should be visible. If an admin is unexpectedly restricted, check that their product line assignment in the Users tab is blank (unrestricted) — not set to a specific line.',
      },
      {
        label: 'Step 8 — Test the KPIs Dashboard line filter',
        detail: 'Open the KPIs Dashboard (/kpis-dash). The Performance tab has a "Product Line" filter dropdown in the header. Select a specific line to scope all KPI metrics (productivity, first-pass rate, rework hours, open NCRs) to that line aircraft only. Select "All Lines" to see the aggregate across the full fleet. Confirm the numbers change when switching lines — if they do not, verify that aircraft are tagged correctly in Step 2.',
      },
      {
        label: 'Step 9 — Test the G-Dash and Metrics filters',
        detail: 'Open the G-Dash (/gdash) and Metrics module. Both support a product line filter in their respective headers. Confirm that selecting a line scopes the displayed data to only that line aircraft. The filter state is not persisted between sessions — users select their line each time they open the dashboard.',
      },
      {
        label: 'Step 10 — Confirm Reports are scoped correctly',
        detail: 'Open Reports and run a report for a specific product line user. The report data should reflect only the aircraft that user is authorized to see. Admin-generated reports with no line filter will include all aircraft across all lines. If a report shows unexpected aircraft, check the session product line key (Step 4) and the aircraft tagging (Step 2).',
      },
      {
        label: 'Adding a new product line mid-operation',
        detail: 'New product lines can be added at any time from Admin Panel → Product Lines tab. After adding the line, go to the Aircraft Registry and tag any new aircraft to it (Step 2), then assign the new line to the relevant users (Step 3). Existing users and aircraft are not affected — only newly tagged aircraft and newly assigned users will see the change. No server restart or re-import is required.',
      },
      {
        label: 'Removing or deactivating a product line',
        detail: 'To stop a product line from appearing in dropdowns, mark it Inactive in Admin Panel → Product Lines tab. Inactive lines no longer appear in the Aircraft Registry assignment dropdown or the user assignment chip selector. Aircraft already tagged to that line retain their tag — they will not appear in any user filtered view until the line is reactivated or the aircraft are re-tagged to an active line. Do not delete a line that still has aircraft tagged to it — those aircraft will become untagged and visible to all users.',
      },
    ],
    footer: 'The product line layer is additive — it does not change how any module works for users with no line restriction. Admin, system, and owner roles always see all aircraft regardless of line assignment. The filter is enforced at the session level: if lst_portal_product_lines is absent or null, the user sees everything.',
  },
  {
    id: 'deployment-guide',
    title: 'Deployment Guide — IT Tech Reference',
    subtitle: 'Everything the IT tech needs to deploy, maintain, and eventually migrate ShopTrack 360. The live code lives in ~/Live_ShopTrack on Cloud Shell. GCP services: Cloud Run (app), Cloud SQL (MySQL), Secret Manager (credentials), Cloud Build (optional CI). No Load Balancer — Cloud Run handles TLS automatically.',
    steps: [
      {
        label: 'Where the code lives',
        detail: 'All source code is in ~/Live_ShopTrack on Google Cloud Shell. Open Cloud Shell from the GCP Console (top-right terminal icon). The project is a Node.js/React app. The main server entry point is src/server/entry.ts. The frontend is src/pages/ and src/components/. Database migrations run automatically at server startup — no manual migration step is ever needed.',
      },
      {
        label: 'Standard deploy — how to push a code change live',
        detail: 'Step 1: Open Cloud Shell. Step 2: cd ~/Live_ShopTrack. Step 3: git pull (get the latest code). Step 4: npm run build (compiles frontend + backend into dist/). Step 5: gcloud run deploy shoptrack360 --source . --region us-central1 --project YOUR_PROJECT_ID (replace YOUR_PROJECT_ID with the actual GCP project ID). Cloud Run builds a container, deploys it, and shifts traffic automatically. The old version stays running until the new one is healthy. Total time: 3–5 minutes. The site stays live the entire time — there is no downtime window.',
      },
      {
        label: 'How to verify the deploy succeeded',
        detail: 'After the gcloud run deploy command finishes, it prints the live URL. Open https://shoptrack360.com in a browser and confirm the site loads. In GCP Console → Cloud Run → shoptrack360 → Revisions, the new revision should show status ACTIVE and traffic 100%. If the new revision shows FAILED, click it to read the startup logs — the error will be there. The previous revision is still serving traffic until you manually shift it or the new one becomes healthy.',
      },
      {
        label: 'How to check production logs',
        detail: 'GCP Console → Cloud Run → shoptrack360 → Logs tab. Filter by severity (Error, Warning, Info). Logs stream in real time. For a specific time window, use the time picker. To search for a specific error: type the error text in the filter bar. Logs are retained for 30 days by default. For longer retention, configure a log sink to Cloud Storage in GCP Console → Logging → Log Router.',
      },
      {
        label: 'How secrets work — Secret Manager',
        detail: 'All credentials (database password, API keys, owner passcode, etc.) are stored in GCP Secret Manager, not in the code. The app reads them at runtime via getSecret(). To view current secrets: GCP Console → Secret Manager. To add a new secret: click Create Secret, give it a name (e.g. MY_NEW_KEY), paste the value, click Create. To update an existing secret: click the secret name → New Version → paste the new value → Add Version. The app picks up the new version on the next deploy — no code change needed. Never put secret values in the code or in git.',
      },
      {
        label: 'The 14 active secrets — what each one does',
        detail: 'DB_HOST: Cloud SQL private IP address. DB_NAME: database name (shoptrack). DB_USER: database username. DB_PASSWORD: database password. DB_POOL_SIZE: connection pool size (default 10). GCP_SERVICE_ACCOUNT_JSON: service account key for BigQuery/Datastream writes. DATASTREAM_BEARER_TOKEN: auth token for the Datastream webhook endpoint. DATASTREAM_WEBHOOK_SECRET: HMAC secret for verifying Datastream webhook payloads. OWNER_USERNAME: the owner-role login username. OWNER_PASSCODE: the owner-role login passcode (bcrypt-hashed at runtime). OWNER_STAMP: the owner-role stamp number. COMPLIANCE_RECIPIENTS_1: email address(es) for the nightly compliance export (comma-separated). PLANNING_REPORT_EMAIL: email address for planning reports. _PLACEHOLDER: reserved — do not delete.',
      },
      {
        label: 'How the database works — Cloud SQL',
        detail: 'The database is MySQL 8 running on Cloud SQL. The instance name is in GCP Console → Cloud SQL. The app connects via private IP (DB_HOST secret). Schema migrations run automatically every time the server starts — they use IF NOT EXISTS guards so they are safe to re-run. You never need to run a migration manually. To inspect the database directly: in Cloud Shell, run: gcloud sql connect INSTANCE_NAME --user=DB_USER --database=DB_NAME (replace with actual values from Secret Manager). This opens a MySQL shell. Use standard SQL: SHOW TABLES; SELECT COUNT(*) FROM task_timesheets; etc.',
      },
      {
        label: 'How the nightly compliance export works',
        detail: 'A scheduler fires every night at midnight UTC (4 PM PST). It exports all 13 operational tables for every active tenant as individual CSV files plus a single multi-sheet Excel file. Files are written to /private/exports/{tenantId}/YYYY-MM-DD/ on the Cloud Run instance. The Excel file is emailed to COMPLIANCE_RECIPIENTS_1 and PLANNING_REPORT_EMAIL. Files older than 90 days are deleted automatically. If an export fails, check Cloud Run logs for that night around 00:00 UTC.',
      },
      {
        label: 'How BigQuery / Datastream works',
        detail: 'GCP Datastream replicates the MySQL database to BigQuery in near-real-time using CDC (change data capture). 18 tables stream to the live_shoptrack dataset in BigQuery. The app also has a webhook endpoint (POST /api/datastream/notify) that Datastream calls after each sync cycle. Phase 7 (adding workforce_events and safety_events to the stream) requires a one-time manual step in the GCP Console: go to Datastream → Streams → your stream → Edit → add workforce_events and safety_events to the included tables list → Save.',
      },
      {
        label: 'How to roll back a bad deploy',
        detail: 'In GCP Console → Cloud Run → shoptrack360 → Revisions: find the last known-good revision (the one before the bad deploy). Click the three-dot menu on that revision → Manage Traffic → set it to 100%. The site immediately reverts to the old version. The bad revision stays in the list but receives no traffic. Fix the code, run npm run build, and deploy again when ready.',
      },
      {
        label: 'How to restart the server without a code change',
        detail: 'Cloud Run containers are stateless — there is no traditional restart command. To force a fresh container: in Cloud Shell, run: gcloud run deploy shoptrack360 --region us-central1 --project YOUR_PROJECT_ID with no code changes. This redeploys the same image and starts fresh containers. Use this if the server becomes unresponsive or you need to pick up a new secret version without a code change.',
      },
      {
        label: 'How to add a new admin user',
        detail: 'Log in to the 360 as owner or admin. Go to Admin Panel → Users tab → Add User. Set role to admin. Assign a username, passcode, and stamp number. The user can log in immediately — no server restart needed. To give them access to specific modules, use the module approval checkboxes on their user row. Admin, system, and owner roles bypass all module gates automatically.',
      },
      {
        label: 'How to add a new tenant',
        detail: 'Log in as owner. Go to Admin Panel → Tenants tab. Click Add Tenant. Fill in the tenant name and subdomain. The new tenant is immediately active. Each tenant has its own isolated data — users, aircraft, timesheets, NCRs, and all other records are tenant-scoped. The nightly compliance export runs separately for each active tenant.',
      },
      {
        label: 'GCP account migration — when the client is ready',
        detail: 'When the client is ready to own the GCP infrastructure themselves, the migration involves: (1) Create a new GCP project in the client account. (2) Enable the same APIs: Cloud Run, Cloud SQL, Secret Manager, Datastream, BigQuery, Cloud Build. (3) Create a new Cloud SQL instance and restore the database from a Cloud SQL export. (4) Re-create all 14 secrets in the new project Secret Manager. (5) Deploy the app to Cloud Run in the new project using the same gcloud run deploy command. (6) Update the shoptrack360.com DNS A record to point to the new Cloud Run URL. (7) Verify the site loads and all modules work. (8) Decommission the old GCP project. This is a planned future step — no timeline is set. The IT tech should be comfortable with all the steps above before attempting the migration.',
      },
      {
        label: 'Quick reference — most common commands',
        detail: 'Open Cloud Shell: GCP Console → top-right terminal icon. Navigate to code: cd ~/Live_ShopTrack. Pull latest code: git pull. Build: npm run build. Deploy: gcloud run deploy shoptrack360 --source . --region us-central1 --project YOUR_PROJECT_ID. View logs: GCP Console → Cloud Run → shoptrack360 → Logs. Connect to database: gcloud sql connect INSTANCE_NAME --user=DB_USER --database=DB_NAME. View secrets: GCP Console → Secret Manager.',
      },
    ],
    footer: 'This guide covers the full IT tech lifecycle: daily deploys, secret management, database access, log monitoring, rollback, and eventual GCP account migration. A copy of this guide also lives as DEPLOY.md in ~/Live_ShopTrack for offline reference in Cloud Shell.',
  },
];