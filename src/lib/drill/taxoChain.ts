// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Réducteur PUR commun de la chaîne de drill taxonomique — fiche ↔ territoire
 * (story S6 « convergence », ADR-18Cx-01 D5).
 *
 * ## Pourquoi ce module existe
 * Avant S6, DEUX moteurs jumeaux portaient le même algorithme de drill :
 *  - `src/lib/fiches/ficheDrillLevel.ts` (riche : chaîne bornée par le rang de la fiche,
 *    terminaux par-carte, fratrie rows-based) — le moteur CIBLE ;
 *  - `src/lib/taxonomicDrilldown.ts` (territoire : 4 niveaux fixes `groupe→group2→ordre→
 *    famille`, aucune borne) — le moteur trivial.
 * Ils divergeaient silencieusement. S6 extrait ICI l'algorithme commun (réconciliation
 * VERS LE HAUT — D5 : on remonte les deux vers le modèle riche, on NE descend pas la fiche
 * vers le territoire trivial). Les deux fichiers deviennent des **adaptateurs minces** qui
 * délèguent à ce module et reprojettent leur retour legacy.
 *
 * Le **territoire = cas dégénéré** : `root = null` (racine neutre = aucune borne taxon) ⇒
 * chaîne complète. La fiche = `root = rangFiche` (la chaîne est tronquée SOUS le rang). La
 * tête de chaîne diverge (territoire = `groupe` group1_inpn ; fiche = rangs linnéens
 * `regne→phylum→classe`) mais reste un simple **préfixe** de chaîne fourni par l'adaptateur —
 * la **queue partagée** `group2→ordre→famille` est ce qui rend l'algorithme identique
 * (cf. Q1 du cadrage S6, tranché en faveur de « `root` = borne haute, chaîne = paramètre »).
 *
 * ## ⚠️ POINT DE VERROU UNIQUE (ADR-18Cx-01 D5)
 * `resolveTaxoChain` est désormais le SEUL endroit où vit l'algorithme de chaîne (troncature
 * à `root`, niveau actif le plus profond, `terminal = currentCol === terminalRang`, fratrie
 * sous le parent immédiat sans singleton artificiel). Si la stratégie de chaîne bascule un
 * jour (homonymie inter-règne, mono-groupe), ELLE change ici, une seule fois — rôle analogue
 * à `perimetreSupra()` côté SQL et à l'ancien `getFicheDrillLevel`.
 *
 * ## Garde-fou pureté (hérité de ficheDrillLevel.ts §8.1 — verrouillé par taxoChain.purity.test.ts)
 * Module PUR, déterministe, zéro I/O, zéro `window`. N'importe NI store (`@/store`/`useAppStore`),
 * NI couche query/`pg`, NI React, NI routeur, NI `fetch`, NI l'un des deux adaptateurs
 * (`ficheDrillLevel.ts`/`taxonomicDrilldown.ts`) — le sens des dépendances est : adaptateurs →
 * commun, JAMAIS l'inverse. Importable serveur ET client.
 *
 * ## AD1/CS4 — pourquoi le partage est légitime
 * AD1/CS4 interdit le couplage de **STORE** (`ficheStore` ⊅ `useAppStore`). Ce module est un
 * réducteur PUR SANS ÉTAT : le partager ne crée AUCUN couplage de store (exactement comme
 * `perimetreSupra`/`redriveSurface` sont partagés). La règle vise les stores, pas les fonctions
 * pures (ADR-18Cx-01 D5).
 */

