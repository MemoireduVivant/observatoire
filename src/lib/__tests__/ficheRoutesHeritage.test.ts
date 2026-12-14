// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` : les fabriques de liens fiche portent les filtres
 * hérités de l'accueil, AVANT `?from=` et avant l'ancre ; sans héritage, la forme d'avant (AC8).
 */
import { describe, it, expect } from 'vitest'
import { especeFicheHref, taxonFicheHref } from '../ficheRoutes'

describe('ficheRoutes : paramètres hérités', () => {
  const h = new URLSearchParams('annee_min=2015&mois=4,5')

  it('espèce : héritage, puis provenance, puis ancre', () => {
    expect(especeFicheHref(123, '/especes?mois=4,5', 'statuts-espece', h)).toBe(
      '/espece/123?annee_min=2015&mois=4%2C5&from=%2Fespeces%3Fmois%3D4%2C5#statuts-espece'
    )
  })

  it('supra : héritage puis provenance', () => {
    expect(taxonFicheHref('classe', 185961, '/especes?mois=4', h)).toBe(
      '/taxon/classe/185961?annee_min=2015&mois=4%2C5&from=%2Fespeces%3Fmois%3D4'
    )
  })

  it('héritage seul, sans provenance', () => {
    expect(especeFicheHref(123, null, null, h)).toBe('/espece/123?annee_min=2015&mois=4%2C5')
  })

  it('héritage vide ou absent : forme d’avant la story (AC8)', () => {
    expect(especeFicheHref(123, '/especes')).toBe('/espece/123?from=%2Fespeces')
    expect(especeFicheHref(123, '/especes', null, new URLSearchParams())).toBe('/espece/123?from=%2Fespeces')
    expect(taxonFicheHref('ordre', 1, null, new URLSearchParams())).toBe('/taxon/ordre/1')
    expect(especeFicheHref(123)).toBe('/espece/123')
  })
})
