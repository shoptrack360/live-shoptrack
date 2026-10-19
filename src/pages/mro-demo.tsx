import { mro_demo } from 'virtual:content';
/**
 * /mro-demo — MRO Demo Report
 * Standalone dark dashboard powered by hardcoded CSV data (no ShopTrack 360 DB).
 * 4 tabs: Overview · Timesheet · QA · Work Orders
 */
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';

// ─── Data (from uploaded CSVs) ────────────────────────────────────────────────

const WORK_ORDERS = [
  { wo: 'ST-001', description: 'WO Testing',                    steps: 8, revision: 'A', manager: 'ES',   planned: '8/13/2026' },
  { wo: 'ST-002', description: 'Test',                          steps: 2, revision: 'A', manager: 'ES',   planned: '8/15/2026' },
  { wo: 'ST-004', description: 'Test',                          steps: 4, revision: 'A', manager: 'ES',   planned: '8/15/2026' },
  { wo: 'ST-005', description: 'App Testing',                   steps: 4, revision: 'B', manager: 'ES',   planned: '8/15/2026' },
  { wo: 'ST-006', description: 'Remove and replace entry door', steps: 5, revision: 'A', manager: 'MM',   planned: '8/17/2026' },
  { wo: 'ST-007', description: 'R/H Engine removal',            steps: 2, revision: 'A', manager: 'MM',   planned: '8/20/2026' },
  { wo: 'ST-008', description: 'Engine run',                    steps: 1, revision: 'A', manager: 'Mike', planned: '9/16/2026' },
  { wo: 'ST-011', description: 'Paint',                         steps: 5, revision: 'B', manager: 'MM',   planned: '8/15/2026' },
];

