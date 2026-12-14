// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-rangs-taxo-compaction-trou-mobile` (AC7) — le fil d'Ariane des fiches
 * consomme le RÉSOLVEUR et ne décide rien lui-même.
 *
 * ⚠️ **Avant, la règle vivait en trois exemplaires** : les cinq rangs écrits à la main dans
 * `FicheEspeceContent`, les mêmes cinq dans `FicheTaxonSupraContent`, et un filtre de label
 * vide dans le composant. Trois copies d'une règle qui a déjà changé une fois, dont deux se
 * seraient tues en divergeant.
 */
import { describe, it, expect } from 'vitest'
import { rangsFilDepuisIdentite } from '@/lib/fiches/rangsFil'

describe('rangsFilDepuisIdentite — AC7', () => {
  it('lignée complète : cinq items, dans l’ordre, avec leurs cd_ref', () => {
    const items = rangsFilDepuisIdentite(
      { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae' },
      { regne: 1, phylum: 2, classe: 3, ordre: 4, famille: 5 }
    )
    expect(items.map((i) => [i.rang, i.label, i.cdRef])).toEqual([
      ['regne', 'Animalia', 1],
      ['phylum', 'Chordata', 2],
      ['classe', 'Aves', 3],
      ['ordre', 'Passeriformes', 4],
      ['famille', 'Paridae', 5],
    ])
  })

  it('⭐ rang absent : l’item DISPARAÎT, il ne devient pas un item à label vide', () => {
    // Le cas du PNR : une orchidée n'a pas de phylum dans TaxRef.
    const items = rangsFilDepuisIdentite(
      { regne: 'Plantae', phylum: '', classe: 'Equisetopsida', ordre: 'Asparagales', famille: 'Orchidaceae' },
      { regne: 3, classe: 187510 }
    )
    expect(items.map((i) => i.rang)).toEqual(['regne', 'classe', 'ordre', 'famille'])
    expect(items.every((i) => i.label.trim() !== '')).toBe(true)
  })

  it('`null`, `undefined` et la chaîne vide se comportent pareil', () => {
    for (const vide of ['', null, undefined]) {
      const items = rangsFilDepuisIdentite({ regne: 'Fungi', phylum: 'Ascomycota', classe: vide, ordre: 'Abrothallales' }, {})
      expect(items.map((i) => i.rang)).toEqual(['regne', 'phylum', 'ordre'])
    }
  })

  it('un cd_ref absent laisse l’item (texte non lié), il ne le supprime pas', () => {
    // ⛔ Deux questions distinctes : « ce rang existe-t-il ? » (le résolveur) et « ai-je une
    // cible de lien ? » (dégradation Epic 8). Les confondre ferait disparaître du fil un
    // ancêtre réel, au seul motif que son identifiant n'a pas été résolu.
    const items = rangsFilDepuisIdentite({ regne: 'Animalia', phylum: 'Chordata' }, { regne: 1 })
    expect(items.map((i) => [i.rang, i.cdRef])).toEqual([['regne', 1], ['phylum', null]])
  })

  it('identité vide → aucun item, jamais cinq items creux', () => {
    expect(rangsFilDepuisIdentite({}, {})).toEqual([])
    expect(rangsFilDepuisIdentite(null, null)).toEqual([])
  })
})
