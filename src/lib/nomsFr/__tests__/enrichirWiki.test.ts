// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'extracteur des noms vernaculaires du premier paragraphe Wikipédia (story `backlog-noms-fr-1`,
 * T5) : partie pure de `scripts/noms-fr/enrichir-wiki.ts`, sur des introductions réelles.
 */
import { describe, it, expect } from 'vitest'
import { extraireNomsWiki } from '../../../../scripts/noms-fr/enrichir-wiki'

describe('extraireNomsWiki', () => {
  it('la parenthèse qui suit le latin : « Les Tettigoniidae (Sauterelles) »', () => {
    const t = 'Les Tettigoniidae (Sauterelles) forment une famille d\'orthoptères qui comprend plus de 6 400 espèces.'
    expect(extraireNomsWiki(t, 'Tettigoniidae').noms).toEqual(['Sauterelles'])
  })

  it('« appelés troglodytes », la phrase recopiée', () => {
    const t = 'Les Troglodytidae sont une famille d\'oiseaux, de l\'ordre des passereaux, qui regroupe des oiseaux appelés troglodytes.\nElle comprend 19 genres.'
    expect(extraireNomsWiki(t, 'Troglodytidae')).toEqual({
      noms: ['Troglodytes'],
      phrase: 'Les Troglodytidae sont une famille d\'oiseaux, de l\'ordre des passereaux, qui regroupe des oiseaux appelés troglodytes.\nElle comprend 19 genres.'.split('\n')[0],
    })
  })

  it('« également appelés "guêpe-coucou" »', () => {
    const t = 'Les Chrysididae forment une famille d\'insectes de l\'ordre des hyménoptères. Ces insectes sont également appelés "guêpe-coucou" .'
    expect(extraireNomsWiki(t, 'Chrysididae').noms).toEqual(['Guêpe-coucou'])
  })

  it('aucune tournure : aucun nom (Chloroperlidae)', () => {
    const t = 'Les Chloroperlidae sont une famille d\'insectes plécoptères du sous-ordre des Arctoperlaria. On connaît 19 genres actuels et plus de 150 espèces.'
    expect(extraireNomsWiki(t, 'Chloroperlidae').noms).toEqual([])
  })

  it('une parenthèse d’auteur ou d’étymologie n’est pas un nom', () => {
    expect(extraireNomsWiki('Les Xidae (Linnaeus, 1758) sont une famille.', 'Xidae').noms).toEqual([])
    expect(extraireNomsWiki('Les Xidae (du grec xis, aile) sont une famille.', 'Xidae').noms).toEqual([])
  })

  it('« noms vernaculaires : « guêpe-bijou », « guêpe d’or » »', () => {
    const t = 'Ces guêpes sont colorées (d\'où leurs nombreux noms vernaculaires : « guêpe-bijou », « guêpe d\'or »).'
    expect(extraireNomsWiki(t, 'Chrysididae').noms).toEqual(['Guêpe-bijou', 'Guêpe d\'or'])
  })

  it('le nom français AVANT le latin : « Les lestes (Lestidae) », « La famille des Carabidés, ou Carabidae »', () => {
    expect(extraireNomsWiki('Les lestes (Lestidae) forment une famille d\'insectes.', 'Lestidae').noms).toEqual(['Lestes'])
    expect(extraireNomsWiki('Les Falconidés (Falconidae) forment une famille d\'oiseaux.', 'Falconidae').noms).toEqual(['Falconidés'])
    expect(extraireNomsWiki('Les cervidés (Cervidae, du latin cervus « cerf ») forment une famille.', 'Cervidae').noms).toEqual(['Cervidés'])
    expect(extraireNomsWiki('La famille des Carabidés, ou Carabidae, rassemble des coléoptères.', 'Carabidae').noms).toEqual(['Carabidés'])
    expect(extraireNomsWiki('Viverridae, les Viverridés, sont une famille de mammifères.', 'Viverridae').noms).toEqual(['Viverridés'])
  })

  it('« nommés collectivement « moules d’eau douce » », « en français » retiré', () => {
    const t = 'Les Unionoida (les Unionoïdes en français), sont un ordre de mollusques, souvent nommés collectivement « moules d\'eau douce » ou « naïades ».'
    expect(extraireNomsWiki(t, 'Unionoida').noms).toEqual(expect.arrayContaining(['Unionoïdes', 'Moules d\'eau douce']))
  })

  it('les adverbes et les bouts de phrase ne sont pas des noms (« Aussi coccinelles », « Régionalement »)', () => {
    const t = 'Les Coccinellidae sont une famille d\'insectes, appelées aussi coccinelles, encore familièrement bêtes à bon Dieu, appelées régionalement ainsi.'
    const noms = extraireNomsWiki(t, 'Coccinellidae').noms
    expect(noms).toContain('Coccinelles')
    expect(noms.some((n) => /^(Aussi|Encore|Régionalement|Familièrement)/.test(n))).toBe(false)
  })
})
