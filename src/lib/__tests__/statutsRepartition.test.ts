// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s4` (T2) — module pur de composition du bloc
 * « Répartition Liste rouge » de la fiche taxon.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  construireRepartitionLr,
  codesLrMarques,
  estCodeEvalue,
  LR_CODES_SANS_EVALUATION,
  type RepartitionLr,
} from '../statutsRepartition'
import type { TaxonStatutCubeEspece } from '@/types/fiche-taxon'

/** Ligne de cube minimale — `cd_ref_sp` explicite à chaque appel (c'est le sujet). */
function esp(
  cd_ref: string,
  lrCode: string | null,
  cd_ref_sp?: string | null,
): TaxonStatutCubeEspece {
  return { cd_ref, cd_ref_sp, group2_inpn: null, lrCode, protege: false, znieff: false, annees: [] }
}

/** Raccourci de lecture : `{ EN: 3, VU: 9, … }` depuis les lignes produites. */
function parCode(r: RepartitionLr): Record<string, number> {
  return Object.fromEntries(r.lignes.map((l) => [l.code, l.nbEspeces]))
}

describe('S4/T2 — dénominateur et repli d\'espèce (AC5, INV-004)', () => {
  // ⚠️ LE VERROU D'AC5, écrit en toutes lettres dans la story : « fixture avec une sous-espèce
  // ET son espèce parente toutes deux VU ⇒ nbEspecesVU === 1 et dénominateur === 1 ».
  // Sans lui, la story passe verte avec le sur-comptage de +18,4 % déjà payé une fois — la
  // garde statique d'INV-004 n'interdit QUE `cd_ref_sp ?? cd_ref`, elle n'IMPOSE pas le helper.
  //
  // Mutation de contrôle : keyer sur `e.cd_ref` ⇒ `{ VU: 2 }` et `nbPresentes: 2` ⇒ rouge deux fois.
  it('AC5 — sous-espèce + espèce parente toutes deux VU ⇒ 1 espèce au numérateur ET au dénominateur', () => {
    const cube = [esp('60585', 'VU', '60585'), esp('99999', 'VU', '60585')]
    const r = construireRepartitionLr(cube)
    expect(parCode(r).VU).toBe(1)
    expect(r.nbPresentes).toBe(1)
    expect(r.nbEvaluees).toBe(1)
  })

  // Piège n°1 de la story, décision de la question 7 : « on garde le plus grave ».
  // Mesuré sur une base réelle : 56 grappes divergentes parmi les taxons observés.
  it('piège n°1 — grappe divergente (parente LC, sous-espèce EN) ⇒ UNE espèce, comptée EN', () => {
    const cube = [esp('60585', 'LC', '60585'), esp('99999', 'EN', '60585')]
    const r = construireRepartitionLr(cube)
    expect(parCode(r)).toEqual({ EN: 1 })
    expect(r.nbPresentes).toBe(1)
  })

  it('le plus grave ne dépend PAS de l\'ordre d\'arrivée (les deux permutations)', () => {
    const a = construireRepartitionLr([esp('1', 'LC', 'X'), esp('2', 'CR', 'X')])
    const b = construireRepartitionLr([esp('2', 'CR', 'X'), esp('1', 'LC', 'X')])
    expect(a).toEqual(b)
    expect(parCode(a)).toEqual({ CR: 1 })
  })

  // C1 : `RE`/`EX`/`EW`/`CR*` passent DEVANT toute catégorie de menace. Une grappe
  // « parente RE + sous-espèce CR » doit sortir RE, pas CR.
  it('gravité C1 — une espèce disparue l\'emporte sur une espèce en danger critique', () => {
    const r = construireRepartitionLr([esp('1', 'CR', 'X'), esp('2', 'RE', 'X')])
    expect(parCode(r)).toEqual({ RE: 1 })
  })

  // INV-004, état `null` : un genre observé n'est PAS une espèce — ni au numérateur, ni au
  // dénominateur. L'inclure gonflerait « sur N présentes » d'un taxon qui n'en est pas une.
  it('INV-004 — `cd_ref_sp: null` (genre, famille) EXCLU du numérateur comme du dénominateur', () => {
    const cube = [esp('1', 'VU', '1'), esp('77777', 'EN', null)]
    const r = construireRepartitionLr(cube)
    expect(parCode(r)).toEqual({ VU: 1 })
    expect(r.nbPresentes).toBe(1)
  })

  // INV-004, état `undefined` : un feed antérieur à 20-2 doit continuer de compter, sinon le
  // bloc affiche « 0 espèce » à un tenant dont la VM est en retard — l'erreur symétrique.
  it('INV-004 — `cd_ref_sp` ABSENT ⇒ repli gracieux sur `cd_ref` (jamais 0 espèce)', () => {
    const r = construireRepartitionLr([esp('1', 'VU'), esp('2', 'LC')])
    expect(r.nbPresentes).toBe(2)
    expect(parCode(r)).toEqual({ VU: 1, LC: 1 })
  })
})

