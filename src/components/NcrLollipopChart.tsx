/**
 * NcrLollipopChart
 *
 * Two render modes, selected automatically by rows.length:
 *
 * MULTI-S/N (rows.length > 1) — dot-plot grid:
 *   X-axis  = Aircraft S/N columns (slot-centred, never touching axis lines)
 *   Y-axis  = 7 NCR workflow step rows (Description bottom → Closed top)
 *   Per intersection: open circle (stroke = step color) with count inside.
 *   Zero counts: tiny 2px dot, no circle, no number.
 *
 * SINGLE-S/N (rows.length === 1) — vertical KPI card:
 *   7 rows stacked top-to-bottom: Closed (top) → Description (bottom)
 *   Each row: step label left | large open circle right with count inside.
 *   Readable from across a shop floor (r=22 default).
 *   Tooltip on hover: same dark surface card style.
 */

import React, { useRef, useState } from 'react';

export interface NcrRow {
  sn: string;
  [key: string]: string | number;
}

export interface NcrStep {
  key: string;
  color: string;
}

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  sn: string;
  rows: { key: string; color: string; value: number }[];
}

interface Props {
  rows: NcrRow[];
  steps: NcrStep[];
  height: number;
  snLabelSize?: number;
  stepLabelSize?: number;
  countSize?: number;
  /** circle radius for multi-S/N dot-plot */
  circleR?: number;
  /** circle radius for single-S/N KPI card */
  singleCircleR?: number;
}

// ── Shared tooltip ────────────────────────────────────────────────────────────
function NcrTooltip({ tooltip }: { tooltip: TooltipState }) {
  if (!tooltip.visible) return null;
  return (
    <div
      style={{
        position: 'fixed',
        left: tooltip.x + 14,
        top: tooltip.y - 8,
        background: 'hsl(var(--metrics-surface))',
        border: '1px solid hsl(var(--metrics-border))',
        borderRadius: 6,
        padding: '8px 12px',
        fontSize: 11,
        fontFamily: 'monospace',
        color: 'hsl(var(--metrics-text-mid))',
        pointerEvents: 'none',
        zIndex: 9999,
        minWidth: 150,
        boxShadow: '0 4px 16px hsl(var(--metrics-border) / 0.4)',
      }}
    >
      <div style={{ marginBottom: 5, fontWeight: 700, fontSize: 12, color: 'hsl(var(--foreground))' }}>
        {tooltip.sn}
      </div>
      {tooltip.rows.map(({ key, color, value }) => (
        <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
          <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} />
          <span style={{ color }}>{key}</span>
          <span style={{ marginLeft: 'auto', paddingLeft: 12, color: 'hsl(var(--foreground))', fontWeight: 600 }}>{value}</span>
        </div>
      ))}
    </div>
  );
}

