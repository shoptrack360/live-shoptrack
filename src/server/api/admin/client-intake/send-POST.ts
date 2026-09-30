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
import { zipSync, strToU8 } from 'fflate';
import { sendEmail } from '../../../email.js'; // src/server/email.ts — 3 levels up from client-intake/
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

function buildZip(files: { name: string; data: Buffer }[]): Buffer {
  const input: Record<string, Uint8Array> = {};
  for (const file of files) {
    input[file.name] = strToU8(file.data.toString('utf8'));
  }
  return Buffer.from(zipSync(input));
}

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
    '# Task Planning Baseline',
    '# Required: aircraftNumber, taskNumber, team, plannedHours, target',
    '# Optional: plannedProductivity',
    '# plannedHours = HH:MM:SS or whole number (e.g. 120 or 120:00:00)',
    '# target = percentage (e.g. 90.00% or 90)',
    '# Actual hours, status, and productivity are tracked by the system — do not include them here.',
    'aircraftNumber,taskNumber,team,plannedHours,target,plannedProductivity',
    '1050,T-5001,Team A,120:00:00,90.00%,85.00%',
    '1050,T-5002,Team B,80:00:00,92.00%,88.00%',
  ].join('\n') + '\n';
}

function teamHoursCsv(): string {
  return [
    '# Team Hours Baseline',
    '# Required: team, aircraftNumber, plannedHours',
    '# plannedHours = total planned hours for this team on this aircraft (HH:MM:SS or whole number)',
    '# Actual hours are tracked by the system — do not include them here.',
    'team,aircraftNumber,plannedHours',
    'Team A,1050,480:00:00',
    'Team B,1050,320:00:00',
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

    const files: { name: string; data: Buffer }[] = [
      { name: '1-aircraft.csv',          data: Buffer.from(aircraftCsv(),       'utf8') },
      { name: '2-tasks.csv',             data: Buffer.from(tasksCsv(),          'utf8') },
      { name: '3-users.csv',             data: Buffer.from(usersCsv(),          'utf8') },
      { name: '4-inventory.csv',         data: Buffer.from(inventoryCsv(),      'utf8') },
      { name: '5-task-planning.csv',     data: Buffer.from(taskPlanningCsv(),   'utf8') },
      { name: '6-team-hours.csv',        data: Buffer.from(teamHoursCsv(),      'utf8') },
      { name: '7-tooling-certs.csv',     data: Buffer.from(toolingCertsCsv(),   'utf8') },
      { name: '8-employee-training.csv', data: Buffer.from(employeeTrainingCsv(), 'utf8') },
    ];

    const zipBuf = buildZip(files);

    const seedBlock = seedInfo.length > 0
      ? `<p><strong>Legacy number seeds to carry forward:</strong><br>${seedInfo.join('<br>')}</p>`
      : '';

    const htmlBody = `
<p>Hi ${clientName.trim()},</p>
<p>Please find attached a ZIP file containing 8 CSV templates for your ShopTrack 360 data setup.</p>
<p><strong>Instructions:</strong></p>
<ol>
  <li>Open each CSV file in Excel or Google Sheets.</li>
  <li>Fill in your data following the column headers and the comment rows at the top of each file (rows starting with <code>#</code> are ignored on import).</li>
  <li>Export each sheet as a <strong>.csv</strong> file (File → Download → CSV, or Save As → CSV).</li>
  <li>Return the completed CSV files to your ShopTrack administrator for upload.</li>
</ol>
<p><strong>Files included:</strong></p>
<ul>
  <li>1-aircraft.csv — Aircraft serial numbers</li>
  <li>2-tasks.csv — Task numbers and revision levels</li>
  <li>3-users.csv — User accounts and roles</li>
  <li>4-inventory.csv — Kit/PO baseline inventory</li>
  <li>5-task-planning.csv — Task planning baselines (planned hours, targets)</li>
  <li>6-team-hours.csv — Team hour baselines</li>
  <li>7-tooling-certs.csv — Tooling certifications</li>
  <li>8-employee-training.csv — Employee training records</li>
</ul>
${seedBlock}
<p>If you have any questions, please reply to this email or contact your ShopTrack administrator.</p>
<p>Thank you,<br>ShopTrack 360 Team</p>
    `.trim();

    const textBody = [
      `Hi ${clientName.trim()},`,
      '',
      'Please find attached a ZIP file containing 8 CSV templates for your ShopTrack 360 data setup.',
      '',
      'Instructions:',
      '1. Open each CSV file in Excel or Google Sheets.',
      '2. Fill in your data following the column headers and the comment rows at the top of each file (rows starting with # are ignored on import).',
      '3. Export each sheet as a .csv file.',
      '4. Return the completed CSV files to your ShopTrack administrator for upload.',
      '',
      'Files included:',
      '  1-aircraft.csv          — Aircraft serial numbers',
      '  2-tasks.csv             — Task numbers and revision levels',
      '  3-users.csv             — User accounts and roles',
      '  4-inventory.csv         — Kit/PO baseline inventory',
      '  5-task-planning.csv     — Task planning baselines',
      '  6-team-hours.csv        — Team hour baselines',
      '  7-tooling-certs.csv     — Tooling certifications',
      '  8-employee-training.csv — Employee training records',
      ...(seedInfo.length > 0 ? ['', 'Legacy number seeds to carry forward:', ...seedInfo.map(s => `  ${s}`)] : []),
      '',
      'Thank you,',
      'ShopTrack 360 Team',
    ].join('\n');

    await sendEmail({
      to:      clientEmail.trim(),
      subject: `ShopTrack 360 — Data Request Templates for ${clientName.trim()}`,
      html:    htmlBody,
      text:    textBody,
      attachments: [{
        filename:    'shoptrack360-data-templates.zip',
        content:     zipBuf,
        contentType: 'application/zip',
      }],
    });

    logAudit(req, res, {
      action:     'CLIENT_INTAKE_SEND',
      entityType: 'client_intake',
      entityId:   'send',
      newValue:   { clientName: clientName.trim(), clientEmail: clientEmail.trim() },
    });

    res.json({ ok: true, message: `Data request sent to ${clientEmail.trim()}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send data request', message: String(err) });
  }
}
