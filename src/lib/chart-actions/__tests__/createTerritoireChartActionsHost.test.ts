// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `createTerritoireChartActionsHost` (story 19-9, T3 — AC6-9, AC16, AC17).
 * `isEnabled` convention `!== false` (parité `territoireChartHost`) ; `world` ; meta nom_zone/type.
 */
import { describe, it, expect, vi } from 'vitest'
import { createTerritoireChartActionsHost } from '../createTerritoireChartActionsHost'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import { STATS_REGISTRY } from '@/lib/statsRegistry'

function makeHost(over: Partial<Parameters<typeof createTerritoireChartActionsHost>[0]> = {}) {
  return createTerritoireChartActionsHost({
    features: null,
    nomZone: 'Abbeville',
    typeLabel: 'Commune',
    periodeDebut: 2008,
    periodeFin: 2024,
    orgName: 'Observatoire AuRA',
    setRenderMode: () => {},
    ...over,
  })
}

describe('createTerritoireChartActionsHost — isEnabled convention !== false (AC7/AC16)', () => {
  it('features = null ⇒ toute capacité ON', () => {
    const host = makeHost({ features: null })
    expect(host.isEnabled('info')).toBe(true)
    expect(host.isEnabled('fullscreen')).toBe(true)
    expect(host.isEnabled('table')).toBe(true)
    expect(host.isEnabled('png')).toBe(true)
    expect(host.isEnabled('embed')).toBe(true)
  })

  it('clé `chart_embed:false` ⇒ isEnabled(embed) false ; les autres restent ON', () => {
    const features: FicheFlagFeatures = { chart_embed: false }
    const host = makeHost({ features })
    expect(host.isEnabled('embed')).toBe(false)
    expect(host.isEnabled('png')).toBe(true)
    expect(host.isEnabled('info')).toBe(true)
  })

  it('clé absente ⇒ ON (undefined !== false)', () => {
    const host = makeHost({ features: {} })
    expect(host.isEnabled('table')).toBe(true)
  })

  it('world === territoire', () => {
    expect(makeHost().world).toBe('territoire')
  })
})

describe('createTerritoireChartActionsHost — getExportCardMeta (AC8/AC17)', () => {
  it('subjectLine = `type : nom_zone`, subjectName = nom_zone', () => {
    const meta = makeHost().getExportCardMeta('phenologie')
    expect(meta.subjectLine).toBe('Commune : Abbeville')
    expect(meta.subjectName).toBe('Abbeville')
  })

  // Story `backlog-export-png-2` (AC2) : la capture du 2026-10-12, PNR Baie de Somme.
  it('PNR : « Parc naturel régional : PNR … », en tête comme en pied', () => {
    const meta = makeHost({
      nomZone: 'PNR Baie de Somme Picardie Maritime',
      typeLabel: 'Parc naturel régional',
    }).getExportCardMeta('phenologie')
    expect(meta.subjectLine).toBe('Parc naturel régional : PNR Baie de Somme Picardie Maritime')
    expect(meta.footerLabel).toBe(
      'Observatoire AuRA · Parc naturel régional : PNR Baie de Somme Picardie Maritime',
    )
    expect(meta.subjectLine).not.toContain('\u2014')
    expect(meta.footerLabel).not.toContain('\u2014')
  })

  it('title via STATS_REGISTRY[chartId].title', () => {
    const expected = STATS_REGISTRY.find((s) => s.key === 'phenologie')?.title
    expect(makeHost().getExportCardMeta('phenologie').title).toBe(expected)
  })

  it('chartId inconnu ⇒ title = chartId (fallback)', () => {
    expect(makeHost().getExportCardMeta('__inconnu__').title).toBe('__inconnu__')
  })

  it('periodSummary = bornes (plage) ; égal ⇒ millésime simple', () => {
    // Story `backlog-export-png-1` (D4) : tiret demi-cadratin sans espace, comme le pied de page PDF.
    expect(makeHost().getExportCardMeta('phenologie').periodSummary).toBe('2008–2024')
    expect(makeHost().getExportCardMeta('phenologie').periodSummary).not.toContain(' — ')
    expect(
      makeHost({ periodeDebut: 2024, periodeFin: 2024 }).getExportCardMeta('phenologie')
        .periodSummary,
    ).toBe('2024')
  })

  it('footerLabel = `orgName · type : nom_zone` (D4)', () => {
    expect(makeHost().getExportCardMeta('phenologie').footerLabel).toBe(
      'Observatoire AuRA · Commune : Abbeville',
    )
  })

  it('sans typeLabel : le nom seul, en tête comme en pied', () => {
    const meta = makeHost({ typeLabel: undefined }).getExportCardMeta('phenologie')
    expect(meta.subjectLine).toBe('Abbeville')
    expect(meta.subjectName).toBe('Abbeville')
    expect(meta.footerLabel).toBe('Observatoire AuRA · Abbeville')
  })

  it('filenameTokens passe tel quel (backlog-export-png-3, D5) ; absent ⇒ undefined', () => {
    const jetons = ['Mammifères', 'LC', '2000-2020']
    expect(makeHost({ filenameTokens: jetons }).getExportCardMeta('annuel').filenameTokens).toEqual(jetons)
    expect(makeHost().getExportCardMeta('annuel').filenameTokens).toBeUndefined()
  })

  it('title/footerLabel/periodSummary sont des chaînes plates (aucune branche if world)', () => {
    const meta = makeHost().getExportCardMeta('phenologie')
    expect(typeof meta.title).toBe('string')
    expect(typeof meta.footerLabel).toBe('string')
    expect(typeof meta.periodSummary).toBe('string')
  })
})

describe('createTerritoireChartActionsHost — setRenderMode via setter injecté (AC9)', () => {
  it('route vers le setter de Contexte injecté (jamais le store)', () => {
    const setRenderMode = vi.fn()
    makeHost({ setRenderMode }).setRenderMode('export-capture')
    expect(setRenderMode).toHaveBeenCalledWith('export-capture')
  })
})

describe('createTerritoireChartActionsHost — crédit de la carte (backlog-carte-credits-3, AC5)', () => {
  const credit = '© MapTiler | © OpenStreetMap contributors (openstreetmap.org/copyright)'

  it('la carte des observations porte le crédit, lu à l’appel', () => {
    let texte = credit
    const host = makeHost({ creditCarte: () => texte })
    expect(host.getExportCardMeta('cartePointages').creditCarte).toBe(credit)
    texte = '© IGN, Plan IGN 2026 | Licence Ouverte 2.0'
    expect(host.getExportCardMeta('cartePointages').creditCarte).toBe(texte)
  })

  it('un graphique qui n’est pas une carte ne porte aucun crédit de carte', () => {
    const chart = STATS_REGISTRY.find((s) => s.kind === 'chart')!
    const host = makeHost({ creditCarte: () => credit })
    expect(host.getExportCardMeta(chart.key).creditCarte).toBeUndefined()
  })

  it('crédit vide ou getter absent : aucun champ, jamais un pied « Fond de carte : » suivi de rien', () => {
    expect(makeHost({ creditCarte: () => '  ' }).getExportCardMeta('cartePointages').creditCarte).toBeUndefined()
    expect(makeHost().getExportCardMeta('cartePointages').creditCarte).toBeUndefined()
  })
})
