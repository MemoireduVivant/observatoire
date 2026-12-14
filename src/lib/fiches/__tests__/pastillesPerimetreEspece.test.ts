// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fiche-espece-perimetre-sous-especes` (D6, D7, AC5, AC9) : pastilles du bloc
 * « Observations » et matière distincte du groupe.
 *
 * ⛔ L'invariant qui compte (D7) : en mode groupe, sur TOUT filtre, la somme des pastilles égale le
 * KPI `nb_obs` re-dérivé de la matière distincte du groupe. Les deux sortent du même flux : si l'un
 * des deux chemins cessait d'appliquer un axe (mois, borne, set d'années, année en cours), le test
 * rougit.
 */
import { describe, it, expect } from 'vitest'
import {
  pastillesPerimetreEspece,
  lignesDistinctesGroupe,
  lignesDistinctesEspece,
  deriveKpiFromRows,
  ZONE_ABSENTE,
} from '../selectors'
import { EMPTY_FICHE_FILTERS } from '../filterEngine'
import type { ObservationFiltrableRow } from '../observationsFiltrablesQuery'
import type { FicheFilterState } from '../types'

function l(cd_ref: string, an_obs: number, mois_obs: number, nb_obs: number, nom_valide = `n${cd_ref}`): ObservationFiltrableRow {
  return {
    type_territoire: ZONE_ABSENTE, code_zone: ZONE_ABSENTE, nom_zone: ZONE_ABSENTE,
    an_obs, mois_obs, cd_ref, cd_ref_sp: '3741', nom_valide, nom_vern: cd_ref === '3745' ? 'Bergeronnette flavéole' : null,
    group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: 'Animalia',
    nb_obs,
  }
}

// Espèce 3741 + deux sous-espèces. 3744 n'a été vue qu'en 1999 : elle tombe à 0 « depuis 2000 ».
const FLUX: ObservationFiltrableRow[] = [
  l('3741', 2019, 5, 10), l('3741', 2020, 6, 5), l('3741', 2024, 5, 2),
  l('3745', 2020, 5, 3), l('3745', 2021, 7, 1),
  l('3744', 1999, 5, 4),
]
const SANS_EXCLUSION: FicheFilterState = { ...EMPTY_FICHE_FILTERS, excludeIncompleteYear: false }

describe('pastillesPerimetreEspece : ordre, zéros, source de comptage', () => {
  it('sans filtre : l’espèce d’abord, puis les sous-espèces par nombre décroissant', () => {
    const p = pastillesPerimetreEspece('3741', FLUX, null, SANS_EXCLUSION, 2026)
    expect(p.map((x) => [x.cd_ref, x.nb_obs, x.estEspece])).toEqual([
      ['3741', 17, true],
      // Égalité à 4 : départagée par le nom scientifique (ordre stable, jamais le hasard du plan SQL).
      ['3744', 4, false],
      ['3745', 4, false],
    ])
  })

  it('« depuis 2000 » : ordre recalculé, sous-espèce à 0 gardée (jamais masquée)', () => {
    const p = pastillesPerimetreEspece('3741', FLUX, null, { ...SANS_EXCLUSION, annee: { min: 2000, max: null } }, 2026)
    expect(p.map((x) => [x.cd_ref, x.nb_obs])).toEqual([['3741', 17], ['3745', 4], ['3744', 0]])
  })

  it('mois de mai : seul le mois compte, noms conservés', () => {
    const p = pastillesPerimetreEspece('3741', FLUX, null, { ...SANS_EXCLUSION, temporal: 5 }, 2026)
    expect(p.map((x) => [x.cd_ref, x.nb_obs])).toEqual([['3741', 12], ['3744', 4], ['3745', 3]])
    expect(p.find((x) => x.cd_ref === '3745')?.nom_vern).toBe('Bergeronnette flavéole')
  })

  it('année en cours exclue par le cadrage admin', () => {
    const p = pastillesPerimetreEspece('3741', FLUX, null, { ...EMPTY_FICHE_FILTERS, excludeIncompleteYear: true }, 2024)
    expect(p[0].nb_obs).toBe(15)
  })

  it('un lieu posé : les comptes viennent du flux MESURÉ sous ce lieu (somme de zone unique)', () => {
    const mesure = [l('3745', 2020, 5, 2)]
    const p = pastillesPerimetreEspece('3741', FLUX, mesure, { ...SANS_EXCLUSION, geographic: '80182' }, 2026)
    // Le lieu n'est PAS ré-appliqué côté client (la matière n'a pas de zone) : il l'a été par le serveur.
    expect(p.map((x) => [x.cd_ref, x.nb_obs])).toEqual([['3741', 0], ['3745', 2], ['3744', 0]])
  })

  it('toutes les sous-espèces à 0 : le bloc garde ses pastilles', () => {
    const p = pastillesPerimetreEspece('3741', FLUX, null, { ...SANS_EXCLUSION, annee: { min: 2030, max: null } }, 2031)
    expect(p).toHaveLength(3)
    expect(p.every((x) => x.nb_obs === 0)).toBe(true)
  })
})

describe('D7 : somme des pastilles = KPI du groupe, sur tout filtre (AC9)', () => {
  const kpiGroupe = (state: FicheFilterState, cy: number) => {
    const anMois = lignesDistinctesGroupe(FLUX)!
    const distinct = lignesDistinctesEspece({ kpi: { nb_obs: 1 }, anMois })
    return deriveKpiFromRows([], state, cy, distinct).nb_obs
  }
  const cas: Array<[string, FicheFilterState, number]> = [
    ['sans filtre', SANS_EXCLUSION, 2026],
    ['depuis 2000', { ...SANS_EXCLUSION, annee: { min: 2000, max: null } }, 2026],
    ['mai', { ...SANS_EXCLUSION, temporal: 5 }, 2026],
    ['set 2020', { ...SANS_EXCLUSION, selectedAnnees: [2020] }, 2026],
    ['année en cours exclue', { ...EMPTY_FICHE_FILTERS, excludeIncompleteYear: true }, 2024],
  ]
  it.each(cas)('%s', (_nom, state, cy) => {
    const somme = pastillesPerimetreEspece('3741', FLUX, null, state, cy).reduce((a, p) => a + p.nb_obs, 0)
    expect(somme).toBe(kpiGroupe(state, cy))
  })

  it('KPI groupe ≥ KPI espèce seule sur le même filtre', () => {
    const state = { ...SANS_EXCLUSION, annee: { min: 2000, max: null } }
    const espece = pastillesPerimetreEspece('3741', FLUX, null, state, 2026).find((p) => p.estEspece)!.nb_obs
    expect(kpiGroupe(state, 2026)).toBeGreaterThanOrEqual(espece)
  })
})

describe('lignesDistinctesGroupe : repli `an × mois`', () => {
  it('somme les cd_ref d’un même mois, triée', () => {
    expect(lignesDistinctesGroupe([l('3741', 2020, 5, 2), l('3745', 2020, 5, 3), l('3741', 2019, 1, 1)])).toEqual([
      { an_obs: 2019, mois_obs: 1, nb_obs: 1 },
      { an_obs: 2020, mois_obs: 5, nb_obs: 5 },
    ])
  })
  it('flux indisponible ⇒ `null` (jamais un tableau vide)', () => {
    expect(lignesDistinctesGroupe(null)).toBeNull()
  })
})
