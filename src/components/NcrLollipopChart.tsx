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
  flipLeft?: boolean;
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
  const TOOLTIP_W = 160;
  const leftPos = tooltip.flipLeft
    ? tooltip.x - TOOLTIP_W - 8
    : tooltip.x + 14;
  return (
    <div
      style={{
        position: 'fixed',
        left: leftPos,
        top: tooltip.y - 8,
        width: TOOLTIP_W,
        background: 'hsl(var(--metrics-surface))',
        border: '1px solid hsl(var(--metrics-border))',
        borderRadius: 6,
        padding: '8px 12px',
        fontSize: 11,
        fontFamily: 'monospace',
        color: 'hsl(var(--metrics-text-mid))',
        pointerEvents: 'none',
        zIndex: 9999,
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

  // Description (left) → Closed (right) — natural workflow direction, no reverse
  const ordered = [...steps];

  // ── Layout in real pixels ─────────────────────────────────────────────────
  // Staggered layout: each step gets its own x position spread across the full
  // width, so circles never overlap and the chart fills the panel.
  // Tighten the group: use 60% of the panel width centred, not edge-to-edge.
  // S/N label is large and sits at the bottom centre.
  const SN_LABEL_H = 28;
  const PAD_T      = singleCircleR + 8;
  const plotH      = height - PAD_T - SN_LABEL_H;
  const n          = ordered.length;

  // Group occupies 62% of panel width, centred
  const groupW   = svgW * 0.62;
  const groupL   = (svgW - groupW) / 2;

  function stepX(i: number): number {
    if (n <= 1) return svgW / 2;
    return groupL + (i / (n - 1)) * groupW;
  }

  // All circles share the same vertical centre (middle of the plot area)
  const CY = PAD_T + plotH / 2;

  function handleEnter(e: React.MouseEvent, i: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = rect.width / svgW;
    const cx = stepX(i) * scaleX + rect.left;
    // Flip tooltip to left side when circle is in the right half to avoid edge clipping
    const flipLeft = cx > rect.left + rect.width / 2;
    const tooltipRows = ordered.map(({ key, color }) => ({
      key,
      color,
      // eslint-disable-next-line security/detect-object-injection
      value: Number((row as Record<string, unknown>)[key] ?? 0),
    }));
    setTooltip({ visible: true, x: cx, y: rect.top + 20, sn: row.sn, rows: tooltipRows, flipLeft });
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

        {/* Horizontal connector line through all circle centres */}
        {n > 1 && (
          <line
            x1={stepX(0)} x2={stepX(n - 1)}
            y1={CY} y2={CY}
            stroke="hsl(var(--metrics-border))"
            strokeWidth="1"
            opacity="0.2"
          />
        )}

        {ordered.map(({ key, color }, i) => {
          const cx  = stepX(i);
          // eslint-disable-next-line security/detect-object-injection
          const val = Number((row as Record<string, unknown>)[key] ?? 0);

          return (
            <g
              key={key}
              style={{ cursor: 'pointer' }}
              onMouseEnter={(e) => handleEnter(e, i)}
              onMouseLeave={handleLeave}
            >
              {/* Open circle */}
              <circle
                cx={cx} cy={CY}
                r={singleCircleR}
                fill="hsl(var(--metrics-surface))"
                stroke={color}
                strokeWidth="2.5"
                filter="url(#ncr-single-glow)"
              />

              {/* Count inside circle */}
              <text
                x={cx} y={CY}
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

              {/* Step label below circle */}
              <text
                x={cx}
                y={CY + singleCircleR + 14}
                textAnchor="middle"
                fontSize={stepLabelSize}
                fontFamily="monospace"
                fontWeight="600"
                fill={color}
                opacity="0.85"
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {key}
              </text>
            </g>
          );
        })}

        {/* Large S/N label at bottom centre */}
        <text
          x={svgW / 2}
          y={height - 6}
          textAnchor="middle"
          fontSize={18}
          fontFamily="monospace"
          fontWeight="700"
          fill="hsl(var(--metrics-text-mid))"
          opacity="0.85"
        >
          {row.sn}
        </text>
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
      // eslint-disable-next-line security/detect-object-injection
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
                // eslint-disable-next-line security/detect-object-injection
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
