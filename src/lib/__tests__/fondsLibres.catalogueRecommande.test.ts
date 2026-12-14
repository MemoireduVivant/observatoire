// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-fonds-libres-5 : les fonds recommandés, OpenFreeMap (Liberty, Bright) et IGN (Plan
 * IGN vecteur gris et standard, photographies aériennes) (décisions D-F3,
 * D-F4, D-F8 du 2026-10-12).
 *
 * Mesuré le 2026-10-13 sur les styles servis :
 * - Liberty porte une couche `fill-extrusion` d'id `building-3d`, l'id même de la couche que la
 *   case « Bâtiments 3D » ajoute (`Map.tsx`) ; Bright et Positron n'en portent aucune.
 * - Les styles Plan IGN (`gris.json`, `standard.json`) ne déclarent aucune attribution.
 * - MapTiler Rues (`streets-v2`) porte sa propre « Building 3D » : statu quo MapTiler (story 1),
 *   elle n'est pas retirée.
 */
import { describe, it, expect, vi } from 'vitest'
import {
  PREDEFINED_BASEMAPS,
  isBasemapDark,
  neutraliserAttributions,
  resolveBasemapStyle,
  retirerExtrusions,
} from '@/lib/basemapConfig'
import { CREDITS_CATALOGUE, MILLESIME_IGN, creditsDuFond, formaterCreditsHtml } from '@/lib/carte/creditsCarte'
import { chargerStyleFond } from '@/lib/carte/chargerStyleFond'

const NOUVEAUX = ['liberty', 'bright', 'ign-gris', 'ign-vecteur', 'ign-ortho'] as const
const LICENCE_OUVERTE = { label: 'Licence Ouverte 2.0', href: 'https://www.etalab.gouv.fr/licence-ouverte-open-licence/' }

const fond = (cle: string) => PREDEFINED_BASEMAPS.find((b) => b.key === cle)

