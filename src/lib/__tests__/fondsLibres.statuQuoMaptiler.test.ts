// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde du CHOIX D'UN TENANT : une instance qui a retenu MapTiler et pose sa clé par
 * l'environnement (story `backlog-fonds-libres-1-garde-statu-quo-maptiler`).
 *
 * ⚠️ Ce fichier ne garde PAS le défaut d'usine. La série `backlog-fonds-libres` retire MapTiler
 * du défaut, délibérément (D-F1, D-F2 du 2026-10-12) : les tests
 * qui figent `basic-v2` comme défaut vont changer, et c'est voulu. Celui-ci garde l'inverse,
 * ce qu'un tenant a choisi et que la série doit préserver sans le dire.
 *
 * Fixture : biodivhdf telle que lue en base le 2026-10-12 (session, §2), la démo des Journées
 * GeoNature des 4 et 5 novembre. Tests de caractérisation : verts dès l'écriture.
 *
 * ⛔ Toute story qui modifie ce fichier le justifie dans son Change Log.
 *
 * Hors périmètre : l'attribution rendue par le style distant `style.json`, que la story 4
 * neutralise (D-F7).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'
import { useAvailableBasemaps } from '@/hooks/useAvailableBasemaps'
import { MAPTILER_CONFIG as MAPTILER_CONFIG_STORE } from '@/config/maptiler'
import { isBasemapDark, styleDuFond } from '../basemapConfig'
import { creditsDuFond } from '../carte/creditsCarte'

const CLE_ENV = 'CLE_ENV_BIODIVHDF'

/** La ligne `basemaps` de biodivhdf : sans `labels`, `custom` vide, clé par l'environnement. */
const BIODIVHDF = {
  default: 'basic-v2',
  predefined: ['basic-v2', 'satellite'],
  dark_basemaps: ['satellite'],
  api_keys: {} as Record<string, string>,
  custom: [],
}

/**
 * La clé est lue au chargement de `src/config/maptiler.ts` : on pose la variable, on vide le
 * registre des modules, et on relit la chaîne environnement → `MAPTILER_CONFIG` → appelant.
 */
async function chargerAvecCleEnv() {
  vi.stubEnv('NEXT_PUBLIC_MAPTILER_KEY', CLE_ENV)
  vi.resetModules()
  const { MAPTILER_CONFIG } = await import('@/config/maptiler')
  const terrain = await import('../terrainSource')
  return { MAPTILER_CONFIG, ...terrain }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('AC1 : biodivhdf garde ses fonds MapTiler, clé par l\'environnement', () => {
  it('`basic-v2` et `satellite` se résolvent en style MapTiler portant la clé d\'environnement', async () => {
    const { MAPTILER_CONFIG } = await chargerAvecCleEnv()
    // Même appel que `Map.tsx` : la clé d'environnement passe par `MAPTILER_CONFIG.apiKey`.
    expect(styleDuFond('basic-v2', BIODIVHDF.api_keys, BIODIVHDF.custom, MAPTILER_CONFIG.apiKey))
      .toBe(`https://api.maptiler.com/maps/basic-v2/style.json?key=${CLE_ENV}`)
    expect(styleDuFond('satellite', BIODIVHDF.api_keys, BIODIVHDF.custom, MAPTILER_CONFIG.apiKey))
      .toBe(`https://api.maptiler.com/maps/satellite/style.json?key=${CLE_ENV}`)
  })

  describe('le sélecteur visiteur', () => {
    // Depuis backlog-fonds-libres-4 (AC4), le store et le sélecteur lisent la clé d'environnement :
    // sans elle, un fond MapTiler n'est ni proposé ni dessiné. Le module chargé par le store est
    // l'import statique ci-dessus (`chargerAvecCleEnv` en relit une COPIE) : la clé est posée sur lui.
    const cleAvant = MAPTILER_CONFIG_STORE.apiKey
    beforeEach(() => {
      MAPTILER_CONFIG_STORE.apiKey = CLE_ENV
      useAppStore.getState().initPublicConfig(structuredClone(BIODIVHDF) as never, {} as never)
    })
    afterEach(() => {
      MAPTILER_CONFIG_STORE.apiKey = cleAvant
      useAppStore.setState({ adminBasemapsConfig: null, mapStyle: useAppStore.getInitialState().mapStyle })
    })

    it('liste exactement `basic-v2` puis `satellite`', () => {
      const { result, unmount } = renderHook(() => useAvailableBasemaps())
      expect(result.current.map(b => b.key)).toEqual(['basic-v2', 'satellite'])
      unmount()
    })

    it('le fond servi à l\'arrivée reste `basic-v2`', () => {
      expect(useAppStore.getState().mapStyle).toBe('basic-v2')
    })
  })
})

describe('AC2 : le relief reste servi par MapTiler avec la clé posée', () => {
  it('`isTerrainAvailable()` vaut `true`, `terrainDemUrl()` pointe `terrain-rgb-v2` avec la clé', async () => {
    const { isTerrainAvailable, terrainDemUrl } = await chargerAvecCleEnv()
    expect(isTerrainAvailable()).toBe(true)
    expect(terrainDemUrl()).toBe(`https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=${CLE_ENV}`)
  })
})

describe('AC3 : les crédits de `basic-v2`', () => {
  it('rend « © MapTiler » puis « © OpenStreetMap contributors », avec leurs liens', () => {
    expect(creditsDuFond('basic-v2', BIODIVHDF)).toEqual([
      { label: '© MapTiler', href: 'https://www.maptiler.com/copyright/' },
      { label: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
    ])
  })
})

describe('AC4 : `satellite` reste un fond sombre', () => {
  it('`isBasemapDark(\'satellite\', [\'satellite\'], [])` vaut `true`', () => {
    expect(isBasemapDark('satellite', BIODIVHDF.dark_basemaps, [])).toBe(true)
  })
})
