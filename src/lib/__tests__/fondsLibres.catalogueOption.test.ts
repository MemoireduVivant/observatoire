// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-fonds-libres-6 : les fonds en option, VersaTiles et OpenTopoMap (décisions
 * D-F4, D-F6 du 2026-10-12).
 *
 * Mesuré le 2026-10-13 sur les services :
 * - Les styles VersaTiles `gray`, `muted`, `colorful` répondent 200 ; leur source
 *   `versatiles-shortbread` crédite « © OpenStreetMap contributors · CC BY 4.0 ESA WorldCover 2021 »
 *   et ne porte aucune couche `fill-extrusion`.
 * - Le raster VersaTiles Satellite est servi en `image/webp`, sans extension dans l'URL.
 * - OpenTopoMap sert du zoom 18 en 200, mais son rendu s'arrête au 17 (opentopomap.org/about).
 */
import { describe, it, expect } from 'vitest'
import {
  FOND_PAR_DEFAUT,
  PREDEFINED_BASEMAPS,
  fondsParDefaut,
  isBasemapDark,
  normaliserCleFond,
  resolveBasemapStyle,
} from '@/lib/basemapConfig'
import {
  CREDITS_CATALOGUE,
  creditsDuFond,
  formaterCreditExport,
  formaterCreditsTexte,
} from '@/lib/carte/creditsCarte'

