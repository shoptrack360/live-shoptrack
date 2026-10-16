/**
 * POST /api/admin/client-intake/send
 *
 * Builds a ZIP archive of 8 pre-formatted CSV template files and emails it
 * to the specified client address.
 *
 * Uses a pure-JS ZIP builder (no native deps, no zlib) — safe on Alpine/musl.
 *
 * Body: {
 *   clientName:  string,
 *   clientEmail: string,
 *   ncrSeed?:    number,   // last legacy NCR # (default 0)
 *   rncrSeed?:   number,   // last legacy Rec NCR # (default 0)
 *   woSeed?:     number,   // last legacy WO # (default 0)
 * }
 */
import type { Request, Response } from 'express';
import { sendEmail } from '../../../email.js'; // src/server/email.ts — 3 levels up from client-intake/
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

// ── CSV template content ──────────────────────────────────────────────────────

function aircraftCsv(): string {
  return [
    '# Aircraft Serial Numbers',
    '# Required: serialNumber | Optional: model',
    '# Existing serial numbers are skipped (use the Aircraft tab to edit).',
    'serialNumber,model',
    '1050,737-800',
    '1051,737-800',
    '1052,737-900',
  ].join('\n') + '\n';
}

function tasksCsv(): string {
  return [
    '# Tasks',
    '# Required: taskNumber, revLevel',
    '# revLevel = current baseline rev (e.g. Rev A). Future rev changes are managed in the Planning section.',
    '# Existing tasks are updated; new tasks are inserted with a rev history seed row.',
    'taskNumber,revLevel',
    'T-5001,Rev A',
    'T-5002,Rev C',
  ].join('\n') + '\n';
}

function usersCsv(): string {
  return [
    '# Users',
    '# Required: username, badgeNumber, passcode, role',
    '# stampNumber required for tech/inspector roles.',
    '# Roles: tech | inspector | qa | receiving | planner | helpdesk',
    '# Existing usernames are skipped.',
    'username,badgeNumber,stampNumber,passcode,role',
    'jsmith,B-1001,S-201,Welcome1!,tech',
    'mjones,B-1002,,Welcome1!,planner',
  ].join('\n') + '\n';
}

function inventoryCsv(): string {
  return [
    '# Inventory (Kit/PO Baseline)',
    '# Required: aircraftNumber, kitNumber, poNumber',
    '# Optional: itemName (defaults to kitNumber), partNumber (informational only)',
    '# Status, stock, and kitState are managed by the Inventory Tracker — do not include them here.',
    '# Existing aircraft+kit combinations are skipped.',
    'aircraftNumber,kitNumber,poNumber,itemName,partNumber',
    '1050,KIT-001,PO-9001,Hydraulic Actuator Kit,HYD-ACT-001',
    '1050,KIT-002,PO-9002,Landing Gear Seal Kit,',
  ].join('\n') + '\n';
}

function taskPlanningCsv(): string {
  return [
    '# Task Planning Baseline (Template #5)',
    '# Required: taskNumber',
    '# Optional: revLevel, plannedHours, target, team, plannedProductivity',
    '#',
    '# IMPORTANT: These are TEMPLATE rows — do NOT include an aircraftNumber column.',
    '# After import, use "Assign Product Structure" in the Admin panel to copy',
    '# these rows to a specific aircraft serial number.',
    '#',
    '# taskNumber must match a task in Template #2 (Tasks).',
    '# revLevel must match the rev level in Template #2 (e.g. Rev A).',
    '# plannedHours format: HH:MM:SS or whole number (e.g. 120 or 120:00:00)',
    '# target format: percentage (e.g. 90.00% or 90)',
    '# team: numeric team number (e.g. 5)',
    '# plannedProductivity: percentage (e.g. 85.00% or 85)',
    'taskNumber,revLevel,plannedHours,target,team,plannedProductivity',
    'T-5001,Rev A,120:00:00,90.00%,5,85.00%',
    'T-5002,Rev A,80:00:00,92.00%,3,88.00%',
  ].join('\n') + '\n';
}

function woRevCsv(): string {
  return [
    '# WO & Rev Planning Baseline (Template #6)',
    '# Required: woNumber, revLevel',
    '# Optional: plannedHours, target, team, aircraftNumber, plannedProductivity',
    '#',
    '# woNumber format: MFG-0001 (zero-padded 4-digit number)',
    '# revLevel: e.g. Rev A, Rev B',
    '# plannedHours format: HH:MM:SS or whole number (e.g. 120 or 120:00:00)',
    '# target format: percentage (e.g. 90.00% or 90)',
    '# team: numeric team number (e.g. 5) — leave blank if not applicable',
    '# aircraftNumber: serial number (e.g. 1050) — leave blank if not applicable',
    '# plannedProductivity: percentage (e.g. 85.00% or 85)',
    '#',
    '# One row per WO number. woNumber is the unique key — duplicates will be skipped.',
    'woNumber,revLevel,plannedHours,target,team,aircraftNumber,plannedProductivity',
    'MFG-0001,Rev A,120:00:00,90.00%,5,1050,85.00%',
    'MFG-0002,Rev A,80:00:00,92.00%,3,,88.00%',
  ].join('\n') + '\n';
}

