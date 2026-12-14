// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-10` (AC4). **Le mode de l'arbre filtré survit-il à TOUTES les
 * actions du composeur ?** Modèle : `minZoomComposer.test.ts`.
 *
 * ⭐ Test de PRÉSERVATION : `toStatePayload` sérialise l'ÉTAT et `saveAdminSection` écrit la sortie
 * du parse Zod. Une action qui reconstruit l'état sans `filtrage` efface le réglage au premier
 * « Enregistrer » (200, toast vert, mode revenu à automatique).
 */
import { describe, it, expect } from 'vitest'
import { REPRESENTATION_PRESETS } from '@/lib/representationsCatalog'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'
import { getRadialDepth } from '@/lib/especes/radialTreeDepth'
import { getMaxZoom, readStoredMinZoom } from '@/lib/especes/zoomLimits'
import { DEFAULT_FILTRAGE, FILTRAGE_CHOICES, readStoredFiltrage } from '@/lib/especes/arbreFiltre'
import {
  activateAll,
  applyConfig,
  moveCard,
  reorderCard,
  seedFromRaw,
  setDefault,
  setFiltrage,
  setMaxZoom,
  setMinZoom,
  setRadialDepth,
  toStatePayload,
  toggleCard,
  type ComposerState,
} from '../arbreComposerReducers'

const RAW = {
  available: ['tree', 'table', 'radial', 'treemap'],
  default: 'tree',
  filtrage: 'retirer',
  min_zoom: 0.5,
  radial: { default_depth: 'famille', max_zoom: 16 },
  tree: { max_zoom: 4 },
}

/** Chaque action du composeur. `applyConfig` reçoit les réglages courants, comme `handleApplyPreset`. */
const ACTIONS: [string, (s: ComposerState) => ComposerState][] = [
  ['toggle (désactiver)', (s) => toggleCard(s, 'table')],
  ['toggle (activer)', (s) => toggleCard(s, 'icicle')],
  ['moveCard', (s) => moveCard(s, 'table', 1)],
  ['reorderCard', (s) => reorderCard(s, 'tree', 2)],
  ['setDefault', (s) => setDefault(s, 'radial')],
  [
    'applyConfig (preset)',
    (s) => applyConfig(REPRESENTATION_PRESETS[0].config, s.radialDepth, s.maxZooms, s.minZoom, s.filtrage),
  ],
  ['activateAll', (s) => activateAll(s)],
  ['setMaxZoom', (s) => setMaxZoom(s, 'sunburst', 12)],
  ['setMinZoom', (s) => setMinZoom(s, 1)],
  ['setRadialDepth', (s) => setRadialDepth(s, 'ordre')],
]

describe('AC4 : `filtrage` survit à chaque action du composeur', () => {
  it.each(ACTIONS)('⭐ après « %s », le payload porte toujours `filtrage: retirer`', (_nom, action) => {
    const state = action(seedFromRaw(RAW))
    expect(state.filtrage).toBe('retirer')
    expect(toStatePayload(state).filtrage).toBe('retirer')
  })
})

describe('AC4 : poser ou retirer le mode n’efface rien d’autre', () => {
  it.each(FILTRAGE_CHOICES)('`setFiltrage(%s)` garde plafonds, recul et densité', (v) => {
    const payload = toStatePayload(setFiltrage(seedFromRaw(RAW), v))
    expect(getMaxZoom(payload, 'radial')).toBe(16)
    expect(getMaxZoom(payload, 'tree')).toBe(4)
    expect(readStoredMinZoom(payload)).toBe(0.5)
    expect(getRadialDepth(payload)).toBe('famille')
  })
})

describe('AC4 : absent veut dire défaut, et le défaut ne s’écrit pas', () => {
  it('⭐ instance vierge ⇒ aucune clé `filtrage` dans le payload', () => {
    expect(toStatePayload(seedFromRaw(undefined))).not.toHaveProperty('filtrage')
  })

  it('⭐ choisir automatique (le défaut) retire la valeur', () => {
    const state = setFiltrage(seedFromRaw(RAW), DEFAULT_FILTRAGE)
    expect(state.filtrage).toBeUndefined()
    expect(toStatePayload(state)).not.toHaveProperty('filtrage')
  })

  it.each(FILTRAGE_CHOICES.filter((v) => v !== DEFAULT_FILTRAGE))('`setFiltrage(%s)` la pose', (v) => {
    expect(toStatePayload(setFiltrage(seedFromRaw(undefined), v)).filtrage).toBe(v)
  })
})

describe('AC4 : hors liste ⇒ 4xx à l’écriture, défaut à la lecture', () => {
  it('⭐ le schéma refuse une valeur hors liste', () => {
    const parsed = ADMIN_SCHEMAS.representations_config.safeParse({
      available: ['tree'],
      default: 'tree',
      filtrage: 'masquer',
    })
    expect(parsed.success).toBe(false)
  })

  it('⭐ `filtrage: masquer` en base ⇒ non seedé, et le payload émis passe le schéma', () => {
    const state = seedFromRaw({ ...RAW, filtrage: 'masquer' })
    expect(state.filtrage).toBeUndefined()
    expect(ADMIN_SCHEMAS.representations_config.safeParse(toStatePayload(state)).success).toBe(true)
  })

  it('le payload d’un état réglé passe le schéma, et la propriété survit au parse', () => {
    for (const v of FILTRAGE_CHOICES) {
      const parsed = ADMIN_SCHEMAS.representations_config.safeParse(toStatePayload(setFiltrage(seedFromRaw(RAW), v)))
      expect(parsed.success, v).toBe(true)
      expect(readStoredFiltrage(parsed.data), v).toBe(v === DEFAULT_FILTRAGE ? undefined : v)
    }
  })
})
