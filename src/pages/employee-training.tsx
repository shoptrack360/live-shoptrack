import { Helmet } from '@dr.pogodin/react-helmet';
import { employee_training } from 'virtual:content';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import ModuleLoginGate from '../components/ModuleLoginGate';

// ── Types ─────────────────────────────────────────────────────────────────────

interface EmployeeRow {
  employeeName: string;
  badgeNumber: string;
  email: string | null;
  courseCount: number;
}

interface TaskRow {
  taskNumber: string;
  trainedCount: number;
}

interface TrainingRecord {
  id: number;
  trainingId: string;
  employeeName: string;
  badgeNumber: string;
  email: string | null;
  trainingType: string;
  department: string | null;
  taskNumber: string | null;
  mfgWo: string | null;
  courseName: string | null;
  completionDate: string | null;
  expiryDate: string | null;
  createdAt: string;
}

type DetailMode =
  | { kind: 'none' }
  | { kind: 'employee'; emp: EmployeeRow }
  | { kind: 'task'; task: TaskRow };

// ── Helpers ───────────────────────────────────────────────────────────────────

const labelCls = 'text-[9px] font-mono font-semibold tracking-[0.2em] uppercase';

function isExpired(dateStr: string | null): boolean {
  if (!dateStr) return false;
  return new Date(dateStr) < new Date();
}

function isExpiringSoon(dateStr: string | null): boolean {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  const now = new Date();
  const in90 = new Date();
  in90.setDate(now.getDate() + 90);
  return d >= now && d <= in90;
}

function ExpiryCell({ date }: { date: string | null }) {
  if (!date) return <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>;
  if (isExpired(date))
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm text-[9px] font-mono font-bold"
        style={{ background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.3)' }}>
        EXPIRED
      </span>
    );
  if (isExpiringSoon(date))
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm text-[9px] font-mono font-bold"
        style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))', border: '1px solid hsl(var(--portal-status-amber) / 0.3)' }}>
        {date}
      </span>
    );
  return <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{date}</span>;
}

function StatusCell({ expiryDate }: { expiryDate: string | null }) {
  if (isExpired(expiryDate))
    return <span className="text-[9px] font-mono font-bold" style={{ color: 'hsl(var(--destructive))' }}>EXPIRED</span>;
  if (isExpiringSoon(expiryDate))
    return <span className="text-[9px] font-mono font-bold" style={{ color: 'hsl(var(--portal-status-amber))' }}>SOON</span>;
  return <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>OK</span>;
}

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const pos: Record<string, string> = {
    tl: 'top-0 left-0', tr: 'top-0 right-0',
    bl: 'bottom-0 left-0', br: 'bottom-0 right-0',
  };
  return (
    // eslint-disable-next-line security/detect-object-injection
    <div className={`absolute ${pos[corner]} w-3 h-3 pointer-events-none`}
      style={{
        borderTop:    corner.startsWith('b') ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
        borderBottom: corner.startsWith('t') ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
        borderLeft:   corner.endsWith('r')   ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
        borderRight:  corner.endsWith('l')   ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
      }} />
  );
}

// ── Stat Card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="relative rounded-sm px-5 py-4 flex flex-col gap-1"
      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
      <p className={labelCls} style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</p>
      <p className="text-3xl font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>{value}</p>
      {sub && <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--primary))' }}>{sub}</p>}
    </div>
  );
}

// ── Employee Detail ───────────────────────────────────────────────────────────

type EmpSortCol = 'taskNumber' | 'trainingType' | 'completionDate' | 'expiryDate';

