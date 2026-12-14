// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests cascade `flagFiche` + `DEFAULT_FICHE` + mapping (story 19-1, T2 — ADR-19-05/-06, §5.5).
 * Les 3 niveaux (`fiche.[k]` > `features[k]` > `DEFAULT_FICHE[k]`) × les 5 clés.
 */
import { describe, it, expect } from 'vitest'
import {
  flagFiche,
  flagFicheDataExport,
  DEFAULT_FICHE,
  DEFAULT_FICHE_DATA_EXPORT,
  CAPABILITY_TO_FEATURE_KEY,
  type FicheFlagFeatures,
} from '../ficheFlags'
import type { ChartCapability } from '../ChartHost'

const ALL_CAPS: ChartCapability[] = ['info', 'fullscreen', 'table', 'png', 'embed']

describe('DEFAULT_FICHE — divergence assumée vs territoire (ADR-19-06)', () => {
  it('fullscreen + table ON par défaut (outils de lecture sans fuite)', () => {
    expect(DEFAULT_FICHE.fullscreen).toBe(true)
    expect(DEFAULT_FICHE.table).toBe(true)
  })
  it('info ON, png + embed OFF par défaut', () => {
    expect(DEFAULT_FICHE.info).toBe(true)
    expect(DEFAULT_FICHE.png).toBe(false)
    expect(DEFAULT_FICHE.embed).toBe(false)
  })
})

describe('CAPABILITY_TO_FEATURE_KEY — mapping explicite (5 entrées)', () => {
  it('mappe chaque ChartCapability vers sa clé chart_*', () => {
    expect(CAPABILITY_TO_FEATURE_KEY).toEqual({
      info: 'chart_info',
      fullscreen: 'chart_fullscreen',
      table: 'chart_table',
      png: 'chart_png_export',
      embed: 'chart_embed',
    })
  })
  it('exactement 5 entrées (pas de capability pour chart_data_export — ADR-19-07)', () => {
    expect(Object.keys(CAPABILITY_TO_FEATURE_KEY)).toHaveLength(5)
  })
})

describe('flagFiche — cascade §5.5', () => {
  it('niveau 3 (DEFAULT_FICHE) : features vide ⇒ chaque clé retombe sur le défaut', () => {
    const features: FicheFlagFeatures = {}
    for (const k of ALL_CAPS) {
      expect(flagFiche(features, k)).toBe(DEFAULT_FICHE[k])
    }
  })

  it('niveau 2 (global) : features[k] prime sur DEFAULT_FICHE quand fiche absent', () => {
    // png OFF par défaut → activé globalement
    expect(flagFiche({ chart_png_export: true }, 'png')).toBe(true)
    // table ON par défaut → désactivé globalement
    expect(flagFiche({ chart_table: false }, 'table')).toBe(false)
  })

  it('niveau 1 (fiche) : features.fiche?.[k] prime sur le global ET le défaut', () => {
    // global OFF, fiche ON → fiche gagne
    expect(flagFiche({ chart_embed: false, fiche: { chart_embed: true } }, 'embed')).toBe(true)
    // global ON, fiche OFF → fiche gagne
    expect(flagFiche({ chart_table: true, fiche: { chart_table: false } }, 'table')).toBe(false)
  })

  it('fiche partiel : une clé fiche absente retombe sur le global puis le défaut (pas de phantom)', () => {
    const features: FicheFlagFeatures = {
      chart_png_export: true,
      fiche: { chart_embed: true }, // seule embed surchargée côté fiche
    }
    expect(flagFiche(features, 'embed')).toBe(true) // niveau 1
    expect(flagFiche(features, 'png')).toBe(true) // niveau 2 (global)
    expect(flagFiche(features, 'fullscreen')).toBe(DEFAULT_FICHE.fullscreen) // niveau 3 (défaut)
  })

  it('les 3 niveaux résolvent à un booléen pour les 5 clés (jamais undefined)', () => {
    const features: FicheFlagFeatures = { chart_info: false, fiche: { chart_fullscreen: false } }
    for (const k of ALL_CAPS) {
      expect(typeof flagFiche(features, k)).toBe('boolean')
    }
  })

  it('exemple override tenant AuRA : fiche.chart_embed = true expose l\'embed sur les fiches', () => {
    // §6 du cadrage : la même base seedée, embed OFF global, ON via fiche pour AuRA.
    const aura: FicheFlagFeatures = { chart_embed: false, fiche: { chart_embed: true } }
    expect(flagFiche(aura, 'embed')).toBe(true)
  })
})

// ── story 19-11 (ADR-19-11 renverse ADR-19-07) — export de données (CSV) fiche ──
//
// `data_export` n'est PAS une `ChartCapability` (enum fermé inchangé) : sa cascade vit dans une
// fonction DÉDIÉE `flagFicheDataExport` (même forme que `flagFiche` mais sur la clé `chart_data_export`,
// hors `CAPABILITY_TO_FEATURE_KEY`). Défaut `false` (egress aligné png/embed — vitrine de lecture).
describe('flagFicheDataExport — cascade export CSV fiche (hors ChartCapability)', () => {
  it('DEFAULT_FICHE_DATA_EXPORT = false (egress OFF par défaut, aligné png/embed)', () => {
    expect(DEFAULT_FICHE_DATA_EXPORT).toBe(false)
  })

  it('`data_export` n\'est PAS dans DEFAULT_FICHE ni dans le mapping capability (FINDING 19-2)', () => {
    expect('data_export' in DEFAULT_FICHE).toBe(false)
    expect(Object.values(CAPABILITY_TO_FEATURE_KEY)).not.toContain('chart_data_export')
  })

  it('niveau 3 (défaut) : features vide ⇒ false', () => {
    expect(flagFicheDataExport({})).toBe(false)
  })

  it('niveau 2 (global) : features.chart_data_export prime sur le défaut', () => {
    expect(flagFicheDataExport({ chart_data_export: true })).toBe(true)
    expect(flagFicheDataExport({ chart_data_export: false })).toBe(false)
  })

  it('niveau 1 (fiche) : features.fiche?.chart_data_export prime sur le global ET le défaut', () => {
    // global OFF, fiche ON → fiche gagne (override tenant style AuRA)
    expect(flagFicheDataExport({ chart_data_export: false, fiche: { chart_data_export: true } })).toBe(true)
    // global ON, fiche OFF → fiche gagne
    expect(flagFicheDataExport({ chart_data_export: true, fiche: { chart_data_export: false } })).toBe(false)
  })

  it('résout toujours un booléen (jamais undefined)', () => {
    expect(typeof flagFicheDataExport({})).toBe('boolean')
    expect(typeof flagFicheDataExport({ fiche: {} })).toBe('boolean')
  })
})