/** Entrée du réducteur de niveau de chaîne (générique sur le type de maillon `Col`). */
export interface TaxoChainInput<Col extends string> {
  /** Chaîne taxonomique ordonnée du plus HAUT au plus PROFOND, fermée. */
  chain: readonly Col[]
  /**
   * Borne haute du drill : les maillons STRICTEMENT sous `root` sont drillables.
   *  - `null` ⇒ aucune borne (chaîne complète) — **cas dégénéré territoire** ;
   *  - `root` ∈ chaîne ⇒ chaîne tronquée sous lui (cas fiche, `root = rangFiche`) ;
   *  - `root` ∉ chaîne (≠ `null`) ⇒ chaîne drillable **vide** (rang feuille fiche
   *    `famille`/`espece`/`genre` — la chaîne sous eux est vide).
   */
  root: Col | null
  /**
   * Maillons à NE PAS retenir comme `floor` (niveau de DÉPART). La fiche passe `['group2']`
   * (le départ saute group2 = premier rang linnéen sous la borne — group2 reste un maillon
   * de chaîne, simplement jamais le point de départ). Le territoire passe `[]` (défaut).
   */
  floorSkip?: readonly Col[]
  /** Prédicat « ce maillon porte une valeur » — lit l'état de filtre côté adaptateur. */
  isActive: (col: Col) => boolean
  /**
   * Rang terminal par-carte (AC5 — porté EXPLICITEMENT par la signature : l'exception
   * espèce treemap/swarm survit à l'extraction). Optionnel : un appelant qui n'a pas besoin
   * du champ `terminal` (ex. `getFicheDrillLevel`) l'omet ⇒ `terminal` vaut toujours `false`.
   */
  terminalRang?: Col
}

/** Modèle de niveau de chaîne (sortie de `resolveTaxoChain`). */
export interface TaxoChainLevel<Col extends string> {
  /** Chaîne descendante VISIBLE = `chain` tronquée sous `root`. */
  chain: Col[]
  /** Premier cran sous la borne (départ affiché), `floorSkip` exclu. `null` ⇒ pas de descendance. */
  floor: Col | null
  /** Maillon actif le plus PROFOND (dérivé de `isActive`). `null` ⇒ plancher. */
  currentCol: Col | null
  /** Prochain cran descendant après `currentCol` (ou `floor` au plancher ; `null` ⇒ feuille). */
  nextCol: Col | null
  /** `true` ssi `currentCol` est posé ET égal à `terminalRang` (cohérent fiche ↔ territoire). */
  terminal: boolean
}

/**
 * Réducteur PUR du niveau de drill courant d'une chaîne taxonomique paramétrée.
 *
 * Extrait l'algorithme de l'ancien `getFicheDrillLevel` (moteur cible), généralisé :
 *  1. Tronque la chaîne sous `root` (cas dégénéré territoire `root=null` ⇒ chaîne complète).
 *  2. `floor` = premier maillon drillable (hors `floorSkip`).
 *  3. `currentCol` = maillon actif le plus profond (parcours du fond vers le haut).
 *  4. `nextCol` = `floor` au plancher, sinon le cran littéral suivant (`null` = feuille).
 *  5. `terminal` = `currentCol === terminalRang` (sémantique unifiée : la fiche teste son
 *     `terminalRangFor(chart)`, le territoire teste `'famille'` ; dans les deux cas le
 *     niveau ACTIF le plus profond a atteint le plafond de la carte).
 */
export function resolveTaxoChain<Col extends string>(
  input: TaxoChainInput<Col>,
): TaxoChainLevel<Col> {
  const { chain: full, root, isActive, terminalRang } = input
  const floorSkip = input.floorSkip ?? []

  // 1) Chaîne drillable = maillons STRICTEMENT sous `root`. `root=null` ⇒ chaîne complète
  //    (cas dégénéré territoire). `root` hors chaîne (≠ null) ⇒ vide (rang feuille fiche).
  const rootIdx = root === null ? -1 : full.indexOf(root)
  const chain: Col[] = root !== null && rootIdx === -1 ? [] : full.slice(rootIdx + 1)

  // 2) Floor = premier cran drillable (le départ saute les maillons `floorSkip`, ex. group2).
  const floor: Col | null = chain.find((c) => !floorSkip.includes(c)) ?? null

  // 3) currentCol = maillon actif le PLUS PROFOND (un maillon hors chaîne tronquée — orphelin
  //    ou au-dessus de la borne — n'est jamais dans `chain`, donc ignoré : borne dure).
  let currentCol: Col | null = null
  for (let i = chain.length - 1; i >= 0; i--) {
    if (isActive(chain[i])) {
      currentCol = chain[i]
      break
    }
  }

  // 4) nextCol : plancher → floor ; sinon cran suivant (`null` si currentCol est la feuille).
  let nextCol: Col | null
  if (currentCol === null) {
    nextCol = floor
  } else {
    const ci = chain.indexOf(currentCol)
    nextCol = ci >= 0 && ci + 1 < chain.length ? chain[ci + 1] : null
  }

  // 5) Terminal par-carte (AC5). `terminalRang` omis ⇒ jamais terminal.
  const terminal = currentCol !== null && terminalRang != null && currentCol === terminalRang

  return { chain, floor, currentCol, nextCol, terminal }
}