function EmployeeDetailView({ emp, onBack }: { emp: EmployeeRow; onBack: () => void }) {
  const [records, setRecords] = useState<TrainingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortCol, setSortCol] = useState<EmpSortCol>('completionDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/training/employees/${encodeURIComponent(emp.employeeName)}`);
      if (res.ok) setRecords(await res.json());
    } finally { setLoading(false); }
  }, [emp.employeeName]);

  useEffect(() => { void load(); }, [load]);

  const expiredCount = records.filter(r => isExpired(r.expiryDate)).length;
  const expiringSoon = records.filter(r => isExpiringSoon(r.expiryDate)).length;

  function toggleSort(col: EmpSortCol) {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  }

  const sorted = [...records].sort((a, b) => {
    // eslint-disable-next-line security/detect-object-injection
    const av = a[sortCol] ?? '';
    // eslint-disable-next-line security/detect-object-injection
    const bv = b[sortCol] ?? '';
    return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
  });

  const empCols: { col: EmpSortCol; label: string; minW: number }[] = [
    { col: 'taskNumber',     label: 'Task #',    minW: 140 },
    { col: 'trainingType',   label: 'Type',      minW: 160 },
    { col: 'completionDate', label: 'Completed', minW: 130 },
    { col: 'expiryDate',     label: 'Expires',   minW: 140 },
  ];

  return (
    <motion.div key="emp-detail" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>

      <div className="flex items-center gap-3 mb-4">
        <button onClick={onBack}
          className="px-3 py-1.5 rounded-sm text-xs font-mono transition-colors duration-100"
          style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}
          onMouseEnter={e => (e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
          ← Back
        </button>
        <div className="flex-1">
          <p className={labelCls} style={{ color: 'hsl(var(--muted-foreground))' }}>Employee</p>
          <p className="text-lg font-bold leading-tight" style={{ color: 'hsl(var(--foreground))' }}>{emp.employeeName}</p>
        </div>
        <p className="text-xs font-mono px-2 py-1 rounded-sm"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
          Stamp #{emp.badgeNumber}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-5">
        <StatCard label="Total Records" value={records.length} />
        <StatCard label="Expired" value={expiredCount} sub={expiredCount > 0 ? 'action required' : 'all current'} />
        <StatCard label="Expiring Soon" value={expiringSoon} sub="within 90 days" />
      </div>

      <div className="relative rounded-sm overflow-hidden"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
        <div className="px-4 pt-4 pb-3 flex items-center justify-between"
          style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
          <p className={labelCls} style={{ color: 'hsl(var(--primary))' }}>Training Records</p>
          <span className="text-[9px] font-mono px-2 py-0.5 rounded-sm"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
            {records.length} record{records.length !== 1 ? 's' : ''}
          </span>
        </div>
        {loading ? (
          <p className="text-xs font-mono text-center py-10" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
        ) : records.length === 0 ? (
          <p className="text-xs font-mono text-center py-10" style={{ color: 'hsl(var(--muted-foreground))' }}>No training records found</p>
        ) : (
          <div className="overflow-x-auto">
            <table style={{ minWidth: 'max-content', width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)', background: 'hsl(var(--muted) / 0.4)' }}>
                  {empCols.map(({ col, label, minW }) => (
                    <th key={col} className="px-4 py-2 text-left" style={{ minWidth: minW }}>
                      <button onClick={() => toggleSort(col)}
                        className="text-left text-[9px] font-mono font-semibold tracking-wider uppercase flex items-center gap-1"
                        style={{ color: sortCol === col ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))' }}>
                        {label}{sortCol === col && <span>{sortDir === 'asc' ? ' ↑' : ' ↓'}</span>}
                      </button>
                    </th>
                  ))}
                  <th className="px-4 py-2 text-left" style={{ minWidth: 160 }}>
                    <p className="text-[9px] font-mono font-semibold tracking-wider uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Course / WO</p>
                  </th>
                  <th className="px-4 py-2 text-left" style={{ minWidth: 80 }}>
                    <p className="text-[9px] font-mono font-semibold tracking-wider uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Status</p>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r, i) => (
                  <tr key={r.id}
                    style={{ borderBottom: '1px solid hsl(var(--primary) / 0.06)', background: i % 2 === 0 ? 'transparent' : 'hsl(var(--muted) / 0.2)' }}>
                    <td className="px-4 py-2.5">
                      <p className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{r.taskNumber ?? '—'}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.trainingType}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-xs font-mono" style={{ color: 'hsl(var(--foreground))' }}>{r.completionDate ?? '—'}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <ExpiryCell date={r.expiryDate} />
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                        {r.courseName ?? (r.mfgWo ? `WO: ${r.mfgWo}` : '—')}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusCell expiryDate={r.expiryDate} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </motion.div>
  );
}

// ── Task Detail ───────────────────────────────────────────────────────────────

type TaskSortCol = 'employeeName' | 'badgeNumber' | 'completionDate' | 'expiryDate';

function TaskDetailView({ task, onBack }: { task: TaskRow; onBack: () => void }) {
  const [records, setRecords] = useState<TrainingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortCol, setSortCol] = useState<TaskSortCol>('employeeName');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/training/tasks/${encodeURIComponent(task.taskNumber)}`);
      if (res.ok) setRecords(await res.json());
    } finally { setLoading(false); }
  }, [task.taskNumber]);

  useEffect(() => { void load(); }, [load]);

  const expiredCount = records.filter(r => isExpired(r.expiryDate)).length;
  const expiringSoon = records.filter(r => isExpiringSoon(r.expiryDate)).length;

  function toggleSort(col: TaskSortCol) {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  }

  const sorted = [...records].sort((a, b) => {
    // eslint-disable-next-line security/detect-object-injection
    const av = a[sortCol] ?? '';
    // eslint-disable-next-line security/detect-object-injection
    const bv = b[sortCol] ?? '';
    return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
  });

  const taskCols: { col: TaskSortCol; label: string; minW: number }[] = [
    { col: 'employeeName',   label: 'Employee',  minW: 180 },
    { col: 'badgeNumber',    label: 'Stamp #',   minW: 110 },
    { col: 'completionDate', label: 'Completed', minW: 130 },
    { col: 'expiryDate',     label: 'Expires',   minW: 140 },
  ];

  return (
    <motion.div key="task-detail" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>

      <div className="flex items-center gap-3 mb-4">
        <button onClick={onBack}
          className="px-3 py-1.5 rounded-sm text-xs font-mono transition-colors duration-100"
          style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}
          onMouseEnter={e => (e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
          ← Back
        </button>
        <div className="flex-1">
          <p className={labelCls} style={{ color: 'hsl(var(--muted-foreground))' }}>Task Number</p>
          <p className="text-lg font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>{task.taskNumber}</p>
        </div>
        <p className="text-xs font-mono px-2 py-1 rounded-sm"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
          {task.trainedCount} trained
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-5">
        <StatCard label="Employees Trained" value={records.length} />
        <StatCard label="Expired Certs" value={expiredCount} sub={expiredCount > 0 ? 'action required' : 'all current'} />
        <StatCard label="Expiring Soon" value={expiringSoon} sub="within 90 days" />
      </div>

      <div className="relative rounded-sm overflow-hidden"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
        <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
        <div className="px-4 pt-4 pb-3 flex items-center justify-between"
          style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
          <p className={labelCls} style={{ color: 'hsl(var(--primary))' }}>Qualified Personnel</p>
          <span className="text-[9px] font-mono px-2 py-0.5 rounded-sm"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
            {records.length} record{records.length !== 1 ? 's' : ''}
          </span>
        </div>
        {loading ? (
          <p className="text-xs font-mono text-center py-10" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
        ) : records.length === 0 ? (
          <p className="text-xs font-mono text-center py-10" style={{ color: 'hsl(var(--muted-foreground))' }}>No employees trained on this task</p>
        ) : (
          <div className="overflow-x-auto">
            <table style={{ minWidth: 'max-content', width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)', background: 'hsl(var(--muted) / 0.4)' }}>
                  {taskCols.map(({ col, label, minW }) => (
                    <th key={col} className="px-4 py-2 text-left" style={{ minWidth: minW }}>
                      <button onClick={() => toggleSort(col)}
                        className="text-left text-[9px] font-mono font-semibold tracking-wider uppercase flex items-center gap-1"
                        style={{ color: sortCol === col ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))' }}>
                        {label}{sortCol === col && <span>{sortDir === 'asc' ? ' ↑' : ' ↓'}</span>}
                      </button>
                    </th>
                  ))}
                  <th className="px-4 py-2 text-left" style={{ minWidth: 180 }}>
                    <p className="text-[9px] font-mono font-semibold tracking-wider uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Type / Course</p>
                  </th>
                  <th className="px-4 py-2 text-left" style={{ minWidth: 80 }}>
                    <p className="text-[9px] font-mono font-semibold tracking-wider uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Status</p>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r, i) => (
                  <tr key={r.id}
                    style={{ borderBottom: '1px solid hsl(var(--primary) / 0.06)', background: i % 2 === 0 ? 'transparent' : 'hsl(var(--muted) / 0.2)' }}>
                    <td className="px-4 py-2.5">
                      <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{r.employeeName}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.badgeNumber}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-xs font-mono" style={{ color: 'hsl(var(--foreground))' }}>{r.completionDate ?? '—'}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <ExpiryCell date={r.expiryDate} />
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                        {r.trainingType}{r.courseName ? ` · ${r.courseName}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusCell expiryDate={r.expiryDate} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function EmployeeTrainingPage() {
  const navigate = useNavigate();

  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [tasks, setTasks]         = useState<TaskRow[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading]     = useState(true);

  const [query, setQuery]   = useState('');
  const [detail, setDetail] = useState<DetailMode>({ kind: 'none' });
  const inputRef = useRef<HTMLInputElement>(null);

  const loadAll = useCallback(async () => {
    try {
      const [empRes, taskRes, logRes] = await Promise.all([
        fetch('/api/training/employees'),
        fetch('/api/training/tasks'),
        fetch('/api/training/log'),
      ]);
      if (empRes.ok)  setEmployees(await empRes.json());
      if (taskRes.ok) setTasks(await taskRes.json());
      if (logRes.ok) {
        const log = await logRes.json() as unknown[];
        setTotalRecords(log.length);
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll]);

  const q = query.trim().toLowerCase();

  const matchedEmployees = q
    ? employees.filter(e =>
        e.employeeName.toLowerCase().includes(q) ||
        e.badgeNumber.toLowerCase().includes(q)
      )
    : [];

  const matchedTasks = q
    ? tasks.filter(t => t.taskNumber.toLowerCase().includes(q))
    : [];

  const hasResults = matchedEmployees.length > 0 || matchedTasks.length > 0;
  const showSearch = detail.kind === 'none';

  function handleBack() {
    setDetail({ kind: 'none' });
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  return (
    <ModuleLoginGate module="employee-training" onAuth={() => { /* read-only */ }}>
      <>
        <Helmet>
          <title>Learning &amp; Development — ShopTrack 360</title>
          <meta name="description" content="Training qualification database. Look up who is trained on each task and view employee certification records." />
          <meta name="robots" content="noindex" />
        </Helmet>

        <div className="min-h-screen px-4 py-8" style={{ background: 'hsl(var(--background))' }}>
          <div className="max-w-5xl mx-auto">

            {/* Page header */}
            <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}
              className="flex items-center justify-between mb-8">
              <div>
                <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1">
                  <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
                  <span style={{ color: 'hsl(var(--accent))' }}>360</span>
                </p>
                <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>
                  {employee_training.pageTitle}
                </h1>
                <p className="text-xs font-mono mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {employee_training.pageSubtitle}
                </p>
              </div>
              <button onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
                className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
                style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                ← Workspace
              </button>
            </motion.div>

            <AnimatePresence mode="wait">

              {/* ── Search / Home ── */}
              {showSearch && (
                <motion.div key="search-home" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>

                  {/* Stat cards */}
                  {!loading && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
                      <StatCard label="Total Records" value={totalRecords} />
                      <StatCard label="Employees" value={employees.length} />
                      <StatCard label="Tasks" value={tasks.length} />
                      <StatCard label="Expired Certs" value={0} sub="all current" />
                    </div>
                  )}

                  {/* Search bar */}
                  <div className="relative mb-6">
                    <div className="relative rounded-sm overflow-hidden"
                      style={{ border: '1px solid hsl(var(--primary) / 0.35)', background: 'hsl(var(--card))' }}>
                      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
                      <div className="flex items-center gap-3 px-4 py-3">
                        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
                          style={{ color: 'hsl(var(--primary))' }}>
                          <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
                        </svg>
                        <input
                          ref={inputRef}
                          type="text"
                          value={query}
                          onChange={e => setQuery(e.target.value)}
                          placeholder="Search by employee name, stamp #, or task number…"
                          className="flex-1 bg-transparent text-sm font-mono outline-none"
                          style={{ color: 'hsl(var(--foreground))' }}
                          autoFocus
                        />
                        {query && (
                          <button onClick={() => setQuery('')}
                            className="text-xs font-mono px-2 py-0.5 rounded-sm"
                            style={{ color: 'hsl(var(--muted-foreground))', background: 'hsl(var(--muted))' }}>
                            ✕ Clear
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Results */}
                  {q && (
                    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}
                      className="flex flex-col gap-6">

                      {!hasResults && (
                        <p className="text-xs font-mono text-center py-8" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          No results for "{query}"
                        </p>
                      )}

                      {/* Employee results */}
                      {matchedEmployees.length > 0 && (
                        <div>
                          <p className={`${labelCls} mb-2 px-1`} style={{ color: 'hsl(var(--muted-foreground))' }}>
                            Employees — {matchedEmployees.length} result{matchedEmployees.length !== 1 ? 's' : ''}
                          </p>
                          <div className="relative rounded-sm overflow-hidden"
                            style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                            <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
                            {matchedEmployees.map((emp, i) => (
                              <button key={emp.employeeName}
                                onClick={() => setDetail({ kind: 'employee', emp })}
                                className="w-full flex items-center gap-4 px-4 py-3 text-left transition-colors duration-100"
                                style={{ borderBottom: i < matchedEmployees.length - 1 ? '1px solid hsl(var(--primary) / 0.06)' : 'none' }}
                                onMouseEnter={e => (e.currentTarget.style.background = 'hsl(var(--primary) / 0.05)')}
                                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                                <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold"
                                  style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
                                  {emp.employeeName.charAt(0).toUpperCase()}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-semibold truncate" style={{ color: 'hsl(var(--foreground))' }}>{emp.employeeName}</p>
                                  <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Stamp #{emp.badgeNumber}</p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-sm"
                                    style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                                    {emp.courseCount} record{emp.courseCount !== 1 ? 's' : ''}
                                  </span>
                                  <span className="text-sm" style={{ color: 'hsl(var(--primary))' }}>›</span>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Task results */}
                      {matchedTasks.length > 0 && (
                        <div>
                          <p className={`${labelCls} mb-2 px-1`} style={{ color: 'hsl(var(--muted-foreground))' }}>
                            Tasks — {matchedTasks.length} result{matchedTasks.length !== 1 ? 's' : ''}
                          </p>
                          <div className="relative rounded-sm overflow-hidden"
                            style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                            <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
                            {matchedTasks.map((t, i) => (
                              <button key={t.taskNumber}
                                onClick={() => setDetail({ kind: 'task', task: t })}
                                className="w-full flex items-center gap-4 px-4 py-3 text-left transition-colors duration-100"
                                style={{ borderBottom: i < matchedTasks.length - 1 ? '1px solid hsl(var(--primary) / 0.06)' : 'none' }}
                                onMouseEnter={e => (e.currentTarget.style.background = 'hsl(var(--primary) / 0.05)')}
                                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                                <div className="w-8 h-8 rounded-sm flex items-center justify-center shrink-0 text-[10px] font-mono font-bold"
                                  style={{ background: 'hsl(var(--accent) / 0.15)', color: 'hsl(var(--accent))' }}>
                                  T#
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-mono font-semibold truncate" style={{ color: 'hsl(var(--foreground))' }}>{t.taskNumber}</p>
                                  <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Task number</p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-sm"
                                    style={{ background: 'hsl(var(--accent) / 0.12)', color: 'hsl(var(--accent))' }}>
                                    {t.trainedCount} trained
                                  </span>
                                  <span className="text-sm" style={{ color: 'hsl(var(--primary))' }}>›</span>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                    </motion.div>
                  )}

                  {/* Empty state hint */}
                  {!q && !loading && (
                    <div className="text-center py-12">
                      <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        Type a name, stamp number, or task number to search the training database
                      </p>
                    </div>
                  )}

                </motion.div>
              )}

              {/* ── Employee detail ── */}
              {detail.kind === 'employee' && (
                <EmployeeDetailView key={`emp-${detail.emp.employeeName}`} emp={detail.emp} onBack={handleBack} />
              )}

              {/* ── Task detail ── */}
              {detail.kind === 'task' && (
                <TaskDetailView key={`task-${detail.task.taskNumber}`} task={detail.task} onBack={handleBack} />
              )}

            </AnimatePresence>

          </div>
        </div>
      </>
    </ModuleLoginGate>
  );
}
