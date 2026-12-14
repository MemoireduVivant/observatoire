// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-export-png-2` (D3, AC3) : une seule écriture du sujet d'une fiche taxon,
 * « Rang : Nom », pour l'en-tête de la fiche ET pour l'en-tête du PNG.
 */
import { describe, it, expect } from 'vitest'
import { sujetTaxon } from '@/lib/taxonRang'

describe('sujetTaxon (rang, lbNom)', () => {
  it('un nom latin traduit s’écrit en français, sans le latin', () => {
    expect(sujetTaxon('classe', 'Mammalia')).toBe('Classe : Mammifères')
  })

  it('sans nom français, le latin s’affiche', () => {
    expect(sujetTaxon('famille', 'Hypogastruridae')).toBe('Famille : Hypogastruridae')
  })

  it('phylum se dit « Embranchement »', () => {
    expect(sujetTaxon('phylum', 'Hypogastruridae')).toBe('Embranchement : Hypogastruridae')
  })

  it('sans nom (« — » ou vide), le libellé de rang seul', () => {
    expect(sujetTaxon('classe', '—')).toBe('Classe')
    expect(sujetTaxon('ordre', '')).toBe('Ordre')
  })
})