const VERSATILES_VECTEUR = ['versatiles-gray', 'versatiles-muted', 'versatiles-colorful'] as const
const OPTION = [...VERSATILES_VECTEUR, 'versatiles-satellite', 'opentopomap'] as const
const OSM = { label: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' }

const fond = (cle: string) => PREDEFINED_BASEMAPS.find((b) => b.key === cle)
type StyleRaster = { sources: Record<string, { maxzoom?: number; tiles: string[] }>; layers: { maxzoom?: number }[] }

describe('AC1 : catalogue', () => {
  it.each(OPTION)('%s est libre, en option, mondial', (cle) => {
    expect(fond(cle)).toMatchObject({ acces: 'libre', classe: 'option', couverture: 'monde' })
  })

  it.each(VERSATILES_VECTEUR)('%s : style vecteur VersaTiles, plan, sans bâtiments 3D', (cle) => {
    const nom = cle.replace('versatiles-', '')
    expect(fond(cle)).toMatchObject({ usage: 'plan', batiments3d: false })
    expect(fond(cle)?.source.kind).toBe('vecteur')
    expect(resolveBasemapStyle(cle, {}, [])).toBe(`https://tiles.versatiles.org/assets/styles/${nom}/style.json`)
  })

  it('versatiles-satellite : raster, zoom max 19, aérien, sombre', () => {
    expect(fond('versatiles-satellite')).toMatchObject({
      usage: 'aerien', batiments3d: false, dark: true,
      source: { kind: 'raster', tiles: 'https://tiles.versatiles.org/tiles/satellite/{z}/{x}/{y}', maxzoom: 19 },
    })
    expect(isBasemapDark('versatiles-satellite', [], [])).toBe(true)
  })

  it('opentopomap : raster, zoom max 17, topographique, clair', () => {
    expect(fond('opentopomap')).toMatchObject({
      usage: 'topo', batiments3d: false,
      source: { kind: 'raster', tiles: 'https://tile.opentopomap.org/{z}/{x}/{y}.png', maxzoom: 17 },
    })
    expect(isBasemapDark('opentopomap', [], [])).toBe(false)
  })

  it('ordre du sélecteur : les recommandés, puis les fonds en option, puis les fonds à clé', () => {
    const classes = PREDEFINED_BASEMAPS.map((b) => b.classe)
    const rang = { recommande: 0, option: 1, commercial: 2 }
    expect(classes.map((c) => rang[c])).toEqual([...classes.map((c) => rang[c])].sort((a, b) => a - b))
  })
})

describe('AC2 : le maxzoom du fond est posé sur la source', () => {
  it('la source d’OpenTopoMap porte maxzoom 17 : au-delà, MapLibre surzoome', () => {
    const style = resolveBasemapStyle('opentopomap', {}, []) as StyleRaster
    expect(style.sources['raster-tiles'].maxzoom).toBe(17)
  })

  it('la couche ne s’éteint pas au maxzoom de la source', () => {
    const style = resolveBasemapStyle('opentopomap', {}, []) as StyleRaster
    expect(style.layers[0].maxzoom).toBeUndefined()
  })

  it.each([['versatiles-satellite', 19], ['ign-ortho', 19], ['ign', 22]] as const)('%s : source à maxzoom %i', (cle, z) => {
    const style = resolveBasemapStyle(cle, {}, []) as StyleRaster
    expect(style.sources['raster-tiles'].maxzoom).toBe(z)
  })
})

describe('AC3 : crédits', () => {
  it.each(VERSATILES_VECTEUR)('%s : OpenStreetMap et ESA WorldCover 2021', (cle) => {
    expect(CREDITS_CATALOGUE[cle]).toEqual([
      OSM,
      { label: 'CC BY 4.0 ESA WorldCover 2021', href: 'https://esa-worldcover.org/en/data-access' },
    ])
  })

  it('versatiles-satellite : « VersaTiles », lien vers ses sources', () => {
    expect(CREDITS_CATALOGUE['versatiles-satellite']).toEqual([{ label: 'VersaTiles', href: 'https://versatiles.org/sources/' }])
  })

  it('opentopomap : données OSM et SRTM, rendu OpenTopoMap CC-BY-SA', () => {
    expect(CREDITS_CATALOGUE.opentopomap).toEqual([
      { label: 'Kartendaten: © OpenStreetMap-Mitwirkende, SRTM', href: 'https://www.openstreetmap.org/copyright' },
      { label: 'Kartendarstellung: © OpenTopoMap (CC-BY-SA)', href: 'https://opentopomap.org/about' },
    ])
  })
})

describe('AC4 (inverse) : un fond en option n’est jamais un repli', () => {
  const options = PREDEFINED_BASEMAPS.filter((b) => b.classe === 'option').map((b) => b.key)

  it('le catalogue a des fonds en option', () => {
    expect(options.length).toBeGreaterThan(0)
  })

  it('FOND_PAR_DEFAUT n’est pas un fond en option', () => {
    expect(options).not.toContain(FOND_PAR_DEFAUT)
  })

  it.each(['', 'cle-env'])('fondsParDefaut(%j) ne rend aucun fond en option', (env) => {
    expect(fondsParDefaut(env).filter((c) => options.includes(c))).toEqual([])
  })

  it('une clé inconnue, sans fond retenu, se replie sur le défaut, jamais sur un fond en option', () => {
    expect(normaliserCleFond('inconnue', {}, '')).toBe(FOND_PAR_DEFAUT)
    expect(normaliserCleFond('inconnue', { predefined: [] }, 'cle-env')).toBe(FOND_PAR_DEFAUT)
  })

  it('une clé inconnue se replie sur le premier fond retenu qui n’est pas en option', () => {
    expect(normaliserCleFond('inconnue', { predefined: ['opentopomap', 'ign'] }, '')).toBe('ign')
    expect(normaliserCleFond('inconnue', { predefined: ['versatiles-gray', 'basic-v2'] }, 'cle-env')).toBe('basic-v2')
    expect(normaliserCleFond('inconnue', { predefined: ['versatiles-gray'], custom: [{ key: 'maison' }] }, '')).toBe('maison')
  })

  it('une clé inconnue, avec seulement des fonds en option retenus, se replie sur le défaut', () => {
    expect(normaliserCleFond('inconnue', { predefined: ['opentopomap', 'versatiles-satellite'] }, '')).toBe(FOND_PAR_DEFAUT)
  })

  it('un fond en option retenu par l’admin reste servi tel quel', () => {
    expect(normaliserCleFond('opentopomap', { predefined: ['opentopomap'] }, '')).toBe('opentopomap')
  })
})

describe('AC5 : un export sur OpenTopoMap mentionne la licence CC-BY-SA', () => {
  it('formaterCreditsTexte', () => {
    expect(formaterCreditsTexte(creditsDuFond('opentopomap', {}))).toContain('CC-BY-SA')
  })

  it('formaterCreditExport : CC-BY-SA, et la page de copyright OSM en clair', () => {
    const texte = formaterCreditExport('opentopomap', {})
    expect(texte).toContain('CC-BY-SA')
    expect(texte).toContain('openstreetmap.org/copyright')
  })
})
