// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-31` (AC5, D4) : un lien `?stats=…,sunburstTaxo` ouvert sur une famille
 * n'affiche ni la carte ni la pastille, et le lien regénéré depuis la fiche ne réécrit pas la clé.
 *
 * Le chemin réel, de bout en bout et sans React : restauration de l'URL au montage
 * (`buildFicheRestoreOptions`), grille avant l'arrivée des cubes (`ficheTaxonGatedOutKeys`),
 * composition à l'arrivée (`ficheComposeStatsOrder` puis `reconcileStatsOrder`), chipset
 * (`clesRetireesSurCubesConnus`), puis lien regénéré (`serializeFicheShareState`).
 */
import { describe, it, expect } from 'vitest'
import {
  buildFicheRestoreOptions,
  reconcileStatsOrder,
  serializeFicheShareState,
} from '../ficheShareState'
import { clesRetireesSurCubesConnus } from '../conditionsDonnees'
import { ficheComposeStatsOrder, ficheTaxonGatedOutKeys } from '@/lib/visu/ficheVisibility'
import type { TaxonStatutCubeEspece, TaxonStructureEspece } from '@/types/fiche-taxon'

const statut = (i: number): TaxonStatutCubeEspece => ({
  cd_ref: String(1000 + i),
  group2_inpn: 'Mammifères',
  lrCode: null,
  protege: i === 0,
  znieff: false,
  annees: [{ an_obs: 2020, nb_obs: 3 }],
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

const BOVIDAE = {
  statutsEspeces: [statut(0), statut(1), statut(2)],
  structureEspeces: [espece(0), espece(1), espece(2)],
  structureSaison: [{ mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 12 }],
  rang: 'famille',
}

describe('lien partagé qui nomme une clé retirée par les données (AC5)', () => {
  const restored = buildFicheRestoreOptions('?stats=phenologie,sunburstTaxo', 'taxon').statsOrder ?? []

  it('la clé est bien dans l’ordre restauré au montage (le lien est valide pour une fiche taxon)', () => {
    expect(restored).toEqual(['phenologie', 'sunburstTaxo'])
  })

  it('avant l’arrivée des cubes, la grille ne rend pas la carte restaurée', () => {
    const rendered = restored.filter((k) => !ficheTaxonGatedOutKeys({ rang: 'famille' }).has(k))
    expect(rendered).toEqual(['phenologie'])
  })

  it('à l’arrivée des cubes : ni carte, ni pastille, et le lien regénéré ne réécrit pas la clé', () => {
    const statsOrder = reconcileStatsOrder(restored, ficheComposeStatsOrder('taxon', {}, [], BOVIDAE))
    expect(statsOrder).not.toContain('sunburstTaxo')
    expect(statsOrder[0]).toBe('phenologie')
    expect(clesRetireesSurCubesConnus(BOVIDAE).has('sunburstTaxo')).toBe(true)
    const stats = serializeFicheShareState({}, statsOrder).get('stats') ?? ''
    expect(stats.split(',')).not.toContain('sunburstTaxo')
    expect(stats.split(',')).toContain('phenologie')
  })
})
