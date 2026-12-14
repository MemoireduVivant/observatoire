// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Titre et surtitre de l'infobulle d'un nœud de l'arbre (story `backlog-noms-fr-2`, D2-1, AC1).
 */
import { describe, it, expect } from 'vitest'
import { infobulleNoeudTaxo, LIBELLE_RANG_NON_RENSEIGNE } from '../libelleTaxon'

describe('infobulleNoeudTaxo', () => {
  it('Aves : « Oiseaux » en titre, « Aves · classe » en surtitre romain', () => {
    expect(infobulleNoeudTaxo('Aves', 'classe', false)).toEqual({
      label: 'Oiseaux',
      surtitre: { texte: 'Aves · classe', italique: false },
    })
  })

  it('Chordata : le rang se dit en français (« embranchement »)', () => {
    expect(infobulleNoeudTaxo('Chordata', 'phylum', false).surtitre?.texte).toBe('Chordata · embranchement')
  })

  it('Chelonii tant qu’il n’a pas de nom français : le latin seul, sans surtitre (jamais deux fois)', () => {
    const nom = infobulleNoeudTaxo('Chelonii', 'ordre', false)
    expect(nom.surtitre).toBeUndefined()
    expect(nom.label).toBe('Chelonii')
  })

  it('le bucket dit quel rang manque, sans surtitre', () => {
    expect(infobulleNoeudTaxo('__inconnu__', 'classe', true)).toEqual({ label: LIBELLE_RANG_NON_RENSEIGNE.classe })
  })

  it('la racine (sans rang) garde son nom', () => {
    expect(infobulleNoeudTaxo('Vivant', undefined, false)).toEqual({ label: 'Vivant' })
  })
})
