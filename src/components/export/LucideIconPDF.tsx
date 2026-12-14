// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { Svg, Path, Circle, Line, Rect } from '@react-pdf/renderer'

type SvgElement =
  | { tag: 'path'; d: string; fill?: string }
  | { tag: 'circle'; cx: string; cy: string; r: string; fill?: string }
  | { tag: 'line'; x1: string; y1: string; x2: string; y2: string; fill?: string }
  | { tag: 'rect'; x: string; y: string; width: string; height: string; rx?: string; fill?: string }

/**
 * Lookup des icônes Lucide utilisées dans STATS_REGISTRY.
 * Données SVG extraites de lucide-react (viewBox 0 0 24 24).
 */
const ICON_DATA: Record<string, SvgElement[]> = {
  Leaf: [
    { tag: 'path', d: 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z' },
    { tag: 'path', d: 'M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12' },
  ],
  Calendar: [
    { tag: 'path', d: 'M8 2v4' },
    { tag: 'path', d: 'M16 2v4' },
    { tag: 'rect', x: '3', y: '4', width: '18', height: '18', rx: '2' },
    { tag: 'path', d: 'M3 10h18' },
  ],
  ShieldAlert: [
    { tag: 'path', d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' },
    { tag: 'path', d: 'M12 8v4' },
    { tag: 'path', d: 'M12 16h.01' },
  ],
  Scale: [
    { tag: 'path', d: 'm16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z' },
    { tag: 'path', d: 'm2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z' },
    { tag: 'path', d: 'M7 21h10' },
    { tag: 'path', d: 'M12 3v18' },
    { tag: 'path', d: 'M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2' },
  ],
  Waves: [
    { tag: 'path', d: 'M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1' },
    { tag: 'path', d: 'M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1' },
    { tag: 'path', d: 'M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1' },
  ],
  BarChart2: [
    { tag: 'line', x1: '18', y1: '20', x2: '18', y2: '10' },
    { tag: 'line', x1: '12', y1: '20', x2: '12', y2: '4' },
    { tag: 'line', x1: '6', y1: '20', x2: '6', y2: '14' },
  ],
  MapPin: [
    { tag: 'path', d: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0' },
    { tag: 'circle', cx: '12', cy: '10', r: '3' },
  ],
  TrendingUp: [
    { tag: 'path', d: 'M16 7h6v6' },
    { tag: 'path', d: 'm22 7-8.5 8.5-5-5L2 17' },
  ],
  Crosshair: [
    { tag: 'circle', cx: '12', cy: '12', r: '10' },
    { tag: 'line', x1: '22', y1: '12', x2: '18', y2: '12' },
    { tag: 'line', x1: '6', y1: '12', x2: '2', y2: '12' },
    { tag: 'line', x1: '12', y1: '6', x2: '12', y2: '2' },
    { tag: 'line', x1: '12', y1: '22', x2: '12', y2: '18' },
  ],
  Network: [
    { tag: 'rect', x: '16', y: '16', width: '6', height: '6', rx: '1' },
    { tag: 'rect', x: '2', y: '16', width: '6', height: '6', rx: '1' },
    { tag: 'rect', x: '9', y: '2', width: '6', height: '6', rx: '1' },
    { tag: 'path', d: 'M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3' },
    { tag: 'path', d: 'M12 12V8' },
  ],
  LayoutGrid: [
    { tag: 'rect', x: '3', y: '3', width: '7', height: '7', rx: '1' },
    { tag: 'rect', x: '14', y: '3', width: '7', height: '7', rx: '1' },
    { tag: 'rect', x: '14', y: '14', width: '7', height: '7', rx: '1' },
    { tag: 'rect', x: '3', y: '14', width: '7', height: '7', rx: '1' },
  ],
  Target: [
    { tag: 'circle', cx: '12', cy: '12', r: '10' },
    { tag: 'circle', cx: '12', cy: '12', r: '6' },
    { tag: 'circle', cx: '12', cy: '12', r: '2' },
  ],
  GitBranch: [
    { tag: 'line', x1: '6', y1: '3', x2: '6', y2: '15' },
    { tag: 'circle', cx: '18', cy: '6', r: '3' },
    { tag: 'circle', cx: '6', cy: '18', r: '3' },
    { tag: 'path', d: 'M18 9a9 9 0 0 1-9 9' },
  ],
  List: [
    { tag: 'path', d: 'M3 12h.01' },
    { tag: 'path', d: 'M3 18h.01' },
    { tag: 'path', d: 'M3 6h.01' },
    { tag: 'path', d: 'M8 12h13' },
    { tag: 'path', d: 'M8 18h13' },
    { tag: 'path', d: 'M8 6h13' },
  ],
  SlidersHorizontal: [
    { tag: 'line', x1: '21', y1: '4', x2: '14', y2: '4' },
    { tag: 'line', x1: '10', y1: '4', x2: '3', y2: '4' },
    { tag: 'line', x1: '21', y1: '12', x2: '12', y2: '12' },
    { tag: 'line', x1: '8', y1: '12', x2: '3', y2: '12' },
    { tag: 'line', x1: '21', y1: '20', x2: '16', y2: '20' },
    { tag: 'line', x1: '12', y1: '20', x2: '3', y2: '20' },
    { tag: 'line', x1: '14', y1: '2', x2: '14', y2: '6' },
    { tag: 'line', x1: '8', y1: '10', x2: '8', y2: '14' },
    { tag: 'line', x1: '16', y1: '18', x2: '16', y2: '22' },
  ],
  Grid2X2: [
    { tag: 'path', d: 'M12 3v18' },
    { tag: 'path', d: 'M3 12h18' },
    { tag: 'rect', x: '3', y: '3', width: '18', height: '18', rx: '2' },
  ],
  Layers: [
    { tag: 'path', d: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z' },
    { tag: 'path', d: 'M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12' },
    { tag: 'path', d: 'M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17' },
  ],
  Activity: [
    { tag: 'path', d: 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2' },
  ],
  TrendingDown: [
    { tag: 'path', d: 'M16 17h6v-6' },
    { tag: 'path', d: 'm22 17-8.5-8.5-5 5L2 7' },
  ],
  Radar: [
    { tag: 'path', d: 'M19.07 4.93A10 10 0 0 0 6.99 3.34' },
    { tag: 'path', d: 'M4 6h.01' },
    { tag: 'path', d: 'M2.29 9.62A10 10 0 1 0 21.31 8.35' },
    { tag: 'path', d: 'M16.24 7.76A6 6 0 1 0 8.23 16.67' },
    { tag: 'path', d: 'M12 18h.01' },
    { tag: 'path', d: 'M17.99 11.66A6 6 0 0 1 15.77 16.67' },
    { tag: 'circle', cx: '12', cy: '12', r: '2' },
    { tag: 'path', d: 'm13.41 10.59 5.66-5.66' },
  ],
  ScatterChart: [
    { tag: 'circle', cx: '7.5', cy: '7.5', r: '1', fill: 'currentColor' },
    { tag: 'circle', cx: '18.5', cy: '5.5', r: '1', fill: 'currentColor' },
    { tag: 'circle', cx: '11.5', cy: '11.5', r: '1', fill: 'currentColor' },
    { tag: 'circle', cx: '7.5', cy: '16.5', r: '1', fill: 'currentColor' },
    { tag: 'circle', cx: '17.5', cy: '14.5', r: '1', fill: 'currentColor' },
    { tag: 'path', d: 'M3 3v16a2 2 0 0 0 2 2h16' },
  ],
}

interface LucideIconPDFProps {
  name: string
  size?: number
  color?: string
}

export default function LucideIconPDF({ name, size = 14, color = '#a76528' }: LucideIconPDFProps) {
  const elements = ICON_DATA[name]
  if (!elements) return null

  return (
    <Svg viewBox="0 0 24 24" width={size} height={size}>
      {elements.map((el, i) => {
        const fillColor = el.fill === 'currentColor' ? color : 'none'
        switch (el.tag) {
          case 'path':
            return (
              <Path
                key={i}
                d={el.d}
                fill={fillColor}
                stroke={color}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )
          case 'circle':
            return (
              <Circle
                key={i}
                cx={el.cx}
                cy={el.cy}
                r={el.r}
                fill={fillColor}
                stroke={color}
                strokeWidth={2}
              />
            )
          case 'line':
            return (
              <Line
                key={i}
                x1={el.x1}
                y1={el.y1}
                x2={el.x2}
                y2={el.y2}
                stroke={color}
                strokeWidth={2}
                strokeLinecap="round"
              />
            )
          case 'rect':
            return (
              <Rect
                key={i}
                x={el.x}
                y={el.y}
                width={el.width}
                height={el.height}
                rx={el.rx}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )
          default:
            return null
        }
      })}
    </Svg>
  )
}