describe('S4/T2 — évalué / non évalué (AC3, AC4)', () => {
  it('AC3 — les pourcentages sont ceux de l\'ÉVALUÉ, pas du présent', () => {
    // 3 évaluées (VU, VU, LC) sur 5 présentes ⇒ VU = 2/3 = 66,7 %, pas 2/5.
    const cube = [
      esp('1', 'VU', '1'), esp('2', 'VU', '2'), esp('3', 'LC', '3'),
      esp('4', null, '4'), esp('5', 'NE', '5'),
    ]
    const r = construireRepartitionLr(cube)
    expect(r.nbPresentes).toBe(5)
    expect(r.nbEvaluees).toBe(3)
    expect(r.nbNonEvaluees).toBe(2)
    expect(r.lignes.find((l) => l.code === 'VU')!.pourcentage).toBeCloseTo(66.7, 1)
  })

  it('`NA` et `NE` comptent comme NON évaluées (décision D2 — pas une évaluation de risque)', () => {
    expect(LR_CODES_SANS_EVALUATION.has('NA')).toBe(true)
    expect(LR_CODES_SANS_EVALUATION.has('NE')).toBe(true)
    expect(estCodeEvalue('NA')).toBe(false)
    expect(estCodeEvalue(null)).toBe(false)
    expect(estCodeEvalue('DD')).toBe(true) // examinée, mais données insuffisantes : ÉVALUÉE
    const r = construireRepartitionLr([esp('1', 'NA', '1'), esp('2', 'DD', '2')])
    expect(r.nbEvaluees).toBe(1)
    expect(r.nbNonEvaluees).toBe(1)
    expect(parCode(r)).toEqual({ DD: 1 })
  })

  it('AC4 — la ligne « Non évaluées » existe MÊME À 0 (zéro non-évaluée est une information)', () => {
    const r = construireRepartitionLr([esp('1', 'VU', '1')])
    expect(r.nbNonEvaluees).toBe(0)
    // Elle n'entre PAS dans les pourcentages : la somme des lignes fait 100 % de l'évalué.
    expect(r.lignes.reduce((s, l) => s + l.pourcentage, 0)).toBeCloseTo(100, 5)
  })

  it('AUCUNE espèce évaluée ⇒ zéro ligne, dénominateur d\'évaluation à 0, pas de division par zéro', () => {
    const r = construireRepartitionLr([esp('1', null, '1'), esp('2', 'NE', '2')])
    expect(r.lignes).toEqual([])
    expect(r.nbEvaluees).toBe(0)
    expect(r.nbNonEvaluees).toBe(2)
    expect(r.nbPresentes).toBe(2)
  })

  it('cube vide ⇒ tout à zéro, aucune ligne (le bloc décidera de ne pas se rendre)', () => {
    const r = construireRepartitionLr([])
    expect(r).toEqual({ nbPresentes: 0, nbEvaluees: 0, nbNonEvaluees: 0, lignes: [] })
  })
})