const TIMESHEET = [
  { logId: '8466f16d', name: 'Mike',       stamp: 'admin',   wo: 'ST-001', step: 'Step 1', rework: 'No',  dateIn: '6/28/2026 17:55:11', dateOut: '6/28/2026 17:55:34', hours: '0:00:23', status: 'Completed' },
  { logId: '853c5b2f', name: 'Mike',       stamp: 'admin',   wo: 'ST-001', step: 'Step 2', rework: 'No',  dateIn: '6/29/2026 0:28:35',  dateOut: '6/29/2026 0:28:52',  hours: '0:00:17', status: 'Completed' },
  { logId: '47433b3a', name: 'Mike',       stamp: 'admin',   wo: 'ST-001', step: 'Step 2', rework: 'No',  dateIn: '6/28/2026 18:19:33', dateOut: '6/28/2026 18:20:01', hours: '0:00:28', status: 'Completed' },
  { logId: 'fec9d420', name: 'Emilia',     stamp: 'system',  wo: 'ST-005', step: 'Step 4', rework: 'No',  dateIn: '8/17/2026 18:43:36', dateOut: '8/17/2026 18:43:48', hours: '0:00:12', status: 'Completed' },
  { logId: 'a31ee7cb', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 1', rework: 'No',  dateIn: '8/17/2026 8:17:41',  dateOut: '8/17/2026 8:23:35',  hours: '0:05:54', status: 'Completed' },
  { logId: '118a81b7', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 2', rework: 'No',  dateIn: '8/17/2026 8:17:59',  dateOut: '8/17/2026 8:23:42',  hours: '0:05:43', status: 'Completed' },
  { logId: 'fed9b646', name: 'New Hire',   stamp: 'Test',    wo: 'ST-006', step: 'Step 3', rework: 'No',  dateIn: '8/17/2026 8:21:24',  dateOut: '8/17/2026 8:23:52',  hours: '0:02:28', status: 'Completed' },
  { logId: '965d016f', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 4', rework: 'No',  dateIn: '8/17/2026 8:22:00',  dateOut: '8/17/2026 8:24:00',  hours: '0:02:00', status: 'Completed' },
  { logId: '30a17ee3', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 5', rework: 'No',  dateIn: '8/17/2026 8:22:35',  dateOut: '8/17/2026 8:24:06',  hours: '0:01:31', status: 'Completed' },
  { logId: 'dddd15e4', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 5', rework: 'No',  dateIn: '8/17/2026 8:30:42',  dateOut: '8/17/2026 8:31:09',  hours: '0:00:27', status: 'Completed' },
  { logId: '5f66cdcf', name: 'Mike',       stamp: 'admin',   wo: 'ST-007', step: 'Step 1', rework: 'No',  dateIn: '8/20/2026 12:23:09', dateOut: '8/20/2026 12:23:42', hours: '0:00:33', status: 'Completed' },
  { logId: 'f827eb94', name: 'Mike',       stamp: 'admin',   wo: 'ST-007', step: 'Step 2', rework: 'No',  dateIn: '8/20/2026 12:23:26', dateOut: '8/20/2026 12:23:56', hours: '0:00:30', status: 'Completed' },
  { logId: '3c1d5d9f', name: 'Mike',       stamp: 'admin',   wo: 'ST-007', step: 'Step 2', rework: 'No',  dateIn: '8/24/2026 19:34:37', dateOut: '8/24/2026 19:35:04', hours: '0:00:27', status: 'Completed' },
  { logId: '1b6cbbc5', name: 'Mike',       stamp: 'admin',   wo: 'ST-002', step: 'Step 1', rework: 'Yes', dateIn: '9/1/2026 17:30:45',  dateOut: '9/1/2026 17:32:05',  hours: '0:01:20', status: 'Completed' },
  { logId: '6a6a4023', name: 'New Hire 2', stamp: 'newhire', wo: 'ST-004', step: 'Step 1', rework: 'No',  dateIn: '9/2/2026 6:03:56',   dateOut: '9/2/2026 6:04:34',   hours: '0:00:38', status: 'Completed' },
  { logId: 'ddae2f0c', name: 'Mike',       stamp: 'admin',   wo: 'ST-011', step: 'Step 5', rework: 'No',  dateIn: '9/6/2026 19:58:33',  dateOut: '9/6/2026 19:59:01',  hours: '0:00:28', status: 'Completed' },
  { logId: '5bd084ff', name: 'Mike',       stamp: 'admin',   wo: 'ST-011', step: 'Step 3', rework: 'No',  dateIn: '9/7/2026 12:50:26',  dateOut: '9/7/2026 12:50:48',  hours: '0:00:22', status: 'Completed' },
  { logId: '40bddc1b', name: 'Mike',       stamp: 'admin',   wo: 'ST-011', step: 'Step 4', rework: 'No',  dateIn: '9/7/2026 15:42:45',  dateOut: '9/7/2026 15:43:11',  hours: '0:00:26', status: 'Completed' },
  { logId: '2c931dd0', name: 'New Hire',   stamp: 'Test',    wo: 'ST-005', step: 'Step 1', rework: 'No',  dateIn: '9/12/2026 7:49:53',  dateOut: '9/12/2026 7:50:40',  hours: '0:00:47', status: 'Completed' },
  { logId: 'd34aeb1e', name: 'New Hire 2', stamp: 'newhire', wo: 'ST-005', step: 'Step 2', rework: 'No',  dateIn: '9/12/2026 7:52:31',  dateOut: '9/12/2026 7:53:12',  hours: '0:00:41', status: 'Completed' },
  { logId: '0d36ab80', name: 'Mike',       stamp: 'admin',   wo: 'ST-001', step: 'Step 2', rework: 'No',  dateIn: '9/12/2026 8:13:06',  dateOut: '9/12/2026 8:13:25',  hours: '0:00:19', status: 'Completed' },
  { logId: '069fb9e9', name: 'Mike',       stamp: 'admin',   wo: 'ST-005', step: 'Step 3', rework: 'No',  dateIn: '9/12/2026 8:38:12',  dateOut: '9/12/2026 8:38:32',  hours: '0:00:20', status: 'Completed' },
  { logId: '5ecd6288', name: 'Mike',       stamp: 'admin',   wo: 'ST-002', step: 'Step 2', rework: 'No',  dateIn: '9/12/2026 13:06:00', dateOut: '9/12/2026 13:06:23', hours: '0:00:23', status: 'Completed' },
  { logId: 'fa25893a', name: 'Mike',       stamp: 'admin',   wo: 'ST-004', step: 'Step 2', rework: 'No',  dateIn: '9/12/2026 23:35:02', dateOut: '9/12/2026 23:35:31', hours: '0:00:29', status: 'Completed' },
  { logId: '58858778', name: 'Mike',       stamp: 'admin',   wo: 'ST-008', step: 'Step 1', rework: 'No',  dateIn: '9/16/2026 1:52:53',  dateOut: '9/16/2026 1:53:11',  hours: '0:00:18', status: 'Completed' },
];

const QA_APPROVALS = [
  { logId: '818fc075', name: 'Emilia',     stamp: 'system',  wo: 'ST-001', step: 'Step 1', status: 'Approved', date: '7/5/2026'  },
  { logId: 'fbe656b5', name: 'Emilia',     stamp: 'system',  wo: 'ST-005', step: 'Step 4', status: 'Rejected', date: '8/17/2026' },
  { logId: '83edaf09', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 1', status: 'Approved', date: '8/17/2026' },
  { logId: '20412f3a', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 2', status: 'Approved', date: '8/17/2026' },
  { logId: 'bde57700', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 3', status: 'Rejected', date: '8/17/2026' },
  { logId: '82597162', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 4', status: 'Approved', date: '8/17/2026' },
  { logId: '48656d6f', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 3', status: 'Approved', date: '8/17/2026' },
  { logId: '724bb5b9', name: 'Mike',       stamp: 'admin',   wo: 'ST-006', step: 'Step 5', status: 'Approved', date: '8/17/2026' },
  { logId: 'ee9db903', name: 'Mike',       stamp: 'admin',   wo: 'ST-007', step: 'Step 1', status: 'Approved', date: '8/20/2026' },
  { logId: 'e4b85f5e', name: 'Mike',       stamp: 'admin',   wo: 'ST-007', step: 'Step 2', status: 'Rejected', date: '8/20/2026' },
  { logId: '4767c466', name: 'Mike',       stamp: 'admin',   wo: 'ST-007', step: 'Step 2', status: 'Approved', date: '8/24/2026' },
  { logId: 'a8a721fd', name: 'Mike',       stamp: 'admin',   wo: 'ST-005', step: 'Step 4', status: 'Approved', date: '8/29/2026' },
  { logId: 'a91c0850', name: 'Mike',       stamp: 'admin',   wo: 'ST-011', step: 'Step 5', status: 'Approved', date: '9/6/2026'  },
  { logId: 'c557faa0', name: 'Mike',       stamp: 'admin',   wo: 'ST-011', step: 'Step 3', status: 'Approved', date: '9/7/2026'  },
  { logId: '8ab60d3e', name: 'Mike',       stamp: 'admin',   wo: 'ST-011', step: 'Step 4', status: 'Approved', date: '9/7/2026'  },
  { logId: 'e536a6f9', name: 'Mike',       stamp: 'admin',   wo: 'ST-002', step: 'Step 1', status: 'Approved', date: '9/7/2026'  },
  { logId: '3c9920d2', name: 'Mike',       stamp: 'admin',   wo: 'ST-005', step: 'Step 1', status: 'Approved', date: '9/12/2026' },
  { logId: '57bcb4a8', name: 'New Hire 2', stamp: 'newhire', wo: 'ST-005', step: 'Step 2', status: 'Approved', date: '9/12/2026' },
  { logId: 'cf812ab5', name: 'New Hire 2', stamp: 'newhire', wo: 'ST-004', step: 'Step 1', status: 'Approved', date: '9/12/2026' },
  { logId: 'eed4de4f', name: 'Mike',       stamp: 'admin',   wo: 'ST-001', step: 'Step 2', status: 'Approved', date: '9/12/2026' },
  { logId: '05e9c3ed', name: 'Mike',       stamp: 'admin',   wo: 'ST-005', step: 'Step 3', status: 'Approved', date: '9/12/2026' },
  { logId: 'e949264a', name: 'Mike',       stamp: 'admin',   wo: 'ST-002', step: 'Step 2', status: 'Approved', date: '9/12/2026' },
  { logId: '36d81fcf', name: 'Mike',       stamp: 'admin',   wo: 'ST-004', step: 'Step 2', status: 'Rejected', date: '9/12/2026' },
  { logId: '4c983cfe', name: 'Mike',       stamp: 'admin',   wo: 'ST-008', step: 'Step 1', status: 'Approved', date: '9/16/2026' },
];

const ACTUAL_HOURS = [
  { wo: 'ST-001', step: 'Step 1', standard: '0:00:23', rework: '',        total: '0:00:23' },
  { wo: 'ST-001', step: 'Step 2', standard: '0:01:04', rework: '',        total: '0:01:04' },
  { wo: 'ST-002', step: 'Step 1', standard: '',        rework: '0:01:20', total: '0:01:20' },
  { wo: 'ST-002', step: 'Step 2', standard: '0:00:23', rework: '',        total: '0:00:23' },
  { wo: 'ST-004', step: 'Step 1', standard: '0:00:38', rework: '',        total: '0:00:38' },
  { wo: 'ST-004', step: 'Step 2', standard: '0:00:29', rework: '',        total: '0:00:29' },
  { wo: 'ST-005', step: 'Step 1', standard: '0:00:47', rework: '',        total: '0:00:47' },
  { wo: 'ST-005', step: 'Step 2', standard: '0:00:41', rework: '',        total: '0:00:41' },
  { wo: 'ST-005', step: 'Step 3', standard: '0:00:20', rework: '',        total: '0:00:20' },
  { wo: 'ST-005', step: 'Step 4', standard: '0:00:12', rework: '',        total: '0:00:12' },
  { wo: 'ST-006', step: 'Step 1', standard: '0:05:54', rework: '',        total: '0:05:54' },
  { wo: 'ST-006', step: 'Step 2', standard: '0:05:43', rework: '',        total: '0:05:43' },
  { wo: 'ST-006', step: 'Step 3', standard: '0:02:28', rework: '',        total: '0:02:28' },
  { wo: 'ST-006', step: 'Step 4', standard: '0:02:00', rework: '',        total: '0:02:00' },
  { wo: 'ST-006', step: 'Step 5', standard: '0:01:58', rework: '',        total: '0:01:58' },
  { wo: 'ST-007', step: 'Step 1', standard: '0:00:33', rework: '',        total: '0:00:33' },
  { wo: 'ST-007', step: 'Step 2', standard: '0:00:57', rework: '',        total: '0:00:57' },
  { wo: 'ST-008', step: 'Step 1', standard: '0:00:18', rework: '',        total: '0:00:18' },
  { wo: 'ST-011', step: 'Step 3', standard: '0:00:22', rework: '',        total: '0:00:22' },
  { wo: 'ST-011', step: 'Step 4', standard: '0:00:26', rework: '',        total: '0:00:26' },
  { wo: 'ST-011', step: 'Step 5', standard: '0:00:28', rework: '',        total: '0:00:28' },
];

// ─── Derived KPIs ─────────────────────────────────────────────────────────────

const totalInspections = QA_APPROVALS.length;
const approvedCount    = QA_APPROVALS.filter(r => r.status === 'Approved').length;
const rejectedCount    = QA_APPROVALS.filter(r => r.status === 'Rejected').length;
const firstPassYield   = Math.round((approvedCount / totalInspections) * 100);
const reworkEntries    = TIMESHEET.filter(r => r.rework === 'Yes').length;
const reworkRate       = Math.round((reworkEntries / TIMESHEET.length) * 100);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function timeToMinutes(t: string): number {
  if (!t) return 0;
  const parts = t.split(':').map(Number);
  return (parts[0] ?? 0) * 60 + (parts[1] ?? 0) + (parts[2] ?? 0) / 60;
}

function minutesToDisplay(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = Math.floor(mins % 60);
  const s = Math.round((mins % 1) * 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ─── Shared table cells ───────────────────────────────────────────────────────

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th
      className="text-left px-3 py-2 text-xs font-semibold whitespace-nowrap"
      style={{ color: 'hsl(var(--muted-foreground))', borderBottom: '1px solid hsl(var(--border))' }}
    >
      {children}
    </th>
  );
}

function Td({ children, mono }: { children: React.ReactNode; mono?: boolean }) {
  return (
    <td
      className={`px-3 py-2 text-sm whitespace-nowrap ${mono ? 'font-mono' : ''}`}
      style={{ color: 'hsl(var(--foreground))', borderBottom: '1px solid hsl(var(--border))' }}
    >
      {children}
    </td>
  );
}

// ─── Status badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const approved = status === 'Approved' || status === 'Completed';
  return (
    <span
      className="px-2 py-0.5 rounded text-xs font-semibold"
      style={
        approved
          ? { background: 'hsl(var(--status-approved) / 0.15)', color: 'hsl(var(--status-approved))' }
          : { background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))' }
      }
    >
      {status}
    </span>
  );
}

// ─── Tab: Overview ────────────────────────────────────────────────────────────

function OverviewTab() {
  const woTotals: Record<string, number> = {};
  for (const row of ACTUAL_HOURS) {
    const mins = timeToMinutes(row.total);
    woTotals[row.wo] = (woTotals[row.wo] ?? 0) + mins;
  }
  const maxMins = Math.max(...Object.values(woTotals));

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Work Orders',      value: String(WORK_ORDERS.length),  sub: 'Total in dataset',                      color: 'hsl(var(--primary))' },
          { label: 'Steps Logged',     value: String(TIMESHEET.length),    sub: 'Timesheet entries',                     color: 'hsl(var(--accent))' },
          { label: 'First-Pass Yield', value: `${firstPassYield}%`,        sub: `${approvedCount} / ${totalInspections} approved`, color: 'hsl(var(--status-approved))' },
          { label: 'Rework Rate',      value: `${reworkRate}%`,            sub: `${reworkEntries} rework entries`,       color: reworkRate > 10 ? 'hsl(var(--destructive))' : 'hsl(var(--muted-foreground))' },
        ].map(({ label, value, sub, color }) => (
          <div key={label} className="rounded-xl p-5 flex flex-col gap-2" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
            <span className="text-xs font-medium" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
            <span className="text-3xl font-bold" style={{ color }}>{value}</span>
            <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{sub}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* QA breakdown */}
        <div className="rounded-xl p-5" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
          <p className="text-sm font-semibold mb-4" style={{ color: 'hsl(var(--foreground))' }}>QA Results</p>
          <div className="space-y-3">
            {[
              { label: 'Approved', count: approvedCount, color: 'hsl(var(--status-approved))' },
              { label: 'Rejected', count: rejectedCount, color: 'hsl(var(--destructive))' },
            ].map(({ label, count, color }) => (
              <div key={label}>
                <div className="flex justify-between text-xs mb-1">
                  <span style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
                  <span style={{ color }}>{count}</span>
                </div>
                <div className="h-2 rounded-full" style={{ background: 'hsl(var(--muted))' }}>
                  <div className="h-2 rounded-full" style={{ width: `${(count / totalInspections) * 100}%`, background: color }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Hours per WO */}
        <div className="rounded-xl p-5" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
          <p className="text-sm font-semibold mb-4" style={{ color: 'hsl(var(--foreground))' }}>Hours per Work Order</p>
          <div className="space-y-2">
            {Object.entries(woTotals).sort((a, b) => b[1] - a[1]).map(([wo, mins]) => (
              <div key={wo}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{wo}</span>
                  <span style={{ color: 'hsl(var(--foreground))' }}>{minutesToDisplay(mins)}</span>
                </div>
                <div className="h-2 rounded-full" style={{ background: 'hsl(var(--muted))' }}>
                  <div className="h-2 rounded-full" style={{ width: `${(mins / maxMins) * 100}%`, background: 'hsl(var(--primary))' }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Period filter pill ───────────────────────────────────────────────────────

type Period = 'week' | 'all';

function PeriodFilter({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div className="flex items-center gap-1 mb-4">
      {(['week', 'all'] as Period[]).map((p) => (
        <button
          key={p}
          onClick={() => onChange(p)}
          className="px-3 py-1 rounded text-xs font-semibold transition-colors"
          style={
            value === p
              ? { background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }
              : { background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }
          }
        >
          {p === 'week' ? 'This Week' : 'All Time'}
        </button>
      ))}
    </div>
  );
}

function isThisWeek(dateStr: string): boolean {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return false;
  const now = new Date();
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - now.getDay()); // Sunday
  startOfWeek.setHours(0, 0, 0, 0);
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 7);
  return d >= startOfWeek && d < endOfWeek;
}

// ─── Tab: Timesheet ───────────────────────────────────────────────────────────

function TimesheetTab() {
  const [period, setPeriod] = useState<Period>('all');
  const rows = period === 'week' ? TIMESHEET.filter(r => isThisWeek(r.dateIn)) : TIMESHEET;

  return (
    <div>
      <PeriodFilter value={period} onChange={setPeriod} />
      {rows.length === 0 ? (
        <div
          className="rounded-xl px-6 py-10 text-center text-sm"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--muted-foreground))' }}
        >
          No timesheet entries for this week.
        </div>
      ) : (
        <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--border))' }}>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead style={{ background: 'hsl(var(--card))' }}>
                <tr>
                  <Th>Log ID</Th><Th>Name</Th><Th>Stamp</Th><Th>Work Order</Th>
                  <Th>Step</Th><Th>Rework</Th><Th>Date In</Th><Th>Date Out</Th>
                  <Th>Hours</Th><Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.logId} className="hover:opacity-80 transition-opacity" style={{ background: 'hsl(var(--background))' }}>
                    <Td mono>{row.logId.slice(0, 8)}</Td>
                    <Td>{row.name}</Td>
                    <Td mono>{row.stamp}</Td>
                    <Td mono>{row.wo}</Td>
                    <Td>{row.step}</Td>
                    <Td>
                      <span
                        className="px-2 py-0.5 rounded text-xs font-medium"
                        style={
                          row.rework === 'Yes'
                            ? { background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))' }
                            : { background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }
                        }
                      >
                        {row.rework}
                      </span>
                    </Td>
                    <Td>{row.dateIn}</Td>
                    <Td>{row.dateOut}</Td>
                    <Td mono>{row.hours}</Td>
                    <Td><StatusBadge status={row.status} /></Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tab: QA ──────────────────────────────────────────────────────────────────

function QaTab() {
  const [period, setPeriod] = useState<Period>('all');
  const rows = period === 'week' ? QA_APPROVALS.filter(r => isThisWeek(r.date)) : QA_APPROVALS;

  return (
    <div>
      <PeriodFilter value={period} onChange={setPeriod} />
      {rows.length === 0 ? (
        <div
          className="rounded-xl px-6 py-10 text-center text-sm"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--muted-foreground))' }}
        >
          No QA records for this week.
        </div>
      ) : (
        <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--border))' }}>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead style={{ background: 'hsl(var(--card))' }}>
                <tr>
                  <Th>Log ID</Th><Th>Inspector</Th><Th>Stamp</Th>
                  <Th>Work Order</Th><Th>Step</Th><Th>Status</Th><Th>Date</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.logId} className="hover:opacity-80 transition-opacity" style={{ background: 'hsl(var(--background))' }}>
                    <Td mono>{row.logId.slice(0, 8)}</Td>
                    <Td>{row.name}</Td>
                    <Td mono>{row.stamp}</Td>
                    <Td mono>{row.wo}</Td>
                    <Td>{row.step}</Td>
                    <Td><StatusBadge status={row.status} /></Td>
                    <Td>{row.date}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── WO status derivation ─────────────────────────────────────────────────────

type WoStatus = 'Not Started' | 'In Progress' | 'Completed';

function getWoStatus(woNumber: string, totalSteps: number): WoStatus {
  const logged = TIMESHEET.filter(r => r.wo === woNumber).length;
  if (logged === 0) return 'Not Started';
  if (logged >= totalSteps) return 'Completed';
  return 'In Progress';
}

function WoStatusBadge({ status }: { status: WoStatus }) {
  const styles: Record<WoStatus, { bg: string; color: string }> = {
    'Not Started': { bg: 'hsl(var(--muted))',                    color: 'hsl(var(--muted-foreground))' },
    'In Progress': { bg: 'hsl(var(--primary) / 0.15)',           color: 'hsl(var(--primary))' },
    'Completed':   { bg: 'hsl(var(--status-approved) / 0.15)',   color: 'hsl(var(--status-approved))' },
  };
  const { bg, color } = styles[status];
  return (
    <span
      className="px-2 py-0.5 rounded text-xs font-semibold whitespace-nowrap"
      style={{ background: bg, color }}
    >
      {status}
    </span>
  );
}

// ─── Tab: Work Orders ─────────────────────────────────────────────────────────

function WorkOrdersTab() {
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      {WORK_ORDERS.map((wo) => {
        const steps = ACTUAL_HOURS.filter(r => r.wo === wo.wo);
        const status = getWoStatus(wo.wo, wo.steps);
        const isOpen = expanded === wo.wo;
        return (
          <div key={wo.wo} className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--border))' }}>
            <button
              className="w-full flex items-center justify-between px-5 py-4 text-left transition-opacity hover:opacity-80"
              style={{ background: 'hsl(var(--card))' }}
              onClick={() => setExpanded(isOpen ? null : wo.wo)}
            >
              <div className="flex items-center gap-4 flex-wrap">
                <span className="font-mono font-semibold text-sm" style={{ color: 'hsl(var(--primary))' }}>{wo.wo}</span>
                <span className="text-sm" style={{ color: 'hsl(var(--foreground))' }}>{wo.description}</span>
                <span className="text-xs px-2 py-0.5 rounded" style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
                  Rev {wo.revision}
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs shrink-0" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span>{wo.steps} steps</span>
                <WoStatusBadge status={status} />
                <span>Mgr: {wo.manager}</span>
                <span>{wo.planned}</span>
                <span>{isOpen ? '▲' : '▼'}</span>
              </div>
            </button>

            {isOpen && (
              <div style={{ background: 'hsl(var(--background))' }}>
                {steps.length === 0 ? (
                  <p className="px-5 py-4 text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>No hours logged for this work order.</p>
                ) : (
                  <table className="w-full">
                    <thead>
                      <tr><Th>Step</Th><Th>Standard Hrs</Th><Th>Rework Hrs</Th><Th>Total</Th></tr>
                    </thead>
                    <tbody>
                      {steps.map((s) => (
                        <tr key={s.step}>
                          <Td>{s.step}</Td>
                          <Td mono>{s.standard || '—'}</Td>
                          <Td mono>
                            {s.rework
                              ? <span style={{ color: 'hsl(var(--destructive))' }}>{s.rework}</span>
                              : '—'}
                          </Td>
                          <Td mono>{s.total}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

type Tab = 'overview' | 'timesheet' | 'qa' | 'workorders';

const SESSION_TOKEN_KEY = 'lst_portal_token';

export default function MroDemoPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('overview');
  const [hydrated, setHydrated] = useState(false);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    setHydrated(true);
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    if (token) setAuthed(true);
  }, []);

  if (!hydrated) return null;

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--mro-bg))' }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
          <p className="text-sm font-mono mb-4" style={{ color: 'hsl(var(--foreground))' }}>
            Portal session required to view MRO Report.
          </p>
          <button
            onClick={() => { if (window.opener) { window.close(); } else { navigate('/?returnTo=/mro-demo'); } }}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            ← Sign In
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>MRO Report — ShopTrack 360</title>
        <meta name="description" content="MRO demo report with sample work order, timesheet, and QA data." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">MRO Report</h1>

      <div className="min-h-screen" style={{ background: 'hsl(var(--mro-bg))', color: 'hsl(var(--foreground))' }}>

        {/* Header */}
        <div
          className="sticky top-0 z-10 px-6 py-3 flex items-center justify-between gap-4"
          style={{ background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border))' }}
        >
          <div className="flex items-center gap-4">
            <p className="text-[10px] tracking-[0.3em] uppercase font-mono shrink-0">
              <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
              <span style={{ color: 'hsl(var(--accent))' }}>360</span>
            </p>
            <div
              className="h-5 w-px"
              style={{ background: 'hsl(var(--border))' }}
            />
            <span
              className="px-2 py-0.5 rounded text-xs font-bold font-mono"
              style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}
            >
              DEMO
            </span>
            <div className="flex flex-col gap-0.5">
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>ShopTrack MRO</span>
                <span className="text-sm font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>Overhaul Operations &amp; QA Dashboard</span>
              </div>
              <div className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Shop Timesheet Tracking · Labor Hours · QA Approvals &amp; Reports · First-Pass Quality
              </div>
            </div>
          </div>

          {/* Right side — status buttons + back */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Live Sheets — blue, pulsing dot */}
            <span
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold"
              style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}
            >
              <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'hsl(var(--primary))' }} />
              Live Sheets
            </span>

            {/* Synced — green dot */}
            <span
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold"
              style={{ background: 'hsl(var(--role-qa) / 0.15)', color: 'hsl(var(--role-qa))' }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--role-qa))' }} />
              Synced
            </span>

            {/* Read-Only — muted */}
            <span
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--muted-foreground))' }} />
              Read-Only
            </span>

            {/* Divider */}
            <div className="h-5 w-px mx-1" style={{ background: 'hsl(var(--border))' }} />

            {/* Back to Workspace */}
            <button
              onClick={() => navigate('/')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--border))';
                (e.currentTarget as HTMLButtonElement).style.color = 'hsl(var(--foreground))';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--muted))';
                (e.currentTarget as HTMLButtonElement).style.color = 'hsl(var(--muted-foreground))';
              }}
            >
              ← Workspace
            </button>
          </div>
        </div>

        {/* Tab nav */}
        <div className="px-6 flex gap-1 pt-4" style={{ borderBottom: '1px solid hsl(var(--border))' }}>
          {mro_demo.TABS.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setTab(id as Tab)}
              className="px-5 py-3 text-sm font-medium border-b-2 transition-colors"
              style={
                tab === id
                  ? { borderColor: 'hsl(var(--primary))', color: 'hsl(var(--primary))' }
                  : { borderColor: 'transparent', color: 'hsl(var(--muted-foreground))' }
              }
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-6 max-w-7xl mx-auto">
          {tab === 'overview'   && <OverviewTab />}
          {tab === 'timesheet'  && <TimesheetTab />}
          {tab === 'qa'         && <QaTab />}
          {tab === 'workorders' && <WorkOrdersTab />}
        </div>
      </div>
    </>
  );
}
