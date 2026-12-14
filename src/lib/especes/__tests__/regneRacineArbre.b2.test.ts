// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC07 de B2 (`backlog-perf-catalogue-poids-mort-et-barre-oblique`) — ⛔ POINT D'ARRÊT.
 *
 * ## Pourquoi ce fichier existe
 *
 * La ligne B2 du cadrage demandait de retirer `regne` du payload du catalogue, au motif
 * qu'il ne porte « qu'une valeur distincte ». **D1 refuse**, et ce test est la forme
 * exécutable du refus. Deux raisons indépendantes, chacune suffisante :
 *
 *  1. « Une valeur distincte » est une propriété du RÉGLAGE DE CE TENANT, pas du champ :
 *     la VM d'une base réelle porte **trois** règnes (`Animalia` 11 332 lignes, `Plantae` 6,
 *     `Fungi` 2), et c'est `admin_config['perimetre_regnes'] = {"regnes":["Animalia"]}`
 *     qui en retire deux. Le champ qui IMPLÉMENTE la restriction était déclaré mort
 *     PARCE QUE la restriction avait été appliquée. AuRA et Couesnon sont des instances
 *     **flore**, servies par le même code.
 *  2. Le champ a **dix lecteurs de production**, dont la racine de l'arbre du vivant.
 *
 * ⛔ **Et cinq de ces dix lectures se font par INDEXATION DYNAMIQUE** (`e[nameCol]`,
 * `row[nameCol]`, `e[col]`) : un `grep e.regne` ne les voit pas. Un développeur qui
 * retirerait le champ et chercherait la casse par recherche textuelle **ne la trouverait
 * pas** — c'est la figure que B11 et BAS-1bis ont payée deux fois. D'où un test qui
 * exerce le COMPORTEMENT des trois surfaces, jamais la présence d'un littéral.
 *
 * ## Ce qu'il couvre, et comment il est rendu mordant
 *
 * Chaque cas est joué DEUX fois : sur un catalogue normal (l'attendu), puis sur le même
 * catalogue **privé de `regne`** (le coût du retrait, mesuré au lieu d'être supposé).
 * Sans ce second volet, les assertions passeraient sur n'importe quelle implémentation.
 *
 * ⚠️ Le poids réellement en jeu, pour que personne n'ait à le redécouvrir : `regne` pèse
 * **215 308 octets décodés** mais **≈ 1 116 octets transférés** (0,22 % de la route) — un
 * champ à une seule valeur distincte est le champ que la compression annule. On casserait
 * l'arbre du vivant pour un kilooctet. Le bon remède des 215 Ko décodés est le dictionnaire
 * des sept colonnes de classification (story B4), pas le retrait.
 */
import { describe, it, expect } from 'vitest'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { buildTreeSource } from '@/components/especes/treeSourceAdapter'
import { buildTaxoTree } from '@/lib/especes/buildTaxoTree'
import { taxonPathFromActiveNode } from '@/lib/taxonPath'
import type { ActiveNode } from '@/store/slices/types'

const espece = (over: Partial<EspeceCatalogue> & { cd_ref: number }): EspeceCatalogue => ({
  nom_valide: 'Lutra lutra',
  nom_vern: "Loutre d'Europe",
  group1_inpn: 'Vertébrés',
  group2_inpn: 'Mammifères',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Carnivora',
  famille: 'Mustelidae',
  cd_ref_regne: 183716,
  cd_ref_phylum: 186212,
  cd_ref_classe: 186213,
  cd_ref_ordre: 186214,
  cd_ref_famille: 186215,
  nb_obs: 100,
  nb_communes: 10,
  ...over,
})

/** Deux règnes — l'état d'une instance à périmètre LIBRE, et celui de toute instance flore. */
const CATALOGUE: EspeceCatalogue[] = [
  espece({ cd_ref: 60630 }),
  espece({
    cd_ref: 9101,
    nom_valide: 'Rosa canina',
    nom_vern: null,
    group1_inpn: 'Trachéophytes',
    group2_inpn: 'Angiospermes',
    regne: 'Plantae',
    phylum: 'Tracheophyta',
    classe: 'Magnoliopsida',
    ordre: 'Rosales',
    famille: 'Rosaceae',
    cd_ref_regne: 187079,
    cd_ref_phylum: 187080,
    cd_ref_classe: 187081,
    cd_ref_ordre: 187082,
    cd_ref_famille: 187083,
  }),
]

/** Le catalogue tel qu'il arriverait si la clé `regne` quittait le payload. */
const SANS_REGNE = CATALOGUE.map(({ regne: _regne, ...reste }) => reste) as unknown as EspeceCatalogue[]

describe('AC07 — l’arbre du vivant garde sa RACINE', () => {
  const racinesDe = (catalogue: EspeceCatalogue[]): string[] => {
    const { speciesData, observedCdRefs } = buildTreeSource(catalogue)
    return buildTaxoTree(speciesData, observedCdRefs)?.children?.map((n) => n.name) ?? []
  }

  it('le premier niveau de l’arbre est peuplé des règnes', () => {
    expect(racinesDe(CATALOGUE)).toEqual(expect.arrayContaining(['Animalia', 'Plantae']))
  })

  it('⛔ sans la clé `regne`, le premier niveau montre les PHYLUMS — le rang est perdu, pas la branche', () => {
    // ⚠️ Story `backlog-rangs-taxo-compaction-trou-mobile` : l'effet d'une clé `regne`
    // manquante a CHANGÉ DE NATURE. Avant, les deux règnes fusionnaient dans un bucket
    // unique — l'arbre perdait un niveau ET la distinction entre ses branches. Désormais la
    // chaîne se raccourcit : chaque taxon remonte à son premier rang renseigné, donc les
    // deux branches restent SÉPARÉES, un cran plus haut.
    //
    // ⛔ La conclusion de B2 est INCHANGÉE et reste la raison d'être de ce fichier : le
    // payload DOIT porter `regne`, sans quoi l'arbre n'a plus de racine taxonomique et le
    // bouton « Ouvrir la fiche » du règne perd sa cible (cas suivant). Ce qui change, c'est
    // que la panne est désormais moins destructrice — elle reste une panne.
    const racines = racinesDe(SANS_REGNE)
    expect(racines).not.toContain('Animalia')
    expect(racines).not.toContain('Plantae')
    expect(new Set(racines).size).toBeGreaterThan(1)
  })

  it('le bouton « Ouvrir la fiche » du nœud règne a sa cible (`regne:<nom>` → cd_ref)', () => {
    const { cdRefByNode } = buildTreeSource(CATALOGUE)
    expect(cdRefByNode.get('regne:Animalia')).toBe(183716)
    expect(cdRefByNode.get('regne:Plantae')).toBe(187079)
  })

  it('⛔ sans la clé `regne`, la cible disparaît — et `cd_ref_regne`, lui, est toujours là', () => {
    const { cdRefByNode } = buildTreeSource(SANS_REGNE)
    expect(cdRefByNode.has('regne:Animalia')).toBe(false)
    // ⚠️ La preuve que c'est bien le NOM qui manque, pas l'identifiant : retirer `regne`
    // en gardant `cd_ref_regne` ne sauve rien, la clé du nœud est bâtie sur le nom.
    expect(cdRefByNode.get('phylum:Chordata')).toBe(186212)
  })
})

describe('AC07 — le fil d’Ariane garde son PREMIER SEGMENT', () => {
  const actif: ActiveNode = {
    rang: 'espece',
    cdRef: CATALOGUE[0].cd_ref,
    nom: 'Lutra lutra',
    espece: CATALOGUE[0],
  }

  it('le chemin descend Vivant → Animalia → Chordata → …', () => {
    const segments = taxonPathFromActiveNode(actif, CATALOGUE)
    expect(segments.map((s) => s.nom).slice(0, 3)).toEqual(['Vivant', 'Animalia', 'Chordata'])
  })

  it('⛔ sans la clé `regne`, le fil saute directement au phylum', () => {
    const sans = { ...actif, espece: SANS_REGNE[0] }
    const segments = taxonPathFromActiveNode(sans, SANS_REGNE)
    expect(segments.map((s) => s.nom).slice(0, 3)).toEqual(['Vivant', 'Chordata', 'Mammalia'])
  })
})

describe('AC07 — le menu « Tous les règnes » garde ses OPTIONS', () => {
  /**
   * ⚠️ Reproduit la dérivation d'options de `FiltresTaxoDropdowns` (lecture par indexation
   * dynamique `e[col]`), sans monter le composant : il tire son catalogue d'un hook et son
   * état d'un store, et ce test-ci porte sur la DONNÉE, pas sur le rendu.
   */
  const optionsDe = (catalogue: EspeceCatalogue[], col: keyof EspeceCatalogue) => {
    const set = new Set<string>()
    catalogue.forEach((e) => {
      const v = e[col]
      if (typeof v === 'string' && v) set.add(v)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'))
  }

  it('deux règnes en catalogue ⇒ deux options', () => {
    expect(optionsDe(CATALOGUE, 'regne')).toEqual(['Animalia', 'Plantae'])
  })

  it('⛔ sans la clé `regne`, le menu est VIDE — et les autres menus, eux, sont intacts', () => {
    expect(optionsDe(SANS_REGNE, 'regne')).toEqual([])
    expect(optionsDe(SANS_REGNE, 'classe')).toEqual(['Magnoliopsida', 'Mammalia'])
  })
})
