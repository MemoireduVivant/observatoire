// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-13-retours-2026-10-29` (retours du 2026-10-30) : sur un taxon volumineux,
 * filtres activés, la liste « Espèces de ce taxon » suit les filtres. La matière grain-ligne n'est pas
 * chargée ; le cube de statuts que le serveur recalcule sous les filtres dit quelles espèces passent
 * et combien d'observations elles gardent. Noms et statuts viennent de la liste complète.
 */
import { describe, it, expect } from 'vitest'
import { especesFromCubeServeur } from '../selectors'
import type { TaxonEspeceItem, TaxonStatutCubeEspece } from '@/types/fiche-taxon'

const item = (cd_ref: string, nom: string, nb_obs: number, lrCode: string | null = 'LC'): TaxonEspeceItem => ({
  cd_ref, nom_vern: nom, nom_valide: `${nom} latin`, group2_inpn: 'Amphibiens', nb_obs, lrCode, protege: true, znieff: false,
})
const ligne = (cd_ref: string, annees: [number, number][], cd_ref_sp: string | null = cd_ref, lrCode: string | null = 'EN'): TaxonStatutCubeEspece => ({
  cd_ref, cd_ref_sp, group2_inpn: 'Amphibiens', lrCode, protege: true, znieff: false,
  annees: annees.map(([an_obs, nb_obs]) => ({ an_obs, nb_obs })),
})

const LISTE = [item('1', 'Sonneur', 900, 'VU'), item('2', 'Pélobate', 300, 'EN'), item('3', 'Triton', 5000), item('4', 'Grenouille', 40, 'EN')]

describe('especesFromCubeServeur', () => {
  it('ne garde que les espèces du cube, avec les observations du cube, triées par observations', () => {
    const r = especesFromCubeServeur([ligne('4', [[2020, 30], [2021, 50]]), ligne('2', [[2019, 12]])], LISTE)
    expect(r.map((e) => [e.cd_ref, e.nb_obs])).toEqual([['4', 80], ['2', 12]])
    // Noms et statuts : ceux de la liste complète.
    expect(r[0]).toMatchObject({ nom_vern: 'Grenouille', nom_valide: 'Grenouille latin', lrCode: 'EN', protege: true })
  })

  it('une sous-espèce compte pour la ligne de son espèce (repli `cd_ref_sp`)', () => {
    const r = especesFromCubeServeur([ligne('1', [[2020, 5]]), ligne('101', [[2020, 7]], '1')], LISTE)
    expect(r).toEqual([expect.objectContaining({ cd_ref: '1', nb_obs: 12 })])
  })

  it('une espèce sans observation sous les filtres, ou absente de la liste complète, n’apparaît pas', () => {
    const r = especesFromCubeServeur([ligne('3', []), ligne('999', [[2020, 4]])], LISTE)
    expect(r).toEqual([])
  })

  it('seule une sous-espèce passe le filtre : la ligne de l’espèce montre le statut de la sous-espèce, pas le sien', () => {
    // Mesuré sur herpéto le 2026-10-30 : *Bufotes viridis* NT en France, *B. viridis viridis* EN ;
    // sous le filtre EN, la liste montrait « Crapaud vert, NT » avec les 53 observations de la sous-espèce.
    const liste = [item('819822', 'Crapaud vert', 1464, 'NT')]
    const r = especesFromCubeServeur([ligne('819825', [[2020, 53]], '819822', 'EN')], liste)
    expect(r).toEqual([expect.objectContaining({ cd_ref: '819822', nb_obs: 53, lrCode: 'EN' })])
  })

  it('l’espèce passe elle-même : son propre statut, même si une sous-espèce plus menacée passe aussi', () => {
    const liste = [item('1', 'Sonneur', 900, 'VU')]
    const r = especesFromCubeServeur([ligne('1', [[2020, 5]], '1', 'VU'), ligne('101', [[2020, 7]], '1', 'EN')], liste)
    expect(r[0]).toMatchObject({ lrCode: 'VU', nb_obs: 12 })
  })

  it('plusieurs sous-espèces passent seules : la plus menacée', () => {
    const liste = [item('1', 'Sonneur', 900, 'LC')]
    const r = especesFromCubeServeur([ligne('101', [[2020, 5]], '1', 'VU'), ligne('102', [[2020, 7]], '1', 'CR')], liste)
    expect(r[0]).toMatchObject({ lrCode: 'CR' })
  })
})
