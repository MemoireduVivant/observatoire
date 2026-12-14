// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin`. **AC5 : le recul maximal survit-il à TOUTES
 * les actions du composeur ?** Modèle : `maxZoomComposer2615.test.ts`.
 *
 * ⭐ Test de PRÉSERVATION : `toStatePayload` sérialise l'ÉTAT et `saveAdminSection` écrit la sortie
 * du parse Zod. Une action qui reconstruit l'état sans `minZoom` efface le réglage au premier
 * « Enregistrer » (200, toast vert, recul revenu au défaut). D'où une boucle sur chaque action,
 * plutôt qu'un cas nommé.
 */
import { describe, it, expect } from 'vitest'
import { REPRESENTATION_PRESETS } from '@/lib/representationsCatalog'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'
import { getRadialDepth } from '@/lib/especes/radialTreeDepth'
import {
  DEFAULT_MIN_ZOOM,
  MIN_ZOOM_CHOICES,
  getMaxZoom,
  readStoredMinZoom,
} from '@/lib/especes/zoomLimits'
import {
  activateAll,
  applyConfig,
  moveCard,
  reorderCard,
  seedFromRaw,
  setDefault,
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
  min_zoom: 0.5,
  radial: { default_depth: 'famille', max_zoom: 16 },
  tree: { max_zoom: 4 },
}

/** Chaque action du composeur, appliquée à un état. `applyConfig` reçoit les réglages courants,
 *  exactement comme `handleApplyPreset` le fait dans le composant. */
const ACTIONS: [string, (s: ComposerState) => ComposerState][] = [
  ['toggle (désactiver)', (s) => toggleCard(s, 'table')],
  ['toggle (activer)', (s) => toggleCard(s, 'icicle')],
  ['moveCard', (s) => moveCard(s, 'table', 1)],
  ['reorderCard', (s) => reorderCard(s, 'tree', 2)],
  ['setDefault', (s) => setDefault(s, 'radial')],
  [
    'applyConfig (preset)',
    (s) => applyConfig(REPRESENTATION_PRESETS[0].config, s.radialDepth, s.maxZooms, s.minZoom),
  ],
  ['activateAll', (s) => activateAll(s)],
  ['setMaxZoom', (s) => setMaxZoom(s, 'sunburst', 12)],
  ['setRadialDepth', (s) => setRadialDepth(s, 'ordre')],
]

describe('AC5 : `min_zoom` survit à chaque action', () => {
  it.each(ACTIONS)('⭐ après « %s », le payload porte toujours `min_zoom: 0.5`', (_nom, action) => {
    const state = action(seedFromRaw(RAW))
    expect(state.minZoom).toBe(0.5)
    expect(toStatePayload(state).min_zoom).toBe(0.5)
  })
})

describe('AC5 : poser ou retirer le recul n’efface rien d’autre', () => {
  it.each([[1], [0.5], [undefined]] as const)('`setMinZoom(%s)` garde plafonds et densité', (v) => {
    const payload = toStatePayload(setMinZoom(seedFromRaw(RAW), v))
    expect(getMaxZoom(payload, 'radial')).toBe(16)
    expect(getMaxZoom(payload, 'tree')).toBe(4)
    expect(getRadialDepth(payload)).toBe('famille')
  })
})

describe('AC5 : absent veut dire défaut, et le défaut ne s’écrit pas', () => {
  it('⭐ instance vierge ⇒ aucune clé `min_zoom` dans le payload', () => {
    const payload = toStatePayload(seedFromRaw(undefined))
    expect(payload).not.toHaveProperty('min_zoom')
  })

  it('⭐ choisir ×0,75 (le défaut) retire la valeur', () => {
    const state = setMinZoom(seedFromRaw(RAW), DEFAULT_MIN_ZOOM)
    expect(state.minZoom).toBeUndefined()
    expect(toStatePayload(state)).not.toHaveProperty('min_zoom')
  })

  it('`setMinZoom(undefined)` retire la valeur', () => {
    expect(setMinZoom(seedFromRaw(RAW), undefined).minZoom).toBeUndefined()
  })

  it.each(MIN_ZOOM_CHOICES.filter((v) => v !== DEFAULT_MIN_ZOOM))('`setMinZoom(%s)` la pose', (v) => {
    expect(toStatePayload(setMinZoom(seedFromRaw(undefined), v)).min_zoom).toBe(v)
  })
})

describe('AC5 : une valeur hors liste en base ne verrouille pas l’écran', () => {
  it('⭐ `min_zoom: 0.6` en base ⇒ non seedé, et le payload émis passe le schéma', () => {
    const state = seedFromRaw({ ...RAW, min_zoom: 0.6 })
    expect(state.minZoom).toBeUndefined()
    const parsed = ADMIN_SCHEMAS.representations_config.safeParse(toStatePayload(state))
    expect(parsed.success).toBe(true)
  })

  it('le payload d’un état réglé passe le schéma, et la propriété survit au parse', () => {
    for (const v of MIN_ZOOM_CHOICES) {
      const parsed = ADMIN_SCHEMAS.representations_config.safeParse(
        toStatePayload(setMinZoom(seedFromRaw(RAW), v))
      )
      expect(parsed.success, String(v)).toBe(true)
      const attendu = v === DEFAULT_MIN_ZOOM ? undefined : v
      expect(readStoredMinZoom(parsed.data), String(v)).toBe(attendu)
    }
  })
})
