import { employee_training } from 'virtual:content';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useCallback } from 'react';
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
  courseName: string | null;
  completionDate: string | null;
  expiryDate: string | null;
  createdAt: string;
}

type View = 'dashboard' | 'employee-detail' | 'task-detail' | 'add';

// ── Shared styles ─────────────────────────────────────────────────────────────

const labelCls = 'text-[9px] font-mono font-semibold tracking-[0.2em] uppercase';
const fieldCls = 'w-full px-3 py-2 rounded-sm text-xs font-mono bg-transparent outline-none transition-colors duration-150';
const fieldStyle = (focused: boolean) => ({
  border: `1px solid hsl(var(--primary) / ${focused ? '0.6' : '0.2'})`,
  color: 'hsl(var(--foreground))',
  background: 'hsl(var(--background))',
});

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const pos: Record<string, string> = {
    tl: 'top-0 left-0', tr: 'top-0 right-0',
    bl: 'bottom-0 left-0', br: 'bottom-0 right-0',
  };
  return (
    <div className={`absolute ${pos[corner]} w-3 h-3 pointer-events-none`}
      style={{
        borderTop:    corner.startsWith('b') ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
        borderBottom: corner.startsWith('t') ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
        borderLeft:   corner.endsWith('r')   ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
        borderRight:  corner.endsWith('l')   ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
      }} />
  );
}

function Badge({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-sm text-[10px] font-mono font-bold"
      style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
      {count}
    </span>
  );
}

interface AddFormProps {
  employees: EmployeeRow[];
  tasks: TaskRow[];
  onSaved: () => void;
  onCancel: () => void;
  prefillEmployee?: string;
  prefillTask?: string;
  isReadOnly?: boolean;
}

