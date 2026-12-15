/**
 * KpiDataTab — Admin panel 9th tab
 *
 * Three panels:
 *   Top row  — Workforce Events (left) + Safety Events (right)
 *   Bottom   — Performance Metrics (full width, four editable rows)
 *
 * All API calls use adminFetch() (X-Admin-Token header).
 */
import { useState, useEffect, useCallback } from 'react';

// ── Types ─────────────────────────────────────────────────────────────────────

interface WorkforceEvent {
  id: number;
  eventType: string;
  employeeName: string;
  badgeNumber: string | null;
  department: string | null;
  eventDate: string;
  notes: string | null;
  createdAt: string;
}

interface SafetyEvent {
  id: number;
  eventType: string;
  employeeName: string;
  badgeNumber: string | null;
  eventDate: string;
  description: string | null;
  daysLost: number | null;
  resolved: number;
  createdAt: string;
}

interface PerfMetricRow {
  metricKey: string;
  actual: string;
  target: string;
  trend: string;
  updatedAt?: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const ADMIN_TOKEN_KEY = 'lst_admin_token';

function adminFetch(url: string, init?: RequestInit): Promise<Response> {
  const token = sessionStorage.getItem(ADMIN_TOKEN_KEY) ?? '';
  return fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token, ...(init?.headers ?? {}) },
  });
}

const WORKFORCE_TYPES: { value: string; label: string }[] = [
  { value: 'new_hire',    label: 'New Hire' },
  { value: 'voluntary',   label: 'Voluntary Separation' },
  { value: 'involuntary', label: 'Involuntary Separation' },
  { value: 'retirement',  label: 'Retirement' },
  { value: 'role_change', label: 'Role Change' },
];

const SAFETY_TYPES: { value: string; label: string }[] = [
  { value: 'recordable',        label: 'OSHA Recordable' },
  { value: 'lost_time',         label: 'Lost-Time Case' },
  { value: 'first_aid',         label: 'First Aid Only' },
  { value: 'near_miss',         label: 'Near Miss / Close Call' },
  { value: 'training_complete', label: 'Safety Training Complete' },
  { value: 'property_damage',   label: 'Property Damage' },
];

const PERF_METRICS: {
  key: string; label: string;
  actualPlaceholder: string; targetPlaceholder: string; trendPlaceholder: string;
}[] = [
  { key: 'on_time_delivery',       label: 'On-Time Delivery',       actualPlaceholder: 'e.g. 94.2%',     targetPlaceholder: 'e.g. ≥ 95.0%',    trendPlaceholder: 'e.g. ↑ +1.2%'      },
  { key: 'capacity_utilization',  label: 'Capacity Utilization',   actualPlaceholder: 'e.g. 87.5%',     targetPlaceholder: 'e.g. ≥ 85.0%',    trendPlaceholder: 'e.g. ↑ +2.3%'      },
  { key: 'mro_cycle_time',        label: 'Order Cycle Time',       actualPlaceholder: 'e.g. 11.4 days', targetPlaceholder: 'e.g. ≤ 14 days',  trendPlaceholder: 'e.g. ↓ -0.8 days'  },
  { key: 'customer_satisfaction', label: 'Customer Satisfaction',  actualPlaceholder: 'e.g. 4.7 / 5',  targetPlaceholder: 'e.g. ≥ 4.5 / 5', trendPlaceholder: 'e.g. ↑ +0.1'       },
  { key: 'first_pass_yield',      label: 'First-Pass Yield',       actualPlaceholder: 'e.g. 96.4%',     targetPlaceholder: 'e.g. ≥ 95.0%',    trendPlaceholder: 'e.g. ↑ +0.8%'      },
  { key: 'productivity',          label: 'Productivity',           actualPlaceholder: 'e.g. 92.1%',     targetPlaceholder: 'e.g. ≥ 90.0%',    trendPlaceholder: 'e.g. ↑ +1.5%'      },
];

function typeLabel(value: string, list: { value: string; label: string }[]): string {
  return list.find(t => t.value === value)?.label ?? value;
}

