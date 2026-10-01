/**
 * email-gdash-export.mjs
 * Emails the G-Dash Excel export to admin@shoptracksoft.com
 * as an attachment via the Airo email gateway.
 */

import fs from 'fs';

const EMAIL_GATEWAY_URL = 'http://127.0.0.1:2525/api/email/send';
const RECIPIENT = 'admin@shoptracksoft.com';
const FILE_PATH = '/private/exports/gdash-data-export.xlsx';

async function main() {
  // Verify file exists
  if (!fs.existsSync(FILE_PATH)) {
    console.error(`File not found: ${FILE_PATH} — run export-gdash-excel.mjs first.`);
    process.exit(1);
  }

  const fileBuffer = fs.readFileSync(FILE_PATH);
  const fileSizeKB = (fileBuffer.length / 1024).toFixed(1);
  console.log(`File loaded: ${FILE_PATH} (${fileSizeKB} KB)`);

  const today = new Date().toISOString().split('T')[0];

  const payload = {
    to: RECIPIENT,
    subject: `ShopTrack 360 — G-Dash Data Export (${today})`,
    text: [
      'Hi,',
      '',
      `Please find attached the G-Dash Dashboard Data export generated on ${today}.`,
      '',
      'File: gdash-data-export.xlsx',
      `Rows: 6,702 task records across 50 aircraft (S/N 1050–1099)`,
      '',
      'Instructions:',
      '1. Open the attached Excel file',
      '2. Select all data rows (Row 3 to the last row)',
      '3. Copy and paste below the existing data in the "Data per Task" tab of your Google Sheet',
      '4. The G-Dash Looker charts will pick up the new data automatically',
      '',
      'Note: 18 rows were skipped — orphaned task templates with no aircraft S/N assigned.',
      '',
      '— ShopTrack 360 System',
    ].join('\n'),
    html: `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 600px; color: #1e293b;">
        <div style="background: #0f172a; padding: 24px 32px; border-radius: 8px 8px 0 0;">
          <h2 style="color: #ffffff; margin: 0; font-size: 18px;">ShopTrack 360</h2>
          <p style="color: #94a3b8; margin: 4px 0 0; font-size: 13px;">G-Dash Data Export</p>
        </div>
        <div style="background: #f8fafc; padding: 32px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
          <p>Hi,</p>
          <p>Please find attached the <strong>G-Dash Dashboard Data export</strong> generated on <strong>${today}</strong>.</p>
          <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 14px;">
            <tr style="background: #1e293b; color: white;">
              <th style="padding: 10px 14px; text-align: left;">File</th>
              <th style="padding: 10px 14px; text-align: left;">Rows</th>
              <th style="padding: 10px 14px; text-align: left;">Aircraft</th>
              <th style="padding: 10px 14px; text-align: left;">Size</th>
            </tr>
            <tr style="background: #ffffff;">
              <td style="padding: 10px 14px; border: 1px solid #e2e8f0;">gdash-data-export.xlsx</td>
              <td style="padding: 10px 14px; border: 1px solid #e2e8f0;">6,702</td>
              <td style="padding: 10px 14px; border: 1px solid #e2e8f0;">S/N 1050–1099</td>
              <td style="padding: 10px 14px; border: 1px solid #e2e8f0;">${fileSizeKB} KB</td>
            </tr>
          </table>
          <p style="font-size: 14px; color: #475569;"><strong>Instructions:</strong></p>
          <ol style="font-size: 14px; color: #475569; line-height: 1.8;">
            <li>Open the attached Excel file</li>
            <li>Select all data rows (Row 3 to the last row)</li>
            <li>Copy and paste <strong>below the existing data</strong> in the <em>Data per Task</em> tab of your Google Sheet</li>
            <li>The G-Dash Looker charts will pick up the new data automatically</li>
          </ol>
          <p style="font-size: 13px; color: #94a3b8;">Note: 18 rows were skipped — orphaned task templates with no aircraft S/N assigned.</p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;">
          <p style="font-size: 12px; color: #94a3b8; margin: 0;">ShopTrack 360 System &mdash; ${today}</p>
        </div>
      </div>
    `,
    attachments: [
      {
        filename: `gdash-data-export-${today}.xlsx`,
        content: fileBuffer.toString('base64'),
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        encoding: 'base64',
      },
    ],
  };

  console.log(`Sending to ${RECIPIENT}...`);

  const response = await fetch(EMAIL_GATEWAY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const body = await response.text();

  if (!response.ok) {
    console.error(`Email gateway error ${response.status}:`, body);
    process.exit(1);
  }

  console.log(`✓ Email sent successfully to ${RECIPIENT}`);
  console.log(`  Gateway response: ${response.status} ${body}`);
}

main().catch(err => {
  console.error('FATAL:', err.message);
  process.exit(1);
});