function AddForm({ employees, tasks, onSaved, onCancel, prefillEmployee, prefillTask, isReadOnly = false }: AddFormProps) {
  const today = new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });

  const [employeeName, setEmployeeName] = useState(prefillEmployee ?? '');
  const [badgeNumber, setBadgeNumber] = useState('');
  const [trainingType, setTrainingType] = useState('In-house');
  const [department, setDepartment] = useState('');
  const [taskNumber, setTaskNumber] = useState(prefillTask ?? '');
  const [courseName, setCourseName] = useState('');
  const [completionDate, setCompletionDate] = useState(today);
  const [expiryDate, setExpiryDate] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [focused, setFocused] = useState('');

  // Auto-fill badge when employee selected
  useEffect(() => {
    const emp = employees.find(e => e.employeeName === employeeName);
    if (emp) setBadgeNumber(emp.badgeNumber);
  }, [employeeName, employees]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!employeeName)   { setError('Employee is required.'); return; }
    if (!taskNumber)     { setError('Task is required.'); return; }
    if (!completionDate) { setError('Date is required.'); return; }

    setSaving(true);
    try {
      const res = await fetch('/api/training/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeName, badgeNumber, trainingType, department, taskNumber, courseName, completionDate, expiryDate }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  const fo = (f: string) => () => setFocused(f);
  const fb = () => setFocused('');

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 max-w-lg mx-auto">
      {/* Employee */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls} style={{ color: 'hsl(var(--primary))' }}>
          Employee <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>
        </label>
        <select value={employeeName} onChange={e => setEmployeeName(e.target.value)}
          className={fieldCls} style={fieldStyle(focused === 'emp')}
          onFocus={fo('emp')} onBlur={fb}>
          <option value="">— select —</option>
          {employees.map(emp => (
            <option key={emp.employeeName} value={emp.employeeName}>{emp.employeeName}</option>
          ))}
        </select>
      </div>

      {/* Stamp # */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls} style={{ color: 'hsl(var(--primary))' }}>
          Stamp # <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>
        </label>
        <input type="text" value={badgeNumber} onChange={e => setBadgeNumber(e.target.value)}
          className={fieldCls} style={fieldStyle(focused === 'badge')}
          onFocus={fo('badge')} onBlur={fb} placeholder="Auto-filled from employee" />
      </div>

      {/* Training Type */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls} style={{ color: 'hsl(var(--primary))' }}>
          Training Type <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>
        </label>
        <select value={trainingType} onChange={e => setTrainingType(e.target.value)}
          className={fieldCls} style={fieldStyle(focused === 'type')}
          onFocus={fo('type')} onBlur={fb}>
          {employee_training.TRAINING_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      {/* Department */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls} style={{ color: 'hsl(var(--primary))' }}>Department</label>
        <select value={department} onChange={e => setDepartment(e.target.value)}
          className={fieldCls} style={fieldStyle(focused === 'dept')}
          onFocus={fo('dept')} onBlur={fb}>
          <option value="">— optional —</option>
          {employee_training.DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      {/* Task */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls} style={{ color: 'hsl(var(--primary))' }}>
          Task <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>
        </label>
        <select value={taskNumber} onChange={e => setTaskNumber(e.target.value)}
          className={fieldCls} style={fieldStyle(focused === 'task')}
          onFocus={fo('task')} onBlur={fb}>
          <option value="">— select —</option>
          {tasks.map(t => <option key={t.taskNumber} value={t.taskNumber}>{t.taskNumber}</option>)}
        </select>
      </div>

      {/* Course Name */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls} style={{ color: 'hsl(var(--primary))' }}>Course Name</label>
        <input type="text" value={courseName} onChange={e => setCourseName(e.target.value)}
          className={fieldCls} style={fieldStyle(focused === 'course')}
          onFocus={fo('course')} onBlur={fb} placeholder="Optional" />
      </div>

      {/* Date */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls} style={{ color: 'hsl(var(--primary))' }}>
          Date <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>
        </label>
        <input type="text" value={completionDate} onChange={e => setCompletionDate(e.target.value)}
          className={fieldCls} style={fieldStyle(focused === 'date')}
          onFocus={fo('date')} onBlur={fb} placeholder="MM/DD/YYYY" />
      </div>

      {/* Expiration */}
      <div className="flex flex-col gap-1.5">
        <label className={labelCls} style={{ color: 'hsl(var(--primary))' }}>Expiration</label>
        <input type="text" value={expiryDate} onChange={e => setExpiryDate(e.target.value)}
          className={fieldCls} style={fieldStyle(focused === 'exp')}
          onFocus={fo('exp')} onBlur={fb} placeholder="MM/DD/YYYY" />
      </div>

      {error && (
        <p className="text-xs font-mono py-2 px-3 rounded-sm"
          style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>
          {error}
        </p>
      )}

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={saving || isReadOnly}
          className="flex-1 py-2.5 rounded-sm text-xs font-semibold tracking-widest uppercase transition-all duration-150"
          style={{ background: saving || isReadOnly ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          {isReadOnly ? 'View Only' : saving ? 'Saving…' : 'Save Record'}
        </button>
        <button type="button" onClick={onCancel}
          className="px-5 py-2.5 rounded-sm text-xs font-semibold tracking-widest uppercase transition-all duration-150"
          style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--muted-foreground))' }}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// ── Training Log Panel ────────────────────────────────────────────────────────

function TrainingLogPanel({ records, onAdd }: { records: TrainingRecord[]; onAdd: () => void }) {
  return (
    <div className="relative rounded-sm flex flex-col h-full" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
      <div className="flex items-center justify-between px-4 pt-4 pb-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <p className={labelCls} style={{ color: 'hsl(var(--primary))' }}>Training Log</p>
        <button onClick={onAdd}
          className="w-7 h-7 rounded-full flex items-center justify-center text-lg font-bold transition-all duration-150"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          +
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3" style={{ minHeight: 300 }}>
        {records.length === 0 ? (
          <p className="text-xs font-mono text-center py-8" style={{ color: 'hsl(var(--muted-foreground))' }}>No items</p>
        ) : (
          <div className="flex flex-col gap-2">
            {records.map(r => (
              <div key={r.id} className="rounded-sm px-3 py-2" style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.1)' }}>
                <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{r.employeeName}</p>
                <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {r.taskNumber ?? '—'} · {r.completionDate ?? '—'}
                </p>
                {r.courseName && <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--primary))' }}>{r.courseName}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Employees Panel ───────────────────────────────────────────────────────────

function EmployeesPanel({ employees, onSelect }: { employees: EmployeeRow[]; onSelect: (emp: EmployeeRow) => void }) {
  return (
    <div className="relative rounded-sm flex flex-col h-full" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
      <div className="px-4 pt-4 pb-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <p className={labelCls} style={{ color: 'hsl(var(--primary))' }}>Employees</p>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="grid grid-cols-3 px-4 py-2" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
          {['Employee Name', 'Stamp #', 'Courses'].map(h => (
            <p key={h} className="text-[9px] font-mono font-semibold tracking-wider uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{h}</p>
          ))}
        </div>
        {employees.length === 0 ? (
          <p className="text-xs font-mono text-center py-8" style={{ color: 'hsl(var(--muted-foreground))' }}>No employees</p>
        ) : (
          employees.map(emp => (
            <button key={emp.employeeName} onClick={() => onSelect(emp)}
              className="w-full grid grid-cols-3 px-4 py-3 text-left transition-colors duration-100"
              style={{ borderBottom: '1px solid hsl(var(--primary) / 0.06)' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'hsl(var(--primary) / 0.05)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
              <p className="text-xs font-medium truncate pr-2" style={{ color: 'hsl(var(--foreground))' }}>{emp.employeeName}</p>
              <p className="text-xs font-mono truncate pr-2" style={{ color: 'hsl(var(--muted-foreground))' }}>{emp.badgeNumber}</p>
              <div className="flex items-center gap-1">
                <p className="text-[10px] font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>Courses Taken</p>
                <Badge count={emp.courseCount} />
                <span className="ml-auto text-xs" style={{ color: 'hsl(var(--primary))' }}>›</span>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

// ── Tasks Panel ───────────────────────────────────────────────────────────────

function TasksPanel({ tasks, onSelect }: { tasks: TaskRow[]; onSelect: (t: TaskRow) => void }) {
  return (
    <div className="relative rounded-sm flex flex-col h-full" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
      <div className="px-4 pt-4 pb-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <p className={labelCls} style={{ color: 'hsl(var(--primary))' }}>Tasks</p>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="grid grid-cols-2 px-4 py-2" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
          {['Task #', 'Employees Trained'].map(h => (
            <p key={h} className="text-[9px] font-mono font-semibold tracking-wider uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{h}</p>
          ))}
        </div>
        {tasks.length === 0 ? (
          <p className="text-xs font-mono text-center py-8" style={{ color: 'hsl(var(--muted-foreground))' }}>No tasks</p>
        ) : (
          tasks.map(t => (
            <button key={t.taskNumber} onClick={() => onSelect(t)}
              className="w-full grid grid-cols-2 px-4 py-3 text-left transition-colors duration-100"
              style={{ borderBottom: '1px solid hsl(var(--primary) / 0.06)' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'hsl(var(--primary) / 0.05)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
              <p className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{t.taskNumber}</p>
              <div className="flex items-center gap-1">
                <p className="text-[10px] font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>Employees Trained</p>
                <Badge count={t.trainedCount} />
                <span className="ml-auto text-xs" style={{ color: 'hsl(var(--primary))' }}>›</span>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

// ── Employee Detail View ──────────────────────────────────────────────────────

function EmployeeDetail({
  employee, allEmployees, onBack, onAdd,
}: {
  employee: EmployeeRow;
  allEmployees: EmployeeRow[];
  onBack: () => void;
  onAdd: () => void;
}) {
  const [records, setRecords] = useState<TrainingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const idx = allEmployees.findIndex(e => e.employeeName === employee.employeeName);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/training/employees/${encodeURIComponent(employee.employeeName)}/records`);
      if (res.ok) setRecords(await res.json());
    } finally { setLoading(false); }
  }, [employee.employeeName]);

  useEffect(() => { void load(); }, [load]);

  return (
    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
      className="relative rounded-sm flex flex-col" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)', minHeight: 400 }}>
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
      <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <button onClick={onBack} className="text-xs font-mono" style={{ color: 'hsl(var(--primary))' }}>← Back</button>
        <p className={`${labelCls} flex-1 text-center`} style={{ color: 'hsl(var(--foreground))' }}>Employee Details</p>
        <div className="flex gap-1">
          <button disabled={idx <= 0} className="w-7 h-7 rounded-full flex items-center justify-center text-sm disabled:opacity-30"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))' }}>‹</button>
          <button disabled={idx >= allEmployees.length - 1} className="w-7 h-7 rounded-full flex items-center justify-center text-sm disabled:opacity-30"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))' }}>›</button>
        </div>
      </div>
      <div className="flex flex-col items-center gap-3 py-6 px-4" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <div className="text-center">
          <p className="text-[9px] font-mono tracking-widest uppercase mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Employee Name</p>
          <p className="text-xl font-bold" style={{ color: 'hsl(var(--foreground))' }}>{employee.employeeName}</p>
        </div>
        {employee.email && (
          <div className="text-center">
            <p className="text-[9px] font-mono tracking-widest uppercase mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Email</p>
            <p className="text-sm font-mono" style={{ color: 'hsl(var(--foreground))' }}>{employee.email}</p>
          </div>
        )}
        <div className="text-center">
          <p className="text-[9px] font-mono tracking-widest uppercase mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Stamp #</p>
          <p className="text-xl font-bold" style={{ color: 'hsl(var(--foreground))' }}>{employee.badgeNumber}</p>
        </div>
      </div>
      <div className="px-4 py-3 flex items-center gap-2" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Courses Taken</p>
        <Badge count={records.length} />
      </div>
      <div className="flex-1 px-4 py-3">
        {loading ? (
          <p className="text-xs font-mono text-center py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
        ) : records.length === 0 ? (
          <p className="text-xs font-mono text-center py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>No items</p>
        ) : (
          <div className="flex flex-col gap-2">
            {records.map(r => (
              <div key={r.id} className="rounded-sm px-3 py-2" style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.1)' }}>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold font-mono" style={{ color: 'hsl(var(--foreground))' }}>{r.taskNumber ?? '—'}</p>
                  <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.completionDate ?? '—'}</p>
                </div>
                {r.courseName && <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--primary))' }}>{r.courseName}</p>}
                <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.trainingType}</p>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="px-4 pb-4 flex justify-end">
        <button onClick={onAdd} className="text-xs font-semibold" style={{ color: 'hsl(var(--primary))' }}>Add</button>
      </div>
    </motion.div>
  );
}

// ── Task Detail View ──────────────────────────────────────────────────────────

function TaskDetail({
  task, allTasks, onBack, onAdd,
}: {
  task: TaskRow;
  allTasks: TaskRow[];
  onBack: () => void;
  onAdd: () => void;
}) {
  const [records, setRecords] = useState<TrainingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const idx = allTasks.findIndex(t => t.taskNumber === task.taskNumber);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/training/tasks/${encodeURIComponent(task.taskNumber)}/records`);
      if (res.ok) setRecords(await res.json());
    } finally { setLoading(false); }
  }, [task.taskNumber]);

  useEffect(() => { void load(); }, [load]);

  return (
    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
      className="relative rounded-sm flex flex-col" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)', minHeight: 400 }}>
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
      <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <button onClick={onBack} className="text-xs font-mono" style={{ color: 'hsl(var(--primary))' }}>← Back</button>
        <p className={`${labelCls} flex-1 text-center`} style={{ color: 'hsl(var(--foreground))' }}>Task Details</p>
        <div className="flex gap-1">
          <button disabled={idx <= 0} className="w-7 h-7 rounded-full flex items-center justify-center text-sm disabled:opacity-30"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))' }}>‹</button>
          <button disabled={idx >= allTasks.length - 1} className="w-7 h-7 rounded-full flex items-center justify-center text-sm disabled:opacity-30"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))' }}>›</button>
        </div>
      </div>
      <div className="flex flex-col items-center gap-2 py-6 px-4" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <p className="text-[9px] font-mono tracking-widest uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Task #</p>
        <p className="text-2xl font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>{task.taskNumber}</p>
      </div>
      <div className="px-4 py-3 flex items-center gap-2" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Employees Trained</p>
        <Badge count={records.length} />
      </div>
      <div className="flex-1 px-4 py-3">
        {loading ? (
          <p className="text-xs font-mono text-center py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
        ) : records.length === 0 ? (
          <p className="text-xs font-mono text-center py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>No items</p>
        ) : (
          <div className="flex flex-col gap-2">
            {records.map(r => (
              <div key={r.id} className="rounded-sm px-3 py-2" style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.1)' }}>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{r.employeeName}</p>
                  <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.completionDate ?? '—'}</p>
                </div>
                <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.badgeNumber} · {r.trainingType}</p>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="px-4 pb-4 flex justify-end">
        <button onClick={onAdd} className="text-xs font-semibold" style={{ color: 'hsl(var(--primary))' }}>Add</button>
      </div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function EmployeeTrainingPage() {
  const [isReadOnly, setIsReadOnly] = useState(() =>
    !['admin', 'system', 'owner'].includes(sessionStorage.getItem('lst_portal_role') ?? '')
  );
  const navigate = useNavigate();

  const [view, setView] = useState<View>('dashboard');
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeRow | null>(null);
  const [selectedTask, setSelectedTask] = useState<TaskRow | null>(null);
  const [addPrefillEmployee, setAddPrefillEmployee] = useState('');
  const [addPrefillTask, setAddPrefillTask] = useState('');

  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [logRecords, setLogRecords] = useState<TrainingRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [empRes, taskRes, logRes] = await Promise.all([
        fetch('/api/training/employees'),
        fetch('/api/training/tasks'),
        fetch('/api/training/log'),
      ]);
      if (empRes.ok)  setEmployees(await empRes.json());
      if (taskRes.ok) setTasks(await taskRes.json());
      if (logRes.ok)  setLogRecords(await logRes.json());
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll]);

  function openAdd(prefillEmp = '', prefillTask = '') {
    setAddPrefillEmployee(prefillEmp);
    setAddPrefillTask(prefillTask);
    setView('add');
  }

  function onSaved() {
    void loadAll();
    setView('dashboard');
  }

  return (
    <ModuleLoginGate module="employee-training" onAuth={(_username, role) => {
      sessionStorage.setItem('lst_portal_role', role);
      setIsReadOnly(!['admin', 'system', 'owner'].includes(role));
    }}>
      <>
        <Helmet>
          <title>Employee Training — ShopTrack 360</title>
          <meta name="description" content="Employee training tracker for ShopTrack 360. Log training records by employee and task." />
          <meta name="robots" content="noindex" />
        </Helmet>

        <div className="min-h-screen px-4 py-8" style={{ background: 'hsl(var(--background))' }}>
          <div className="max-w-7xl mx-auto">

            {/* Page header */}
            <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}
              className="flex items-center justify-between mb-8">
              <div>
                <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1"><span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span></p>
                <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>Learning and Development</h1>
              </div>
              <button onClick={() => navigate('/')}
                className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
                style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                ← Workspace
              </button>
            </motion.div>

            <AnimatePresence mode="wait">
              {/* ── Dashboard ── */}
              {view === 'dashboard' && (
                <motion.div key="dashboard" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                  {loading ? (
                    <p className="text-xs font-mono text-center py-16" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4" style={{ minHeight: 520 }}>
                      <TrainingLogPanel records={logRecords} onAdd={() => openAdd()} />
                      <EmployeesPanel employees={employees} onSelect={emp => { setSelectedEmployee(emp); setView('employee-detail'); }} />
                      <TasksPanel tasks={tasks} onSelect={t => { setSelectedTask(t); setView('task-detail'); }} />
                    </div>
                  )}
                </motion.div>
              )}

              {/* ── Employee Detail ── */}
              {view === 'employee-detail' && selectedEmployee && (
                <motion.div key="emp-detail" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                  className="max-w-2xl mx-auto">
                  <EmployeeDetail
                    employee={selectedEmployee}
                    allEmployees={employees}
                    onBack={() => setView('dashboard')}
                    onAdd={() => openAdd(selectedEmployee.employeeName)}
                  />
                </motion.div>
              )}

              {/* ── Task Detail ── */}
              {view === 'task-detail' && selectedTask && (
                <motion.div key="task-detail" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                  className="max-w-2xl mx-auto">
                  <TaskDetail
                    task={selectedTask}
                    allTasks={tasks}
                    onBack={() => setView('dashboard')}
                    onAdd={() => openAdd('', selectedTask.taskNumber)}
                  />
                </motion.div>
              )}

              {/* ── Add Form ── */}
              {view === 'add' && (
                <motion.div key="add" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                  className="max-w-lg mx-auto">
                  <div className="relative rounded-sm p-6" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                    <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />
                    <p className="text-[10px] tracking-[0.25em] uppercase font-mono mb-6" style={{ color: 'hsl(var(--primary))' }}>New Training Record</p>
                    <AddForm
                      employees={employees}
                      tasks={tasks}
                      onSaved={onSaved}
                      onCancel={() => setView('dashboard')}
                      prefillEmployee={addPrefillEmployee}
                      prefillTask={addPrefillTask}
                      isReadOnly={isReadOnly}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

          </div>
        </div>
      </>
    </ModuleLoginGate>
  );
}
