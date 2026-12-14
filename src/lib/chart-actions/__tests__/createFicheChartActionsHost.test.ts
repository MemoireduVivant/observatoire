// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `createFicheChartActionsHost` (story 19-9, T4 — AC10-15, AC17).
 * `isEnabled` = cascade `flagFiche` (SEULE divergence légitime) ; `world` ; meta vernaculaire→scientifique.
 */
import { describe, it, expect, vi } from 'vitest'
import { createFicheChartActionsHost } from '../createFicheChartActionsHost'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import type { FicheExportIdentity } from '@/lib/fiches/ficheChartHost'
import { ficheVisuLabel } from '@/lib/fiches/registry'

const IDENTITY: FicheExportIdentity = {
  nomVernaculaire: 'Loutre',
  nomScientifique: 'Lutra lutra',
  nbObs: 800,
  periodeDebut: 2008,
  periodeFin: 2024,
  ficheUrl: 'https://aura.exemple.org/espece/60630',
  orgName: 'Observatoire AuRA',
}

function makeHost(over: Partial<Parameters<typeof createFicheChartActionsHost>[0]> = {}) {
  return createFicheChartActionsHost({
    features: {},
    identity: IDENTITY,
    setRenderMode: () => {},
    ...over,
  })
}

describe('createFicheChartActionsHost — isEnabled cascade flagFiche (AC11/AC15)', () => {
  it('tenant vide ⇒ DEFAULT_FICHE (info/fullscreen/table ON ; png/embed OFF)', () => {
    const host = makeHost({ features: {} })
    expect(host.isEnabled('info')).toBe(true)
    expect(host.isEnabled('fullscreen')).toBe(true)
    expect(host.isEnabled('table')).toBe(true)
    expect(host.isEnabled('png')).toBe(false)
    expect(host.isEnabled('embed')).toBe(false)
  })

  it('override par-surface `features.fiche.chart_png_export:true` ⇒ isEnabled(png) true', () => {
    const features: FicheFlagFeatures = { fiche: { chart_png_export: true } }
    expect(makeHost({ features }).isEnabled('png')).toBe(true)
  })

  it('global `chart_table:false` sans override fiche ⇒ isEnabled(table) false (héritage global)', () => {
    const features: FicheFlagFeatures = { chart_table: false }
    expect(makeHost({ features }).isEnabled('table')).toBe(false)
  })

  it('override fiche prime sur global (fiche.chart_table:true + chart_table:false ⇒ true)', () => {
    const features: FicheFlagFeatures = { chart_table: false, fiche: { chart_table: true } }
    expect(makeHost({ features }).isEnabled('table')).toBe(true)
  })

  it('world === fiche', () => {
    expect(makeHost().world).toBe('fiche')
  })
})

