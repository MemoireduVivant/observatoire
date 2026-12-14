// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — source d'élévation du relief 3D (story `backlog-carte-terrain-3d`).
 *
 * ⚠️ Ce fichier ne teste PAS le drapage, et ne le peut pas : **il n'y a pas de WebGL en
 * jsdom**. On peut asserter que la source est déclarée avec le bon argument — c'est légitime
 * et c'est ce qui est fait ici. On ne peut ni asserter que le choroplèthe est drapé, ni qu'il
 * reste lisible. Cet AC-là est une **revue navigateur humaine**, sur une instance de relief
 * (AuRA) *et* sur une instance plate (Picardie/Couesnon).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const config = vi.hoisted(() => ({ apiKey: 'CLE_TEST' }))
vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: config }))

import {
  TERRAIN_DEM_TILEJSON,
  TERRAIN_EXAGGERATION_NUE,
  TERRAIN_EXAGGERATION_SOUS_ANALYSE,
  TERRAIN_PITCH,
  isTerrainAvailable,
  terrainDemUrl,
  terrainExaggeration,
  shouldRenderHillshade,
} from '../terrainSource'

beforeEach(() => { config.apiKey = 'CLE_TEST' })
afterEach(() => { config.apiKey = 'CLE_TEST' })

describe('disponibilité — un tenant sans clé MapTiler existe', () => {
  it('clé présente ⇒ disponible, et l\'URL porte la clé', () => {
    expect(isTerrainAvailable()).toBe(true)
    expect(terrainDemUrl()).toBe(`${TERRAIN_DEM_TILEJSON}?key=CLE_TEST`)
  })

  it('clé vide ⇒ indisponible, et l\'URL est `null` (pas une URL sans clé)', () => {
    // ⚠️ Une URL `…/tiles.json?key=` partirait quand même sur le réseau et reviendrait en 403 :
    // la carte afficherait un relief absent sans que rien ne l'explique. `null` force
    // l'appelant à traiter le cas — c'est ce que fait `applyTerrain` (démonte le terrain).
    config.apiKey = ''
    expect(isTerrainAvailable()).toBe(false)
    expect(terrainDemUrl()).toBeNull()
  })
})

describe('déclaration de la source — le piège du `tileSize` (M1)', () => {
  it('⭐ l\'URL pointe un TileJSON, pas un gabarit de tuiles', () => {
    // ⚠️ La source est servie en `scale: 2.0`, c'est-à-dire en tuiles de **512 px**. Un
    // montage `tiles: […]` + `tileSize: 256` — la forme de l'exemple officiel MapLibre —
    // produirait un relief à la MAUVAISE ÉCHELLE HORIZONTALE : des pentes crédibles, au
    // mauvais endroit, sans la moindre erreur console. Laisser parler le TileJSON est le seul
    // montage qui ne peut pas se désynchroniser du fournisseur.
    expect(TERRAIN_DEM_TILEJSON).toMatch(/tiles\.json$/)
    expect(TERRAIN_DEM_TILEJSON).toContain('terrain-rgb-v2')
    expect(terrainDemUrl()).not.toMatch(/\{z\}|\{x\}|\{y\}/)
  })
})

describe('exagération — garde-fou UX n°2 (le relief ne doit pas mentir sur la donnée)', () => {
  it('⭐⭐ sous ANALYSE ACTIVE, l\'exagération est verrouillée à 1', () => {
    // ⚠️ Le garde-fou le plus facile à défaire par confort (« on ne voit pas assez le
    // relief ») et le plus coûteux à perdre : l'ombrage assombrit les versants nord, or sur
    // une rampe séquentielle **plus foncé = plus de valeur**. Une commune en pente paraîtrait
    // porter plus d'observations qu'une commune plate de même valeur. Le relief raconterait
    // une histoire quantitative qu'il n'a pas, de façon invisible et convaincante.
    expect(terrainExaggeration(true)).toBe(1)
    expect(TERRAIN_EXAGGERATION_SOUS_ANALYSE).toBe(1)
  })

  it('carte NUE : l\'exagération peut dépasser 1 (contre-épreuve)', () => {
    // Sans elle, le test ci-dessus resterait vert si l'exagération était constante à 1 : on
    // prouverait « cette fonction rend toujours 1 », pas « elle se verrouille sous analyse ».
    expect(terrainExaggeration(false)).toBe(TERRAIN_EXAGGERATION_NUE)
    expect(TERRAIN_EXAGGERATION_NUE).toBeGreaterThan(1)
  })
})

