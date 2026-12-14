// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

declare module '@nivo/parallel-coordinates' {
  import type { FunctionComponent } from 'react'

  export interface Variable<Datum extends Record<string, unknown> = Record<string, unknown>> {
    id: string
    value: keyof Datum & string
    type: 'linear' | 'point' | 'log'
    min?: number | 'auto'
    max?: number | 'auto'
    ticksPosition?: 'before' | 'after'
    tickValues?: number | number[] | string[]
    tickSize?: number
    tickPadding?: number
    tickRotation?: number
    label?: string
    legendPosition?: 'start' | 'middle' | 'end'
    legendOffset?: number
  }

  export interface ParallelCoordinatesProps<Datum extends Record<string, unknown> = Record<string, unknown>> {
    data: Datum[]
    variables: Variable<Datum>[]
    width?: number
    height?: number
    margin?: { top?: number; right?: number; bottom?: number; left?: number }
    layout?: 'horizontal' | 'vertical'
    curve?: string
    strokeWidth?: number
    lineWidth?: number
    lineOpacity?: number
    /** Préfixe pour data-test-id des paths SVG : "{testIdPrefix}.line_{datum.id}" */
    testIdPrefix?: string
    colors?: unknown
    theme?: unknown
    animate?: boolean
    motionConfig?: string
    tooltip?: FunctionComponent<{ datum: Datum }>
  }

  export interface ResponsiveParallelCoordinatesProps<Datum extends Record<string, unknown> = Record<string, unknown>>
    extends Omit<ParallelCoordinatesProps<Datum>, 'width' | 'height'> {}

  export const ResponsiveParallelCoordinates: FunctionComponent<ResponsiveParallelCoordinatesProps>
}