// ── Single-S/N KPI card ───────────────────────────────────────────────────────
function SingleSnCard({
  row,
  steps,
  height,
  stepLabelSize = 13,
  countSize = 15,
  singleCircleR = 22,
}: {
  row: NcrRow;
  steps: NcrStep[];
  height: number;
  stepLabelSize?: number;
  countSize?: number;
  singleCircleR?: number;
}) {
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false, x: 0, y: 0, sn: '', rows: [],
  });
  const [svgW, setSvgW] = useState(600);
  const svgRef = useRef<SVGSVGElement>(null);

  // Measure actual rendered SVG width so all x positions are in real pixels
  React.useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setSvgW(w);
    });
    obs.observe(el);
    // Initial read
    const w = el.getBoundingClientRect().width;
    if (w > 0) setSvgW(w);
    return () => obs.disconnect();
  }, []);

  // Closed at top → Description at bottom
  const ordered = [...steps].reverse();

  // ── Layout in real pixels ─────────────────────────────────────────────────
  const HEADER = 22;
  const FOOTER = 4;
  const plotH  = height - HEADER - FOOTER;
  const rowH   = plotH / ordered.length;

  // Two-column: label right-aligns to 52% of width; circle centres at 52% + gap + r
  const MID     = svgW * 0.52;
  const labelX  = MID - 14;
  const circleX = MID + singleCircleR + 10;

  function rowCY(i: number) {
    return HEADER + rowH * i + rowH / 2;
  }

  function handleEnter(e: React.MouseEvent, i: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const cy = rowCY(i) + rect.top;
    const tooltipRows = ordered.map(({ key, color }) => ({
      key,
      color,
      value: Number((row as Record<string, unknown>)[key] ?? 0),
    }));
    setTooltip({ visible: true, x: rect.right - 10, y: cy, sn: row.sn, rows: tooltipRows });
  }

  function handleLeave() {
    setTooltip((t) => ({ ...t, visible: false }));
  }

  return (
    <div style={{ position: 'relative', width: '100%', height }}>
      <svg
        ref={svgRef}
        width="100%"
        height={height}
        style={{ display: 'block', overflow: 'visible' }}
        aria-label={`NCR workflow step counts for ${row.sn}`}
      >
        <defs>
          <filter id="ncr-single-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* S/N header centred at top */}
        <text
          x={svgW / 2}
          y={HEADER - 4}
          textAnchor="middle"
          fontSize={11}
          fontFamily="monospace"
          fontWeight="600"
          fill="hsl(var(--metrics-text-mid))"
          opacity="0.8"
        >
          {row.sn}
        </text>

        {ordered.map(({ key, color }, i) => {
          const cy = rowCY(i);
          const val = Number((row as Record<string, unknown>)[key] ?? 0);

          return (
            <g
              key={key}
              style={{ cursor: 'pointer' }}
              onMouseEnter={(e) => handleEnter(e, i)}
              onMouseLeave={handleLeave}
            >
              {/* Subtle full-width row band */}
              <rect
                x={0} y={HEADER + rowH * i}
                width={svgW} height={rowH}
                fill={color}
                opacity="0.03"
              />

              {/* Step label — right-aligned to midpoint */}
              <text
                x={labelX}
                y={cy}
                dy="5"
                textAnchor="end"
                fontSize={stepLabelSize}
                fontFamily="monospace"
                fontWeight="600"
                fill={color}
                opacity="0.9"
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {key}
              </text>

              {/* Connector tick between label and circle */}
              <line
                x1={labelX + 6} x2={circleX - singleCircleR - 4}
                y1={cy} y2={cy}
                stroke={color}
                strokeWidth="1"
                opacity="0.25"
              />

              {/* Open circle */}
              <circle
                cx={circleX}
                cy={cy}
                r={singleCircleR}
                fill="hsl(var(--metrics-surface))"
                stroke={color}
                strokeWidth="2.5"
                filter="url(#ncr-single-glow)"
              />

              {/* Count inside circle */}
              <text
                x={circleX}
                y={cy}
                dy="5"
                textAnchor="middle"
                fontSize={countSize}
                fontWeight="800"
                fontFamily="monospace"
                fill={color}
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {val}
              </text>

              {/* Row separator */}
              {i < ordered.length - 1 && (
                <line
                  x1={0} x2={svgW}
                  y1={HEADER + rowH * (i + 1)}
                  y2={HEADER + rowH * (i + 1)}
                  stroke="hsl(var(--metrics-border))"
                  strokeWidth="1"
                  opacity="0.15"
                />
              )}
            </g>
          );
        })}
      </svg>

      <NcrTooltip tooltip={tooltip} />
    </div>
  );
}

