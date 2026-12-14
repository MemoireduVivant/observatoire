// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-26-epaisseur-contours-accueil`, AC3 et AC4 : le module unique des
 * épaisseurs de contour. Statu quo au cran « Normal », sélection toujours plus épaisse.
 */
import { describe, it, expect } from 'vitest'
import {
  FACTEURS_CONTOUR,
  FACTEUR_CONTOUR_DEFAUT,
  LARGEUR_CONTOUR_TERRITOIRE_PAGE,
  LARGEUR_SELECTION_EXPORT,
  PALIERS_CONTOUR_MAILLES,
  PALIERS_CONTOUR_SELECTION,
  PALIERS_CONTOUR_VOISINS_EXPORT,
  PALIERS_CONTOUR_ZONES,
  largeurAuZoom,
  largeurContour,
  largeurSelection,
} from '../polygonOutline'

describe('AC3 : le cran « Normal » reproduit l’existant à l’identique', () => {
  it('le défaut vaut 1 et fait partie des crans', () => {
    expect(FACTEUR_CONTOUR_DEFAUT).toBe(1)
    expect(FACTEURS_CONTOUR).toContain(FACTEUR_CONTOUR_DEFAUT)
  })

  it('les crans sont 0 ; 0,5 ; 1 ; 1,5, dans cet ordre', () => {
    expect([...FACTEURS_CONTOUR]).toEqual([0, 0.5, 1, 1.5])
  })

  it('contour des zones au facteur 1 = l’expression littérale d’avant la story', () => {
    // Écrite en dur : ce test doit rougir si le statu quo bouge.
    expect(largeurContour(PALIERS_CONTOUR_ZONES, 1)).toEqual(['interpolate', ['linear'], ['zoom'], 5, 1, 15, 2])
  })

  it('contour de la sélection = l’expression littérale d’avant la story', () => {
    expect(largeurSelection()).toEqual(['interpolate', ['linear'], ['zoom'], 5, 2, 15, 4])
  })

  it('le facteur multiplie chaque palier, le zoom ne bouge pas', () => {
    expect(largeurContour(PALIERS_CONTOUR_ZONES, 0.5)).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0.5, 15, 1])
    expect(largeurContour(PALIERS_CONTOUR_ZONES, 0)).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0, 15, 0])
  })
})

describe('largeurAuZoom : la largeur réelle, en pixels, à un zoom donné', () => {
  it('aux paliers', () => {
    expect(largeurAuZoom(PALIERS_CONTOUR_ZONES, 1, 5)).toBe(1)
    expect(largeurAuZoom(PALIERS_CONTOUR_ZONES, 1, 15)).toBe(2)
    expect(largeurAuZoom(PALIERS_CONTOUR_ZONES, 1.5, 15)).toBe(3)
  })

  it('interpolation linéaire entre deux paliers', () => {
    expect(largeurAuZoom(PALIERS_CONTOUR_ZONES, 1, 10)).toBeCloseTo(1.5)
  })

  it('bornée hors paliers, comme `interpolate` de MapLibre', () => {
    expect(largeurAuZoom(PALIERS_CONTOUR_ZONES, 1, 2)).toBe(1)
    expect(largeurAuZoom(PALIERS_CONTOUR_ZONES, 1, 20)).toBe(2)
  })
})

describe('AC4 : la sélection ressort toujours, à tout cran et tout zoom', () => {
  // Les crans viennent de la constante : un cran ajouté plus tard est contrôlé d'office.
  const zooms = Array.from({ length: 11 }, (_, i) => 5 + i)
  it.each([...FACTEURS_CONTOUR])('cran %s : contour ordinaire strictement plus fin que la sélection', (f) => {
    for (const z of zooms) {
      expect(largeurAuZoom(PALIERS_CONTOUR_ZONES, f, z)).toBeLessThan(largeurAuZoom(PALIERS_CONTOUR_SELECTION, 1, z))
    }
  })

  it('anti-vide : l’énumération porte bien sur 4 crans et 11 zooms', () => {
    expect(FACTEURS_CONTOUR.length).toBe(4)
    expect(zooms).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
  })
})

/**
 * Story `backlog-admin-27-epaisseur-contours-partout` : les contours des autres cartes, pages
 * territoire, exports et fiches, passent par le même module.
 */
describe('backlog-admin-27 / AC1 : au cran « Normal », les autres cartes ne bougent pas', () => {
  const zooms = Array.from({ length: 23 }, (_, i) => i)

  it('mailles (page territoire et fiches) : l’expression au facteur 1, constante à 0,5', () => {
    expect(largeurContour(PALIERS_CONTOUR_MAILLES, 1)).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0.5, 15, 0.5])
    for (const z of zooms) expect(largeurAuZoom(PALIERS_CONTOUR_MAILLES, 1, z)).toBe(0.5)
  })

  it('voisins de l’export : l’expression au facteur 1, constante à 0,8', () => {
    expect(largeurContour(PALIERS_CONTOUR_VOISINS_EXPORT, 1)).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0.8, 15, 0.8])
    for (const z of zooms) expect(largeurAuZoom(PALIERS_CONTOUR_VOISINS_EXPORT, 1, z)).toBe(0.8)
  })

  it('les deux contours fixes gardent leur valeur d’avant la story', () => {
    expect(LARGEUR_CONTOUR_TERRITOIRE_PAGE).toBe(2)
    expect(LARGEUR_SELECTION_EXPORT).toBe(3)
  })

  it('le facteur multiplie les mailles : 0,5 donne 0,25, 1,5 donne 0,75', () => {
    expect(largeurAuZoom(PALIERS_CONTOUR_MAILLES, 0.5, 10)).toBe(0.25)
    expect(largeurAuZoom(PALIERS_CONTOUR_MAILLES, 1.5, 10)).toBe(0.75)
  })
})

describe('backlog-admin-27 / AC2 : le contour fixe ressort toujours, à tout cran et tout zoom', () => {
  const zooms = Array.from({ length: 23 }, (_, i) => i)

  it.each([...FACTEURS_CONTOUR])('cran %s : voisins exportés plus fins que le territoire exporté', (f) => {
    for (const z of zooms) {
      expect(largeurAuZoom(PALIERS_CONTOUR_VOISINS_EXPORT, f, z)).toBeLessThan(LARGEUR_SELECTION_EXPORT)
    }
  })

  it.each([...FACTEURS_CONTOUR])('cran %s : mailles de la page plus fines que le contour du territoire', (f) => {
    for (const z of zooms) {
      expect(largeurAuZoom(PALIERS_CONTOUR_MAILLES, f, z)).toBeLessThan(LARGEUR_CONTOUR_TERRITOIRE_PAGE)
    }
  })
})
