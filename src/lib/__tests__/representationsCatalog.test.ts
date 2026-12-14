// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-3 — la preuve du cœur de valeur est UNITAIRE (l'E2E tourne sans DB → toujours la
 * branche défauts, il ne prouve NI la résolution `representations_config` NI le gate `?repr`
 * contre la config admin). Ce fichier EST la preuve de `getRepresentationsConfig` (filtre-au-read,
 * floor, gate default, invariant permanent) et `resolveReprFromParams` (précédence, gate).
 */
import { describe, it, expect } from 'vitest'
import {
  getRepresentationsConfig,
  resolveReprFromParams,
  isTableRepr,
  DEFAULT_REPRESENTATIONS_CONFIG,
  REPRESENTATION_IDS,
  REPRESENTATION_PRESETS,
  type RepresentationsConfig,
  type RepresentationPreset,
  type RepresentationId,
} from '../representationsCatalog'

describe('getRepresentationsConfig — filtre au read', () => {
  it('conserve les ids connus dans l’ordre écrit par l’admin', () => {
    const r = getRepresentationsConfig({ available: ['table', 'tree'], default: 'table' })
    expect(r.available).toEqual(['table', 'tree'])
    expect(r.default).toBe('table')
  })

  it('drop silencieux des ids inconnus (typo admin ≡ id retiré du catalogue)', () => {
    // `flagship`/`zzz` = ids bidons (hors REPRESENTATION_IDS) ; `galaxie` est désormais CONNU (23-8,
    // palette v1 complète) → il ne peut plus servir de cas « inconnu ». `tree`/`table` conservés.
    const r = getRepresentationsConfig({ available: ['tree', 'flagship', 'table', 'zzz'], default: 'tree' })
    expect(r.available).toEqual(['tree', 'table'])
  })

  it('déduplique (ensemble, pas liste) en préservant la 1ʳᵉ occurrence', () => {
    const r = getRepresentationsConfig({ available: ['table', 'tree', 'table'], default: 'table' })
    expect(r.available).toEqual(['table', 'tree'])
  })
})

describe('getRepresentationsConfig — plancher fail-vers-statu-quo', () => {
  it('available vide → floor [tree], default tree', () => {
    const r = getRepresentationsConfig({ available: [], default: 'table' })
    expect(r.available).toEqual(['tree'])
    expect(r.default).toBe('tree')
  })

  it('tous ids inconnus → floor [tree]', () => {
    // `flagship`/`zzz` = ids bidons (hors REPRESENTATION_IDS). `galaxie` est désormais CONNU (23-8,
    // palette v1 complète) → ne peut plus servir de cas « inconnu » ici.
    const r = getRepresentationsConfig({ available: ['flagship', 'zzz'], default: 'flagship' })
    expect(r.available).toEqual(['tree'])
    expect(r.default).toBe('tree')
  })
})

describe('getRepresentationsConfig — gate default', () => {
  it('default ∉ available → available[0] (jamais réparé en base, normalisé au read)', () => {
    const r = getRepresentationsConfig({ available: ['table'], default: 'tree' })
    expect(r.available).toEqual(['table'])
    expect(r.default).toBe('table')
  })

  it('default absent → available[0]', () => {
    const r = getRepresentationsConfig({ available: ['table', 'tree'] })
    expect(r.default).toBe('table')
  })
})

describe('getRepresentationsConfig — raw absent / illisible → défauts', () => {
  // `(cas %#)` : vitest passe bien `[]` au test, mais l'étale pour le titre, qui s'affiche alors
  // « undefined » comme le premier cas. Le numéro garde les titres distincts (vitest 5, 2026-11-26).
  it.each([undefined, null, 42, 'tree', [], { foo: 'bar' }, { available: 'tree' }])(
    'raw = %o → { available:[tree,table,icicle,sunburst,treemap,galaxie], default:tree } (cas %#)',
    (raw) => {
      const r = getRepresentationsConfig(raw)
      expect(r).toEqual({ available: ['tree', 'table', 'icicle', 'sunburst', 'treemap', 'galaxie', 'radial'], default: 'tree' })
    }
  )
})

