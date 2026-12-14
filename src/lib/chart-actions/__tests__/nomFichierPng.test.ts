// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-export-png-3-nom-de-fichier` (AC1, D1/D3/D5) : le nom d'un PNG dit ses filtres.
 *
 * Retour du 2026-10-12 : `Observations-par-annee-Mammalia.png`, exporté sous filtres,
 * ne disait aucun filtre ; deux exports du même graphique sous des filtres différents portaient
 * le même nom, et le système renommait le second en `(1)`.
 */
import { describe, it, expect } from 'vitest'
import { nomFichierPng, PLAFOND_NOM_FICHIER_PNG } from '../nomFichierPng'

const TITRE = 'Observations par année' // → `Observations-par-annee` (22 caractères)
const SUJET = 'Mammifères' // → `Mammiferes` ; base `Observations-par-annee-Mammiferes` = 33
const BASE = 'Observations-par-annee-Mammiferes'

const sansExtension = (nom: string) => nom.replace(/\.png$/, '')
const jeton = (n: number, c = 'x') => c.repeat(n)

describe('nomFichierPng (D1) : forme', () => {
  it('aucun filtre : titre et sujet seuls', () => {
    expect(nomFichierPng({ title: TITRE, subjectName: SUJET })).toBe('Observations-par-annee-Mammiferes.png')
    expect(nomFichierPng({ title: TITRE, subjectName: SUJET, filenameTokens: [] })).toBe(
      'Observations-par-annee-Mammiferes.png',
    )
  })

  it('sujet absent : repli sur `export`, comme avant la story', () => {
    expect(nomFichierPng({ title: TITRE, subjectName: '' })).toBe('Observations-par-annee-export.png')
  })

  it('capture fiche (AC3) : jetons dans l’ordre des pastilles, chacun normalisé', () => {
    expect(
      nomFichierPng({ title: TITRE, subjectName: SUJET, filenameTokens: ['2000-2020', 'LC', 'ZNIEFF dét.'] }),
    ).toBe('Observations-par-annee-Mammiferes-2000-2020-LC-ZNIEFF-det.png')
  })

  it('capture territoire (AC3)', () => {
    expect(
      nomFichierPng({
        title: TITRE,
        subjectName: 'PNR Baie de Somme Picardie Maritime',
        filenameTokens: ['Mammifères', 'LC', 'Déterminante ZNIEFF', '2000-2020'],
      }),
    ).toBe('Observations-par-annee-PNR-Baie-de-Somme-Picardie-Maritime-Mammiferes-LC-Determinante-ZNIEFF-2000-2020.png')
  })

  it('un jeton vide après normalisation ne laisse ni tiret double ni compte', () => {
    expect(nomFichierPng({ title: TITRE, subjectName: SUJET, filenameTokens: ['—', 'LC', ' '] })).toBe(
      `${BASE}-LC.png`,
    )
  })
})

describe('nomFichierPng (D3) : plafond de 150 caractères avant `.png`', () => {
  it('le plafond vaut 150', () => {
    expect(PLAFOND_NOM_FICHIER_PNG).toBe(150)
  })

  it('tout tient : aucun suffixe', () => {
    // 33 + 5 × 21 = 138
    const nom = nomFichierPng({ title: TITRE, subjectName: SUJET, filenameTokens: Array(5).fill(jeton(20)) })
    expect(nom).toBe(`${BASE}${`-${jeton(20)}`.repeat(5)}.png`)
  })

  it('un jeton abandonné : suffixe `-1filtre`, au singulier', () => {
    // 5 jetons = 138, le 6ᵉ porterait à 159 ; 138 + `-1filtre` (8) = 146.
    const nom = nomFichierPng({ title: TITRE, subjectName: SUJET, filenameTokens: Array(6).fill(jeton(20)) })
    expect(nom).toBe(`${BASE}${`-${jeton(20)}`.repeat(5)}-1filtre.png`)
    expect(sansExtension(nom).length).toBeLessThanOrEqual(150)
  })

  it('trois jetons abandonnés : suffixe `-3filtres`, au pluriel', () => {
    const nom = nomFichierPng({ title: TITRE, subjectName: SUJET, filenameTokens: Array(8).fill(jeton(20)) })
    expect(nom).toBe(`${BASE}${`-${jeton(20)}`.repeat(5)}-3filtres.png`)
    expect(sansExtension(nom).length).toBeLessThanOrEqual(150)
  })

  it('un jeton qui ne tient pas fait abandonner tous les suivants, même courts', () => {
    // 4 × 21 = 117 ; un jeton de 40 ne tient pas ; `LC` derrière lui est abandonné aussi.
    const nom = nomFichierPng({
      title: TITRE,
      subjectName: SUJET,
      filenameTokens: [...Array(4).fill(jeton(20)), jeton(40), 'LC'],
    })
    expect(nom).toBe(`${BASE}${`-${jeton(20)}`.repeat(4)}-2filtres.png`)
  })

  it('le suffixe fait abandonner un jeton de plus, et le compte suit', () => {
    // 4 × 21 = 117, + un jeton de 30 = 148 : il tient seul, mais `-1filtre` porterait à 156.
    // On l'abandonne : 117 + `-2filtres` (9) = 126.
    const nom = nomFichierPng({
      title: TITRE,
      subjectName: SUJET,
      filenameTokens: [...Array(4).fill(jeton(20)), jeton(30, 'y'), 'LC'],
    })
    expect(nom).toBe(`${BASE}${`-${jeton(20)}`.repeat(4)}-2filtres.png`)
    expect(sansExtension(nom).length).toBeLessThanOrEqual(150)
  })

  it('exactement 150 caractères : le nom passe tel quel', () => {
    // 33 + 4 × 21 = 117 ; un dernier jeton de 32 : 117 + 33 = 150.
    const nom = nomFichierPng({
      title: TITRE,
      subjectName: SUJET,
      filenameTokens: [...Array(4).fill(jeton(20)), jeton(32)],
    })
    expect(sansExtension(nom).length).toBe(150)
    expect(nom.endsWith(`-${jeton(32)}.png`)).toBe(true)
  })

  it('titre et sujet déjà longs : jamais coupés, les jetons cèdent tous', () => {
    const titre = jeton(100, 't')
    const sujet = jeton(60, 's')
    expect(nomFichierPng({ title: titre, subjectName: sujet })).toBe(`${titre}-${sujet}.png`)
    expect(nomFichierPng({ title: titre, subjectName: sujet, filenameTokens: ['LC', '2000-2020'] })).toBe(
      `${titre}-${sujet}-2filtres.png`,
    )
  })
})
