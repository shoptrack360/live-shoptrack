/**
 * NcrClockInForm
 *
 * Two modes:
 *   shop-ncr  — S/N + NCR# dropdown; rework=true hardcoded
 *   rec-ncr   — RNCR# dropdown; PO/Kit/Part auto-populate; rework=true hardcoded
 *
 * Shared clock-in/clock-out mechanics with the task timesheet.
 */
import { useState, useEffect } from 'react';
import { motion } from 'motion/react';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TimesheetRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  aircraftNumber: string;
  taskNumber: string;
  ncrNumber?: string | null;
  poNumber?: string | null;
  kitNumber?: string | null;
  partNumber?: string | null;
  rework: boolean;
  dateTimeIn: string;
  dateTimeOut: string | null;
  totalHours: string | null;
  status: string;
  qaStatus: string;
}

interface ShopNcrOption {
  ncrNumber: string;
  aircraftSN: string;
  taskNumber: string;
  display: string;
}

interface RecNcrOption {
  recNcrNumber: string;
  poNumber: string;
  kitNumber: string;
  partNumber: string;
  display: string;
}

interface NcrClockInFormProps {
  ncrMode: 'shop-ncr' | 'rec-ncr';
  onSuccess: (row: TimesheetRow) => void;
  isReadOnly?: boolean;
  /** Pre-fill from deep-link: ?mode=shop-ncr&ncr=NCR-26-0001 */
  prefillNcr?: string;
  /** Reactive role from parent — admin/system/owner skip stamp requirement */
  sessionRole?: string;
}

// ── Style helpers ─────────────────────────────────────────────────────────────

function onSelectFocus(e: React.FocusEvent<HTMLSelectElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--portal-status-amber))';
  e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--portal-status-amber) / 0.2)';
}
function onSelectBlur(e: React.FocusEvent<HTMLSelectElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--portal-status-amber) / 0.4)';
  e.currentTarget.style.boxShadow = 'none';
}
function onInputFocus(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--portal-status-amber))';
  e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--portal-status-amber) / 0.2)';
}
function onInputBlur(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--portal-status-amber) / 0.4)';
  e.currentTarget.style.boxShadow = 'none';
}

function selectStyle(): React.CSSProperties {
  return {
    background: 'hsl(var(--background))',
    border: '1px solid hsl(var(--portal-status-amber) / 0.4)',
    color: 'hsl(var(--foreground))',
    appearance: 'none',
    WebkitAppearance: 'none',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23f59e0b' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 10px center',
    paddingRight: '28px',
  };
}

