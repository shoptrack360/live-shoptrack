/**
 * POST /api/admin/client-intake/send
 *
 * Builds 8 pre-formatted CSV template files, zips them together,
 * and emails the .zip to the specified client contact.
 *
 * Body: {
 *   clientName:   string   — used in the email greeting
 *   clientEmail:  string   — recipient
 *   ncrSeed?:     number   — client's last NCR number (optional)
 *   rncrSeed?:    number   — client's last Rec NCR number (optional)
 *   woSeed?:      number   — client's last WO number (optional)
 * }
 *
 * The 8 CSV templates (with correct headers + 2 sample rows each):
 *   1. aircraft.csv
 *   2. tasks.csv
 *   3. users.csv
 *   4. inventory.csv
 *   5. task-planning.csv
 *   6. team-hours.csv
 *   7. tooling-certs.csv
 *   8. employee-training.csv
 */
import type { Request, Response } from 'express';
import { sendEmail } from '../../../email.js';
import { logAudit } from '../../../lib/audit.js';
import { getTenant } from '../../../middleware/tenant.js';

// ── CSV template definitions ──────────────────────────────────────────────────

const TEMPLATES: Array<{ filename: string; content: string }> = [
  {
    filename: 'aircraft.csv',
    content: [
      '# ShopTrack 360 — Aircraft Template',
      '# Required: serialNumber | Optional: model',
      '# serialNumber = aircraft serial number (e.g. 1050)',
      '# model = aircraft model designation (e.g. 737-800) — leave blank if unknown',
      'serialNumber,model',
      '1050,737-800',
      '1051,737-900',
    ].join('\r\n'),
  },
  {
    filename: 'tasks.csv',
    content: [
      '# ShopTrack 360 — Tasks Template',
      '# Required: taskNumber, revLevel',
      '# taskNumber = your task/job card number (e.g. T-5001)',
      '# revLevel   = current revision level (e.g. Rev A, Rev B)',
      '#              This is the BASELINE rev. Future rev changes are managed in the Planning section.',
      'taskNumber,revLevel',
      'T-5001,Rev A',
      'T-5002,Rev C',
    ].join('\r\n'),
  },
  {
    filename: 'users.csv',
    content: [
      '# ShopTrack 360 — Users Template',
      '# Required: username, badgeNumber, passcode, role',
      '# Optional: stampNumber (REQUIRED for tech and inspector roles)',
      '# role values: tech | inspector | qa | receiving | planner | helpdesk',
      '# passcode = initial login passcode (employees can change after first login)',
      '# stampNumber = employee stamp/certification number (required for tech and inspector)',
      'username,badgeNumber,stampNumber,passcode,role',
      'jsmith,B-1001,S-201,Welcome1!,tech',
      'mjones,B-1002,,Welcome1!,planner',
    ].join('\r\n'),
  },
  {
    filename: 'inventory.csv',
    content: [
      '# ShopTrack 360 — Inventory Seed Template',
      '# Required: aircraftNumber, kitNumber, poNumber',
      '# Optional: itemName (defaults to kitNumber if blank), partNumber (informational only — not stored)',
      '# aircraftNumber = must match a serial number from aircraft.csv',
      '# kitNumber      = your kit identifier (stored as Kit ID in the tracker)',
      '# poNumber       = purchase order number',
      '# partNumber     = MRP/ERP part number if applicable — for your reference only',
      '# NOTE: Status, stock level, and kit state are set and managed by the Inventory Tracker.',
      '#       Do NOT include those columns here.',
      'aircraftNumber,kitNumber,poNumber,itemName,partNumber',
      '1050,KIT-001,PO-9001,Hydraulic Actuator Kit,HYD-ACT-001',
      '1050,KIT-002,PO-9002,Landing Gear Seal Kit,',
    ].join('\r\n'),
  },
  {
    filename: 'task-planning.csv',
    content: [
      '# ShopTrack 360 — Task Planning Baseline Template (G-Dash + Pulse-Dash source)',
      '# Required: aircraftNumber, taskNumber, team, plannedHours, target',
      '# Optional: plannedProductivity',
      '# aircraftNumber     = must match a serial number from aircraft.csv',
      '# taskNumber         = must match a task number from tasks.csv',
      '# team               = team name (e.g. Team A, Structures, Avionics)',
      '# plannedHours       = planned hours for this task on this aircraft (HH:MM:SS or whole number)',
      '# target             = productivity target percentage (e.g. 90.00% or 90)',
      '# plannedProductivity = planned productivity baseline (e.g. 85.00% or 85) — optional',
      '# NOTE: Actual hours, rework hours, status, and QA fields are tracked by the system.',
      '#       Do NOT include those columns here.',
      'aircraftNumber,taskNumber,team,plannedHours,target,plannedProductivity',
      '1050,T-5001,Team A,120:00:00,90.00%,85.00%',
      '1050,T-5002,Team B,80:00:00,92.00%,88.00%',
    ].join('\r\n'),
  },
  {
    filename: 'team-hours.csv',
    content: [
      '# ShopTrack 360 — Team Hours Baseline Template (Pulse-Dash source)',
      '# Required: team, aircraftNumber, plannedHours',
      '# team           = team name (must match teams used in task-planning.csv)',
      '# aircraftNumber = must match a serial number from aircraft.csv',
      '# plannedHours   = total planned hours for this team on this aircraft (HH:MM:SS or whole number)',
      '# NOTE: Actual hours are tracked by the system from timesheet punches.',
      '#       Do NOT include actualHours here.',
      'team,aircraftNumber,plannedHours',
      'Team A,1050,480:00:00',
      'Team B,1050,320:00:00',
    ].join('\r\n'),
  },
  {
    filename: 'tooling-certs.csv',
    content: [
      '# ShopTrack 360 — Tooling Certifications Template',
      '# Required: toolId, toolName',
      '# Optional: certificationDate, expiryDate, certifiedBy',
      '# toolId            = your unique tool identifier (e.g. TOOL-001)',
      '# toolName          = tool name/description',
      '# certificationDate = date certified (MM-DD-YYYY)',
      '# expiryDate        = certification expiry date (MM-DD-YYYY)',
      '# certifiedBy       = name of certifying authority or person',
      'toolId,toolName,certificationDate,expiryDate,certifiedBy',
      'TOOL-001,Torque Wrench 50Nm,01-15-2026,01-15-2027,J. Smith',
      'TOOL-002,Rivet Gun Model X,03-01-2026,03-01-2027,M. Jones',
    ].join('\r\n'),
  },
  {
    filename: 'employee-training.csv',
    content: [
      '# ShopTrack 360 — Employee Training Records Template',
      '# Required: trainingId, employeeName, badgeNumber, trainingType',
      '# Optional: taskNumber, department, courseName, completionDate, expiryDate, instructor, email',
      '# trainingId     = your unique training record ID (e.g. TR-001)',
      '# employeeName   = full name',
      '# badgeNumber    = employee badge number (must match users.csv)',
      '# trainingType   = type of training (e.g. OJT, Classroom, Certification)',
      '# taskNumber     = task number this training qualifies for (if applicable)',
      '# completionDate = MM-DD-YYYY',
      '# expiryDate     = MM-DD-YYYY (if training expires)',
      'trainingId,employeeName,badgeNumber,trainingType,taskNumber,department,courseName,completionDate,expiryDate,instructor,email',
      'TR-001,John Smith,B-1001,OJT,T-5001,Structures,Wing Assembly Basics,01-10-2026,01-10-2028,M. Williams,jsmith@example.com',
      'TR-002,Mary Jones,B-1002,Certification,,Avionics,Avionics Safety,02-15-2026,02-15-2027,K. Brown,',
    ].join('\r\n'),
  },
];