function typeBadgeColor(value: string): string {
  const map: Record<string, string> = {
    new_hire:          'hsl(var(--portal-status-green))',
    voluntary:         'hsl(var(--portal-status-amber))',
    involuntary:       'hsl(var(--portal-status-red))',
    retirement:        'hsl(var(--primary))',
    role_change:       'hsl(var(--portal-status-cyan))',
    recordable:        'hsl(var(--portal-status-red))',
    lost_time:         'hsl(var(--portal-status-red))',
    first_aid:         'hsl(var(--portal-status-amber))',
    near_miss:         'hsl(var(--portal-status-amber))',
    training_complete: 'hsl(var(--portal-status-green))',
    property_damage:   'hsl(var(--portal-status-rose))',
  };
  // eslint-disable-next-line security/detect-object-injection
  return map[value] ?? 'hsl(var(--muted-foreground))';
}

// ── Shared sub-components ─────────────────────────────────────────────────────

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="text-[9px] font-mono uppercase tracking-[0.2em] font-semibold block mb-1"
      style={{ color: 'hsl(var(--primary))' }}>
      {children}
    </label>
  );
}

function FieldInput({ value, onChange, placeholder, type = 'text' }: {
  value: string; onChange: (v: string) => void; placeholder?: string; type?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full text-xs font-mono rounded-sm px-2 py-1.5 outline-none"
      style={{
        background: 'hsl(var(--background))',
        border: '1px solid hsl(var(--primary) / 0.3)',
        color: 'hsl(var(--foreground))',
      }}
    />
  );
}

