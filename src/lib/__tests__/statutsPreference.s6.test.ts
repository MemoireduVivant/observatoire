// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s6` (T4) — la **préférence de Liste rouge** dans la sélection UNIQUE.
 *
 * ⚠️ Ce que ces tests protègent n'est pas « la pastille » : c'est le verdict partagé par la
 * pastille des cards, le badge de la fiche, les cubes statuts du taxon et l'axe de filtre
 * `listeRouge`. Une préférence appliquée à une seule de ces surfaces rejouerait la divergence
 * card ↔ fiche que `backlog-statuts-c2` a mesurée à 111 espèces (INV-007).
 */
import { describe, it, expect } from 'vitest'
import { classifyStatuts, piluleLrFromBdcRows } from '@/lib/especeStatuts'
import type { EspeceStatutBdc } from '@/types/fiche-espece'

const ligne = (
  cd_type_statut: string,
  cd_sig: string | null,
  code_statut: string
): EspeceStatutBdc => ({
  cd_type_statut,
  cd_sig,
  code_statut,
  label_statut: code_statut,
  lb_type_statut: `Liste rouge ${cd_type_statut}`,
  regroupement_type: 'Liste rouge',
})

/** Cas canonique : la nationale rassure, la régionale alerte (portée > gravité, S1). */
const RASSURANTE_ET_ALERTE = [
  ligne('LRN', 'TERFXFR', 'LC'),
  ligne('LRR', 'INSEER32', 'EN'),
  ligne('LRM', 'WORLD', 'VU'),
]

describe('classifyStatuts — 3ᵉ argument (liste préférée)', () => {
  it('sans préférence, le verdict est BYTE-IDENTIQUE à avant la story', () => {
    expect(classifyStatuts(RASSURANTE_ET_ALERTE).lr?.code).toBe('LC')
    expect(classifyStatuts(RASSURANTE_ET_ALERTE, []).lr?.code).toBe('LC')
    expect(classifyStatuts(RASSURANTE_ET_ALERTE, [], null).lr?.code).toBe('LC')
  })

  it('la liste préférée passe DEVANT la portée — c’est ce que « privilégier » veut dire', () => {
    expect(classifyStatuts(RASSURANTE_ET_ALERTE, [], 'LRR|INSEER32').lr?.code).toBe('EN')
    expect(classifyStatuts(RASSURANTE_ET_ALERTE, [], 'LRM|WORLD').lr?.code).toBe('VU')
  })

  it('⚠️ la préférence bat la NATIONALE, qui vaut pourtant déjà le rang 0', () => {
    // Un rang `0` au lieu de `-1` laisserait la gravité départager les ex-aequo : la
    // préférence serait ignorée une fois sur deux, silencieusement. Ici la nationale est
    // PLUS grave que la préférée — si la préférence perd, on lit `CR`.
    const statuts = [ligne('LRN', 'TERFXFR', 'CR'), ligne('LRM', 'WORLD', 'LC')]
    expect(classifyStatuts(statuts, [], 'LRM|WORLD').lr?.code).toBe('LC')
    expect(classifyStatuts(statuts, [], null).lr?.code).toBe('CR')
  })

  it('une espèce qui ne porte PAS la liste préférée retombe intégralement sur la règle', () => {
    // Mesuré : 35 % à 82 % des cards d'une base réelle selon la liste choisie (F4). Ce n'est pas une
    // garde de bord, c'est le cas majoritaire.
    const sansRegionale = [ligne('LRN', 'TERFXFR', 'LC'), ligne('LRM', 'WORLD', 'EN')]
    expect(classifyStatuts(sansRegionale, [], 'LRR|INSEER32').lr?.code).toBe('LC')
  })

  it('à l’intérieur de la liste préférée, la gravité tranche comme avant', () => {
    const deuxDansLaPreferee = [
      ligne('LRR', 'INSEER32', 'NT'),
      ligne('LRR', 'INSEER32', 'CR'),
      ligne('LRN', 'TERFXFR', 'LC'),
    ]
    expect(classifyStatuts(deuxDansLaPreferee, [], 'LRR|INSEER32').lr?.code).toBe('CR')
  })

  it('la clé est comparée NORMALISÉE — un `cd_sig` padé par `bpchar` ne la fait pas rater', () => {
    const pade = [ligne('LRR ', 'inseer32 ', 'EN'), ligne('LRN', 'TERFXFR', 'LC')]
    expect(classifyStatuts(pade, [], 'LRR|INSEER32').lr?.code).toBe('EN')
  })

  it('une préférence qui ne désigne aucune ligne ne change rien (entrée orpheline, AC7)', () => {
    expect(classifyStatuts(RASSURANTE_ET_ALERTE, [], 'LRW|WALLONIE').lr?.code).toBe('LC')
  })

  it('la ligne retenue reste celle dont le TYPE est reporté — pas seulement son code', () => {
    // C'est le nom de la source citée, celle que l'utilisateur va aller lire (INV-007, 3ᵉ volet).
    expect(classifyStatuts(RASSURANTE_ET_ALERTE, [], 'LRM|WORLD').lr?.type).toBe('Liste rouge LRM')
  })
})

describe('piluleLrFromBdcRows — la pastille suit le MÊME verdict', () => {
  const lignesCandidates = RASSURANTE_ET_ALERTE.map((s) => ({
    cd_type_statut: s.cd_type_statut,
    cd_sig: s.cd_sig,
    code_statut: s.code_statut,
    label_statut: s.label_statut,
    lb_type_statut: s.lb_type_statut,
    regroupement_type: s.regroupement_type,
  }))

  it('sans préférence : le code et la portée d’avant la story', () => {
    const p = piluleLrFromBdcRows(lignesCandidates, [])
    expect(p.categorie).toBe('LC')
    expect(p.portee).toBe('Nationale')
  })

  it('avec préférence : le code ET la portée suivent la ligne retenue', () => {
    const p = piluleLrFromBdcRows(lignesCandidates, [], 'LRM|WORLD')
    expect(p.categorie).toBe('VU')
    expect(p.portee).toBe('Mondiale')
  })

  it('le NOMBRE de lignes Liste rouge ne bouge pas — la préférence choisit, elle ne filtre pas', () => {
    expect(piluleLrFromBdcRows(lignesCandidates, [], 'LRM|WORLD').nbStatuts).toBe(3)
    expect(piluleLrFromBdcRows(lignesCandidates, [], null).nbStatuts).toBe(3)
  })
})
