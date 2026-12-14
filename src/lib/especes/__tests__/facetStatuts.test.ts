// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-5` (AC10) : le facettage partagé par la liste, les KPI et les
 * comptes des champs applique la Liste rouge et le réglementaire, comme les rangs.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { facetCatalogue, filtresCatalogueDepuisStore } from '@/hooks/useCatalogueEspeces'
import { _viderCachesDerivation, cleFiltresTaxo, optionsMenusPartage, optionsStatutsPartage } from '../catalogueDerivation'
import { domaineStatutsCatalogue, NON_REGLEMENTE } from '../filtresStatutsAccueil'
import { countActiveTaxoFilters } from '@/app/especes/EspecesPageClient'
import type { EspeceCatalogue, LrParPortee } from '@/types/espece-catalogue'

const lr = (p: Partial<LrParPortee>): LrParPortee => ({ nationale: null, europeenne: null, mondiale: null, regionale: [], ...p })

function espece(cd: number, classe: string, l: LrParPortee | null, regl: string[]): EspeceCatalogue {
  return {
    cd_ref: cd, cd_ref_sp: cd, nom_valide: `T${cd}`, nom_vern: null, group1_inpn: null, group2_inpn: null,
    regne: 'Animalia', phylum: null, classe, ordre: null, famille: null,
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    nb_obs: 1, nb_communes: 1,
    lr_portees: l,
    statuts_regl: regl.map((label) => ({ cd_type_statut: label.slice(0, 2).toUpperCase(), label })),
  }
}

const CATALOGUE = [
  espece(1, 'Aves', lr({ nationale: 'VU' }), ['Protection nationale']),
  espece(2, 'Aves', lr({ nationale: 'LC' }), []),
  espece(3, 'Insecta', lr({ nationale: 'VU' }), []),
  espece(4, 'Insecta', null, ['Directive Habitats']),
]
const ids = (l: EspeceCatalogue[]) => l.map((e) => e.cd_ref)

beforeEach(() => _viderCachesDerivation())

describe('facetCatalogue', () => {
  it('Liste rouge : portée + catégories', () => {
    expect(ids(facetCatalogue(CATALOGUE, { selectedLrPortee: 'nationale', selectedRedListCategory: ['VU'] }))).toEqual([1, 3])
  })

  it('une portée sans catégorie ne filtre rien ; des catégories sans portée non plus', () => {
    expect(facetCatalogue(CATALOGUE, { selectedLrPortee: 'nationale', selectedRedListCategory: null })).toBe(CATALOGUE)
    expect(facetCatalogue(CATALOGUE, { selectedLrPortee: null, selectedRedListCategory: 'VU' })).toBe(CATALOGUE)
  })

  it('réglementaire en OU, « Non réglementé » compris', () => {
    expect(ids(facetCatalogue(CATALOGUE, { selectedStatutReglementaire: ['Directive Habitats', NON_REGLEMENTE] }))).toEqual([2, 3, 4])
  })

  it('les filtres se composent en ET avec les rangs', () => {
    expect(
      ids(facetCatalogue(CATALOGUE, {
        selectedClasse: 'Insecta',
        selectedLrPortee: 'nationale',
        selectedRedListCategory: 'VU',
        selectedStatutReglementaire: NON_REGLEMENTE,
      }))
    ).toEqual([3])
  })
})

describe('filtresCatalogueDepuisStore', () => {
  it('reprend les rangs, la Liste rouge et le réglementaire du store, rien d’autre', () => {
    const f = filtresCatalogueDepuisStore({
      selectedRegne: 'Animalia', selectedPhylum: null, selectedClasse: null, selectedOrdre: null, selectedFamille: null,
      selectedGroup2: null, selectedRedListCategory: ['VU'], selectedLrPortee: 'nationale', selectedLrRegion: null,
      selectedStatutReglementaire: 'Protection nationale',
    })
    expect(f).toEqual({
      selectedRegne: 'Animalia', selectedPhylum: null, selectedClasse: null, selectedOrdre: null, selectedFamille: null,
      selectedGroup2: null, selectedRedListCategory: ['VU'], selectedLrPortee: 'nationale', selectedLrRegion: null,
      selectedStatutReglementaire: 'Protection nationale',
    })
  })
})

describe('clé de cache', () => {
  it('distingue deux portées, deux régions, deux statuts', () => {
    const base = { selectedRedListCategory: 'VU' }
    const cles = new Set([
      cleFiltresTaxo({ ...base, selectedLrPortee: 'nationale' }),
      cleFiltresTaxo({ ...base, selectedLrPortee: 'mondiale' }),
      cleFiltresTaxo({ ...base, selectedLrPortee: 'regionale', selectedLrRegion: 'A' }),
      cleFiltresTaxo({ ...base, selectedLrPortee: 'regionale', selectedLrRegion: 'B' }),
      cleFiltresTaxo({ selectedStatutReglementaire: 'X' }),
      cleFiltresTaxo({ selectedStatutReglementaire: 'Y' }),
    ])
    expect(cles.size).toBe(6)
  })
})

describe('comptes croisés', () => {
  it('les rangs comptent sous la Liste rouge posée', () => {
    const opts = optionsMenusPartage(
      CATALOGUE,
      { selectedLrPortee: 'nationale', selectedRedListCategory: 'VU' },
      [{ key: 'selectedClasse', col: 'classe' }]
    )
    expect(opts.selectedClasse.map((o) => [o.value, o.nbEspeces])).toEqual([['Insecta', 1], ['Aves', 1]]) // tri sur le libellé français
  })

  it('les pastilles LR comptent sous les AUTRES filtres, jamais sous leurs propres catégories', () => {
    const d = domaineStatutsCatalogue(CATALOGUE)
    const { lr, regl } = optionsStatutsPartage(
      CATALOGUE,
      { selectedClasse: 'Aves', selectedLrPortee: 'nationale', selectedRedListCategory: 'VU', selectedStatutReglementaire: NON_REGLEMENTE },
      { portee: 'nationale', region: null },
      d
    )
    // LR : sous Classe = Aves et Non réglementé (pas sous VU).
    expect(lr.map((o) => [o.value, o.nbEspeces])).toEqual([['VU', 0], ['LC', 1]])
    // Réglementaire : sous Classe = Aves et LR nationale VU (pas sous Non réglementé).
    expect(regl.map((o) => [o.value, o.nbEspeces])).toEqual([
      ['Directive Habitats', 0],
      ['Protection nationale', 1],
      [NON_REGLEMENTE, 0],
    ])
  })
})

describe('countActiveTaxoFilters', () => {
  it('la Liste rouge compte pour UN filtre, et seulement avec des catégories', () => {
    expect(countActiveTaxoFilters({ selectedLrPortee: 'nationale', selectedLrRegion: 'A' })).toBe(0)
    expect(countActiveTaxoFilters({ selectedLrPortee: 'nationale', selectedRedListCategory: ['VU', 'EN'] })).toBe(1)
    expect(countActiveTaxoFilters({ selectedClasse: 'Aves', selectedStatutReglementaire: 'X' })).toBe(2)
  })
})
