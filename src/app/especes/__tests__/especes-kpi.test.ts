// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-cd-ref-sp-comptage-especes (AC3/AC4/AC8) — les KPI de la surface
 * `/especes` comptent des ESPÈCES distinctes (`COUNT(DISTINCT cd_ref_sp)`, ADR-20-04),
 * pas des lignes de catalogue : une sous-espèce (SSES) et son espèce parente
 * partagent `cd_ref_sp` et ne comptent que pour une.
 *
 * Cas dégradé : sans `cd_ref_sp` (tenant non migré → payload fallback live), le repli
 * `?? cd_ref` rétablit exactement le comptage historique (1 par ligne).
 *
 * Fonctions pures, testées hors React (deriveCatalogueKpi/deriveTaxonKpi exportées).
 */
import { describe, it, expect } from 'vitest'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { deriveCatalogueKpi, deriveTaxonKpi } from '../EspecesPageClient'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: null,
  regne: 'Animalia', phylum: null, classe: null, ordre: null, famille: 'Falconidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}

// cd_ref 100 = l'espèce (cd_ref_sp 100) ; cd_ref 101 = sa sous-espèce (cd_ref_sp 100).
const ES: EspeceCatalogue = { ...base, cd_ref: 100, cd_ref_sp: 100 }
const SSES: EspeceCatalogue = { ...base, cd_ref: 101, cd_ref_sp: 100 }
// Mêmes lignes, mais sans cd_ref_sp (chemin fallback non migré).
const ES_DEG: EspeceCatalogue = { ...base, cd_ref: 100 }
const SSES_DEG: EspeceCatalogue = { ...base, cd_ref: 101 }

describe('deriveCatalogueKpi — dédup cd_ref_sp (ADR-20-04)', () => {
  it('ES + SSES (même cd_ref_sp) → 1 espèce, pas 2', () => {
    expect(deriveCatalogueKpi([ES, SSES]).nbEspeces).toBe(1)
  })

  it('nbObs reste la somme des lignes (inchangé)', () => {
    expect(deriveCatalogueKpi([ES, SSES]).nbObs).toBe(20)
  })

  it('cas dégradé (sans cd_ref_sp) → repli cd_ref = 2 espèces (historique)', () => {
    expect(deriveCatalogueKpi([ES_DEG, SSES_DEG]).nbEspeces).toBe(2)
  })
})

describe('deriveTaxonKpi — dédup cd_ref_sp parmi le rang (ADR-20-04)', () => {
  it('ES + SSES même famille → nbEspeces 1 ; nbObs = somme', () => {
    const kpi = deriveTaxonKpi([ES, SSES], 'famille', 'Falconidae')
    expect(kpi.nbEspeces).toBe(1)
    expect(kpi.nbObs).toBe(20)
  })

  it('cas dégradé (sans cd_ref_sp) → 2 espèces', () => {
    expect(deriveTaxonKpi([ES_DEG, SSES_DEG], 'famille', 'Falconidae').nbEspeces).toBe(2)
  })
})