// ── Multi-S/N dot-plot ────────────────────────────────────────────────────────
function MultiSnDotPlot({
  rows,
  steps,
  height,
  snLabelSize = 9,
  stepLabelSize = 9,
  countSize = 9,
  circleR = 7,
}: {
  rows: NcrRow[];
  steps: NcrStep[];
  height: number;
  snLabelSize?: number;
  stepLabelSize?: number;
  countSize?: number;
  circleR?: number;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false, x: 0, y: 0, sn: '', rows: [],
  });

  const n = rows.length;
  const m = steps.length;

  const VW = 1000;
  const VH = height;

  const PAD_L = 72;
  const PAD_R = circleR + 8;
  const PAD_T = circleR + 10;
  const PAD_B = snLabelSize + 18 + circleR;

  const plotLeft  = PAD_L;
  const plotRight = VW - PAD_R;
  const plotTop   = PAD_T;
  const plotBot   = VH - PAD_B;
  const plotW     = plotRight - plotLeft;
  const plotH     = plotBot - plotTop;

  // Slot-centred: first/last circles never touch axis lines
  function xForCol(i: number): number {
    if (n === 0) return plotLeft + plotW / 2;
    return plotLeft + ((i + 0.5) / n) * plotW;
  }

  function yForRow(stepIdx: number): number {
    if (m === 0) return plotTop + plotH / 2;
    return plotBot - ((stepIdx + 0.5) / m) * plotH;
  }

  function handleCircleEnter(e: React.MouseEvent<SVGCircleElement>, sn: string, colIdx: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = rect.width  / VW;
    const scaleY = rect.height / VH;
    const cx = xForCol(colIdx) * scaleX + rect.left;
    const cy = yForRow(0) * scaleY + rect.top;

    const tooltipRows = steps.map(({ key, color }) => ({
      key,
      color,
      value: Number((rows[colIdx] as Record<string, unknown>)[key] ?? 0),
    })).reverse();

    setTooltip({ visible: true, x: cx, y: cy, sn, rows: tooltipRows });
  }

  function handleLeave() {
    setTooltip((t) => ({ ...t, visible: false }));
  }

  return (
    <div style={{ position: 'relative', width: '100%', height }}>
      <svg
        ref={svgRef}
        width="100%"
        height={height}
        viewBox={`0 0 ${VW} ${VH}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ display: 'block', overflow: 'visible' }}
        aria-label="NCR workflow step counts by aircraft S/N"
      >
        <defs>
          <filter id="ncr-dot-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Step rows */}
        {steps.map(({ key, color }, stepIdx) => {
          const y = yForRow(stepIdx);
          return (
            <g key={key}>
              <line
                x1={plotLeft} x2={plotRight}
                y1={y} y2={y}
                stroke={color}
                strokeWidth="1.5"
                opacity="0.45"
              />
              <text
                x={plotLeft - 6}
                y={y}
                dy="4"
                textAnchor="end"
                fontSize={stepLabelSize}
                fontFamily="monospace"
                fill={color}
                opacity="0.9"
              >
                {key}
              </text>
            </g>
          );
        })}

        {/* S/N columns */}
        {rows.map((row, colIdx) => {
          const cx = xForCol(colIdx);
          return (
            <g key={row.sn}>
              {steps.map(({ key, color }, stepIdx) => {
                const cy = yForRow(stepIdx);
                const val = Number((row as Record<string, unknown>)[key] ?? 0);
                return (
                  <g key={key}>
                    {val > 0 ? (
                      <>
                        <circle
                          cx={cx} cy={cy}
                          r={circleR}
                          fill="hsl(var(--metrics-surface))"
                          stroke={color}
                          strokeWidth="1.5"
                          filter="url(#ncr-dot-glow)"
                          style={{ cursor: 'pointer' }}
                          onMouseEnter={(e) => handleCircleEnter(e, row.sn, colIdx)}
                          onMouseLeave={handleLeave}
                        />
                        <text
                          x={cx} y={cy}
                          dy="3"
                          textAnchor="middle"
                          fontSize={countSize}
                          fontWeight="700"
                          fontFamily="monospace"
                          fill={color}
                          style={{ pointerEvents: 'none', userSelect: 'none' }}
                        >
                          {val}
                        </text>
                      </>
                    ) : (
                      <circle
                        cx={cx} cy={cy}
                        r={2}
                        fill={color}
                        opacity="0.35"
                        style={{ pointerEvents: 'none' }}
                      />
                    )}
                  </g>
                );
              })}
              <text
                x={cx}
                y={plotBot + snLabelSize + 4}
                textAnchor="middle"
                fontSize={snLabelSize}
                fontFamily="monospace"
                fill="hsl(var(--metrics-text-mid))"
              >
                {row.sn}
              </text>
            </g>
          );
        })}

        {/* Baseline */}
        <line
          x1={plotLeft} x2={plotRight}
          y1={plotBot} y2={plotBot}
          stroke="hsl(var(--metrics-border))"
          strokeWidth="1"
          opacity="0.3"
        />
      </svg>

      <NcrTooltip tooltip={tooltip} />
    </div>
  );
}

// ── Public component — auto-selects render mode ───────────────────────────────
export function NcrLollipopChart({
  rows,
  steps,
  height,
  snLabelSize = 9,
  stepLabelSize = 9,
  countSize = 9,
  circleR = 7,
  singleCircleR = 22,
}: Props) {
  if (rows.length === 1) {
    return (
      <SingleSnCard
        row={rows[0]}
        steps={steps}
        height={height}
        stepLabelSize={stepLabelSize}
        countSize={countSize}
        singleCircleR={singleCircleR}
      />
    );
  }

  return (
    <MultiSnDotPlot
      rows={rows}
      steps={steps}
      height={height}
      snLabelSize={snLabelSize}
      stepLabelSize={stepLabelSize}
      countSize={countSize}
      circleR={circleR}
    />
  );
}
