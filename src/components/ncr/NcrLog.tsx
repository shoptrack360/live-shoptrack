/**
 * NcrLog — shows the list of all NCRs (shop or receiving).
 * Allows creating a new NCR or opening an existing one.
 */
import { useState, useEffect, useCallback } from 'react';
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

  // Column headers differ by type
  const isRec = ncrType === 'rec';

  return (
    <div className="flex flex-col gap-4 p-4">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2
          className="text-base font-bold"
          style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
        >
          {isRec ? 'Receiving NCR Log' : 'NCR Log'}
        </h2>
        <div className="flex items-center gap-2">
          <a
            href="/"
            className="text-xs px-3 py-1 rounded font-semibold"
            style={{
              color: 'hsl(var(--primary))',
              border: '1px solid hsl(var(--primary) / 0.4)',
              background: 'hsl(var(--primary) / 0.07)',
            }}
          >
            ← Back to Portal
          </a>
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
      ) : (
        <div className="overflow-x-auto rounded-lg" style={{ border: '1px solid hsl(var(--border) / 0.2)' }}>
          <table className="w-full text-xs" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
                <Th>NCR #</Th>
                {isRec ? (
                  <>
                    <Th>PO #</Th>
                    <Th>Kit #</Th>
                    <Th>Part #</Th>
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
              {rows.map((row) => {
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
                        <Td>{(row as RecNcr).kitNumber}</Td>
                        <Td>{(row as RecNcr).partNumber}</Td>
                        <Td>{(row as RecNcr).quantity}</Td>
                      </>
                    ) : (
                      <>
                        <Td>{(row as ShopNcr).aircraftSN}</Td>
                        <Td>{(row as ShopNcr).taskNumber}</Td>
                        <Td>{(row as ShopNcr).workOrder ?? '—'}</Td>
                      </>
                    )}
                    <Td>{row.initiatedBy}</Td>
                    <Td>{row.ncType ?? '—'}</Td>
                    <Td>{row.severity ?? '—'}</Td>
                    <Td>{row.disposition ?? '—'}</Td>
                    <Td>
                      <span
                        className="font-semibold"
                        style={{ color: stepColor }}
                      >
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