/** Un style Liberty tel qu'OpenFreeMap le sert : sa couche `building-3d`, sans attribution de source. */
const styleLibertySimule = () => ({
  version: 8 as const,
  sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  layers: [
    { id: 'background', type: 'background' },
    { id: 'building', type: 'fill', source: 'openmaptiles', 'source-layer': 'building' },
    { id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building' },
    { id: 'road', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' },
  ],
})

/** Un style Plan IGN : aucune attribution, ni dans le style, ni dans son TileJSON. */
const stylePlanIgnSimule = () => ({
  version: 8 as const,
  sources: {
    plan_ign: {
      type: 'vector',
      url: 'https://data.geopf.fr/tms/1.0.0/PLAN.IGN/metadata.json',
      tiles: ['https://data.geopf.fr/tms/1.0.0/PLAN.IGN/{z}/{x}/{y}.pbf'],
    },
  },
  layers: [{ id: 'fond', type: 'background' }],
})

/** Le style MapTiler Rues : sa propre couche « Building 3D ». */
const styleStreetsSimule = () => ({
  version: 8 as const,
  sources: { maptiler_planet: { type: 'vector', url: 'https://api.maptiler.com/tiles/v3/tiles.json?key=k' } },
  layers: [{ id: 'Building 3D', type: 'fill-extrusion', source: 'maptiler_planet', 'source-layer': 'building' }],
})

function carteFactice() {
  const appels: { style: unknown; options: any }[] = []
  return {
    appels,
    setStyle: vi.fn((style: unknown, options?: unknown) => { appels.push({ style, options }) }),
    on: vi.fn(),
    off: vi.fn(),
  }
}

describe('AC1 : catalogue', () => {
  it('ordre : Positron, Liberty, Bright, Plan IGN gris, Plan IGN vecteur, Plan IGN v2, Photographies aériennes IGN, puis les fonds en option (story 6), puis les fonds à clé', () => {
    expect(PREDEFINED_BASEMAPS.map((b) => b.key)).toEqual([
      'positron', 'liberty', 'bright', 'ign-gris', 'ign-vecteur', 'ign', 'ign-ortho',
      'versatiles-gray', 'versatiles-muted', 'versatiles-colorful', 'versatiles-satellite', 'opentopomap',
      'basic-v2', 'satellite', 'streets-v2', 'outdoor-v2',
    ])
  })

  it.each(NOUVEAUX)('%s est libre et recommandé', (cle) => {
    expect(fond(cle)).toMatchObject({ acces: 'libre', classe: 'recommande' })
  })

  it.each([
    ['liberty', 'https://tiles.openfreemap.org/styles/liberty'],
    ['bright', 'https://tiles.openfreemap.org/styles/bright'],
  ])('%s : style vecteur OpenFreeMap, plan, monde, bâtiments 3D', (cle, url) => {
    expect(fond(cle)).toMatchObject({ usage: 'plan', couverture: 'monde', batiments3d: true })
    expect(fond(cle)?.source.kind).toBe('vecteur')
    expect(resolveBasemapStyle(cle, {}, [])).toBe(url)
  })

  it.each([
    ['ign-gris', 'https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/gris.json'],
    ['ign-vecteur', 'https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/standard.json'],
  ])('%s : style vecteur de la Géoplateforme, plan, France, sans bâtiments 3D', (cle, url) => {
    expect(fond(cle)).toMatchObject({ usage: 'plan', couverture: 'france', batiments3d: false })
    expect(fond(cle)?.source.kind).toBe('vecteur')
    expect(resolveBasemapStyle(cle, {}, [])).toBe(url)
  })

  it('ign-ortho : raster WMTS ORTHOIMAGERY.ORTHOPHOTOS, JPEG, PM, zoom max 19, aérien, France, sombre', () => {
    const ortho = fond('ign-ortho')!
    expect(ortho).toMatchObject({ usage: 'aerien', couverture: 'france', batiments3d: false, dark: true })
    expect(ortho.source.kind).toBe('raster')
    if (ortho.source.kind !== 'raster') return
    expect(ortho.source.maxzoom).toBe(19)
    const url = new URL(ortho.source.tiles.replace(/[{}]/g, ''))
    expect(url.origin + url.pathname).toBe('https://data.geopf.fr/wmts')
    expect(url.searchParams.get('LAYER')).toBe('ORTHOIMAGERY.ORTHOPHOTOS')
    expect(url.searchParams.get('FORMAT')).toBe('image/jpeg')
    expect(url.searchParams.get('TILEMATRIXSET')).toBe('PM')
    expect(ortho.source.tiles).toContain('TILEMATRIX={z}&TILEROW={y}&TILECOL={x}')
  })
})

describe('AC2 : crédits', () => {
  it.each(['liberty', 'bright'])('%s reprend les crédits de Positron', (cle) => {
    expect(CREDITS_CATALOGUE[cle]).toEqual(CREDITS_CATALOGUE.positron)
  })

  it.each(['ign', 'ign-gris', 'ign-vecteur'])('%s : « © IGN, Plan IGN <millésime> » et Licence Ouverte 2.0', (cle) => {
    expect(CREDITS_CATALOGUE[cle]).toEqual([{ label: `© IGN, Plan IGN ${MILLESIME_IGN}` }, LICENCE_OUVERTE])
  })

  it('ign-ortho : « © IGN, BD ORTHO <millésime> » et Licence Ouverte 2.0', () => {
    expect(CREDITS_CATALOGUE['ign-ortho']).toEqual([{ label: `© IGN, BD ORTHO ${MILLESIME_IGN}` }, LICENCE_OUVERTE])
  })

  it('une seule constante de millésime, 2026 à ce jour (à revoir chaque année, D-F8)', () => {
    expect(MILLESIME_IGN).toBe(2026)
  })
})

describe('AC3 : sombre', () => {
  it('les photographies aériennes IGN sont sombres : contours clairs', () => {
    expect(isBasemapDark('ign-ortho', [], [])).toBe(true)
  })

  it.each(['liberty', 'bright', 'ign-gris', 'ign-vecteur'])('%s est clair', (cle) => {
    expect(isBasemapDark(cle, [], [])).toBe(false)
  })
})

describe('AC4 (inverse) : aucun fond sans mention, aucune attribution hors formateur', () => {
  it.each(PREDEFINED_BASEMAPS.map((b) => b.key))('%s a un crédit non vide', (cle) => {
    const credits = creditsDuFond(cle, {})
    expect(credits.length).toBeGreaterThan(0)
    expect(formaterCreditsHtml(credits)).not.toBe('')
  })

  it.each(['ign-gris', 'ign-vecteur'])('%s : la source du style IGN reçoit l’attribution du formateur, et elle seule', (cle) => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, cle, {}, '')
    const style = carte.appels[0].options.transformStyle(undefined, stylePlanIgnSimule())
    expect(style.sources.plan_ign.attribution).toBe(formaterCreditsHtml(CREDITS_CATALOGUE[cle]))
  })

  it('ign-ortho : la source raster porte l’attribution du formateur', () => {
    const style = resolveBasemapStyle('ign-ortho', {}, []) as { sources: Record<string, { attribution?: string }> }
    expect(style.sources['raster-tiles'].attribution).toBe(formaterCreditsHtml(CREDITS_CATALOGUE['ign-ortho']))
  })
})

describe('AC5 : la case « Bâtiments 3D » reste seule maîtresse', () => {
  it('retirerExtrusions retire les couches fill-extrusion, et elles seules', () => {
    const style = retirerExtrusions(styleLibertySimule())
    expect(style.layers.map((l) => l.id)).toEqual(['background', 'building', 'road'])
  })

  it('retirerExtrusions ne touche pas un style sans couches', () => {
    const style = { version: 8 as const, sources: {} }
    expect(retirerExtrusions(style)).toEqual(style)
  })

  it('au chargement de Liberty, sa couche building-3d est retirée et l’attribution posée', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'liberty', {}, '')
    const style = carte.appels[0].options.transformStyle(undefined, styleLibertySimule())
    expect(style.layers.some((l: { type: string }) => l.type === 'fill-extrusion')).toBe(false)
    expect(style.layers.some((l: { id: string }) => l.id === 'building-3d')).toBe(false)
    expect(style.sources.openmaptiles.attribution).toBe(formaterCreditsHtml(CREDITS_CATALOGUE.liberty))
  })

  it('statu quo MapTiler : la « Building 3D » de MapTiler Rues reste (story 1)', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'streets-v2', {}, 'cle-env')
    const style = carte.appels[0].options.transformStyle(undefined, styleStreetsSimule())
    expect(style.layers.map((l: { id: string }) => l.id)).toEqual(['Building 3D'])
  })

  it('neutraliserAttributions seule ne retire rien : le retrait est un geste distinct', () => {
    const style = neutraliserAttributions(styleLibertySimule(), [])
    expect(style.layers).toHaveLength(4)
  })
})
