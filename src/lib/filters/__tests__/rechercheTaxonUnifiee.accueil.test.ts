// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtres-especes-4 (AC2, AC3) : le noyau du champ unifié sert aussi l'accueil Espèce, sans
 * fork. Deux adaptations, profitables aux deux surfaces : un volume DÉJÀ agrégé (`nbObs`, une ligne
 * du catalogue par taxon) et un nombre d'espèces par valeur, optionnel. Les tests territoire
 * (`rechercheTaxonUnifiee.test.ts`) restent inchangés.
 */
import { describe, it, expect } from 'vitest'
import { construireIndexTaxoUnifie, decouverteTaxoUnifie, type EspeceIndexable } from '../rechercheTaxonUnifiee'

const sp = (p: Partial<EspeceIndexable>): EspeceIndexable => ({
  regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Odonata', famille: 'Libellulidae', group2: 'Insectes', ...p,
})

describe('volume déjà agrégé (`nbObs`)', () => {
  it('prime sur les observations et sert au tri de la découverte', () => {
    const especes = [sp({ ordre: 'Odonata', nbObs: 500 }), sp({ ordre: 'Lepidoptera', famille: 'Nymphalidae', nbObs: 20 })]
    const disponibles = { ordre: ['Lepidoptera', 'Odonata'] }
    const index = construireIndexTaxoUnifie(especes, disponibles)
    expect(index.find((e) => e.valeur === 'Odonata')?.nbObs).toBe(500)
    expect(decouverteTaxoUnifie(index, disponibles).map((e) => e.valeur)).toEqual(['Odonata', 'Lepidoptera'])
  })
})

describe('nombre d’espèces par valeur (optionnel)', () => {
  it('fourni : porté par chaque entrée ; absent : aucune entrée n’en porte (territoire)', () => {
    const especes = [sp({ nbObs: 1 })]
    const disponibles = { ordre: ['Odonata'] }
    const avec = construireIndexTaxoUnifie(especes, disponibles, { ordre: new Map([['Odonata', 64]]) })
    expect(avec[0].nbEspeces).toBe(64)
    const sans = construireIndexTaxoUnifie(especes, disponibles)
    expect(sans[0].nbEspeces).toBeUndefined()
  })
})
