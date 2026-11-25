/**
 * NcrLollipopChart
 *
 * Dot-plot / lollipop chart for NCR workflow steps.
 * X-axis = 7 workflow steps (evenly spaced invisible columns).
 * Y-axis = count.
 * Each step: a thin vertical stem from Y=0 to the count, topped by an open
 * circle (stroke = step color, transparent fill) with the count number inside.
 *
 * Pure SVG — no recharts dependency.
 */

import React from 'react';

export interface NcrStep {
  key: string;
  color: string;
  value: number;
}

interface Props {
  steps: NcrStep[];
  height: number;
  /** font size for step labels below x-axis */
  labelSize?: number;
  /** font size for count inside circle */
  countSize?: number;
  /** circle radius */
  circleR?: number;
}

export function NcrLollipopChart({
  steps,
  height,
  labelSize = 9,
  countSize = 11,
  circleR = 13,
}: Props) {
  const maxVal = Math.max(...steps.map((s) => s.value), 1);
  const n = steps.length;

  // Fixed pixel padding
  const PAD_T = 28;   // top — room for circle above max value
  const PAD_B = 30;   // bottom — room for step labels
  const PAD_L = 32;   // left — room for y-axis tick labels
  const PAD_R = 12;   // right

  // Y-axis tick count
  const TICKS = 4;

  return (
    <svg
      width="100%"
      height={height}
      style={{ display: 'block', overflow: 'visible' }}
      aria-label="NCR workflow step counts"
    >
      <defs>
        <filter id="ncr-lollipop-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* ── Y-axis gridlines + tick labels ── */}
      {Array.from({ length: TICKS + 1 }, (_, tick) => {
        const fraction = tick / TICKS;
        const yVal = Math.round(maxVal * fraction);
        // pixel Y from top: PAD_T + (1 - fraction) * plotH
        const plotH = height - PAD_T - PAD_B;
        const yPx = PAD_T + (1 - fraction) * plotH;
        return (
          <g key={tick}>
            <line
              x1={PAD_L} x2="100%"
              y1={yPx} y2={yPx}
              stroke="hsl(var(--metrics-border))"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.35"
            />
            <text
              x={PAD_L - 5}
              y={yPx + 4}
              textAnchor="end"
              fontSize={9}
              fontFamily="monospace"
              fill="hsl(var(--metrics-text-dim))"
            >
              {yVal}
            </text>
          </g>
        );
      })}

      {/* ── Lollipop stems + circles ── */}
      {steps.map(({ key, color, value }, i) => {
        const plotW = 100; // percentage — we use viewBox-relative math via SVG %
        // X centre as a percentage string — evenly spaced within [PAD_L, 100%-PAD_R]
        // We compute in pixels using a trick: express as a calc() in SVG
        // SVG doesn't support calc() in attribute values, so we use a foreignObject-free
        // approach: compute xPx as a fraction of the total width using SVG's width="100%"
        // We can't know the rendered width at compile time, so we use SVG viewBox units.
        // Instead, we use a <svg> with preserveAspectRatio and a fixed viewBox.
        // Simpler: use percentage-based x via SVG's support for % on x/cx attributes.
        const usableWidthPct = 100 - PAD_L - PAD_R; // in "%" units of SVG width
        // xPct is the centre of column i as a % of SVG width
        const xPct = PAD_L + ((i + 0.5) / n) * usableWidthPct;
        const xStr = `${xPct}%`;

        const plotH = height - PAD_T - PAD_B;
        const yBase = PAD_T + plotH;                          // px — baseline
        const yTop  = PAD_T + (1 - value / maxVal) * plotH;  // px — circle centre

        return (
          <g key={key}>
            {/* Vertical stem */}
            <line
              x1={xStr} x2={xStr}
              y1={yBase} y2={yTop + circleR}
              stroke={color}
              strokeWidth="1.5"
              opacity="0.65"
            />
            {/* Open circle */}
            <circle
              cx={xStr}
              cy={yTop}
              r={circleR}
              fill="hsl(var(--metrics-surface))"
              stroke={color}
              strokeWidth="2"
              filter="url(#ncr-lollipop-glow)"
            />
            {/* Count inside circle */}
            <text
              x={xStr}
              y={yTop}
              dy="4"
              textAnchor="middle"
              fontSize={countSize}
              fontWeight="700"
              fontFamily="monospace"
              fill={color}
            >
              {value}
            </text>
            {/* Step label below baseline */}
            <text
              x={xStr}
              y={yBase + 4}
              dy={labelSize + 2}
              textAnchor="middle"
              fontSize={labelSize}
              fontFamily="monospace"
              fill="hsl(var(--metrics-text-mid))"
            >
              {key}
            </text>
          </g>
        );
      })}

      {/* Baseline axis line */}
      <line
        x1={PAD_L} x2="100%"
        y1={height - PAD_B} y2={height - PAD_B}
        stroke="hsl(var(--metrics-border))"
        strokeWidth="1"
        opacity="0.5"
      />
    </svg>
  );
}
