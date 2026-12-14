// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-patrimoniale-definition-instance` (AC7) : aucun texte public n'énumère plus les
 * catégories en dur. La phrase de méthode et le libellé de la pastille se génèrent depuis la
 * définition RÉSOLUE de l'instance.
 */
import { describe, it, expect } from 'vitest'
import { DEFINITION_PATRIMONIALE_DEFAUT, type DefinitionPatrimoniale } from '../patrimoniale'
import { phraseColonnesLr, phraseMethodePatrimoniale, resumeDefinitionPatrimoniale } from '../patrimonialeTexte'

const def = (codes: string[], protection = true): DefinitionPatrimoniale => ({ categoriesLr: new Set(codes), protection })

describe('phraseMethodePatrimoniale', () => {
  it('défaut : menaces dans l’ordre de gravité, puis les disparues regroupées, puis la protection', () => {
    expect(phraseMethodePatrimoniale(DEFINITION_PATRIMONIALE_DEFAUT)).toBe(
      'Sont retenues les espèces classées CR, EN, VU, NT ou disparues (EX, EW, RE, CR*) dans la Liste rouge qui fait ' +
        'foi sur cet observatoire, et les espèces protégées.'
    )
  })

  it('suit le réglage : NT décochée, la phrase change', () => {
    expect(phraseMethodePatrimoniale(def(['CR', 'EN', 'VU', 'RE']))).toBe(
      'Sont retenues les espèces classées CR, EN, VU ou disparues (RE) dans la Liste rouge qui fait foi sur cet ' +
        'observatoire, et les espèces protégées.'
    )
  })

  it('l’ordre est celui de la gravité, pas celui du stockage', () => {
    expect(phraseMethodePatrimoniale(def(['VU', 'DD', 'CR'], false))).toBe(
      'Sont retenues les espèces classées CR, VU ou DD dans la Liste rouge qui fait foi sur cet observatoire. ' +
        'La protection seule ne suffit pas.'
    )
  })

  it('disparues seules', () => {
    expect(phraseMethodePatrimoniale(def(['RE'], false))).toBe(
      'Sont retenues les espèces disparues (RE) dans la Liste rouge qui fait foi sur cet observatoire. ' +
        'La protection seule ne suffit pas.'
    )
  })

  it('aucune catégorie : seule la protection compte', () => {
    expect(phraseMethodePatrimoniale(def([]))).toBe(
      'Sont retenues les espèces protégées. La Liste rouge n’entre pas dans la définition.'
    )
  })

  it('rien de retenu : la phrase le dit', () => {
    expect(phraseMethodePatrimoniale(def([], false))).toBe(
      'Aucune catégorie de Liste rouge n’est retenue, ni la protection : aucune espèce n’est patrimoniale sur cet observatoire.'
    )
  })
})

describe('resumeDefinitionPatrimoniale (pastille de l’accueil Espèce)', () => {
  it('défaut', () => {
    expect(resumeDefinitionPatrimoniale(DEFINITION_PATRIMONIALE_DEFAUT)).toBe(
      'Liste rouge CR, EN, VU, NT ou disparue (EX, EW, RE, CR*), ou protégée'
    )
  })

  it('sans protection, sans disparues', () => {
    expect(resumeDefinitionPatrimoniale(def(['CR', 'EN'], false))).toBe('Liste rouge CR ou EN')
  })

  it('protection seule', () => {
    expect(resumeDefinitionPatrimoniale(def([]))).toBe('protégée')
  })

  it('rien de retenu', () => {
    expect(resumeDefinitionPatrimoniale(def([], false))).toBe('aucune catégorie retenue')
  })
})

// Story `backlog-liste-patrimoniale-colonnes-lr` (AC8) : la phrase qui dit ce que montrent les
// colonnes de Listes rouges, et ce qu'elles ne changent pas. Amendée le 2026-10-11 : elles trient.
describe('phraseColonnesLr', () => {
  const col = (libelle: string) => ({ cle: 'LRN|TERFXFR', libelle })

  it('sans colonne : aucune phrase', () => {
    expect(phraseColonnesLr([])).toBeNull()
  })

  it('une colonne : au singulier', () => {
    expect(phraseColonnesLr([col('Liste rouge Hauts-de-France')])).toBe(
      'La colonne Liste rouge Hauts-de-France montre le statut de chaque espèce dans cette liste et trie le tableau ; la sélection des espèces suit toujours la Liste rouge qui fait foi sur cet observatoire.'
    )
  })

  it('plusieurs colonnes : nommées dans l’ordre, au pluriel', () => {
    expect(
      phraseColonnesLr([col('Liste rouge Hauts-de-France'), col('Liste rouge France métropolitaine')])
    ).toBe(
      'Les colonnes Liste rouge Hauts-de-France et Liste rouge France métropolitaine montrent le statut de chaque espèce dans ces listes, le tableau est trié sur la première ; la sélection des espèces suit toujours la Liste rouge qui fait foi sur cet observatoire.'
    )
    expect(phraseColonnesLr([col('A'), col('B'), col('C')])).toMatch(/^Les colonnes A, B et C montrent/)
  })

  it('aucun tiret cadratin', () => {
    expect(phraseColonnesLr([col('A'), col('B')])).not.toContain('—')
  })
})
