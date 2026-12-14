// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeurs des stats « espèces » du territoire (story `backlog-vue-tableau-4`, D4-1, AC1 et
 * AC2) : `construireSwarm` (Distribution individuelle), `buildTopEspecesData` (Top espèces),
 * `construireScatterFamilles` (Richesse vs Abondance). Chacun est partagé par le graphique et par
 * sa Vue tableau : la table lit les marques dessinées.
 */
import { describe, it, expect } from 'vitest'
import { construireSwarm, proprietesTableSwarm } from '../swarm'
import { barresTopEspeces, buildTopEspecesData } from '../topEspeces'
import { construireScatterFamilles, proprietesTableScatterFamilles } from '../scatterFamilles'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE, NON_RENSEIGNE } from '@/lib/charts/projeterTable'
import { COLONNE_GRAIN_DIFFUSION } from '@/lib/sensibilite/textesDiffusion'
import { CATALOGUE_CAPTURE, COMMUNE_CAPTURE, FILTRES_CAPTURE, OBSERVATIONS_CAPTURE } from './fixtureCapture'
import { filtres } from './fixturesTerritoire'

const OBS = LIBELLE_MESURE.nb_obs
const ESP = LIBELLE_MESURE.nb_especes
const extracteur = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!.dataExtractor!
const somme = (rows: (string | number)[][], i: number) => rows.reduce((s, r) => s + Number(r[i]), 0)

describe('construireSwarm : Distribution individuelle espèces (AC1)', () => {
  const { niveau, points } = construireSwarm(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)

  it('capture « Chordés » : les points se rangent par sous-groupe, jamais sous « Chordés »', () => {
    expect(niveau.champ).toBe('group2')
    expect(new Set(points.map((p) => p.groupe))).toEqual(new Set(['Oiseaux', 'Poissons', 'Mammifères', 'Amphibiens']))
  })

  it('un point par espèce repliée (INV-004), genre et taxon absent écartés, nom vernaculaire porté', () => {
    expect(points.map((p) => [p.id, p.nbObs, p.nomVern])).toEqual([
      ['3311', 46, 'Courlis cendré'],
      ['3120', 25, 'Vanneau huppé'],
      ['69772', 12, 'Anguille européenne'],
      ['67361', 4, 'Grande alose'],
      ['60636', 2, "Vison d'Europe"],
      ['212', 1, 'Pélobate brun'],
    ])
  })

  it('table : niveau affiché, Nom scientifique, Nom vernaculaire, Nom français, mesure ; une ligne par point', () => {
    const t = extracteur('swarmplotEspeces')(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    // backlog-noms-fr-4 (C4) : le nom français de l'espèce suit ses deux autres noms.
    expect(t.headers).toEqual(['Sous-groupe', 'Nom scientifique', 'Nom vernaculaire', 'Nom français', OBS])
    expect(t.rows[0]).toEqual(['Oiseaux', 'Numenius arquata', 'Courlis cendré', 'Courlis cendré', 46])
    expect(t.rows.length).toBe(points.length)
    expect(somme(t.rows, t.headers.indexOf(OBS))).toBe(points.reduce((s, p) => s + p.nbObs, 0))
  })

  it('sans filtre : niveau groupe ; les props de table sont celles du graphique', () => {
    const p = proprietesTableSwarm(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, filtres())
    expect(p.contexte).toEqual({ dimension: 'Groupe' })
    expect(p.props).toEqual({ data: construireSwarm(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, filtres()).points })
  })
})

describe('buildTopEspecesData : Top espèces', () => {
  it('l’espèce surlignée ne réduit pas les données (highlight-filter) : la table non plus', () => {
    const f = filtres({ selectedEspece: '3120' })
    const t = extracteur('topEspeces')(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, f)
    expect(t.rows.length).toBe(8)
    expect(t.rows.length).toBe(buildTopEspecesData(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, f).length)
  })

  it('table : rang décroissant (#1 en tête), sous-espèce repliée, grain de diffusion conservé', () => {
    const t = extracteur('topEspeces')(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, filtres())
    expect(t.headers).toEqual(['Nom vernaculaire', 'Nom scientifique', 'Nom français', 'Sous-groupe', OBS, COLONNE_GRAIN_DIFFUSION])
    expect(t.rows.slice(0, 2)).toEqual([
      ['Bruant des roseaux', 'Emberiza schoeniclus', 'Bruant des roseaux', 'Oiseaux', 90, 'precis'],
      ['Courlis cendré', 'Numenius arquata', 'Courlis cendré', 'Oiseaux', 46, 'precis'],
    ])
  })

  it('conservation : une ligne par barre, même somme', () => {
    const items = buildTopEspecesData(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    const bars = barresTopEspeces(items)
    const t = extracteur('topEspeces')(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(t.rows.length).toBe(bars.length)
    expect(somme(t.rows, t.headers.indexOf(OBS))).toBe(bars.reduce((s, b) => s + b.nbObs, 0))
    const iGrain = t.headers.indexOf(COLONNE_GRAIN_DIFFUSION)
    expect(t.rows.every((r) => r[iGrain] !== '' && r[iGrain] !== NON_RENSEIGNE)).toBe(true)
  })
})

describe('construireScatterFamilles : Richesse vs Abondance', () => {
  it('la famille surlignée ne réduit pas les données (highlight-filter) : la table non plus', () => {
    const t = extracteur('scatterRichesse')(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, filtres({ selectedFamille: 'Alosidae' }))
    expect(t.rows.length).toBe(8)
  })

  it('richesse par espèce repliée, genre exclu ; la table trie par observations décroissantes, le nuage garde l\'ordre de rencontre', () => {
    const { points } = proprietesTableScatterFamilles(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, filtres())
    const nuage = construireScatterFamilles(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, filtres())
    expect(nuage.map((p) => p.id).sort()).toEqual(points.map((p) => p.id).sort())
    expect(points.slice(0, 3)).toEqual([
      { id: 'Emberizidae', richesse: 1, nbObs: 90, groupe: 'Chordés' },
      { id: 'Scolopacidae', richesse: 1, nbObs: 49, groupe: 'Chordés' },
      { id: 'Charadriidae', richesse: 1, nbObs: 25, groupe: 'Chordés' },
    ])
  })

  it('table : Groupe, Famille, les deux axes ; conservation', () => {
    const points = construireScatterFamilles(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    const t = extracteur('scatterRichesse')(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(t.headers).toEqual(['Groupe', 'Famille', 'Nom français', ESP, OBS])
    expect(t.rows.length).toBe(points.length)
    expect(somme(t.rows, t.headers.indexOf(OBS))).toBe(points.reduce((s, p) => s + p.nbObs, 0))
  })
})