describe('S4/T2 — ordre et contenu des lignes', () => {
  // « ORDRE PAR RANG UICN, jamais par effectif : le tri par valeur ferait danser les lignes à
  // chaque changement de filtre, et on cliquerait sur autre chose que ce qu'on visait. »
  it('ordre par GRAVITÉ UICN décroissante, jamais par effectif', () => {
    const cube = [
      esp('1', 'LC', '1'), esp('2', 'LC', '2'), esp('3', 'LC', '3'), esp('4', 'LC', '4'),
      esp('5', 'EN', '5'),
      esp('6', 'NT', '6'), esp('7', 'NT', '7'),
      esp('8', 'RE', '8'),
    ]
    const r = construireRepartitionLr(cube)
    expect(r.lignes.map((l) => l.code)).toEqual(['RE', 'EN', 'NT', 'LC'])
  })

  it('seules les catégories PRÉSENTES sont rendues (pas 11 lignes dont 7 à zéro)', () => {
    const r = construireRepartitionLr([esp('1', 'VU', '1')])
    expect(r.lignes.map((l) => l.code)).toEqual(['VU'])
  })

  it('chaque ligne porte son libellé UICN, sa couleur et son effectif', () => {
    const l = construireRepartitionLr([esp('1', 'EN', '1')]).lignes[0]
    expect(l.code).toBe('EN')
    expect(l.label).toBe('En danger')
    expect(l.couleur).toMatch(/^#/)
    expect(l.nbEspeces).toBe(1)
    expect(l.pourcentage).toBe(100)
  })

  // Un code hors table (Liste rouge locale d'un autre tenant, `LRW` wallonne d'Epic 20…) ne doit
  // ni disparaître ni crasher : il se range en QUEUE et affiche son code brut. Le faire
  // disparaître rejouerait le trou muet de `LR_BAR_ORDER` corrigé en C1.
  it('code inconnu de la table de gravité : conservé, libellé = code brut, rangé en QUEUE', () => {
    const r = construireRepartitionLr([esp('1', 'ZZZ', '1'), esp('2', 'LC', '2')])
    expect(r.lignes.map((l) => l.code)).toEqual(['LC', 'ZZZ'])
    expect(r.lignes.find((l) => l.code === 'ZZZ')!.label).toBe('ZZZ')
  })

  it('la casse du code source ne crée pas deux catégories', () => {
    const r = construireRepartitionLr([esp('1', 'vu', '1'), esp('2', 'VU', '2')])
    expect(r.lignes.map((l) => l.code)).toEqual(['VU'])
    expect(r.lignes[0].nbEspeces).toBe(2)
  })

  it('un code vide ou en blanc est traité comme une ABSENCE de statut, pas comme une catégorie', () => {
    const r = construireRepartitionLr([esp('1', '  ', '1'), esp('2', '', '2')])
    expect(r.lignes).toEqual([])
    expect(r.nbNonEvaluees).toBe(2)
  })
})

describe('S4/T2 — codesLrMarques (projection de l\'axe vers les codes à marquer)', () => {
  it('clé COURTE (celle qu\'émet tout clic de graphique) ⇒ son code', () => {
    expect(codesLrMarques('VU')).toEqual(['VU'])
  })

  it('clé LONGUE à portée nommée (S2) ⇒ sa catégorie, pas la clé', () => {
    expect(codesLrMarques('LRN|TERFXFR|VU')).toEqual(['VU'])
  })

  it('axe MULTI ⇒ codes dédoublonnés, ordre d\'apparition préservé', () => {
    expect(codesLrMarques(['LRN|TERFXFR|VU', 'EN', 'LRR|INSEER32|VU'])).toEqual(['VU', 'EN'])
  })

  // Le pire bug de surlignage (18-31), par l'autre porte : une valeur active introuvable
  // atténuerait TOUTES les lignes, y compris celle que le visiteur regarde.
  it('sentinelle « sans statut LR » ⇒ AUCUN code (jamais toutes les lignes atténuées)', () => {
    expect(codesLrMarques('aucun')).toEqual([])
  })

  it('libellé déjà résolu, valeur vide, null, undefined ⇒ aucun code (idempotence 18-31)', () => {
    expect(codesLrMarques('Vulnérable')).toEqual([])
    expect(codesLrMarques('')).toEqual([])
    expect(codesLrMarques(null)).toEqual([])
    expect(codesLrMarques(undefined)).toEqual([])
    expect(codesLrMarques([])).toEqual([])
  })
})

// ─── Revue adverse — le repli de GRAPPE (sous-espèce ⇄ espèce parente) ────────────────────
//
// Les trois cas ci-dessous ne sont atteignables QUE par une grappe (≥ 2 `cd_ref` sous un même
// `cd_ref_sp`) : sur un taxon mono-`cd_ref`, aucun arbitrage n'a lieu. C'est exactement l'angle
// mort dans lequel les deux fautes s'étaient logées.
describe('S4/T2 — arbitrage de grappe (revue adverse)', () => {
  // ⛔ `lrSeverityRank` rend `+Infinity` pour un code HORS TABLE, alors que `NA`/`NE` valent 10 :
  // sur la seule gravité, un code de Liste rouge LOCALE (`LRW` wallonne, listes du territoire
  // franco-belge d'Epic 20) PERDAIT contre « non applicable ». L'espèce basculait alors dans
  // « Non évaluées » et sa catégorie DISPARAISSAIT du tableau — le trou muet de `LR_BAR_ORDER`
  // que C1 a payé, et l'inverse littéral de ce que promet le commentaire de l'ordre
  // (« un code hors table se range en QUEUE sans disparaître »).
  it('un code hors table BAT `NA`/`NE` : une évaluation locale ne devient jamais « non évaluée »', () => {
    const r = construireRepartitionLr([esp('parent', 'NA', 'sp1'), esp('sousesp', 'LRW-xyz', 'sp1')])
    expect(parCode(r)).toEqual({ 'LRW-XYZ': 1 })
    expect(r.nbEvaluees).toBe(1)
    expect(r.nbNonEvaluees).toBe(0)
  })

  // Le tri final des lignes porte un tie-break alphabétique « pour que deux codes de même rang ne
  // dépendent pas de l'ordre d'arrivée, c'est-à-dire du plan PostgreSQL ». La réduction de grappe
  // l'avait oublié : à rang ÉGAL, le premier ARRIVÉ gagnait. Troisième volet d'INV-007
  // (`cleDepartage`), un cran plus bas — un `VACUUM` pouvait changer le libellé affiché sans
  // qu'une ligne ait bougé en base.
  it('deux codes de rang ÉGAL se départagent alphabétiquement, jamais par ordre d\'arrivée', () => {
    const ordreA = construireRepartitionLr([esp('a', 'NE', 'sp1'), esp('b', 'NA', 'sp1')])
    const ordreB = construireRepartitionLr([esp('b', 'NA', 'sp1'), esp('a', 'NE', 'sp1')])
    expect(ordreA).toEqual(ordreB)
  })

  // ⚠️ Deux codes hors table valent tous deux `+Infinity`, et `Infinity - Infinity` vaut `NaN` —
  // dont toute comparaison est `false`. Une implémentation par SOUSTRACTION sautait le départage
  // en silence sur le cas même qu'il existe pour couvrir.
  it('deux codes INCONNUS (rang `+Infinity` des deux côtés) se départagent quand même', () => {
    const ordreA = construireRepartitionLr([esp('a', 'ZZZ', 'sp1'), esp('b', 'AAA', 'sp1')])
    const ordreB = construireRepartitionLr([esp('b', 'AAA', 'sp1'), esp('a', 'ZZZ', 'sp1')])
    expect(ordreA).toEqual(ordreB)
    expect(parCode(ordreA)).toEqual({ AAA: 1 })
  })
})

describe('S4/T2 — pureté du module', () => {
  // Même discipline que `statutsBloc.ts` (S3) : ce module est consommé par un Client Component,
  // il ne doit tirer NI `pool`, NI React, NI une route. Un import de `db` ferait éclater le
  // bundle client à la première importation transitive, et le test de rendu resterait vert.
  it('aucun import interdit (pg / db / React / next)', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/statutsRepartition.ts'), 'utf8')
    expect(src).not.toMatch(/from\s+['"](pg|@\/lib\/db|react|next\/)/)
  })
})
