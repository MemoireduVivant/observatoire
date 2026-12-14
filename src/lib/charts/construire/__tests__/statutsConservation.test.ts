// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Statuts réglementaires, Statuts de conservation (Waffle) et Évolution des espèces menacées
 * (story `backlog-vue-tableau-7`, T2 ; AC1, AC2) : les tables comptent ce que les graphiques
 * dessinent, filtres compris, avec leur libellé et leur repli d'espèces.
 */
import { describe, it, expect } from 'vitest'
import { construireStatutsReglementaires } from '../statutsReglementaires'
import { construireWaffleStatuts } from '../waffleStatuts'
import { construireBumpStatutsLR } from '../bumpStatutsLR'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import type { SpeciesData } from '@/utils/dataJoiner'
import type { Statut, SyntheseInsee } from '@/types'
import { CATALOGUE_CAPTURE, COMMUNE_CAPTURE, FILTRES_CAPTURE, OBSERVATIONS_CAPTURE } from './fixtureCapture'
import { commune, filtres } from './fixturesTerritoire'

const stat = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!
const ESP = LIBELLE_MESURE.nb_especes

function statut(label: string, type: string): Statut {
  return {
    'CD NOM (statuts)': '0',
    'CD TYPE STATUT (statuts)': 'PN',
    'CODE STATUT (statuts)': 'PN',
    'LABEL STATUT (statuts)': label,
    'LB TYPE STATUT (statuts)': type,
    'REGROUPEMENT TYPE (statuts)': 'Protection',
  }
}

/** Le catalogue de la capture, avec des statuts réglementaires sur trois espèces. */
const CATALOGUE_STATUTS = new Map<string, SpeciesData>(CATALOGUE_CAPTURE)
const avecStatuts = (cdRef: string, statuts: Statut[]) =>
  CATALOGUE_STATUTS.set(cdRef, { ...CATALOGUE_STATUTS.get(cdRef)!, statuts })
avecStatuts('3311', [statut('Article 3', 'Protection nationale'), statut('Annexe I', 'Directive Oiseaux')])
avecStatuts('3120', [statut('Annexe I', 'Directive Oiseaux')])
avecStatuts('65080', [statut('Article 3', 'Protection nationale')])

describe('construireStatutsReglementaires', () => {
  it('libellé du statut (pas le type), espèces du groupe filtré, « Non réglementé » pour le reste', () => {
    const arbre = construireStatutsReglementaires(OBSERVATIONS_CAPTURE, CATALOGUE_STATUTS, FILTRES_CAPTURE)
    // Chordés seulement : l'Agrion (Arthropodes) n'apporte pas son « Article 3 ». La Liste rouge
    // CR reste un filtre ici (seul le statut réglementaire surligne) : le passereau LC sort.
    expect(arbre!.children).toEqual([
      { id: 'Non réglementé', value: 4 },
      { id: 'Annexe I', value: 2 },
      { id: 'Article 3', value: 1 },
    ])
  })

  it('le statut posé surligne seulement', () => {
    const avec = construireStatutsReglementaires(OBSERVATIONS_CAPTURE, CATALOGUE_STATUTS, { ...FILTRES_CAPTURE, selectedStatutReglementaire: 'Annexe I' })
    expect(avec).toEqual(construireStatutsReglementaires(OBSERVATIONS_CAPTURE, CATALOGUE_STATUTS, FILTRES_CAPTURE))
  })

  it('table = tuiles : [Statut, Nb d’espèces], une ligne par tuile', () => {
    const t = stat('statutsReglementaires').dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_STATUTS, FILTRES_CAPTURE)
    expect(stat('statutsReglementaires').table).toMatchObject({ mode: 'projetee', mesure: 'nb_especes' })
    expect(t.headers).toEqual(['Statut', ESP])
    expect(t.rows).toEqual([['Non réglementé', 4], ['Annexe I', 2], ['Article 3', 1]])
  })
})

describe('construireWaffleStatuts', () => {
  it('compte « Non évalué » pour une espèce sans liste rouge ; effectif décroissant, l’ordre UICN départage', () => {
    const catalogue = new Map(CATALOGUE_CAPTURE)
    catalogue.set('60636', { ...catalogue.get('60636')!, listeRouge: undefined })
    const w = construireWaffleStatuts(OBSERVATIONS_CAPTURE, catalogue, FILTRES_CAPTURE)
    expect(w!.data.map((d) => [d.id, d.value])).toEqual([['En danger critique', 5], ['Non évalué', 1], ['Préoccupation mineure', 1]])
    expect(w!.total).toBe(7)
  })

  it('table : [Catégorie UICN, Nb d’espèces, Part (%)], la part sur le total dessiné', () => {
    const t = stat('waffleStatuts').dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(stat('waffleStatuts').table).toMatchObject({ mode: 'projetee', mesure: 'nb_especes', mesuresAnnexes: ['part_pct'] })
    expect(t.headers).toEqual(['Catégorie UICN', ESP, LIBELLE_MESURE.part_pct])
    expect(t.rows).toEqual([['En danger critique', 6, 85.7], ['Préoccupation mineure', 1, 14.3]])
  })

  it('aucune espèce : rien à dessiner', () => {
    expect(construireWaffleStatuts([], CATALOGUE_CAPTURE, filtres())).toBeNull()
  })
})

describe('construireBumpStatutsLR', () => {
  const en = (an: number, o: SyntheseInsee): SyntheseInsee => ({ ...o, 'An Obs': an })
  const OBS = OBSERVATIONS_CAPTURE.map((o, i) => en(i % 2 === 0 ? 2020 : 2021, o))

  it('toutes les catégories (la LR posée surligne), espèces du groupe filtré, par année', () => {
    const { series } = construireBumpStatutsLR(OBS, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(series.map((s) => s.id)).toEqual(['CR', 'LC'])
    // 2020 : 3311, 3300 (genre), 4659, 69772, 212, 99999 → CR 3311/69772/212, LC 4659 ;
    // 2021 : 3312 (→ 3311), 3120, 60636, 67361, 65080 (Arthropodes, exclu) → CR 4.
    expect(series[0].data).toEqual([{ x: 2020, y: 3 }, { x: 2021, y: 4 }])
    expect(series[1].data).toEqual([{ x: 2020, y: 1 }, { x: 2021, y: null }])
  })

  it('moins de deux années : rien à dessiner', () => {
    expect(construireBumpStatutsLR(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)).toEqual({ series: [], raison: 'insufficientYears' })
  })

  it('table = points : [Année, Catégorie UICN, Nb d’espèces], la mesure dessinée (pas un rang)', () => {
    const t = stat('bumpStatutsLR').dataExtractor!(commune(OBS), CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(stat('bumpStatutsLR').table).toMatchObject({ mode: 'projetee', mesure: 'nb_especes' })
    expect(t.headers).toEqual(['Année', 'Catégorie UICN', ESP])
    expect(t.rows).toEqual([[2020, 'CR', 3], [2020, 'LC', 1], [2021, 'CR', 4]])
  })
})