describe('getRepresentationsConfig — invariant permanent (property-test)', () => {
  const ALL_IDS = [...REPRESENTATION_IDS, 'flagship', 'zzz']
  const genArrays: unknown[] = []
  // Toutes les combinaisons available (0..3 éléments) × default (chaque id + inconnu + absent)
  for (const a of [[], ['tree'], ['table'], ['tree', 'table'], ['zzz'], ['table', 'zzz', 'tree']]) {
    for (const d of [...ALL_IDS, undefined]) {
      genArrays.push({ available: a, default: d })
    }
  }
  const rawCases: unknown[] = [undefined, null, 0, '', 'x', [], {}, { available: null }, ...genArrays]

  it('∀ raw : available.length > 0 ET default ∈ available', () => {
    for (const raw of rawCases) {
      const r = getRepresentationsConfig(raw)
      expect(r.available.length).toBeGreaterThan(0)
      expect(r.available).toContain(r.default)
      // Tous les ids résolus sont connus.
      for (const id of r.available) expect(REPRESENTATION_IDS).toContain(id)
    }
  })

  it('le défaut exporté est gelé (mutation → TypeError)', () => {
    expect(() => {
      ;(DEFAULT_REPRESENTATIONS_CONFIG.available as RepresentationId[]).push('table')
    }).toThrow(TypeError)
  })
})

describe('REPRESENTATION_PRESETS — points de départ du composeur (story 23-4)', () => {
  it('chaque preset est byte-idempotent sous getRepresentationsConfig (property)', () => {
    // L'application d'un preset PASSE par getRepresentationsConfig (re-normalise + re-seed
    // l'ordre) : si le résolveur modifiait un preset, l'admin verrait autre chose que ce qu'il
    // a cliqué. L'idempotence garantit « ce qui est écrit = ce qui est appliqué ».
    for (const preset of REPRESENTATION_PRESETS) {
      expect(getRepresentationsConfig(preset.config)).toEqual(preset.config)
    }
  })

  it('chaque preset respecte l’invariant du résolveur (available non vide, default ∈ available)', () => {
    for (const preset of REPRESENTATION_PRESETS) {
      expect(preset.config.available.length).toBeGreaterThan(0)
      expect(preset.config.available).toContain(preset.config.default)
      for (const id of preset.config.available) expect(REPRESENTATION_IDS).toContain(id)
    }
  })

  it('chaque preset porte un id + un label non vides + ids uniques', () => {
    const ids = REPRESENTATION_PRESETS.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const preset of REPRESENTATION_PRESETS) {
      expect(preset.id.length).toBeGreaterThan(0)
      expect(preset.label.length).toBeGreaterThan(0)
    }
  })

  it('les presets sont gelés (mutation → TypeError)', () => {
    expect(() => {
      ;(REPRESENTATION_PRESETS as RepresentationPreset[]).push({
        id: 'x', label: 'x', config: { available: ['tree'], default: 'tree' },
      })
    }).toThrow(TypeError)
  })
})

describe('resolveReprFromParams — précédence ?repr > default', () => {
  const resolved: RepresentationsConfig = { available: ['tree', 'table'], default: 'tree' }

  it('?repr ∈ available → ?repr gagne', () => {
    expect(resolveReprFromParams('table', resolved)).toBe('table')
  })

  it('?repr invalide (∉ available) → default', () => {
    expect(resolveReprFromParams('sunburst', resolved)).toBe('tree')
  })

  it('?repr non listé par la config (id connu mais pas activé) → default', () => {
    const onlyTree: RepresentationsConfig = { available: ['tree'], default: 'tree' }
    expect(resolveReprFromParams('table', onlyTree)).toBe('tree')
  })

  it('array → premier élément', () => {
    expect(resolveReprFromParams(['table', 'tree'], resolved)).toBe('table')
  })

  it('undefined → default', () => {
    expect(resolveReprFromParams(undefined, resolved)).toBe('tree')
  })
})

// ─── Story 26-12 (T2 / AC-12a, AC-12j) — le prédicat « mode Tableau » ────────────────
//
// Il n'a l'air de rien, et c'est justement pour ça qu'il est ici : DEUX call-sites en
// dépendent (le split du host, le retrait du doublon « À propos » de la sidebar). La
// couverture est DÉRIVÉE de `REPRESENTATION_IDS`, jamais une liste figée : une 8ᵉ repr
// ajoutée demain tombe automatiquement dans le filet, du bon côté.
describe('isTableRepr — source unique du prédicat mode Tableau (26-12)', () => {
  it('vrai pour `table`, faux pour TOUTES les autres reprs du catalogue', () => {
    expect(isTableRepr('table')).toBe(true)
    const autres = REPRESENTATION_IDS.filter((id) => id !== 'table')
    // Témoin de non-vacuité : le catalogue porte bien d'autres ids que `table`.
    expect(autres.length).toBeGreaterThan(0)
    for (const id of autres) expect(isTableRepr(id)).toBe(false)
  })
})
