// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests : l'estompage IGN, un relief à plat (story `backlog-fonds-libres-9-estompage-ign`).
 *
 * L'estompage est un quatrième choix de `layers_config.relief`. Ce n'est pas une source d'altitude :
 * c'est une image d'ombrage déjà calculée par l'IGN (BD ALTI 25 m), posée en couche `raster`
 * semi-transparente. Il ne passe donc ni par `setTerrain`, ni par la règle M1 des sources 3D.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const config = vi.hoisted(() => ({ apiKey: 'CLE_TEST' }))
vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: config }))

import {
  CHOIX_RELIEF,
  ESTOMPAGE_OPACITE,
  SOURCES_RELIEF,
  isTerrainAvailable,
  reliefAPlat,
  reliefIncline,
  sourceReliefResolue,
  specSourceEstompage,
  terrainDemUrl,
} from '../terrainSource'
import { CREDITS_RELIEF, MILLESIME_IGN, formaterCreditsHtml } from '../carte/creditsCarte'

beforeEach(() => { config.apiKey = 'CLE_TEST' })
afterEach(() => { config.apiKey = 'CLE_TEST' })

describe('AC1 : le catalogue', () => {
  it('l\'ordre de l\'écran : les sources libres d\'abord, MapTiler en dernier (D-F1)', () => {
    expect([...CHOIX_RELIEF]).toEqual(['aucune', 'mapterhorn', 'ign-estompage', 'maptiler'])
  })

  it('l\'estompage : 2D, libre, en option, France seule', () => {
    expect(SOURCES_RELIEF['ign-estompage']).toMatchObject({
      dimension: '2d', acces: 'libre', classe: 'option', couverture: 'france', tileSize: 256, maxzoom: 15,
    })
  })

  it('les sources 3D couvrent le monde', () => {
    expect(SOURCES_RELIEF.mapterhorn).toMatchObject({ dimension: '3d', couverture: 'monde' })
    expect(SOURCES_RELIEF.maptiler).toMatchObject({ dimension: '3d', couverture: 'monde' })
  })
})

describe('AC2 : résolution', () => {
  it('servi avec ou sans clé MapTiler', () => {
    expect(sourceReliefResolue('ign-estompage', 'CLE')).toBe('ign-estompage')
    expect(sourceReliefResolue('ign-estompage', '')).toBe('ign-estompage')
  })

  it('jamais le défaut d\'usine, même sans clé (aucune détection d\'instance française, D-F3)', () => {
    expect(sourceReliefResolue(undefined, '')).toBeNull()
    expect(sourceReliefResolue(undefined, 'CLE')).toBe('maptiler')
  })

  it('le relief est disponible ; il n\'a pas d\'URL de source d\'altitude', () => {
    config.apiKey = ''
    expect(isTerrainAvailable('ign-estompage')).toBe(true)
    expect(terrainDemUrl('ign-estompage')).toBeNull()
  })

  it('`reliefIncline` : vrai pour les sources 3D seulement', () => {
    expect(reliefIncline('mapterhorn')).toBe(true)
    expect(reliefIncline('maptiler')).toBe(true)
    expect(reliefIncline('ign-estompage')).toBe(false)
    expect(reliefIncline(null)).toBe(false)
  })

  it('`reliefAPlat` : vrai pour l\'estompage seulement, faux sans source', () => {
    expect(reliefAPlat('ign-estompage')).toBe(true)
    expect(reliefAPlat('mapterhorn')).toBe(false)
    expect(reliefAPlat(undefined)).toBe(false)
    expect(reliefAPlat('aucune')).toBe(false)
    config.apiKey = ''
    expect(reliefAPlat(undefined)).toBe(false)
  })
})

describe('AC3 : la source `raster` posée par la carte', () => {
  it('tuiles WMTS de 256 px, plafonnées à z15 (z16 répond 404, mesuré le 2026-10-14)', () => {
    const spec = specSourceEstompage()
    expect(spec.type).toBe('raster')
    expect(spec.tileSize).toBe(256)
    expect(spec.maxzoom).toBe(15)
    expect(spec.tiles).toHaveLength(1)
    expect(spec.tiles[0]).toContain('https://data.geopf.fr/wmts?')
    expect(spec.tiles[0]).toContain('LAYER=ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW')
    expect(spec.tiles[0]).toContain('STYLE=estompage_grayscale')
    expect(spec.tiles[0]).toContain('TILEMATRIXSET=PM_0_15')
  })

  it('aucune clé MapTiler dans l\'URL', () => {
    expect(specSourceEstompage().tiles[0]).not.toContain('CLE_TEST')
  })

  it('AC8 : crédit IGN daté et Licence Ouverte, passé par le formateur (R10)', () => {
    expect(CREDITS_RELIEF['ign-estompage'].map((c) => c.label)).toEqual([
      `© IGN, estompage ${MILLESIME_IGN}`,
      'Licence Ouverte 2.0',
    ])
    expect(specSourceEstompage().attribution).toBe(formaterCreditsHtml(CREDITS_RELIEF['ign-estompage']))
  })

  it('opacité fixe, pas un réglage', () => {
    expect(ESTOMPAGE_OPACITE).toBe(0.35)
  })
})
