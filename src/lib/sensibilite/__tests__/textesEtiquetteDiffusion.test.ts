// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-diffusion-etiquette-compte` (AC4, AC7, D1, D7, D9) : le libellé chiffré de
 * l'étiquette de la liste, ses deux infobulles et le bouton « Toutes ». Valeurs écrites à la main.
 */
import { describe, expect, it } from 'vitest'
import type { GrainDilution } from '../dilution'
import {
  MOTS_INTERDITS_DIFFUSION,
  infobulleEtiquetteDiffusion,
  libelleAfficherToutes,
  libelleEtiquetteDiffusion,
} from '../textesDiffusion'

/** Intl fr-FR sépare les milliers par une espace fine insécable (U+202F). */
const n = (s: string) => s.replace(/ /g, ' ')

describe('libelleEtiquetteDiffusion (D1, repli D4)', () => {
  it.each<[GrainDilution[], string]>([
    [['commune'], 'dans une commune voisine'],
    [['maille5'], 'dans une maille 5 km'],
    [['maille10'], 'dans une maille 10 km'],
    [['maille5', 'maille10'], 'dans une maille 5 ou 10 km'],
    [['commune', 'maille5'], 'dans une commune voisine ou une maille 5 km'],
    [['commune', 'maille10'], 'dans une commune voisine ou une maille 10 km'],
    [['commune', 'maille5', 'maille10'], 'dans une commune voisine ou une maille 5 ou 10 km'],
  ])('%j : « … %s »', (grains, fin) => {
    expect(libelleEtiquetteDiffusion(272, grains)).toBe(`272 obs. signalées ${fin}`)
  })

  it('séparateur de milliers fr-FR, insécable entre le nombre et « obs. »', () => {
    expect(libelleEtiquetteDiffusion(2084, ['maille10'])).toBe(n('2 084') + ' obs. signalées dans une maille 10 km')
    expect(libelleEtiquetteDiffusion(6244, ['maille10'])).toBe(n('6 244') + ' obs. signalées dans une maille 10 km')
  })

  it('singulier', () => {
    expect(libelleEtiquetteDiffusion(1, ['maille10'])).toBe('1 obs. signalée dans une maille 10 km')
  })

  it('aucun grain (jamais rendu par le noyau) : la fourchette entière, jamais un grain inventé', () => {
    expect(libelleEtiquetteDiffusion(3, [])).toBe('3 obs. signalées dans une commune voisine ou une maille 5 ou 10 km')
  })

  it('l’ordre des grains reçus ne change pas le libellé', () => {
    expect(libelleEtiquetteDiffusion(2, ['maille10', 'commune', 'maille5'])).toBe(libelleEtiquetteDiffusion(2, ['commune', 'maille5', 'maille10']))
  })
})

describe('infobulleEtiquetteDiffusion (D7)', () => {
  it('toutes signalées : le texte de la story 7 par grain, au caractère près', () => {
    const t = { nbSignalees: 4, nbObs: 4, toutesSignalees: true }
    expect(infobulleEtiquetteDiffusion(['maille10'], t)).toBe('Observée dans un carré de 10 km qui touche ce territoire. La localisation précise n’est pas diffusée.')
    expect(infobulleEtiquetteDiffusion(['maille5'], t)).toBe('Observée dans un carré de 5 km qui touche ce territoire. La localisation précise n’est pas diffusée.')
    expect(infobulleEtiquetteDiffusion(['commune'], t)).toBe('Observée dans une commune qui recoupe ce territoire. La localisation précise n’est pas diffusée.')
  })

  it('toutes signalées, grains mélangés', () => {
    const t = { nbSignalees: 4, nbObs: 4, toutesSignalees: true }
    expect(infobulleEtiquetteDiffusion(['maille5', 'maille10'], t)).toBe('Observée dans un carré de 5 ou 10 km qui touche ce territoire. La localisation précise n’est pas diffusée.')
    expect(infobulleEtiquetteDiffusion(['commune', 'maille10'], t)).toBe('Observée dans une commune ou un carré de 10 km qui recoupe ce territoire. La localisation précise n’est pas diffusée.')
  })

  it('taxon mixte : la part chiffrée, jamais « Observée dans… » (critère négatif 10)', () => {
    expect(infobulleEtiquetteDiffusion(['maille5'], { nbSignalees: 840, nbObs: 1674, toutesSignalees: false })).toBe(
      `840 des ${n('1 674')} observations de ce taxon sont signalées dans une maille qui touche ce territoire. Leur localisation précise n’est pas diffusée.`,
    )
    expect(infobulleEtiquetteDiffusion(['commune'], { nbSignalees: 2, nbObs: 5, toutesSignalees: false })).toBe(
      '2 des 5 observations de ce taxon sont signalées dans une commune qui recoupe ce territoire. Leur localisation précise n’est pas diffusée.',
    )
    expect(infobulleEtiquetteDiffusion(['commune', 'maille10'], { nbSignalees: 2, nbObs: 5, toutesSignalees: false })).toBe(
      '2 des 5 observations de ce taxon sont signalées dans une commune ou une maille qui recoupe ce territoire. Leur localisation précise n’est pas diffusée.',
    )
  })

  it('taxon mixte, une seule signalée : singulier', () => {
    expect(infobulleEtiquetteDiffusion(['maille10'], { nbSignalees: 1, nbObs: 3, toutesSignalees: false })).toBe(
      '1 des 3 observations de ce taxon est signalée dans une maille qui touche ce territoire. Sa localisation précise n’est pas diffusée.',
    )
  })
})

describe('libelleAfficherToutes (D9 : le bouton compte les signalées)', () => {
  it('pluriel, singulier, zéro', () => {
    expect(libelleAfficherToutes(32055)).toBe(`Toutes (${n('32 055')} signalées plus large)`)
    expect(libelleAfficherToutes(1)).toBe('Toutes (1 signalée plus large)')
    expect(libelleAfficherToutes(0)).toBe('Toutes')
  })
})

describe('critère négatif 3 sur chaque combinaison', () => {
  it('aucun mot interdit, aucun tiret cadratin', () => {
    const combinaisons: GrainDilution[][] = [[], ['commune'], ['maille5'], ['maille10'], ['maille5', 'maille10'], ['commune', 'maille5'], ['commune', 'maille10'], ['commune', 'maille5', 'maille10']]
    const textes: string[] = []
    for (const g of combinaisons) {
      textes.push(libelleEtiquetteDiffusion(1, g), libelleEtiquetteDiffusion(2084, g))
      for (const toutesSignalees of [true, false]) {
        textes.push(infobulleEtiquetteDiffusion(g, { nbSignalees: 1, nbObs: 3, toutesSignalees }), infobulleEtiquetteDiffusion(g, { nbSignalees: 840, nbObs: 1674, toutesSignalees }))
      }
    }
    for (const t of textes) {
      expect(t, t).not.toMatch(MOTS_INTERDITS_DIFFUSION)
      expect(t, t).not.toMatch(/—/)
    }
  })
})