describe('pitch imposé à l\'activation (D9)', () => {
  it('strictement positif — un MNT à plat est quasi invisible', () => {
    // ⚠️ Ne PAS raisonner par analogie avec `buildings3d`, spectaculaire à pitch 0 parce
    // qu'une `fill-extrusion` a des faces latérales qui s'ombrent. Un MNT drapé n'en a pas :
    // à pitch 0, `setTerrain` ne produit qu'une déformation planaire, et le toggle ne tient
    // pas sa promesse.
    expect(TERRAIN_PITCH).toBeGreaterThan(0)
    // Et sous le `maxPitch` par défaut de MapLibre (60) : au-delà, la caméra serait bornée en
    // silence et l'inclinaison demandée ne serait pas celle obtenue.
    expect(TERRAIN_PITCH).toBeLessThanOrEqual(60)
  })
})

describe('ombrage (`hillshade`) — la règle UX, à la LETTRE', () => {
  it('⭐⭐ carte NUE : l\'ombrage est rendu — sans lui, le relief ne se VOIT pas', () => {
    // ⚠️ Le fait qui justifie cette couche, mesuré le 2026-08-03 sur page MapLibre nue :
    // le maillage EST déformé (42,8 % des pixels changent entre « sans terrain » et
    // « terrain ×1 »), et `queryTerrainElevation` rend les bonnes altitudes (891 m sur le
    // plateau de la Matheysine, 1 947 m sur le sommet voisin) — mais sur un fond en APLATS
    // de couleur, rien n'ombre la surface, donc l'œil ne perçoit AUCUN volume. Le premier
    // jet de la story n'ajoutait jamais d'ombrage : la fonctionnalité était invisible sur le
    // fond par défaut, tout en étant techniquement correcte. Le pire des deux mondes.
    expect(shouldRenderHillshade(true, false)).toBe(true)
  })

  it('⭐⭐⭐ sous ANALYSE ACTIVE : PAS d\'ombrage — « le relief donne la géométrie, pas l\'ombre »', () => {
    // ⚠️ Garde-fou UX n°1, et c'est le plus coûteux à perdre : l'ombrage assombrit les
    // versants nord, or sur une rampe séquentielle **plus foncé = plus de valeur**. Une
    // commune en pente paraîtrait porter plus d'observations qu'une commune plate de même
    // valeur — le relief raconterait une histoire quantitative qu'il n'a pas, de façon
    // invisible et convaincante. C'est le seul cas où l'on accepte que le relief soit moins
    // spectaculaire : la crédibilité de la donnée passe devant l'effet.
    expect(shouldRenderHillshade(true, true)).toBe(false)
  })

  it('relief éteint ⇒ jamais d\'ombrage, analyse ou pas', () => {
    // L'ombrage est un ORGANE du relief, pas une couche autonome : il vit sur la même source
    // `raster-dem`, qui n'est même pas ajoutée quand le toggle est éteint.
    expect(shouldRenderHillshade(false, false)).toBe(false)
    expect(shouldRenderHillshade(false, true)).toBe(false)
  })

  it('la règle est CONDITIONNELLE, pas un interdit absolu (la faute du premier jet)', () => {
    // ⚠️ Ce test existe pour empêcher la régression par SUR-APPLICATION : une implémentation
    // qui renverrait `false` partout satisferait les deux cas « interdit » ci-dessus et
    // laisserait la suite verte, en rendant la fonctionnalité invisible. C'est exactement ce
    // qui s'est produit. La preuve tient à ce que les deux réponses existent.
    const reponses = new Set([
      shouldRenderHillshade(true, false),
      shouldRenderHillshade(true, true),
      shouldRenderHillshade(false, false),
    ])
    expect(reponses.has(true), 'aucun cas ne rend l\'ombrage : sur-application').toBe(true)
    expect(reponses.has(false), 'l\'ombrage n\'est jamais coupé : garde-fou perdu').toBe(true)
  })
})