function toolingCertsCsv(): string {
  return [
    '# Tooling Certifications',
    '# Required: toolId, toolName',
    '# Optional: certificationDate, expiryDate, certifiedBy',
    '# Dates format: MM-DD-YYYY',
    'toolId,toolName,certificationDate,expiryDate,certifiedBy',
    'TOOL-001,Torque Wrench 50Nm,01-15-2026,01-15-2027,J. Smith',
    'TOOL-002,Rivet Gun Model X,03-01-2026,03-01-2027,M. Jones',
  ].join('\n') + '\n';
}

function employeeTrainingCsv(): string {
  return [
    '# Employee Training & Certifications',
    '# Required: trainingId, employeeName, badgeNumber, trainingType',
    '# Optional: taskNumber, department, courseName, completionDate, expiryDate, instructor, email',
    '# Dates format: MM-DD-YYYY',
    'trainingId,employeeName,badgeNumber,trainingType,taskNumber,department,courseName,completionDate,expiryDate,instructor,email',
    'TR-001,John Smith,B-1001,OJT,T-5001,Structures,Wing Assembly Basics,01-10-2026,01-10-2028,M. Williams,jsmith@example.com',
    'TR-002,Mary Jones,B-1002,Certification,,Avionics,Avionics Safety,02-15-2026,02-15-2027,K. Brown,',
  ].join('\n') + '\n';
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(req: Request, res: Response) {
  try {
    getTenant(res);
    const { clientName, clientEmail, ncrSeed, rncrSeed, woSeed } = req.body as {
      clientName:  string;
      clientEmail: string;
      ncrSeed?:    number;
      rncrSeed?:   number;
      woSeed?:     number;
    };

    if (!clientName?.trim()) return res.status(400).json({ error: 'clientName is required' });
    if (!clientEmail?.trim()) return res.status(400).json({ error: 'clientEmail is required' });

    const seedInfo = [
      ncrSeed  ? `Last NCR #: ${ncrSeed}`      : null,
      rncrSeed ? `Last Rec NCR #: ${rncrSeed}`  : null,
      woSeed   ? `Last WO #: ${woSeed}`          : null,
    ].filter(Boolean);

    const csvFiles = [
      { name: '1-aircraft.csv',          data: aircraftCsv() },
      { name: '2-tasks.csv',             data: tasksCsv() },
      { name: '3-users.csv',             data: usersCsv() },
      { name: '4-inventory.csv',         data: inventoryCsv() },
      { name: '5-task-planning.csv',     data: taskPlanningCsv() },
      { name: '6-wo-rev.csv',            data: woRevCsv() },
      { name: '7-tooling-certs.csv',     data: toolingCertsCsv() },
      { name: '8-employee-training.csv', data: employeeTrainingCsv() },
    ];

    const seedBlock = seedInfo.length > 0
      ? `<p><strong>Legacy number seeds to carry forward:</strong><br>${seedInfo.join('<br>')}</p>`
      : '';

    const htmlBody = `
<p>Hi ${clientName.trim()},</p>
<p>Welcome to <strong>ShopTrack 360</strong>. To get your workspace set up, we need you to fill in the 8 data files attached to this email and send them back. This should take about 30–60 minutes depending on how much data you have.</p>

<hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;">

<p><strong>Step 1 — Open each file</strong></p>
<p>Open each <code>.csv</code> file in <strong>Microsoft Excel</strong> or <strong>Google Sheets</strong>. You can open all 8 at once in separate tabs.</p>

<p><strong>Step 2 — Read the instructions inside each file</strong></p>
<p>Each file starts with comment rows (lines beginning with <code>#</code>). These explain what each column means and what format to use. <em>Do not delete these rows</em> — the system ignores them automatically.</p>

<p><strong>Step 3 — Replace the example rows with your real data</strong></p>
<p>The last 1–2 rows in each file are examples. Delete them and enter your actual data below the header row. Follow the column order exactly.</p>

<p><strong>Step 4 — Fill the files in this order</strong></p>
<ol>
  <li><strong>1-aircraft.csv</strong> — Your aircraft serial numbers <em>(do this first — other files reference these numbers)</em></li>
  <li><strong>2-tasks.csv</strong> — Your task numbers and current revision levels <em>(do this second)</em></li>
  <li><strong>3-users.csv</strong> — Employee accounts, badge numbers, and roles</li>
  <li><strong>4-inventory.csv</strong> — Kit and PO baseline inventory per aircraft</li>
  <li><strong>5-task-planning.csv</strong> — Planned hours and targets per task (template rows — no aircraft number)</li>
  <li><strong>6-wo-rev.csv</strong> — WO numbers, revision levels, planned hours, and team assignments</li>
  <li><strong>7-tooling-certs.csv</strong> — Tool IDs, names, and certification dates</li>
  <li><strong>8-employee-training.csv</strong> — Employee training and certification records</li>
</ol>

<p><strong>Step 5 — Save each file as CSV</strong></p>
<ul>
  <li><strong>Excel:</strong> File → Save As → choose <em>CSV (Comma delimited)</em></li>
  <li><strong>Google Sheets:</strong> File → Download → <em>Comma Separated Values (.csv)</em></li>
  <li>Save each sheet separately — one <code>.csv</code> file per sheet.</li>
</ul>

<p><strong>Step 6 — Reply to this email with all 8 completed files attached</strong></p>
<p>Hit <strong>Reply</strong> on this email, attach all 8 completed <code>.csv</code> files, and send. Your ShopTrack administrator will handle the upload from there.</p>

<hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;">

<p><strong>Important notes:</strong></p>
<ul>
  <li>Do <strong>not</strong> change the column headers or the order of columns.</li>
  <li>Do <strong>not</strong> save as <code>.xlsx</code> — the system only accepts <code>.csv</code> format.</li>
  <li>Aircraft numbers in files 3, 4 must match exactly what you entered in <strong>1-aircraft.csv</strong>. File 6 (<code>6-wo-rev.csv</code>) uses aircraft numbers too — leave blank if not applicable.</li>
  <li>Task numbers in files 5 and 8 must match exactly what you entered in <strong>2-tasks.csv</strong>.</li>
</ul>

${seedBlock}

<p>If you have any questions, just <strong>reply to this email</strong> and your ShopTrack administrator will get back to you.</p>
<p>Thank you,<br><strong>ShopTrack 360 Team</strong></p>
    `.trim();

    const textBody = [
      `Hi ${clientName.trim()},`,
      '',
      'Welcome to ShopTrack 360. To get your workspace set up, please fill in the 8 data files attached and send them back.',
      '',
      '─────────────────────────────────────',
      'STEP 1 — Open each file',
      'Open each .csv file in Microsoft Excel or Google Sheets.',
      '',
      'STEP 2 — Read the instructions inside each file',
      'Each file starts with comment rows (lines beginning with #). These explain',
      'what each column means. Do not delete these rows — the system ignores them.',
      '',
      'STEP 3 — Replace the example rows with your real data',
      'Delete the example rows at the bottom and enter your actual data.',
      '',
      'STEP 4 — Fill the files in this order',
      '  1. 1-aircraft.csv          — Aircraft serial numbers (DO THIS FIRST)',
      '  2. 2-tasks.csv             — Task numbers and revision levels (DO THIS SECOND)',
      '  3. 3-users.csv             — Employee accounts, badge numbers, roles',
      '  4. 4-inventory.csv         — Kit/PO baseline inventory per aircraft',
      '  5. 5-task-planning.csv     — Planned hours and targets per task (template rows — no aircraft number)',
      '  6. 6-wo-rev.csv            — WO numbers, revision levels, planned hours, and team assignments',
      '  7. 7-tooling-certs.csv     — Tool IDs, names, certification dates',
      '  8. 8-employee-training.csv — Employee training and certification records',
      '',
      'STEP 5 — Save each file as CSV',
      '  Excel: File → Save As → CSV (Comma delimited)',
      '  Google Sheets: File → Download → Comma Separated Values (.csv)',
      '',
      'STEP 6 — Reply to this email with all 8 completed files attached',
      'Your ShopTrack administrator will handle the upload from there.',
      '',
      '─────────────────────────────────────',
      'IMPORTANT NOTES:',
      '  - Do not change column headers or column order.',
      '  - Do not save as .xlsx — only .csv is accepted.',
      '  - Aircraft numbers in files 3, 4 must match 1-aircraft.csv exactly.',
      '  - File 6 (6-wo-rev.csv) also uses aircraft numbers — leave blank if not applicable.',
      '  - Task numbers in files 5 and 8 must match 2-tasks.csv exactly.',
      ...(seedInfo.length > 0 ? ['', 'Legacy number seeds to carry forward:', ...seedInfo.map(s => `  ${s}`)] : []),
      '',
      'If you have any questions, just reply to this email.',
      '',
      'Thank you,',
      'ShopTrack 360 Team',
    ].join('\n');

    await sendEmail({
      to:       clientEmail.trim(),
      replyTo:  'admin@shoptracksoft.com',
      subject:  `ShopTrack 360 — Data Request Templates for ${clientName.trim()}`,
      html:     htmlBody,
      text:     textBody,
      attachments: csvFiles.map(f => ({
        filename:    f.name,
        content:     Buffer.from(f.data, 'utf8'),
        contentType: 'text/csv',
      })),
    });

    logAudit(req, res, {
      action:     'CLIENT_INTAKE_SEND',
      entityType: 'client_intake',
      entityId:   'send',
      newValue:   { clientName: clientName.trim(), clientEmail: clientEmail.trim() },
    });

    res.json({ ok: true, message: `Data request sent to ${clientEmail.trim()}` });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[client-intake/send] error:', msg);
    res.status(500).json({ error: 'Failed to send data request', message: msg });
  }
}
