// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests : la source d'altitude du relief 3D, choisie par l'admin (story
 * `backlog-fonds-libres-8-relief-sans-cle`, D-F5, D-F9 du 2026-10-12).
 *
 * Le relief ne dépend pas du fond de plan : MapLibre drape n'importe quel fond sur une source
 * `raster-dem`. Ce fichier garde les deux décisions qui ne se voient pas à l'écran : quelle source
 * est servie (`sourceReliefResolue`), et comment elle est déclarée (`specSourceRelief`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const config = vi.hoisted(() => ({ apiKey: 'CLE_TEST' }))
vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: config }))

import {
  CHOIX_RELIEF,
  SOURCES_RELIEF,
  isTerrainAvailable,
  sourceReliefResolue,
  specSourceRelief,
  terrainDemUrl,
} from '../terrainSource'
import { CREDITS_RELIEF, formaterCreditsHtml } from '../carte/creditsCarte'

beforeEach(() => { config.apiKey = 'CLE_TEST' })
afterEach(() => { config.apiKey = 'CLE_TEST' })

describe('AC1 : le catalogue des sources de relief', () => {
  it('deux sources 3D plus l\'estompage IGN (story 9), AWS écarté (12 mentions obligatoires, au-delà de MAX_CREDITS_FOND)', () => {
    expect(Object.keys(SOURCES_RELIEF).sort()).toEqual(['ign-estompage', 'mapterhorn', 'maptiler'])
    expect([...CHOIX_RELIEF].sort()).toEqual(['aucune', 'ign-estompage', 'mapterhorn', 'maptiler'])
  })

  it('MapTiler : commercial, clé requise ; Mapterhorn : libre, en option (D-F5)', () => {
    expect(SOURCES_RELIEF.maptiler).toMatchObject({ acces: 'cle-maptiler', classe: 'commercial', encoding: 'mapbox' })
    expect(SOURCES_RELIEF.mapterhorn).toMatchObject({ acces: 'libre', classe: 'option', encoding: 'terrarium' })
  })

  it('les crédits viennent de `CREDITS_RELIEF`, pas d\'une copie', () => {
    expect(SOURCES_RELIEF.mapterhorn.credits).toEqual([{ label: '© Mapterhorn', href: 'https://mapterhorn.com/attribution' }])
    expect(SOURCES_RELIEF.maptiler.credits).toEqual(CREDITS_RELIEF.maptiler)
    expect(CREDITS_RELIEF.maptiler.map((c) => c.label)).toContain('© MapTiler')
  })
})

describe('AC2 : la source servie, une seule fonction décide', () => {
  it('rien de stocké : MapTiler avec une clé (statu quo biodivhdf), aucun relief sans (D-F9)', () => {
    for (const absent of [undefined, null, '', 'aws-terrain', 42, {}]) {
      expect(sourceReliefResolue(absent, 'CLE'), String(absent)).toBe('maptiler')
      expect(sourceReliefResolue(absent, ''), String(absent)).toBeNull()
    }
  })

  it('`aucune` : aucun relief, avec ou sans clé', () => {
    expect(sourceReliefResolue('aucune', 'CLE')).toBeNull()
    expect(sourceReliefResolue('aucune', '')).toBeNull()
  })

  it('`maptiler` sans clé : aucun relief (normalisé à la lecture, jamais réparé en base)', () => {
    expect(sourceReliefResolue('maptiler', 'CLE')).toBe('maptiler')
    expect(sourceReliefResolue('maptiler', '')).toBeNull()
  })

  it('`mapterhorn` : servi avec ou sans clé', () => {
    expect(sourceReliefResolue('mapterhorn', 'CLE')).toBe('mapterhorn')
    expect(sourceReliefResolue('mapterhorn', '')).toBe('mapterhorn')
  })
})

describe('AC3 : `isTerrainAvailable(relief?)` lit la même décision', () => {
  it('sans argument : le défaut d\'usine (la garde de la story 1 appelle cette forme)', () => {
    expect(isTerrainAvailable()).toBe(true)
    config.apiKey = ''
    expect(isTerrainAvailable()).toBe(false)
  })

  it('sans clé, Mapterhorn rend le relief disponible ; `aucune` le retire même avec clé', () => {
    config.apiKey = ''
    expect(isTerrainAvailable('mapterhorn')).toBe(true)
    expect(isTerrainAvailable('maptiler')).toBe(false)
    config.apiKey = 'CLE_TEST'
    expect(isTerrainAvailable('aucune')).toBe(false)
  })

  it('`terrainDemUrl` suit la source résolue', () => {
    expect(terrainDemUrl()).toBe('https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=CLE_TEST')
    expect(terrainDemUrl('mapterhorn')).toBe('https://tiles.mapterhorn.com/tilejson.json')
    expect(terrainDemUrl('aucune')).toBeNull()
    config.apiKey = ''
    expect(terrainDemUrl()).toBeNull()
  })
})

describe('AC4 : la source `raster-dem` posée par la carte', () => {
  it('⭐ l\'encodage est celui de la source : une source terrarium lue en mapbox donne des altitudes fausses, sans erreur', () => {
    expect(specSourceRelief('mapterhorn').encoding).toBe('terrarium')
    expect(specSourceRelief('maptiler').encoding).toBe('mapbox')
  })

  it('Mapterhorn porte `maxzoom: 17` : son TileJSON n\'en déclare pas, et z18 répond 404 (mesuré le 2026-10-14)', () => {
    expect(specSourceRelief('mapterhorn').maxzoom).toBe(17)
  })

  it('M1 : ni `tileSize` ni `tiles`, le TileJSON parle (une option explicite primerait sur lui)', () => {
    for (const cle of ['maptiler', 'mapterhorn'] as const) {
      const spec = specSourceRelief(cle)
      expect(spec, cle).not.toHaveProperty('tileSize')
      expect(spec, cle).not.toHaveProperty('tiles')
      expect(spec.type).toBe('raster-dem')
      expect(spec.url).toMatch(/json(\?key=CLE_TEST)?$/)
    }
  })

  it('l\'attribution est celle du catalogue, passée par le formateur (R10, D-F7)', () => {
    expect(specSourceRelief('mapterhorn').attribution).toBe(formaterCreditsHtml(CREDITS_RELIEF.mapterhorn))
    expect(specSourceRelief('maptiler').attribution).toBe(formaterCreditsHtml(CREDITS_RELIEF.maptiler))
  })

  it('la clé MapTiler n\'est écrite que dans l\'URL de MapTiler', () => {
    expect(specSourceRelief('maptiler').url).toBe('https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=CLE_TEST')
    expect(specSourceRelief('mapterhorn').url).not.toContain('CLE_TEST')
  })
})