// ── Minimal ZIP builder (no native deps) ─────────────────────────────────────
// Implements ZIP local file headers + central directory + end-of-central-directory.
// Files are stored uncompressed (method 0) — CSV text compresses well at the
// email gateway level and avoids a zlib dependency.

function buildZip(files: Array<{ filename: string; data: Buffer }>): Buffer {
  const localHeaders: Buffer[] = [];
  const centralDirs:  Buffer[] = [];
  let offset = 0;

  const now = new Date();
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);

  for (const file of files) {
    const nameBytes = Buffer.from(file.filename, 'utf8');
    const crc       = crc32(file.data);
    const size      = file.data.length;

    // Local file header (30 bytes + filename)
    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);  // signature
    local.writeUInt16LE(20, 4);           // version needed
    local.writeUInt16LE(0, 6);            // flags
    local.writeUInt16LE(0, 8);            // compression: stored
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(size, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);           // extra field length
    nameBytes.copy(local, 30);

    localHeaders.push(local);
    localHeaders.push(file.data);

    // Central directory entry (46 bytes + filename)
    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0); // signature
    central.writeUInt16LE(20, 4);          // version made by
    central.writeUInt16LE(20, 6);          // version needed
    central.writeUInt16LE(0, 8);           // flags
    central.writeUInt16LE(0, 10);          // compression: stored
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(size, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);          // extra field length
    central.writeUInt16LE(0, 32);          // comment length
    central.writeUInt16LE(0, 34);          // disk number start
    central.writeUInt16LE(0, 36);          // internal attrs
    central.writeUInt32LE(0, 38);          // external attrs
    central.writeUInt32LE(offset, 42);     // local header offset
    nameBytes.copy(central, 46);

    centralDirs.push(central);
    offset += local.length + file.data.length;
  }

  const centralDirBuf = Buffer.concat(centralDirs);
  const centralDirSize = centralDirBuf.length;
  const centralDirOffset = offset;

  // End of central directory record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);                        // disk number
  eocd.writeUInt16LE(0, 6);                        // disk with central dir
  eocd.writeUInt16LE(files.length, 8);             // entries on this disk
  eocd.writeUInt16LE(files.length, 10);            // total entries
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(centralDirOffset, 16);
  eocd.writeUInt16LE(0, 20);                       // comment length

  return Buffer.concat([...localHeaders, centralDirBuf, eocd]);
}

