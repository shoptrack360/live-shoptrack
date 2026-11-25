/**
 * NcrLollipopChart
 *
 * Dot-plot / lollipop chart for NCR workflow steps.
 *
 * Layout:
 *   X-axis  = Aircraft S/N columns (one per S/N, evenly spaced, invisible)
 *   Y-axis  = 7 NCR workflow steps as horizontal rows
 *             Description (bottom) → Mfg Eng → MRB Eng → Mfg Plan →
 *             Correction → QA Appr → Closed (top)
 *
 * Per step row:
 *   - A thin horizontal line running the full plot width, colored in that
 *     step's color.
 *   - At each S/N column's X position: an open circle (stroke = step color,
 *     transparent fill) with the count for that S/N at that step inside.
 *   - Zero counts render as "0" so the grid is always complete.
 *
 * Tooltip:
 *   Dark surface card — S/N as header, step color swatch + name in step
 *   color, count right-aligned. Matches the existing NcrTooltip style.
 */

import React, { useRef, useState } from 'react';

export interface NcrRow {
  /** Aircraft S/N label shown on the X-axis */
  sn: string;
  /** Count per step key — keys must match NcrStep.key */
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
  /** font size for S/N labels on X-axis */
  snLabelSize?: number;
  /** font size for step labels on Y-axis */
  stepLabelSize?: number;
  /** font size for count inside circle */
  countSize?: number;
  /** circle radius — keep small (6–8) to avoid crowding */
  circleR?: number;
}

export function NcrLollipopChart({
  rows,
  steps,
  height,
  snLabelSize = 9,
  stepLabelSize = 9,
  countSize = 9,
  circleR = 7,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false, x: 0, y: 0, sn: '', rows: [],
  });

  const n = rows.length;
  const m = steps.length; // 7

  // ── Padding (px) ──────────────────────────────────────────────────────────
  // PAD_L must accommodate the longest step label + circle radius
  const PAD_L = 72;
  const PAD_R = circleR + 8;
  const PAD_T = circleR + 10;  // room for top circle
  const PAD_B = snLabelSize + 18 + circleR; // room for bottom circle + S/N labels

  // ── Derived geometry ──────────────────────────────────────────────────────
  // plotW / plotH are in % of SVG width/height — we use SVG % attributes.
  // For pixel math we need to know the rendered size; we use a fixed
  // coordinate system via viewBox instead.
  //
  // We use a 1000 × height viewBox so all coordinates are in "viewBox units".
  const VW = 1000;
  const VH = height;

  const plotLeft  = PAD_L;
  const plotRight = VW - PAD_R;
  const plotTop   = PAD_T;
  const plotBot   = VH - PAD_B;
  const plotW     = plotRight - plotLeft;
  const plotH     = plotBot - plotTop;

  // X centre for each S/N column.
  // Use a half-column gutter on each side so the first and last circles
  // never sit exactly on the Y-axis or right edge — start at -1 effectively.
  function xForCol(i: number): number {
    if (n === 0) return plotLeft + plotW / 2;
    // Divide plot width into n equal slots; place circle at slot centre
    return plotLeft + ((i + 0.5) / n) * plotW;
  }

  // Y centre for each step row (step 0 = Description = bottom).
  // Use a half-row gutter top and bottom so circles never sit on the
  // baseline or top edge — start at -1 effectively.
  function yForRow(stepIdx: number): number {
    if (m === 0) return plotTop + plotH / 2;
    // Divide plot height into m equal slots; place row at slot centre
    return plotBot - ((stepIdx + 0.5) / m) * plotH;
  }

  // ── Tooltip handlers ──────────────────────────────────────────────────────
  function handleCircleEnter(
    e: React.MouseEvent<SVGCircleElement>,
    sn: string,
    colIdx: number,
  ) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    // Convert viewBox coords to screen coords
    const scaleX = rect.width  / VW;
    const scaleY = rect.height / VH;
    const cx = xForCol(colIdx) * scaleX + rect.left;
    const cy = yForRow(0) * scaleY + rect.top; // anchor near bottom of chart

    const tooltipRows = steps.map(({ key, color }) => ({
      key,
      color,
      value: Number((rows[colIdx] as Record<string, unknown>)[key] ?? 0),
    })).reverse(); // Closed on top, Description on bottom — matches NcrTooltip

    setTooltip({ visible: true, x: cx, y: cy, sn, rows: tooltipRows });
  }

  function handleLeave() {
    setTooltip((t) => ({ ...t, visible: false }));
  }

  // Single-S/N view: scale up circles and font for shop-floor distance readability
  const isSingle      = n === 1;
  const effectiveR    = isSingle ? Math.round(circleR * 2.2) : circleR;
  const effectiveFont = isSingle ? Math.round(countSize * 1.6) : countSize;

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

        {/* ── Step rows ── */}
        {steps.map(({ key, color }, stepIdx) => {
          const y = yForRow(stepIdx);
          return (
            <g key={key}>
              {/* Horizontal step line */}
              <line
                x1={plotLeft} x2={plotRight}
                y1={y} y2={y}
                stroke={color}
                strokeWidth="1.5"
                opacity="0.45"
              />
              {/* Step label on Y-axis */}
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

        {/* ── S/N columns: circles at each step intersection ── */}
        {rows.map((row, colIdx) => {
          const cx = xForCol(colIdx);
          return (
            <g key={row.sn}>
              {steps.map(({ key, color }, stepIdx) => {
                const cy = yForRow(stepIdx);
                const val = Number((row as Record<string, unknown>)[key] ?? 0);
                return (
                  <g key={key}>
                    {/* Only render circle + count when val > 0 */}
                    {val > 0 ? (
                      <>
                        {/* Open circle */}
                        <circle
                          cx={cx} cy={cy}
                          r={effectiveR}
                          fill="hsl(var(--metrics-surface))"
                          stroke={color}
                          strokeWidth="1.5"
                          filter="url(#ncr-dot-glow)"
                          style={{ cursor: 'pointer' }}
                          onMouseEnter={(e) => handleCircleEnter(e, row.sn, colIdx)}
                          onMouseLeave={handleLeave}
                        />
                        {/* Count inside circle */}
                        <text
                          x={cx} y={cy}
                          dy="3"
                          textAnchor="middle"
                          fontSize={effectiveFont}
                          fontWeight="700"
                          fontFamily="monospace"
                          fill={color}
                          style={{ pointerEvents: 'none', userSelect: 'none' }}
                        >
                          {val}
                        </text>
                      </>
                    ) : (
                      /* Zero: tiny dot on the line, no circle, no number */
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

              {/* S/N label below plot */}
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

        {/* Baseline axis line */}
        <line
          x1={plotLeft} x2={plotRight}
          y1={plotBot} y2={plotBot}
          stroke="hsl(var(--metrics-border))"
          strokeWidth="1"
          opacity="0.3"
        />
      </svg>

      {/* ── Tooltip ── */}
      {tooltip.visible && (
        <div
          style={{
            position: 'fixed',
            left: tooltip.x + 12,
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
            minWidth: 140,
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
      )}
    </div>
  );
}