function inputStyle(): React.CSSProperties {
  return {
    background: 'hsl(var(--background))',
    border: '1px solid hsl(var(--portal-status-amber) / 0.4)',
    color: 'hsl(var(--foreground))',
  };
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function NcrClockInForm({ ncrMode, onSuccess, isReadOnly = false, prefillNcr, sessionRole = '' }: NcrClockInFormProps) {
  const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole);
  // Kiosk sessions: the workspace credential belongs to the device, not the individual
  // tech. Pre-filling name/stamp from the kiosk session would stamp every entry with
  // the kiosk user's identity. Blank both fields so each tech enters their own details.
  const isKiosk = typeof window !== 'undefined' && sessionStorage.getItem('lst_portal_kiosk') === '1';
  const [name, setName] = useState(() =>
    (typeof window !== 'undefined' && !isKiosk) ? (sessionStorage.getItem('lst_portal_user') ?? '').toLowerCase() : ''
  );
  const [stampNumber, setStampNumber] = useState(() =>
    (typeof window !== 'undefined' && !isKiosk) ? (sessionStorage.getItem('lst_portal_stamp') ?? '') : ''
  );

  // Shop NCR state
  const [shopNcrs, setShopNcrs] = useState<ShopNcrOption[]>([]);
  const [selectedNcr, setSelectedNcr] = useState(prefillNcr ?? '');
  const [selectedNcrData, setSelectedNcrData] = useState<ShopNcrOption | null>(null);

  // Rec NCR state
  const [recNcrs, setRecNcrs] = useState<RecNcrOption[]>([]);
  const [selectedRncr, setSelectedRncr] = useState('');
  const [selectedRncrData, setSelectedRncrData] = useState<RecNcrOption | null>(null);

  const [dropdownsLoading, setDropdownsLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Load NCR dropdowns on mount
  useEffect(() => {
    fetch('/api/timesheet/ncr-dropdowns')
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { shopNcrs: ShopNcrOption[]; recNcrs: RecNcrOption[] }) => {
        setShopNcrs(data.shopNcrs);
        setRecNcrs(data.recNcrs);
        // If prefill is set, resolve the NCR data immediately
        if (prefillNcr && ncrMode === 'shop-ncr') {
          const found = data.shopNcrs.find(n => n.ncrNumber === prefillNcr);
          if (found) setSelectedNcrData(found);
        }
      })
      .catch(() => { /* keep empty */ })
      .finally(() => setDropdownsLoading(false));
  }, [prefillNcr, ncrMode]);

  function handleShopNcrChange(val: string) {
    setSelectedNcr(val);
    const found = shopNcrs.find(n => n.ncrNumber === val) ?? null;
    setSelectedNcrData(found);
  }

  function handleRecNcrChange(val: string) {
    setSelectedRncr(val);
    const found = recNcrs.find(n => n.recNcrNumber === val) ?? null;
    setSelectedRncrData(found);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!name || (!stampNumber && !isAdminRole)) {
      setError('Name and stamp number are required.');
      return;
    }

    if (ncrMode === 'shop-ncr' && !selectedNcr) {
      setError('Select an NCR number.');
      return;
    }
    if (ncrMode === 'rec-ncr' && !selectedRncr) {
      setError('Select a Rec NCR number.');
      return;
    }

    setLoading(true);
    try {
      const portalToken = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const body = ncrMode === 'shop-ncr'
        ? { mode: 'shop-ncr', name, stampNumber, ncrNumber: selectedNcr }
        : { mode: 'rec-ncr', name, stampNumber, recNcrNumber: selectedRncr };

      const res = await fetch('/api/timesheet/clock-in', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(portalToken ? { 'X-Portal-Token': portalToken } : {}),
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Clock-in failed');
      }

      const row: TimesheetRow = await res.json();
      onSuccess(row);

      // Reset form
      setSelectedNcr('');
      setSelectedNcrData(null);
      setSelectedRncr('');
      setSelectedRncrData(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clock-in failed');
    } finally {
      setLoading(false);
    }
  }

  const labelClass = 'text-[10px] tracking-[0.25em] uppercase font-mono';
  const fieldClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';

  const isShop = ncrMode === 'shop-ncr';
  const accentColor = 'hsl(var(--portal-status-amber))';

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">

      {/* Rework badge — always on, no toggle */}
      <div className="flex items-center gap-2 px-3 py-2 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.1)', border: '1px solid hsl(var(--portal-status-amber) / 0.3)' }}>
        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: accentColor }} />
        <span className="text-[10px] font-mono font-semibold tracking-[0.15em]" style={{ color: accentColor }}>
          REWORK — All NCR hours are classified as rework
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Tech Name */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: accentColor }}>Tech Name</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Full name"
            className={fieldClass}
            style={inputStyle()}
            onFocus={onInputFocus}
            onBlur={onInputBlur}
            disabled={isReadOnly}
          />
        </div>

        {/* Stamp # */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: accentColor }}>Stamp #</label>
          <input
            type="text"
            value={isAdminRole ? '' : stampNumber}
            onChange={e => { if (!isAdminRole) setStampNumber(e.target.value); }}
            placeholder={isAdminRole ? 'N/A — admin role' : 'Stamp number'}
            className={fieldClass}
            style={{
              ...inputStyle(),
              color: isAdminRole ? 'hsl(var(--muted-foreground))' : 'hsl(var(--foreground))',
              fontStyle: isAdminRole ? 'italic' : 'normal',
            }}
            onFocus={onInputFocus}
            onBlur={onInputBlur}
            disabled={isReadOnly || isAdminRole}
          />
        </div>

        {/* NCR # dropdown */}
        <div className={`flex flex-col gap-1.5 ${isShop ? 'sm:col-span-2' : ''}`}>
          <label className={labelClass} style={{ color: accentColor }}>
            {isShop ? 'Shop NCR #' : 'Rec NCR #'}
          </label>
          <select
            value={isShop ? selectedNcr : selectedRncr}
            onChange={e => isShop ? handleShopNcrChange(e.target.value) : handleRecNcrChange(e.target.value)}
            className={fieldClass}
            style={selectStyle()}
            onFocus={onSelectFocus}
            onBlur={onSelectBlur}
            disabled={dropdownsLoading || isReadOnly}
          >
            <option value="" disabled style={{ color: 'hsl(var(--muted-foreground))' }}>
              {dropdownsLoading ? 'Loading…' : isShop ? 'Select NCR…' : 'Select Rec NCR…'}
            </option>
            {isShop
              ? shopNcrs.map(n => (
                  <option key={n.ncrNumber} value={n.ncrNumber} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>
                    {n.display}
                  </option>
                ))
              : recNcrs.map(n => (
                  <option key={n.recNcrNumber} value={n.recNcrNumber} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>
                    {n.display}
                  </option>
                ))
            }
          </select>
          {/* Empty state hint */}
          {!dropdownsLoading && (isShop ? shopNcrs.length === 0 : recNcrs.length === 0) && (
            <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              No active {isShop ? 'Shop NCRs' : 'Rec NCRs'} found.
            </p>
          )}
        </div>
      </div>

      {/* Auto-populated fields — shown after selection */}
      {isShop && selectedNcrData && (
        <div className="grid grid-cols-2 gap-3 px-3 py-3 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.06)', border: '1px solid hsl(var(--portal-status-amber) / 0.2)' }}>
          <div className="flex flex-col gap-0.5">
            <span className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Aircraft S/N</span>
            <span className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{selectedNcrData.aircraftSN}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Task #</span>
            <span className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{selectedNcrData.taskNumber}</span>
          </div>
        </div>
      )}

      {!isShop && selectedRncrData && (
        <div className="grid grid-cols-3 gap-3 px-3 py-3 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.06)', border: '1px solid hsl(var(--portal-status-amber) / 0.2)' }}>
          <div className="flex flex-col gap-0.5">
            <span className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>PO #</span>
            <span className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{selectedRncrData.poNumber}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Kit #</span>
            <span className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{selectedRncrData.kitNumber}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Part #</span>
            <span className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{selectedRncrData.partNumber || '—'}</span>
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>{error}</p>
      )}

      <motion.button
        type="submit"
        disabled={loading || isReadOnly}
        className="w-full py-3 rounded-sm text-sm font-bold tracking-[0.15em] uppercase font-mono transition-all duration-150 disabled:opacity-50"
        style={{ background: accentColor, color: 'hsl(var(--background))' }}
        whileHover={{ filter: 'brightness(1.1)' }}
        whileTap={{ scale: 0.98 }}
      >
        {loading ? 'Clocking In…' : `Clock In — ${isShop ? 'Shop NCR' : 'Rec NCR'}`}
      </motion.button>
    </form>
  );
}