/** CRC-32 (IEEE 802.3) — pure JS, no native deps */
function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(req: Request, res: Response) {
  try {
    getTenant(res); // validates auth

    const { clientName, clientEmail, ncrSeed, rncrSeed, woSeed } =
      req.body as {
        clientName:  string;
        clientEmail: string;
        ncrSeed?:    number;
        rncrSeed?:   number;
        woSeed?:     number;
      };

    if (!clientName?.trim()) {
      return res.status(400).json({ error: 'clientName is required' });
    }
    if (!clientEmail?.trim() || !clientEmail.includes('@')) {
      return res.status(400).json({ error: 'valid clientEmail is required' });
    }

    // Build ZIP
    const zipFiles = TEMPLATES.map(t => ({
      filename: t.filename,
      data:     Buffer.from(t.content, 'utf-8'),
    }));
    const zipBuffer = buildZip(zipFiles);

    // Counter seed note
    const counterLines: string[] = [];
    if (ncrSeed)  counterLines.push(`  • NCR number seed: ${ncrSeed} (we will continue from NCR-${ncrSeed + 1})`);
    if (rncrSeed) counterLines.push(`  • Rec NCR number seed: ${rncrSeed} (we will continue from RNCR-${rncrSeed + 1})`);
    if (woSeed)   counterLines.push(`  • Work Order number seed: ${woSeed} (we will continue from WO-${woSeed + 1})`);
    const counterSection = counterLines.length > 0
      ? `\n\nNumber Sequence Seeds Provided:\n${counterLines.join('\n')}\n(These have been noted and will be configured before your system goes live.)`
      : `\n\nNumber Sequences:\nNo legacy number seeds were provided. We will start NCR, Rec NCR, and Work Order numbering from 1. If you have existing numbers you want us to continue from, please reply with your last-used NCR #, Rec NCR #, and WO #.`;

    const emailText = `Hello ${clientName.trim()},

Welcome to ShopTrack 360. To get your system configured and ready for your team, we need your baseline data.

Attached is a .zip file containing 8 CSV templates. Please fill in each file and return them to us — we will import them directly into your system.

IMPORTANT INSTRUCTIONS:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

1. aircraft.csv
   Your aircraft serial numbers. Everything else in the system links back to these.
   Required: serialNumber | Optional: model

2. tasks.csv
   Your current task/job card list with current revision levels.
   Required: taskNumber, revLevel
   NOTE: revLevel is your CURRENT baseline. Future rev changes will be managed in the Planning section.

3. users.csv
   All employees who will use the system — technicians, inspectors, QA, receiving, planners.
   Required: username, badgeNumber, passcode, role
   NOTE: stampNumber is required for tech and inspector roles.
   Roles: tech | inspector | qa | receiving | planner | helpdesk

4. inventory.csv
   Your existing kit and PO data per aircraft.
   Required: aircraftNumber, kitNumber, poNumber | Optional: itemName, partNumber
   NOTE: Status, stock level, and kit state are managed by the Inventory Tracker — do not include them.

5. task-planning.csv
   Your planned hours and productivity targets per task per aircraft.
   This is the baseline that G-Dash and Pulse-Dash measure actuals against.
   Required: aircraftNumber, taskNumber, team, plannedHours, target
   NOTE: Actual hours are tracked by the system — do not include them.

6. team-hours.csv
   Total planned hours per team per aircraft (Pulse-Dash source).
   Required: team, aircraftNumber, plannedHours
   NOTE: Actual hours are tracked by the system — do not include them.

7. tooling-certs.csv
   Your certified tool list with certification and expiry dates.
   Required: toolId, toolName | Optional: certificationDate, expiryDate, certifiedBy

8. employee-training.csv
   Employee training and certification records.
   Required: trainingId, employeeName, badgeNumber, trainingType
   Optional: taskNumber, department, courseName, completionDate, expiryDate, instructor, email
${counterSection}

HOW TO FILL IN THE TEMPLATES:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
• Open each .csv file in Excel or Google Sheets.
• Read the comment rows at the top (lines starting with #) — they explain each column.
• Delete the comment rows and sample rows before saving.
• Save each file as CSV (comma-separated values) — do not change the filename.
• Zip all 8 files together and reply to this email with the .zip attached.

If you have any questions about a specific column or template, just reply to this email.

Best regards,
ShopTrack 360 Onboarding Team
`;

    const emailHtml = `
<div style="font-family: Arial, sans-serif; max-width: 680px; color: #1a1a2e;">
  <div style="background: #0ea5e9; padding: 24px 32px; border-radius: 8px 8px 0 0;">
    <h1 style="color: #ffffff; margin: 0; font-size: 22px;">ShopTrack 360 — Data Request</h1>
  </div>
  <div style="background: #f8fafc; padding: 32px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
    <p>Hello <strong>${clientName.trim()}</strong>,</p>
    <p>Welcome to ShopTrack 360. To get your system configured and ready for your team, we need your baseline data.</p>
    <p>Attached is a <strong>.zip file containing 8 CSV templates</strong>. Please fill in each file and return them to us — we will import them directly into your system.</p>

    <h2 style="color: #0ea5e9; font-size: 16px; margin-top: 28px;">The 8 Templates</h2>
    <table style="width:100%; border-collapse: collapse; font-size: 13px;">
      <thead>
        <tr style="background: #0ea5e9; color: #fff;">
          <th style="padding: 8px 12px; text-align: left;">File</th>
          <th style="padding: 8px 12px; text-align: left;">What it seeds</th>
          <th style="padding: 8px 12px; text-align: left;">Required columns</th>
        </tr>
      </thead>
      <tbody>
        ${[
          ['aircraft.csv',           'Aircraft serial numbers',                    'serialNumber'],
          ['tasks.csv',              'Task list + current rev levels',             'taskNumber, revLevel'],
          ['users.csv',              'Employee accounts',                          'username, badgeNumber, passcode, role'],
          ['inventory.csv',          'Kit &amp; PO seed data per aircraft',        'aircraftNumber, kitNumber, poNumber'],
          ['task-planning.csv',      'Planned hours &amp; targets (G-Dash)',       'aircraftNumber, taskNumber, team, plannedHours, target'],
          ['team-hours.csv',         'Team planned hours (Pulse-Dash)',            'team, aircraftNumber, plannedHours'],
          ['tooling-certs.csv',      'Certified tool list',                        'toolId, toolName'],
          ['employee-training.csv',  'Training &amp; certification records',       'trainingId, employeeName, badgeNumber, trainingType'],
        ].map((r, i) => `
        <tr style="background: ${i % 2 === 0 ? '#ffffff' : '#f1f5f9'};">
          <td style="padding: 8px 12px; font-family: monospace; color: #0e37e9;">${r[0]}</td>
          <td style="padding: 8px 12px;">${r[1]}</td>
          <td style="padding: 8px 12px; font-family: monospace; font-size: 12px; color: #475569;">${r[2]}</td>
        </tr>`).join('')}
      </tbody>
    </table>

    ${counterLines.length > 0 ? `
    <h2 style="color: #0ea5e9; font-size: 16px; margin-top: 28px;">Number Sequence Seeds Provided</h2>
    <ul style="font-size: 13px; color: #334155;">
      ${counterLines.map(l => `<li>${l.replace(/^  • /, '')}</li>`).join('')}
    </ul>
    <p style="font-size: 13px; color: #64748b;">These have been noted and will be configured before your system goes live.</p>
    ` : `
    <h2 style="color: #0ea5e9; font-size: 16px; margin-top: 28px;">Number Sequences</h2>
    <p style="font-size: 13px; color: #334155;">No legacy number seeds were provided. We will start NCR, Rec NCR, and Work Order numbering from 1. If you have existing numbers you want us to continue from, please reply with your last-used NCR #, Rec NCR #, and WO #.</p>
    `}

    <h2 style="color: #0ea5e9; font-size: 16px; margin-top: 28px;">How to Fill In the Templates</h2>
    <ol style="font-size: 13px; color: #334155; line-height: 1.8;">
      <li>Open each <code>.csv</code> file in Excel or Google Sheets.</li>
      <li>Read the comment rows at the top (lines starting with <code>#</code>) — they explain each column.</li>
      <li>Delete the comment rows and sample rows before saving.</li>
      <li>Save each file as CSV (comma-separated values) — do not change the filename.</li>
      <li>Zip all 8 files together and reply to this email with the <code>.zip</code> attached.</li>
    </ol>

    <p style="font-size: 13px; color: #64748b; margin-top: 24px;">If you have any questions about a specific column or template, just reply to this email.</p>
    <p style="margin-top: 24px;">Best regards,<br><strong>ShopTrack 360 Onboarding Team</strong></p>
  </div>
</div>`;

    await sendEmail({
      to:          clientEmail.trim(),
      subject:     `ShopTrack 360 — Data Request for ${clientName.trim()}`,
      text:        emailText,
      html:        emailHtml,
      fromName:    'ShopTrack 360',
      attachments: [{
        filename:    'shoptrack360-data-templates.zip',
        content:     zipBuffer,
        contentType: 'application/zip',
      }],
    });

    logAudit(req, res, {
      action:     'CLIENT_INTAKE_SEND',
      entityType: 'client_intake',
      entityId:   'email',
      newValue:   { clientName, clientEmail, ncrSeed, rncrSeed, woSeed },
    });

    res.json({ ok: true, message: `Data request sent to ${clientEmail.trim()}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send client intake email', message: String(err) });
  }
}