function FieldSelect({ value, onChange, options }: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className="w-full text-xs font-mono rounded-sm px-2 py-1.5 outline-none"
      style={{
        background: 'hsl(var(--background))',
        border: '1px solid hsl(var(--primary) / 0.3)',
        color: 'hsl(var(--foreground))',
      }}
    >
      <option value="">— Select type —</option>
      {options.map(o => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

function TypeBadge({ value, list }: { value: string; list: { value: string; label: string }[] }) {
  const color = typeBadgeColor(value);
  return (
    <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded-sm whitespace-nowrap"
      style={{ background: `${color}22`, color, border: `1px solid ${color}55` }}>
      {typeLabel(value, list)}
    </span>
  );
}

function ErrorPill({ msg }: { msg: string }) {
  return (
    <div className="text-[10px] font-mono px-3 py-1.5 rounded-sm"
      style={{ background: 'hsl(var(--portal-status-red) / 0.12)', color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.3)' }}>
      {msg}
    </div>
  );
}

function SuccessPill({ msg }: { msg: string }) {
  return (
    <div className="text-[10px] font-mono px-3 py-1.5 rounded-sm"
      style={{ background: 'hsl(var(--portal-status-green) / 0.12)', color: 'hsl(var(--portal-status-green))', border: '1px solid hsl(var(--portal-status-green) / 0.3)' }}>
      {msg}
    </div>
  );
}

// ── Workforce Panel ───────────────────────────────────────────────────────────

function WorkforcePanel({ adminRole }: { adminRole: string }) {
  const [events, setEvents] = useState<WorkforceEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [eventType, setEventType]       = useState('');
  const [employeeName, setEmployeeName] = useState('');
  const [badgeNumber, setBadgeNumber]   = useState('');
  const [department, setDepartment]     = useState('');
  const [eventDate, setEventDate]       = useState('');
  const [notes, setNotes]               = useState('');

  const load = useCallback(() => {
    setLoading(true);
    adminFetch('/api/admin/kpi/workforce-events')
      .then(r => r.json())
      .then((rows: WorkforceEvent[]) => setEvents(rows))
      .catch(() => setError('Failed to load events.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setSuccess('');
    if (!eventType || !employeeName.trim() || !eventDate) {
      setError('Event type, employee name, and date are required.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await adminFetch('/api/admin/kpi/workforce-events', {
        method: 'POST',
        body: JSON.stringify({
          eventType,
          employeeName: employeeName.trim(),
          badgeNumber:  badgeNumber.trim()  || undefined,
          department:   department.trim()   || undefined,
          eventDate,
          notes:        notes.trim()        || undefined,
        }),
      });
      if (!res.ok) {
        const d = await res.json() as { error?: string };
        setError(d.error ?? 'Failed to save event.');
      } else {
        setSuccess('Event logged.');
        setEventType(''); setEmployeeName(''); setBadgeNumber('');
        setDepartment(''); setEventDate(''); setNotes('');
        load();
      }
    } catch {
      setError('Network error.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    if (!confirm('Delete this workforce event?')) return;
    await adminFetch(`/api/admin/kpi/workforce-events/${id}`, { method: 'DELETE' });
    load();
  }

  const canDelete = ['admin', 'owner', 'system'].includes(adminRole);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-[11px] font-mono font-semibold uppercase tracking-[0.18em]"
          style={{ color: 'hsl(var(--portal-status-amber))' }}>Workforce Events</p>
        <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Log hires, separations, retirements, and role changes. Powers the Workforce Attrition KPI tab.
        </p>
      </div>

      {/* Log form */}
      <form onSubmit={handleSubmit} className="rounded-lg p-4 flex flex-col gap-3"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
        <p className="text-[10px] font-mono font-semibold uppercase tracking-[0.15em]"
          style={{ color: 'hsl(var(--foreground))' }}>Log Event</p>

        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2">
            <FieldLabel>Event Type *</FieldLabel>
            <FieldSelect value={eventType} onChange={setEventType} options={WORKFORCE_TYPES} />
          </div>
          <div>
            <FieldLabel>Employee Name *</FieldLabel>
            <FieldInput value={employeeName} onChange={setEmployeeName} placeholder="Full name" />
          </div>
          <div>
            <FieldLabel>Badge #</FieldLabel>
            <FieldInput value={badgeNumber} onChange={setBadgeNumber} placeholder="Optional" />
          </div>
          <div>
            <FieldLabel>Department</FieldLabel>
            <FieldInput value={department} onChange={setDepartment} placeholder="Optional" />
          </div>
          <div>
            <FieldLabel>Event Date *</FieldLabel>
            <FieldInput value={eventDate} onChange={setEventDate} type="date" />
          </div>
          <div className="col-span-2">
            <FieldLabel>Notes</FieldLabel>
            <FieldInput value={notes} onChange={setNotes} placeholder="Optional notes" />
          </div>
        </div>

        {error   && <ErrorPill   msg={error}   />}
        {success && <SuccessPill msg={success} />}

        <button type="submit" disabled={submitting}
          className="self-start text-[10px] font-mono font-semibold px-4 py-1.5 rounded-sm tracking-widest transition-opacity disabled:opacity-50"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          {submitting ? 'Saving…' : 'Log Event'}
        </button>
      </form>

      {/* History table */}
      <div className="rounded-lg overflow-hidden" style={{ border: '1px solid hsl(var(--border))' }}>
        <div className="px-3 py-2 flex items-center justify-between"
          style={{ background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border))' }}>
          <p className="text-[10px] font-mono font-semibold uppercase tracking-[0.15em]"
            style={{ color: 'hsl(var(--foreground))' }}>
            Event History
            <span className="ml-2 font-normal" style={{ color: 'hsl(var(--muted-foreground))' }}>
              ({events.length})
            </span>
          </p>
          <button onClick={load} className="text-[9px] font-mono opacity-60 hover:opacity-100 transition-opacity"
            style={{ color: 'hsl(var(--primary))' }}>↻ Refresh</button>
        </div>
        <div className="overflow-x-auto max-h-56 overflow-y-auto" style={{ background: 'hsl(var(--background))' }}>
          {loading ? (
            <p className="text-[10px] font-mono p-3" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
          ) : events.length === 0 ? (
            <p className="text-[10px] font-mono p-3" style={{ color: 'hsl(var(--muted-foreground))' }}>No events logged yet.</p>
          ) : (
            <table className="w-full text-[10px] font-mono border-collapse">
              <thead>
                <tr style={{ borderBottom: '1px solid hsl(var(--border))' }}>
                  {['Date', 'Type', 'Employee', 'Dept', 'Notes', ''].map(h => (
                    <th key={h} className="text-left px-2 py-1.5 font-semibold uppercase tracking-[0.12em] text-[9px] whitespace-nowrap sticky top-0"
                      style={{ color: 'hsl(var(--muted-foreground))', background: 'hsl(var(--card))' }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.map((ev, i) => (
                  <tr key={ev.id}
                    style={{ borderBottom: i < events.length - 1 ? '1px solid hsl(var(--border) / 0.5)' : 'none' }}>
                    <td className="px-2 py-1.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{ev.eventDate}</td>
                    <td className="px-2 py-1.5"><TypeBadge value={ev.eventType} list={WORKFORCE_TYPES} /></td>
                    <td className="px-2 py-1.5 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>
                      {ev.employeeName}
                      {ev.badgeNumber && <span className="ml-1 opacity-50">#{ev.badgeNumber}</span>}
                    </td>
                    <td className="px-2 py-1.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{ev.department ?? '—'}</td>
                    <td className="px-2 py-1.5 max-w-[140px] truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>{ev.notes ?? '—'}</td>
                    <td className="px-2 py-1.5">
                      {canDelete && (
                        <button onClick={() => handleDelete(ev.id)}
                          className="text-[9px] opacity-40 hover:opacity-100 transition-opacity"
                          style={{ color: 'hsl(var(--portal-status-red))' }}>✕</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Safety Panel ──────────────────────────────────────────────────────────────

function SafetyPanel({ adminRole }: { adminRole: string }) {
  const [events, setEvents] = useState<SafetyEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [eventType, setEventType]       = useState('');
  const [employeeName, setEmployeeName] = useState('');
  const [badgeNumber, setBadgeNumber]   = useState('');
  const [eventDate, setEventDate]       = useState('');
  const [description, setDescription]   = useState('');
  const [daysLost, setDaysLost]         = useState('');
  const [resolved, setResolved]         = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    adminFetch('/api/admin/kpi/safety-events')
      .then(r => r.json())
      .then((rows: SafetyEvent[]) => setEvents(rows))
      .catch(() => setError('Failed to load events.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setSuccess('');
    if (!eventType || !employeeName.trim() || !eventDate) {
      setError('Event type, employee name, and date are required.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await adminFetch('/api/admin/kpi/safety-events', {
        method: 'POST',
        body: JSON.stringify({
          eventType,
          employeeName: employeeName.trim(),
          badgeNumber:  badgeNumber.trim() || undefined,
          eventDate,
          description:  description.trim() || undefined,
          daysLost:     daysLost ? Number(daysLost) : null,
          resolved,
        }),
      });
      if (!res.ok) {
        const d = await res.json() as { error?: string };
        setError(d.error ?? 'Failed to save event.');
      } else {
        setSuccess('Event logged.');
        setEventType(''); setEmployeeName(''); setBadgeNumber(''); setEventDate('');
        setDescription(''); setDaysLost(''); setResolved(false);
        load();
      }
    } catch {
      setError('Network error.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    if (!confirm('Delete this safety event?')) return;
    await adminFetch(`/api/admin/kpi/safety-events/${id}`, { method: 'DELETE' });
    load();
  }

  const canDelete = ['admin', 'owner', 'system'].includes(adminRole);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-[11px] font-mono font-semibold uppercase tracking-[0.18em]"
          style={{ color: 'hsl(var(--portal-status-red))' }}>Safety & OSHA Events</p>
        <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Log recordables, near misses, training completions, and other safety events. Powers the Safety & OSHA KPI tab.
        </p>
      </div>

      {/* Log form */}
      <form onSubmit={handleSubmit} className="rounded-lg p-4 flex flex-col gap-3"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
        <p className="text-[10px] font-mono font-semibold uppercase tracking-[0.15em]"
          style={{ color: 'hsl(var(--foreground))' }}>Log Event</p>

        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2">
            <FieldLabel>Event Type *</FieldLabel>
            <FieldSelect value={eventType} onChange={setEventType} options={SAFETY_TYPES} />
          </div>
          <div>
            <FieldLabel>Employee Name *</FieldLabel>
            <FieldInput value={employeeName} onChange={setEmployeeName} placeholder="Full name" />
          </div>
          <div>
            <FieldLabel>Badge #</FieldLabel>
            <FieldInput value={badgeNumber} onChange={setBadgeNumber} placeholder="Optional" />
          </div>
          <div>
            <FieldLabel>Event Date *</FieldLabel>
            <FieldInput value={eventDate} onChange={setEventDate} type="date" />
          </div>
          <div>
            <FieldLabel>Days Lost (if applicable)</FieldLabel>
            <FieldInput value={daysLost} onChange={setDaysLost} type="number" placeholder="0" />
          </div>
          <div className="col-span-2">
            <FieldLabel>Description</FieldLabel>
            <FieldInput value={description} onChange={setDescription} placeholder="Brief description of the event" />
          </div>
          <div className="col-span-2 flex items-center gap-2">
            <input type="checkbox" id="safety-resolved-toggle" checked={resolved}
              onChange={e => setResolved(e.target.checked)}
              className="w-3.5 h-3.5 accent-primary" />
            <label htmlFor="safety-resolved-toggle" className="text-[10px] font-mono cursor-pointer"
              style={{ color: 'hsl(var(--foreground))' }}>
              Mark as resolved
            </label>
          </div>
        </div>

        {error   && <ErrorPill   msg={error}   />}
        {success && <SuccessPill msg={success} />}

        <button type="submit" disabled={submitting}
          className="self-start text-[10px] font-mono font-semibold px-4 py-1.5 rounded-sm tracking-widest transition-opacity disabled:opacity-50"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          {submitting ? 'Saving…' : 'Log Event'}
        </button>
      </form>

      {/* History table */}
      <div className="rounded-lg overflow-hidden" style={{ border: '1px solid hsl(var(--border))' }}>
        <div className="px-3 py-2 flex items-center justify-between"
          style={{ background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border))' }}>
          <p className="text-[10px] font-mono font-semibold uppercase tracking-[0.15em]"
            style={{ color: 'hsl(var(--foreground))' }}>
            Event History
            <span className="ml-2 font-normal" style={{ color: 'hsl(var(--muted-foreground))' }}>
              ({events.length})
            </span>
          </p>
          <button onClick={load} className="text-[9px] font-mono opacity-60 hover:opacity-100 transition-opacity"
            style={{ color: 'hsl(var(--primary))' }}>↻ Refresh</button>
        </div>
        <div className="overflow-x-auto max-h-56 overflow-y-auto" style={{ background: 'hsl(var(--background))' }}>
          {loading ? (
            <p className="text-[10px] font-mono p-3" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
          ) : events.length === 0 ? (
            <p className="text-[10px] font-mono p-3" style={{ color: 'hsl(var(--muted-foreground))' }}>No events logged yet.</p>
          ) : (
            <table className="w-full text-[10px] font-mono border-collapse">
              <thead>
                <tr style={{ borderBottom: '1px solid hsl(var(--border))' }}>
                  {['Date', 'Type', 'Employee', 'Days Lost', 'Description', 'Status', ''].map(h => (
                    <th key={h} className="text-left px-2 py-1.5 font-semibold uppercase tracking-[0.12em] text-[9px] whitespace-nowrap sticky top-0"
                      style={{ color: 'hsl(var(--muted-foreground))', background: 'hsl(var(--card))' }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.map((ev, i) => (
                  <tr key={ev.id}
                    style={{ borderBottom: i < events.length - 1 ? '1px solid hsl(var(--border) / 0.5)' : 'none' }}>
                    <td className="px-2 py-1.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{ev.eventDate}</td>
                    <td className="px-2 py-1.5"><TypeBadge value={ev.eventType} list={SAFETY_TYPES} /></td>
                    <td className="px-2 py-1.5 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>
                      {ev.employeeName}
                      {ev.badgeNumber && <span className="ml-1 opacity-50">#{ev.badgeNumber}</span>}
                    </td>
                    <td className="px-2 py-1.5 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      {ev.daysLost != null ? ev.daysLost : '—'}
                    </td>
                    <td className="px-2 py-1.5 max-w-[160px] truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      {ev.description ?? '—'}
                    </td>
                    <td className="px-2 py-1.5">
                      <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded-sm"
                        style={ev.resolved
                          ? { background: 'hsl(var(--portal-status-green) / 0.15)', color: 'hsl(var(--portal-status-green))' }
                          : { background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))' }}>
                        {ev.resolved ? 'Resolved' : 'Open'}
                      </span>
                    </td>
                    <td className="px-2 py-1.5">
                      {canDelete && (
                        <button onClick={() => handleDelete(ev.id)}
                          className="text-[9px] opacity-40 hover:opacity-100 transition-opacity"
                          style={{ color: 'hsl(var(--portal-status-red))' }}>✕</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Performance Metrics Panel ─────────────────────────────────────────────────

function PerformanceMetricsPanel() {
  const [saved,    setSaved]    = useState<Record<string, PerfMetricRow>>({});
  const [drafts,   setDrafts]   = useState<Record<string, PerfMetricRow>>({});
  const [saving,   setSaving]   = useState<Record<string, boolean>>({});
  const [statuses, setStatuses] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [loadError, setLoadError] = useState('');

  const load = useCallback(() => {
    adminFetch('/api/admin/kpi/performance-metrics')
      .then(r => r.json())
      .then((rows: PerfMetricRow[]) => {
        const map: Record<string, PerfMetricRow> = {};
        for (const r of rows) map[r.metricKey] = r;
        setSaved(map);
        setDrafts(prev => {
          const next = { ...prev };
          for (const r of rows) {
            if (!next[r.metricKey]) next[r.metricKey] = { ...r };
          }
          return next;
        });
      })
      .catch(() => setLoadError('Failed to load performance metrics.'));
  }, []);

  useEffect(() => { load(); }, [load]);

  function getDraft(key: string): PerfMetricRow {
    // eslint-disable-next-line security/detect-object-injection
    return drafts[key] ?? { metricKey: key, actual: '', target: '', trend: '' };
  }

  function setDraftField(key: string, field: keyof PerfMetricRow, value: string) {
    setDrafts(prev => ({ ...prev, [key]: { ...getDraft(key), [field]: value } }));
    // eslint-disable-next-line security/detect-object-injection
    setStatuses(prev => { const n = { ...prev }; delete n[key]; return n; });
  }

  async function handleSave(key: string) {
    const draft = getDraft(key);
    setSaving(prev => ({ ...prev, [key]: true }));
    // eslint-disable-next-line security/detect-object-injection
    setStatuses(prev => { const n = { ...prev }; delete n[key]; return n; });
    try {
      const res = await adminFetch('/api/admin/kpi/performance-metrics', {
        method: 'POST',
        body: JSON.stringify({ metricKey: key, actual: draft.actual, target: draft.target, trend: draft.trend }),
      });
      if (!res.ok) {
        const d = await res.json() as { error?: string };
        setStatuses(prev => ({ ...prev, [key]: { ok: false, msg: d.error ?? 'Save failed.' } }));
      } else {
        setSaved(prev => ({ ...prev, [key]: { ...draft } }));
        setStatuses(prev => ({ ...prev, [key]: { ok: true, msg: '✓ Saved' } }));
        // eslint-disable-next-line security/detect-object-injection
        setTimeout(() => setStatuses(prev => { const n = { ...prev }; delete n[key]; return n; }), 3000);
      }
    } catch {
      setStatuses(prev => ({ ...prev, [key]: { ok: false, msg: 'Network error.' } }));
    } finally {
      setSaving(prev => ({ ...prev, [key]: false }));
    }
  }

  function isDirty(key: string): boolean {
    const d = getDraft(key);
    // eslint-disable-next-line security/detect-object-injection
    const s = saved[key];
    if (!s) return d.actual !== '' || d.target !== '' || d.trend !== '';
    return d.actual !== s.actual || d.target !== s.target || d.trend !== s.trend;
  }

  return (
    <div className="rounded-lg overflow-hidden" style={{ border: '1px solid hsl(var(--border))' }}>
      {/* Panel header */}
      <div className="px-4 py-3 flex items-center justify-between"
        style={{ background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border))' }}>
        <div>
          <p className="text-[11px] font-mono font-semibold uppercase tracking-[0.18em]"
            style={{ color: 'hsl(var(--portal-status-purple))' }}>Performance Metrics</p>
          <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Update the four static performance metrics on the KPI dashboard. Each row is saved in place — no history.
            Leave fields blank to keep the dashboard's built-in fallback values.
          </p>
        </div>
        <button onClick={load}
          className="text-[9px] font-mono opacity-60 hover:opacity-100 transition-opacity ml-4 shrink-0"
          style={{ color: 'hsl(var(--primary))' }}>↻ Refresh</button>
      </div>

      {loadError && <div className="px-4 py-2"><ErrorPill msg={loadError} /></div>}

      {/* One row per metric */}
      <div style={{ background: 'hsl(var(--background))' }}>
        {PERF_METRICS.map((m, i) => {
          const draft      = getDraft(m.key);
          const status     = statuses[m.key];
          const isSaving   = saving[m.key] ?? false;
          const dirty      = isDirty(m.key);
          const lastSaved  = saved[m.key]?.updatedAt;

          return (
            <div key={m.key}
              style={{ borderBottom: i < PERF_METRICS.length - 1 ? '1px solid hsl(var(--border) / 0.6)' : 'none' }}>
              {/* Metric label + save button */}
              <div className="px-4 pt-3 pb-1 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <p className="text-[10px] font-mono font-semibold uppercase tracking-[0.15em] shrink-0"
                    style={{ color: 'hsl(var(--foreground))' }}>{m.label}</p>
                  {lastSaved && (
                    <span className="text-[9px] font-mono truncate"
                      style={{ color: 'hsl(var(--muted-foreground))' }}>
                      last saved {new Date(lastSaved).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-3">
                  {status && (
                    <span className="text-[9px] font-mono"
                      style={{ color: status.ok ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-red))' }}>
                      {status.msg}
                    </span>
                  )}
                  <button
                    onClick={() => handleSave(m.key)}
                    disabled={isSaving || !dirty}
                    className="text-[9px] font-mono font-semibold px-3 py-1 rounded-sm tracking-widest transition-opacity disabled:opacity-30"
                    style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
                    {isSaving ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </div>

              {/* Three input fields */}
              <div className="px-4 pb-3 grid grid-cols-3 gap-3">
                <div>
                  <FieldLabel>Actual Value</FieldLabel>
                  <FieldInput
                    value={draft.actual}
                    onChange={v => setDraftField(m.key, 'actual', v)}
                    placeholder={m.actualPlaceholder}
                  />
                </div>
                <div>
                  <FieldLabel>Target</FieldLabel>
                  <FieldInput
                    value={draft.target}
                    onChange={v => setDraftField(m.key, 'target', v)}
                    placeholder={m.targetPlaceholder}
                  />
                </div>
                <div>
                  <FieldLabel>Trend</FieldLabel>
                  <FieldInput
                    value={draft.trend}
                    onChange={v => setDraftField(m.key, 'trend', v)}
                    placeholder={m.trendPlaceholder}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

export default function KpiDataTab({ adminRole }: { adminRole: string }) {
  return (
    <div className="flex flex-col gap-6">
      {/* Tab header */}
      <div>
        <p className="text-[13px] font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
          KPI Data — Internal Events &amp; Metrics
        </p>
        <p className="text-[11px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Hand-enter workforce events, safety events, and static performance metrics from your internal systems.
          All values drive the corresponding KPI dashboard tabs.
        </p>
      </div>

      {/* Top row: Workforce + Safety side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WorkforcePanel adminRole={adminRole} />
        <SafetyPanel    adminRole={adminRole} />
      </div>

      {/* Bottom: Performance Metrics full width */}
      <PerformanceMetricsPanel />
    </div>
  );
}
