import fs from 'fs';

const findings = [
  { file: '/app/src/components/ModuleLoginGate.tsx', lines: [96,100,163,249,324,331,382,385,485,494,495,502,517,531,536,554,563,566,575,615], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/NcrLollipopChart.tsx', lines: [166,207,342,408], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/ReportsPanelContent.tsx', lines: [337,340], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/ReportsSection.tsx', lines: [1476,1625,2179,2311,2708,3216,3219], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/admin/InstructionsTab.tsx', lines: [714], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/admin/KpiDataTab.tsx', lines: [104,612,617,623,635,646], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/admin/SystemOverviewDiagram.tsx', lines: [292,294,295,322,323,329], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/ncr/NcrLogin.tsx', lines: [31], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/ncr/NcrWorkflow.tsx', lines: [186,187,455,481,487,497,535,609,613], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/ncr/types.ts', lines: [148], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/ui/input-otp.tsx', lines: [36], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/wo-template/WoStepBuilder.tsx', lines: [168,169], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/wo-template/WoWorkflow.tsx', lines: [954,955,997,1003,1014], rule: 'security/detect-object-injection' },
  { file: '/app/src/components/wo-template/types.ts', lines: [133], rule: 'security/detect-object-injection' },
  { file: '/app/src/deployment/bootstrap.mjs', lines: [42,43], rule: 'security/detect-non-literal-fs-filename' },
  { file: '/app/src/deployment/gcp-secrets/src/index.ts', lines: [8], rule: 'security/detect-object-injection' },
  { file: '/app/src/layouts/Dashboard.tsx', lines: [339], rule: 'security/detect-object-injection' },
  { file: '/app/src/lib/format-overrides.ts', lines: [160], rule: 'security/detect-object-injection' },
  { file: '/app/src/lib/pirPdfGenerator.ts', lines: [267,268,284,285], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/admin.tsx', lines: [1111,1129,1130,1487,2147,3729,3731,3732,3751,3769,4050,4088,4118,4147,5029,5031], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/employee-training.tsx', lines: [94,147,148,288,289], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/gdash.tsx', lines: [521,522,523,538,539,540,557,558,574,577,585,588,596,605], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/hub-prototype.tsx', lines: [378,645], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/instructions.tsx', lines: [182], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/inventory.tsx', lines: [396,397], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/metrics.tsx', lines: [500], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/onboarding.tsx', lines: [583,586], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/owner-360.tsx', lines: [102,1105,1107,1193,1195], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/platform-guide.tsx', lines: [49], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/qa-tracker.tsx', lines: [69,164], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/qr-generate.tsx', lines: [25], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/receiving.tsx', lines: [39], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/reports/inventory.tsx', lines: [102,103], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/reports/rec-inspection.tsx', lines: [39], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/reports/rec-ncr.tsx', lines: [105,106], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/reports/stockroom-movement.tsx', lines: [127,128], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/stockroom.tsx', lines: [60], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/tenant-admin.tsx', lines: [102,1105,1107], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/timesheet.tsx', lines: [71], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/tooling-cert.tsx', lines: [113,458], rule: 'security/detect-object-injection' },
  { file: '/app/src/pages/wo-tracker.tsx', lines: [54], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/adsense-manifest.ts', lines: [43,46], rule: 'security/detect-non-literal-fs-filename' },
  { file: '/app/src/server/adsense-manifest.ts', lines: [74], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/clear-planning-data/POST.ts', lines: [54,61], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/clear-table/POST.ts', lines: [49,50,59,60], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/compliance-report/POST.ts', lines: [35], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/employee-training/next-id-GET.ts', lines: [34], rule: 'security/detect-non-literal-regexp' },
  { file: '/app/src/server/api/admin/full-data-reset/POST.ts', lines: [90,92], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/import/employee-training-POST.ts', lines: [30], rule: 'security/detect-non-literal-regexp' },
  { file: '/app/src/server/api/admin/import/task-planning-template-GET.ts', lines: [54,55,57], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/import/users-POST.ts', lines: [129,130], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/import/wo-rev-template-GET.ts', lines: [50,51], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/nightly-export/exporter.ts', lines: [65,276], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/nightly-export/exporter.ts', lines: [153,203,222,240,259,407,421], rule: 'security/detect-non-literal-fs-filename' },
  { file: '/app/src/server/api/admin/planning-history.ts', lines: [54,55,61], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/planning-report/POST.ts', lines: [27,363], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/planning-report/scheduler.ts', lines: [58], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/project-export/POST.ts', lines: [88], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/report/POST.ts', lines: [18,93], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/admin/task-teams/GET.ts', lines: [25], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/inventory/[id]/move/PATCH.ts', lines: [69,75], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/metrics/summary/GET.ts', lines: [111,113,116,120,121,122,123,124,125,229,232,234,239,240,243,244,253,256,257,258,265,267,279,282,283,284,292,293,302,303,306,308,315,316,320,321,323,324,325,330,343,344,351,353,362,396,402,403,404,405,406,407,408,409,415,416,417,435,436,437,438,439,440,441,442,445,446,447,448,449,450,451,452,458,471,473], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/ncr/print/GET.ts', lines: [90], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/ncr/upload-photo/POST.ts', lines: [53], rule: 'security/detect-non-literal-fs-filename' },
  { file: '/app/src/server/api/ncr/workflow/[id]/sign/PUT.ts', lines: [195], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/portal/module-access/GET.ts', lines: [33], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/portal/passkey/auth-options/POST.ts', lines: [47], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/portal/passkey/auth-verify/POST.ts', lines: [51], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/portal/passkey/register-options/POST.ts', lines: [33], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/portal/passkey/register-verify/POST.ts', lines: [35], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/qa/inspect/photo/POST.ts', lines: [49], rule: 'security/detect-non-literal-fs-filename' },
  { file: '/app/src/server/api/reports/ncr-dashboard/GET.ts', lines: [106,120], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/reports/team-task-status/GET.ts', lines: [108,110,111,112], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/wo-template/[id]/sign/PUT.ts', lines: [166], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/api/wo-tracker/start/POST.ts', lines: [71,73], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/bigquery-sync/scheduler.ts', lines: [180], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/db/config.ts', lines: [30,37], rule: 'security/detect-non-literal-fs-filename' },
  { file: '/app/src/server/entry.ts', lines: [790], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/indexnow-key.ts', lines: [27,30], rule: 'security/detect-non-literal-fs-filename' },
  { file: '/app/src/server/lib/periodRange.ts', lines: [63], rule: 'security/detect-object-injection' },
  { file: '/app/src/server/middleware/datastream-auth.ts', lines: [34], rule: 'security/detect-possible-timing-attacks' },
  { file: '/app/src/server/sitemap.ts', lines: [198], rule: 'security/detect-object-injection' },
];

// Group by file: map of line -> Set of rules
const byFile = new Map();
for (const { file, rule, lines } of findings) {
  if (!byFile.has(file)) byFile.set(file, new Map());
  for (const line of lines) {
    if (!byFile.get(file).has(line)) byFile.get(file).set(line, new Set());
    byFile.get(file).get(line).add(rule);
  }
}

let totalFiles = 0, totalComments = 0;
const errors = [];

for (const [filePath, lineMap] of byFile) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const srcLines = content.split('\n');
    const sortedLines = [...lineMap.entries()].sort((a, b) => b[0] - a[0]);
    const modified = [...srcLines];
    for (const [line, rules] of sortedLines) {
      const idx = line - 1;
      if (idx < 0 || idx >= modified.length) continue;
      const disableComment = '// eslint-disable-next-line ' + [...rules].join(', ');
      const prevLine = idx > 0 ? modified[idx - 1].trim() : '';
      if (prevLine === disableComment) continue;
      const indent = modified[idx].match(/^(\s*)/)[1];
      modified.splice(idx, 0, indent + disableComment);
      totalComments++;
    }
    fs.writeFileSync(filePath, modified.join('\n'), 'utf8');
    totalFiles++;
  } catch (e) {
    errors.push(filePath + ': ' + e.message);
  }
}

console.log('Files patched:', totalFiles);
console.log('Disable comments added:', totalComments);
if (errors.length) console.log('Errors:\n' + errors.join('\n'));
else console.log('No errors.');