/**
 * Ligne d'ascendance MINIMALE lue pour dériver la fratrie (lecture seule, AC8). PAS un import
 * de la couche query/store : un dictionnaire partiel `maillon → valeur` (ou `null`). Les datasets
 * charts portent déjà cette ascendance dénormalisée ; l'adaptateur mappe ses colonnes
 * (ex. `group2_inpn → group2`) au point d'appel. `Partial<Record<Col,…>>` épouse exactement
 * l'interface fiche `DrillAscendanceRow` (champs optionnels) sans cast.
 */
export type ChainAscendanceRow<Col extends string> = Partial<Record<Col, string | null>>

/**
 * Dérive la FRATRIE rows-based d'un nœud (extrait de l'ancien `resolveDrill`, story S1, D3).
 *
 * Cohorte distincte au niveau `level` partageant le **même parent** que `selectedNode`
 * (parent = maillon précédent de `descentChain` ; `level` racine ⇒ parent absent ⇒ toute la
 * cohorte). `selectedNode` est TOUJOURS présent dans le retour ; parent `null` admis (cul-de-sac
 * dénormalisé) ⇒ cohorte partageant `null`. JAMAIS réduit au singleton artificiel, jamais de throw.
 *
 * ## Q2 (cadrage S6) — pourquoi le territoire ne passe PAS par ici
 * La fiche a UN seul axe taxo : poser `famille` REMPLACE `ordre` ⇒ le parent est PERDU ⇒ il
 * faut le re-dériver des rows (cette fonction). Le territoire a 4 clés SÉPARÉES : le parent
 * est RETENU dans l'état ⇒ la fratrie est dérivée des observations par le conteneur en excluant
 * le filtre propre — PAS de rows. Contrat OBSERVABLE `{terminal, siblings}` identique des deux
 * côtés, **provenance divergente assumée** (Q2 tranché (b)). Ce helper n'est donc consommé que
 * par l'adaptateur fiche `resolveDrill`.
 */
export function deriveChainSiblings<Col extends string>(params: {
  /** Chaîne descendante ÉTENDUE (parent = maillon précédent). */
  descentChain: readonly Col[]
  /** Niveau de la cohorte à dériver. */
  level: Col
  /** Nœud sélectionné (toujours inclus dans le retour). */
  selectedNode: string
  /** Rows d'ascendance dénormalisée (lecture seule). */
  rows: readonly ChainAscendanceRow<Col>[]
}): string[] {
  const { descentChain, level, selectedNode, rows } = params

  const levelIdx = descentChain.indexOf(level)
  const parentCol: Col | null = levelIdx > 0 ? descentChain[levelIdx - 1] : null

  const seen = new Set<string>()
  const siblings: string[] = []
  const push = (v: string | null | undefined): void => {
    if (v != null && !seen.has(v)) {
      seen.add(v)
      siblings.push(v)
    }
  }

  if (parentCol === null) {
    // Racine ⇒ toute la cohorte au niveau `level` (tous les distincts).
    for (const r of rows) push(r[level])
  } else {
    // Parent du nœud = 1ʳᵉ valeur `parentCol` non-`undefined` là où `row[level] === selectedNode`
    // (`null` admis = cul-de-sac dénormalisé).
    let parentValue: string | null | undefined = undefined
    for (const r of rows) {
      if (r[level] === selectedNode && r[parentCol] !== undefined) {
        parentValue = r[parentCol]
        break
      }
    }
    for (const r of rows) {
      if (r[parentCol] === parentValue) push(r[level])
    }
  }

  // `selectedNode` toujours présent (jamais réduit au singleton — AC4 du contrat S1).
  push(selectedNode)
  return siblings
}
