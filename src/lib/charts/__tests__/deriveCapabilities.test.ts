// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `deriveCapabilities` (story 19-1, T1) — table de vérité §5.6 GELÉE.
 * Un cas par `kind` + override + absence de `'csv'` + `presentationKind` undefined ⇒ pas de `table` chart.
 */
import { describe, it, expect } from 'vitest'
import {
  deriveCapabilities,
  isTableProjectable,
  type ChartCapability,
} from '../deriveCapabilities'
import type { ChartCapability as PortChartCapability } from '../ChartHost'

describe('deriveCapabilities — table de vérité §5.6', () => {
  it("chart ⇒ info, fullscreen, png, embed (pas table tant que presentationKind inerte)", () => {
    expect(deriveCapabilities({ kind: 'chart' })).toEqual(['info', 'fullscreen', 'png', 'embed'])
  })

  it('chart avec presentationKind undefined ⇒ pas de table (branche +table non déclenchée)', () => {
    const caps = deriveCapabilities({ kind: 'chart', presentationKind: undefined })
    expect(caps).not.toContain('table')
  })

  it('chart avec un presentationKind PROJETABLE (story 19-3) ⇒ +table actif', () => {
    const caps = deriveCapabilities({ kind: 'chart', presentationKind: 'bar' })
    expect(caps).toEqual(['info', 'fullscreen', 'png', 'embed', 'table'])
  })

  it('chart avec un presentationKind hors ensemble ⇒ pas de table', () => {
    const caps = deriveCapabilities({ kind: 'chart', presentationKind: 'inexistant' })
    expect(caps).not.toContain('table')
  })

  it('table ⇒ info, fullscreen, table', () => {
    expect(deriveCapabilities({ kind: 'table' })).toEqual(['info', 'fullscreen', 'table'])
  })

  it('kpi ⇒ info seulement', () => {
    expect(deriveCapabilities({ kind: 'kpi' })).toEqual(['info'])
  })

  it('map ⇒ info, fullscreen (png/embed seulement via override)', () => {
    const caps = deriveCapabilities({ kind: 'map' })
    expect(caps).toEqual(['info', 'fullscreen'])
    expect(caps).not.toContain('png')
    expect(caps).not.toContain('embed')
  })

  it('editorial ⇒ info, fullscreen ; jamais table/png/embed', () => {
    const caps = deriveCapabilities({ kind: 'editorial' })
    expect(caps).toEqual(['info', 'fullscreen'])
    expect(caps).not.toContain('table')
    expect(caps).not.toContain('png')
    expect(caps).not.toContain('embed')
  })

  it('capabilitiesOverride REMPLACE la dérivation (AC5)', () => {
    const override: ChartCapability[] = ['info', 'png', 'embed']
    expect(deriveCapabilities({ kind: 'map', capabilitiesOverride: override })).toEqual(override)
  })

  it('capabilitiesOverride est copié (pas la même référence — anti-mutation)', () => {
    const override: ChartCapability[] = ['info']
    const out = deriveCapabilities({ kind: 'kpi', capabilitiesOverride: override })
    expect(out).not.toBe(override)
    expect(out).toEqual(override)
  })

  it("aucun kind ne produit 'csv' (ADR-19-07)", () => {
    const kinds = ['chart', 'table', 'kpi', 'map', 'editorial'] as const
    for (const kind of kinds) {
      expect(deriveCapabilities({ kind })).not.toContain('csv')
    }
  })

  it('ChartCapability ré-exporté est bien le type du port (compatibilité structurelle)', () => {
    const c: PortChartCapability = 'info'
    const d: ChartCapability = c
    expect(d).toBe('info')
  })
})

describe('isTableProjectable — peuplé en 19-3', () => {
  it('false pour undefined', () => {
    expect(isTableProjectable(undefined)).toBe(false)
  })
  it('true pour chaque famille de l\'ensemble fermé', () => {
    expect(isTableProjectable('bar')).toBe(true)
    expect(isTableProjectable('line')).toBe(true)
    expect(isTableProjectable('calendar')).toBe(true)
  })
  it('false pour une valeur hors ensemble', () => {
    expect(isTableProjectable('inexistant')).toBe(false)
  })
})