describe('createFicheChartActionsHost — getExportCardMeta (AC12/AC17)', () => {
  // Story `backlog-export-png-2` (AC4) : la forme espèce.
  it('espèce : « Espèce : vernaculaire (scientifique) », subjectName = vernaculaire', () => {
    const identity: FicheExportIdentity = {
      ...IDENTITY,
      nomVernaculaire: 'Renard roux',
      nomScientifique: 'Vulpes vulpes',
    }
    const meta = makeHost({ identity }).getExportCardMeta('phenologie')
    expect(meta.subjectLine).toBe('Espèce : Renard roux (Vulpes vulpes)')
    expect(meta.subjectName).toBe('Renard roux')
  })

  it('espèce sans vernaculaire : « Espèce : scientifique », subjectName = scientifique', () => {
    const identity: FicheExportIdentity = {
      ...IDENTITY,
      nomVernaculaire: undefined,
      nomScientifique: 'Vulpes vulpes',
    }
    const meta = makeHost({ identity }).getExportCardMeta('phenologie')
    expect(meta.subjectLine).toBe('Espèce : Vulpes vulpes')
    expect(meta.subjectName).toBe('Vulpes vulpes')
  })

  // Story `backlog-export-png-2` (AC3) : la capture du 2026-10-12, fiche classe Mammifères.
  // ⚠️ CONTRAT AMENDÉ par la série `backlog-noms-fr` (story 4, D-N1) : la ligne de sujet porte le
  // latin entre parenthèses, comme celle de l'espèce. `subjectName` (le nom du FICHIER) ne change pas.
  it('taxon supra : « Classe : Mammifères (Mammalia) » ; subjectName en français, inchangé', () => {
    const identity: FicheExportIdentity = {
      ...IDENTITY,
      nomVernaculaire: undefined,
      nomScientifique: 'Mammalia',
      rang: 'classe',
    }
    const meta = makeHost({ identity }).getExportCardMeta('phenologie')
    expect(meta.subjectLine).toBe('Classe : Mammifères (Mammalia)')
    expect(meta.subjectName).toBe('Mammifères')
    expect(meta.footerLabel).toBe('Observatoire AuRA · Classe : Mammifères (Mammalia)')
    expect(meta.footerLabel).not.toContain('\u2014')
  })

  it('taxon supra : Aves ⇒ « Classe : Oiseaux (Aves) », subjectName « Oiseaux » (nom de fichier inchangé)', () => {
    const identity: FicheExportIdentity = { ...IDENTITY, nomVernaculaire: undefined, nomScientifique: 'Aves', rang: 'classe' }
    const meta = makeHost({ identity }).getExportCardMeta('phenologie')
    expect(meta.subjectLine).toBe('Classe : Oiseaux (Aves)')
    expect(meta.subjectName).toBe('Oiseaux')
  })

  it('taxon supra sans nom français : « Famille : Succineidae », le latin une fois', () => {
    const identity: FicheExportIdentity = { ...IDENTITY, nomVernaculaire: undefined, nomScientifique: 'Succineidae', rang: 'famille' }
    const meta = makeHost({ identity }).getExportCardMeta('phenologie')
    expect(meta.subjectLine).toBe('Famille : Succineidae')
    expect(meta.subjectName).toBe('Succineidae')
  })

  it('taxon supra sans nom (« — ») : le libellé de rang seul, subjectName vide', () => {
    const identity: FicheExportIdentity = { ...IDENTITY, nomVernaculaire: undefined, nomScientifique: '—', rang: 'ordre' }
    const meta = makeHost({ identity }).getExportCardMeta('phenologie')
    expect(meta.subjectLine).toBe('Ordre')
    expect(meta.subjectName).toBe('')
  })

  it('title via ficheVisuLabel(chartId)', () => {
    expect(makeHost().getExportCardMeta('phenologie').title).toBe(ficheVisuLabel('phenologie'))
  })

  it('periodSummary = bornes (plage) ; footerLabel = `orgName · subjectLine`', () => {
    const meta = makeHost().getExportCardMeta('phenologie')
    // Story `backlog-export-png-1` (D4) : tiret demi-cadratin sans espace, comme le pied de page PDF.
    expect(meta.periodSummary).toBe('2008–2024')
    expect(meta.periodSummary).not.toContain(' — ')
    expect(meta.footerLabel).toBe('Observatoire AuRA · Espèce : Loutre (Lutra lutra)')
  })

  it('filtersSummary passe tel quel ; absent ⇒ undefined (pas de ligne sur la carte)', () => {
    // Story `backlog-export-png-1` (AC2) : le binding fournit le résumé au format D2.
    const resume = "Depuis l'année : 2000 | Jusque l'année : 2020"
    expect(makeHost({ filtersSummary: resume }).getExportCardMeta('phenologie').filtersSummary).toBe(resume)
    expect(makeHost().getExportCardMeta('phenologie').filtersSummary).toBeUndefined()
  })

  it('filenameTokens passe tel quel (backlog-export-png-3, D5) ; absent ⇒ undefined', () => {
    const jetons = ['2000-2020', 'LC', 'ZNIEFF dét.']
    expect(makeHost({ filenameTokens: jetons }).getExportCardMeta('phenologie').filenameTokens).toEqual(jetons)
    expect(makeHost().getExportCardMeta('phenologie').filenameTokens).toBeUndefined()
  })

  it('title/footerLabel/periodSummary sont des chaînes plates (aucune branche if world)', () => {
    const meta = makeHost().getExportCardMeta('phenologie')
    expect(typeof meta.title).toBe('string')
    expect(typeof meta.footerLabel).toBe('string')
    expect(typeof meta.periodSummary).toBe('string')
  })
})

describe('createFicheChartActionsHost — setRenderMode via setter injecté (AC13)', () => {
  it('route vers le setter de Contexte injecté (jamais le store fiche)', () => {
    const setRenderMode = vi.fn()
    makeHost({ setRenderMode }).setRenderMode('export-capture')
    expect(setRenderMode).toHaveBeenCalledWith('export-capture')
  })
})
