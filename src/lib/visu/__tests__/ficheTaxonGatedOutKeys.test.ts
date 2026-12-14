// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-31` (AC3) : la grille de la fiche taxon retire les clés gatées par la MÊME
 * table que la composition (`CONDITIONS_DONNEES`). Avant la story, la grille n'appliquait ni le
 * gate de statuts ni le gate hiérarchique : une pastille cliquée sur une famille rendait les
 * anneaux vides de « Composition taxonomique ».
 */
import { describe, it, expect } from 'vitest'
import { ficheTaxonGatedOutKeys, FICHE_KPI_KEY } from '../ficheVisibility'
import type { TaxonStatutCubeEspece, TaxonStructureEspece } from '@/types/fiche-taxon'

const statut = (i: number, over: Partial<TaxonStatutCubeEspece> = {}): TaxonStatutCubeEspece => ({
  cd_ref: String(1000 + i),
  group2_inpn: 'Mammifères',
  lrCode: null,
  protege: false,
  znieff: false,
  annees: [{ an_obs: 2020, nb_obs: 3 }],
  ...over,
})

const espece = (i: number): TaxonStructureEspece => ({
  cd_ref: String(2000 + i),
  nom_valide: `Espèce ${i}`,
  nom_vern: null,
  group2_inpn: 'Mammifères',
  famille: 'Bovidae',
  ordre: 'Cetartiodactyla',
  classe: 'Mammalia',
  phylum: 'Chordata',
  regne: 'Animalia',
  annees: [{ an_obs: 2020, nb_obs: 5 }],
})

/** Bovidae : famille, 3 espèces, 1 groupe, 2 espèces à statut. */
const BOVIDAE = {
  statutsEspeces: [statut(0, { protege: true }), statut(1, { lrCode: 'VU' }), statut(2)],
  structureEspeces: [espece(0), espece(1), espece(2)],
  structureSaison: [{ mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 12 }],
  rang: 'famille',
}

const SIX_DU_CONSTAT = [
  'heatmapGroupe',
  'sunburstTaxo',
  'treemapTaxo',
  'waffleStatuts',
  'sankeyGroupesStatuts',
  'bumpStatutsLR',
]

describe('ficheTaxonGatedOutKeys : la grille lit la table des conditions', () => {
  it('le rendu d’une famille ne contient aucune des six clés, même si statsOrder les porte', () => {
    const statsOrder = ['fiche.kpi', 'phenologie', ...SIX_DU_CONSTAT, 'topEspeces', 'listesRouges']
    const gated = ficheTaxonGatedOutKeys(BOVIDAE)
    const rendered = statsOrder.filter((k) => !gated.has(k))
    expect(rendered).toEqual(['fiche.kpi', 'phenologie', 'topEspeces', 'listesRouges'])
  })

  it('garde la base hors grille et le KPI épinglé', () => {
    expect(ficheTaxonGatedOutKeys(BOVIDAE).has('fiche.especes')).toBe(true)
    expect(ficheTaxonGatedOutKeys(BOVIDAE).has(FICHE_KPI_KEY)).toBe(false)
    expect(ficheTaxonGatedOutKeys(BOVIDAE, true).has(FICHE_KPI_KEY)).toBe(true)
  })

  it('cube non chargé : la carte reste cachée tant que ses données ne la prouvent pas rendable', () => {
    const gated = ficheTaxonGatedOutKeys({ rang: 'classe' })
    for (const k of [...SIX_DU_CONSTAT, 'listesRouges', 'topEspeces']) expect(gated.has(k), k).toBe(true)
  })
})
