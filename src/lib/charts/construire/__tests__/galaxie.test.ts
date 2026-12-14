// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `construireGalaxie` (story `backlog-vue-tableau-4`, D4-1, D4-4) : les nœuds et liens de la
 * « Galaxie taxonomique », partagés par le graphique et par sa Vue tableau (famille `network`).
 */
import { describe, it, expect } from 'vitest'
import { construireGalaxie } from '../galaxie'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE, NON_RENSEIGNE } from '@/lib/charts/projeterTable'
import { COMPONENT_TO_PRESENTATION_KIND } from '@/lib/charts/presentationKind'
import type { SpeciesData } from '@/utils/dataJoiner'
import { CATALOGUE_CAPTURE, COMMUNE_CAPTURE, FILTRES_CAPTURE, OBSERVATIONS_CAPTURE } from './fixtureCapture'
import { commune, espece, filtres, obs } from './fixturesTerritoire'

const OBS = LIBELLE_MESURE.nb_obs
const extracteur = STATS_REGISTRY.find((s) => s.key === 'networkGalaxie')!.dataExtractor!
const familles = (g: ReturnType<typeof construireGalaxie>) => (g?.nodes ?? []).filter((n) => n.depth === 1)

describe('construireGalaxie', () => {
  it('seuil de 10 observations : une famille sous le seuil n’est pas dessinée', () => {
    const g = construireGalaxie(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, filtres())
    expect(familles(g).map((n) => [n.libelle, n.nbObs])).toEqual([
      ['Emberizidae', 90], ['Scolopacidae', 49], ['Charadriidae', 25], ['Anguillidae', 12],
    ])
    expect(g!.nodes.filter((n) => n.depth === 0).map((n) => [n.id, n.nbObs])).toEqual([['groupe:Chordés', 176]])
  })

  it('aucune famille au-dessus du seuil : les 40 premières (repli du graphique)', () => {
    const g = construireGalaxie(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, filtres({ selectedGroupe: 'Arthropodes' }))
    expect(familles(g).map((n) => [n.libelle, n.nbObs])).toEqual([['Coenagrionidae', 8]])
  })

  it('D4-4 : une famille présente sous deux groupes est rattachée à chacun', () => {
    const catalogue = new Map<string, SpeciesData>([
      ['1', { ...espece('1', 'A a', '', { regne: 'Animalia', phylum: 'P', classe: 'C', ordre: 'O', famille: 'Mixtidae' }), groupe: 'Arthropodes' }],
      ['2', { ...espece('2', 'B b', '', { regne: 'Animalia', phylum: 'P', classe: 'C', ordre: 'O', famille: 'Mixtidae' }), groupe: 'Mollusques' }],
    ])
    const g = construireGalaxie([obs('1', 15, '1'), obs('2', 12, '2')], catalogue, filtres())
    expect(familles(g).map((n) => [n.id, n.libelle, n.nbObs])).toEqual([
      ['Arthropodes||Mixtidae', 'Mixtidae', 15],
      ['Mollusques||Mixtidae', 'Mixtidae', 12],
    ])
    expect(g!.links).toEqual([
      { source: 'groupe:Arthropodes', target: 'Arthropodes||Mixtidae' },
      { source: 'groupe:Mollusques', target: 'Mollusques||Mixtidae' },
    ])
    const t = extracteur(commune([obs('1', 15, '1'), obs('2', 12, '2')]), catalogue, filtres())
    // backlog-noms-fr-4 (C4) : « Nom français (famille) » suit la famille ; « Mixtidae » n'en a pas.
    expect(t.rows).toEqual([['Arthropodes', 'Mixtidae', NON_RENSEIGNE, 15], ['Mollusques', 'Mixtidae', NON_RENSEIGNE, 12]])
  })

  it('D4-4 : le filtre de famille multi-valeurs se lit par appartenance', () => {
    const g = construireGalaxie(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, filtres({ selectedFamille: ['Emberizidae', 'Anguillidae'] as never }))
    expect(familles(g).map((n) => n.libelle)).toEqual(['Emberizidae', 'Anguillidae'])
  })

  it('aucune observation : pas de réseau', () => {
    expect(construireGalaxie([], CATALOGUE_CAPTURE, filtres())).toBeNull()
  })
})

describe('Vue tableau de « networkGalaxie » = graphique (AC2)', () => {
  it('la Galaxie entre dans la famille `network`', () => {
    expect(COMPONENT_TO_PRESENTATION_KIND.NetworkGalaxie).toBe('network')
  })

  it('une ligne par famille dessinée : Groupe, Famille, Nom français (famille), Nb d’observations ; même somme', () => {
    for (const f of [filtres(), FILTRES_CAPTURE]) {
      const g = construireGalaxie(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, f)
      const t = extracteur(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, f)
      expect(t.headers).toEqual(['Groupe', 'Famille', 'Nom français (famille)', OBS])
      expect(t.rows.length).toBe(familles(g).length)
      expect(t.rows.reduce((s, r) => s + Number(r[3]), 0)).toBe(familles(g).reduce((s, n) => s + n.nbObs, 0))
    }
  })

  it('capture « Chordés » : Alosidae (4 obs.) n’est ni dessinée ni tabulée', () => {
    const t = extracteur(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(t.rows.map((r) => r[1])).toEqual(['Scolopacidae', 'Charadriidae', 'Anguillidae'])
    expect(t.rows.map((r) => r[2])).toEqual(['Scolopacidés', 'Charadriidés', NON_RENSEIGNE])
  })
})
