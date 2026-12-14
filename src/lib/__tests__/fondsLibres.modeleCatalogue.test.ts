// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le modèle du catalogue des fonds (story `backlog-fonds-libres-2-modele-catalogue`) : chaque fond
 * déclare sa forme (`source`), son accès, sa classe, son usage, sa couverture et sa compatibilité
 * bâtiments 3D. Décisions D-F1, D-F3, D-F6 du 2026-10-12.
 */
import { describe, it, expect } from 'vitest'
import { PREDEFINED_BASEMAPS, type BasemapDef } from '../basemapConfig'

/** L'URL que le fond appelle, quelle que soit sa forme (gabarit de clé neutre pour un vecteur). */
const urlDuFond = (b: BasemapDef) => (b.source.kind === 'vecteur' ? b.source.url('CLE') : b.source.tiles)

describe('AC4 (inverse) : l\'accès dit vrai sur l\'URL et la classe', () => {
  it.each(PREDEFINED_BASEMAPS.filter(b => b.acces === 'libre').map(b => [b.key, b] as const))(
    '%s, fond libre, n\'appelle pas api.maptiler.com',
    (_cle, b) => {
      expect(urlDuFond(b)).not.toContain('api.maptiler.com')
    },
  )

  it.each(PREDEFINED_BASEMAPS.filter(b => b.acces === 'cle-maptiler').map(b => [b.key, b] as const))(
    '%s, fond à clé MapTiler, est de classe commerciale',
    (_cle, b) => {
      expect(b.classe).toBe('commercial')
    },
  )

  it('le catalogue porte des fonds des deux accès (sinon les deux gardes ci-dessus seraient vides)', () => {
    expect(PREDEFINED_BASEMAPS.some(b => b.acces === 'libre')).toBe(true)
    expect(PREDEFINED_BASEMAPS.some(b => b.acces === 'cle-maptiler')).toBe(true)
  })
})

// Depuis backlog-fonds-libres-4 : `positron` entre, `osm-standard` sort (D-F4).
// Depuis backlog-fonds-libres-5 : `liberty`, `bright`, `ign-gris`, `ign-vecteur`, `ign-ortho` entrent.
// Depuis backlog-fonds-libres-6 : les trois styles VersaTiles, VersaTiles Satellite et OpenTopoMap, en option.
describe('AC2 : les métadonnées des fonds actuels', () => {
  const ATTENDU: Record<string, Pick<BasemapDef, 'acces' | 'classe' | 'usage' | 'couverture' | 'batiments3d'>> = {
    'basic-v2':     { acces: 'cle-maptiler', classe: 'commercial', usage: 'plan',   couverture: 'monde',  batiments3d: true },
    // Story backlog-fonds-libres-10 : style d'imagerie sans couche `building` (mesuré le 2026-10-14).
    satellite:      { acces: 'cle-maptiler', classe: 'commercial', usage: 'aerien', couverture: 'monde',  batiments3d: false },
    'streets-v2':   { acces: 'cle-maptiler', classe: 'commercial', usage: 'plan',   couverture: 'monde',  batiments3d: true },
    'outdoor-v2':   { acces: 'cle-maptiler', classe: 'commercial', usage: 'topo',   couverture: 'monde',  batiments3d: true },
    positron:       { acces: 'libre',        classe: 'recommande', usage: 'plan',   couverture: 'monde',  batiments3d: true },
    ign:            { acces: 'libre',        classe: 'recommande', usage: 'plan',   couverture: 'france', batiments3d: false },
    liberty:        { acces: 'libre',        classe: 'recommande', usage: 'plan',   couverture: 'monde',  batiments3d: true },
    bright:         { acces: 'libre',        classe: 'recommande', usage: 'plan',   couverture: 'monde',  batiments3d: true },
    'ign-gris':     { acces: 'libre',        classe: 'recommande', usage: 'plan',   couverture: 'france', batiments3d: false },
    'ign-vecteur':  { acces: 'libre',        classe: 'recommande', usage: 'plan',   couverture: 'france', batiments3d: false },
    'ign-ortho':    { acces: 'libre',        classe: 'recommande', usage: 'aerien', couverture: 'france', batiments3d: false },
    'versatiles-gray':      { acces: 'libre', classe: 'option', usage: 'plan',   couverture: 'monde', batiments3d: false },
    'versatiles-muted':     { acces: 'libre', classe: 'option', usage: 'plan',   couverture: 'monde', batiments3d: false },
    'versatiles-colorful':  { acces: 'libre', classe: 'option', usage: 'plan',   couverture: 'monde', batiments3d: false },
    'versatiles-satellite': { acces: 'libre', classe: 'option', usage: 'aerien', couverture: 'monde', batiments3d: false },
    opentopomap:            { acces: 'libre', classe: 'option', usage: 'topo',   couverture: 'monde', batiments3d: false },
  }

  it('le catalogue est exactement les fonds de la table', () => {
    expect(PREDEFINED_BASEMAPS.map(b => b.key).sort()).toEqual(Object.keys(ATTENDU).sort())
  })

  it.each(Object.entries(ATTENDU))('%s porte ses métadonnées', (cle, attendu) => {
    const b = PREDEFINED_BASEMAPS.find(d => d.key === cle)!
    expect({
      acces: b.acces, classe: b.classe, usage: b.usage, couverture: b.couverture, batiments3d: b.batiments3d,
    }).toEqual(attendu)
  })
})

describe('AC1 : la forme, migrée à l\'identique', () => {
  it.each(['basic-v2', 'satellite', 'streets-v2', 'outdoor-v2'])('%s est un style vecteur MapTiler', (cle) => {
    const b = PREDEFINED_BASEMAPS.find(d => d.key === cle)!
    expect(b.source.kind).toBe('vecteur')
    if (b.source.kind !== 'vecteur') return
    expect(b.source.url('K')).toBe(`https://api.maptiler.com/maps/${cle}/style.json?key=K`)
  })

  it('ign est en tuiles raster 256 px, zoom max 22', () => {
    for (const cle of ['ign']) {
      const b = PREDEFINED_BASEMAPS.find(d => d.key === cle)!
      expect(b.source, cle).toMatchObject({ kind: 'raster', tileSize: 256, maxzoom: 22 })
    }
  })

  it('les fonds n\'ont plus de `styleUrl`, `tileUrl` ni `requiresKey`', () => {
    for (const b of PREDEFINED_BASEMAPS) {
      expect(b, b.key).not.toHaveProperty('styleUrl')
      expect(b, b.key).not.toHaveProperty('tileUrl')
      expect(b, b.key).not.toHaveProperty('requiresKey')
    }
  })
})
