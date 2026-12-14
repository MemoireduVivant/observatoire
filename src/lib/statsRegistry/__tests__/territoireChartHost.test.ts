// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `territoireChartHost` (story 19-1, T4 — ADR-19-01).
 * Parité : capabilities ∩ flags GLOBAUX, fil 1 getState().filters, fil 3 onError → notify.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockNotify, mockUseAppStore } = vi.hoisted(() => {
  const mockNotify = vi.fn()
  const state = {
    notify: mockNotify,
    filters: { selectedGroupe: null, activeFilters: ['x'] },
  }
  const fn = Object.assign(vi.fn(), { getState: () => state })
  return { mockNotify, mockUseAppStore: fn }
})

vi.mock('@/store/useAppStore', () => ({ useAppStore: mockUseAppStore }))

import { territoireChartHost } from '../territoireChartHost'
import type { ChartActionTarget } from '@/lib/charts/ChartHost'

const SUBJECT = { primaire: 'Amiens', secondaire: 'Commune' }
function chartTarget(over: Partial<ChartActionTarget> = {}): ChartActionTarget {
  return { statKey: 'pheno', label: 'Phénologie', kind: 'chart', ...over }
}

beforeEach(() => {
  mockNotify.mockClear()
})

describe('territoireChartHost — fil 1 (getFilterSnapshot)', () => {
  it('retourne useAppStore.getState().filters (lu au clic)', () => {
    const host = territoireChartHost({ target: chartTarget(), features: null, subject: SUBJECT })
    expect(host.getFilterSnapshot()).toMatchObject({ activeFilters: ['x'] })
  })
})

describe('territoireChartHost — fil 3 (onError → notify)', () => {
  it('onError câble store.notify({ type:error, message })', () => {
    const host = territoireChartHost({ target: chartTarget(), features: null, subject: SUBJECT })
    host.onError?.('boom')
    expect(mockNotify).toHaveBeenCalledWith({ type: 'error', message: 'boom' })
  })

  it('onError est DÉFINI côté territoire (divergence vs fiche qui le laisse undefined)', () => {
    const host = territoireChartHost({ target: chartTarget(), features: null, subject: SUBJECT })
    expect(typeof host.onError).toBe('function')
  })
})

describe('territoireChartHost — capabilities ∩ flags GLOBAUX (convention !== false)', () => {
  it('features=null ⇒ tout ON (chart ⇒ info, fullscreen, png, embed)', () => {
    const host = territoireChartHost({ target: chartTarget(), features: null, subject: SUBJECT })
    expect(host.capabilities).toEqual(['info', 'fullscreen', 'png', 'embed'])
  })

  it('un flag global à false retire la capacité (chart_png_export:false ⇒ pas de png)', () => {
    const host = territoireChartHost({
      target: chartTarget(),
      features: { chart_png_export: false },
      subject: SUBJECT,
    })
    expect(host.capabilities).not.toContain('png')
    expect(host.capabilities).toContain('info')
  })

  it('n\'utilise PAS la cascade fiche : features.fiche est ignoré côté territoire', () => {
    // embed OFF global ; fiche.chart_embed:true ne doit PAS ré-activer côté territoire
    const host = territoireChartHost({
      target: chartTarget(),
      features: { chart_embed: false, fiche: { chart_embed: true } },
      subject: SUBJECT,
    })
    expect(host.capabilities).not.toContain('embed')
  })
})

describe('territoireChartHost — parité données (réutilisation, pas de donnée neuve)', () => {
  it('buildTableData/buildEmbedUrl/resolveInfoText reflètent les sources passées', () => {
    const tableData = { headers: ['a'], rows: [[1]] }
    const host = territoireChartHost({
      target: chartTarget(),
      features: null,
      subject: SUBJECT,
      tableData,
      embedUrl: 'https://x/embed',
      infoText: 'Méthode X',
    })
    expect(host.buildTableData()).toEqual(tableData)
    expect(host.buildEmbedUrl()).toBe('https://x/embed')
    expect(host.resolveInfoText()).toBe('Méthode X')
    expect(host.getSubjectLabel()).toEqual({ primaire: 'Amiens', secondaire: 'Commune' })
  })

  it('sources absentes ⇒ null (stubs honnêtes)', () => {
    const host = territoireChartHost({ target: chartTarget(), features: null, subject: SUBJECT })
    expect(host.buildTableData()).toBeNull()
    expect(host.buildEmbedUrl()).toBeNull()
    expect(host.resolveInfoText()).toBeNull()
  })
})
