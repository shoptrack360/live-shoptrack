/**
 * NcrLog — shows the list of all NCRs (shop or receiving).
 * Allows creating a new NCR or opening an existing one.
 * Filters: Shop → S/N, Task #, WO #  |  Rec → PO #, Kit # (kit-path), Part # (part-path)
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import type { NcrSession, NcrType, ShopNcr, RecNcr, AnyNcr } from './types';
import { getNcrNumber, statusColor, statusLabel, formatDT } from './types';

interface Props {
  session: NcrSession;
  ncrType: NcrType;
  onOpen: (ncr: AnyNcr) => void;
  onNew: () => void;
}

export default function NcrLog({ session, ncrType, onOpen, onNew }: Props) {
  const [rows, setRows] = useState<AnyNcr[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Shop filters
  const [fSN, setFSN] = useState('');
  const [fTask, setFTask] = useState('');
  const [fWO, setFWO] = useState('');

  // Rec filters
  const [fPO, setFPO] = useState('');
  const [fKit, setFKit] = useState('');
  const [fPart, setFPart] = useState('');

  // Reset filters when switching type
  useEffect(() => {
    setFSN(''); setFTask(''); setFWO('');
    setFPO(''); setFKit(''); setFPart('');
  }, [ncrType]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/ncr/workflow?type=${ncrType}`);
      const data = await res.json() as AnyNcr[];
      setRows(Array.isArray(data) ? data : []);
    } catch {
      setError('Failed to load NCR log');
    } finally {
      setLoading(false);
    }
  }, [ncrType]);

  useEffect(() => { void load(); }, [load]);

  const canCreate = ['inspector', 'admin'].includes(session.role);
  const isRec = ncrType === 'rec';

  // Client-side filtering
  const filtered = useMemo(() => {
    if (isRec) {
      return rows.filter(r => {
        const rec = r as RecNcr;
        return (
          (!fPO   || rec.poNumber?.toLowerCase().includes(fPO.toLowerCase())) &&
          (!fKit  || rec.kitNumber?.toLowerCase().includes(fKit.toLowerCase())) &&
          (!fPart || rec.partNumber?.toLowerCase().includes(fPart.toLowerCase()))
        );
      });
    }
    return rows.filter(r => {
      const shop = r as ShopNcr;
      return (
        (!fSN   || shop.aircraftSN?.toLowerCase().includes(fSN.toLowerCase())) &&
        (!fTask || (shop.taskNumber ?? '').toLowerCase().includes(fTask.toLowerCase()))
 &&
        (!fWO   || (shop.workOrder ?? '').toLowerCase().includes(fWO.toLowerCase()))
      );
    });
  }, [rows, isRec, fSN, fTask, fWO, fPO, fKit, fPart]);

  const hasFilters = isRec
    ? (fPO || fKit || fPart)
    : (fSN || fTask || fWO);

  function clearFilters() {
    if (isRec) { setFPO(''); setFKit(''); setFPart(''); }
    else { setFSN(''); setFTask(''); setFWO(''); }
  }

  return (
    <div className="flex flex-col gap-3 p-4">

      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2
          className="text-base font-bold"
          style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
        >
          {isRec ? 'Receiving NCR Log' : 'NCR Log'}
        </h2>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void load()}
            className="text-xs px-3 py-1 rounded"
            style={{
              background: 'hsl(var(--muted))',
              color: 'hsl(var(--muted-foreground))',
              border: '1px solid hsl(var(--border) / 0.3)',
            }}
          >
            Refresh
          </button>
          {canCreate && (
            <button
              onClick={onNew}
              className="text-xs px-4 py-1.5 rounded font-semibold"
              style={{
                background: 'hsl(var(--primary))',
                color: 'hsl(var(--primary-foreground))',
              }}
            >
              + New {isRec ? 'Rec NCR' : 'NCR'}
            </button>
          )}
        </div>
      </div>

      {/* Filter bar */}
      {!loading && !error && rows.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          {isRec ? (
            <>
              <FilterInput placeholder="PO #"   value={fPO}   onChange={setFPO} />
              <FilterInput placeholder="Kit #"  value={fKit}  onChange={setFKit} />
              <FilterInput placeholder="Part #" value={fPart} onChange={setFPart} />
            </>
          ) : (
            <>
              <FilterInput placeholder="Aircraft S/N" value={fSN}   onChange={setFSN} />
              <FilterInput placeholder="Task #"       value={fTask} onChange={setFTask} />
              <FilterInput placeholder="WO #"         value={fWO}   onChange={setFWO} />
            </>
          )}
          {hasFilters && (
            <button
              onClick={clearFilters}
              className="text-xs px-2.5 py-1 rounded"
              style={{
                background: 'hsl(var(--muted))',
                color: 'hsl(var(--muted-foreground))',
                border: '1px solid hsl(var(--border) / 0.3)',
              }}
            >
              Clear
            </button>
          )}
        </div>
      )}

      {/* Row count */}
      {!loading && !error && rows.length > 0 && (
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {hasFilters
            ? `${filtered.length} of ${rows.length} ${isRec ? 'receiving ' : ''}NCR${rows.length !== 1 ? 's' : ''}`
            : `${rows.length} ${isRec ? 'receiving ' : ''}NCR${rows.length !== 1 ? 's' : ''} on record`
          }
        </p>
      )}

      {/* Table */}
      {loading ? (
        <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
      ) : error ? (
        <p className="text-sm" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
          No {isRec ? 'receiving ' : ''}NCRs on record.
          {canCreate && ' Click "+ New" to initiate one.'}
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
          No NCRs match the current filters.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg" style={{ border: '1px solid hsl(var(--border) / 0.2)' }}>
          <table className="w-full text-xs" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
                <Th>NCR #</Th>
                {isRec ? (
                  <>
                    <Th>PO #</Th>
                    <Th>Kit # / Part #</Th>
                    <Th>Type</Th>
                    <Th>Qty</Th>
                  </>
                ) : (
                  <>
                    <Th>Aircraft S/N</Th>
                    <Th>Task #</Th>
                    <Th>WO #</Th>
                  </>
                )}
                <Th>Initiated By</Th>
                <Th>NC Type</Th>
                <Th>Severity</Th>
                <Th>Disposition</Th>
                <Th>Step / Status</Th>
                <Th>Supersedes</Th>
                <Th>Superseded By</Th>
                <Th>Created</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const num = getNcrNumber(row);
                const isSuperseded = row.ncrStatus === 'SUPERSEDED';
                const stepColor = statusColor(row.ncrStatus, row.currentStep);
                return (
                  <tr
                    key={row.id}
                    onClick={() => onOpen(row)}
                    className="cursor-pointer transition-colors"
                    style={{
                      borderTop: '1px solid hsl(var(--border) / 0.15)',
                      background: isSuperseded ? 'hsl(var(--muted) / 0.4)' : undefined,
                      opacity: isSuperseded ? 0.6 : 1,
                    }}
                    onMouseEnter={e => {
                      if (!isSuperseded) (e.currentTarget as HTMLTableRowElement).style.background = 'hsl(var(--muted) / 0.5)';
                    }}
                    onMouseLeave={e => {
                      (e.currentTarget as HTMLTableRowElement).style.background = isSuperseded ? 'hsl(var(--muted) / 0.4)' : '';
                    }}
                  >
                    <Td>
                      <span
                        className="font-mono font-bold"
                        style={{
                          color: 'hsl(var(--primary))',
                          textDecoration: isSuperseded ? 'line-through' : undefined,
                        }}
                      >
                        {num}
                      </span>
                    </Td>
                    {isRec ? (
                      <>
                        <Td>{(row as RecNcr).poNumber}</Td>
                        <Td>{(row as RecNcr).recPath === 'part' ? ((row as RecNcr).partNumber ?? '—') : ((row as RecNcr).kitNumber ?? '—')}</Td>
                        <Td>{(row as RecNcr).recPath === 'part' ? 'Part' : 'Kit'}</Td>
                        <Td>{(row as RecNcr).quantity}</Td>
                      </>
                    ) : (
                      <>
                        <Td>{(row as ShopNcr).aircraftSN}</Td>
                        <Td>{(row as ShopNcr).taskNumber ?? '—'}</Td>
                        <Td>{(row as ShopNcr).workOrder ?? '—'}</Td>
                      </>
                    )}
                    <Td>{row.initiatedBy}</Td>
                    <Td>{row.ncType ?? '—'}</Td>
                    <Td>{row.severity ?? '—'}</Td>
                    <Td>{row.disposition ?? '—'}</Td>
                    <Td>
                      <span className="font-semibold" style={{ color: stepColor }}>
                        {statusLabel(row.ncrStatus, row.currentStep)}
                      </span>
                    </Td>
                    <Td>
                      {row.supersedes ? (
                        <span className="font-mono text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          {row.supersedes}
                        </span>
                      ) : '—'}
                    </Td>
                    <Td>
                      {row.supersededBy ? (
                        <span className="font-mono text-xs" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                          {row.supersededBy}
                        </span>
                      ) : '—'}
                    </Td>
                    <Td>{formatDT(row.createdAt)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function FilterInput({ placeholder, value, onChange }: {
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      type="text"
      placeholder={placeholder}
      value={value}
      onChange={e => onChange(e.target.value)}
      className="text-xs rounded px-2.5 py-1 outline-none w-28"
      style={{
        background: 'hsl(var(--background))',
        border: '1px solid hsl(var(--border) / 0.4)',
        color: 'hsl(var(--foreground))',
      }}
    />
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return (
    <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>
      {children}
    </td>
  );
}


