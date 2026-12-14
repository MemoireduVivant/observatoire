// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Moteur PUR de la chaîne de drill taxonomique des fiches taxon (Epic 18, story 18-63).
 *
 * Côté **territoire**, chaque graphe drille in-place via une dérivation pure (4 niveaux
 * `groupe→group2→ordre→famille`, modèle territoire). Côté **fiche**, le drill doit être
 * **borné en haut par le taxon de la fiche** (le fil d'Ariane gère le franchissement
 * au-dessus, pas la pilule).
 *
 * Ce module est le **MIROIR** du modèle territoire — jamais son réemploi : il n'importe
 * NI le module de drill territoire, NI le store applicatif global, NI le hook de drill back
 * fiche, NI le routeur Next, ni aucun module React/`pg` (garde-fous grep §8.1). Pur, zéro
 * I/O, zéro `window`. Importable serveur ET client.
 *
 * ⚠️ **POINT DE VERROU UNIQUE** (ADR-18D-01) : `getFicheDrillLevel` est le SEUL endroit qui
 * change si la stratégie de chaîne bascule un jour (homonymie inter-règne, mono-groupe…) —
 * rôle analogue à `perimetreSupra()` côté SQL. Toute UI de drill (pilule 18-64, signalétique
 * feuille 18-66) lit le « niveau courant » d'ici, jamais une notion de cran réinventée.
 *
 * Q2 (cadrage §9 — tranché ici, ADR-18D-03) : `group2` (group2_inpn) est posé comme maillon
 * de `TAXO_CHAIN` ENTRE `classe` et `ordre`. C'est un regroupement INPN intercalé, PAS un rang
 * TaxRef (cf. `RANG_COL`/`TAXON_RANGS_SUPRA` qui ne le connaissent pas). La position est
 * **réservée** ici : sur les rangs où `group2` dégénère (un seul groupe sous le taxon), le
 * maillon sera **sauté** — mais cette dégénérescence runtime (mono-groupe) est tranchée en
 * 18-66 (Q1), hors-scope de ce moteur-table-de-vérité. Conséquence visible dès maintenant : le
 * `floor` (niveau de départ) saute `group2` (= premier rang LINNÉEN sous la borne), conforme à
 * la table de vérité §6 (fiche `classe` → départ `ordre`, jamais `group2`).
 */
import type { TaxonRang } from '@/components/fiche-taxon/FicheTaxon'
import type { FicheFilterState } from './types'
import { resolveTaxoChain, deriveChainSiblings } from '@/lib/drill/taxoChain'

/**
 * Maillon de la chaîne de drill GROUPE (story 18-63, §5.1). Union ORDONNÉE et FERMÉE.
 *
 * ⚠️ Ne coïncide PAS avec `TaxoFilterCol` (`types.ts`) :
 *  - `TaxoCol` **inclut** `group2` (maillon de chaîne porté par l'axe store `groupe`) ;
 *  - `TaxoCol` **exclut** `nom_valide` (feuille espèce — drill terminal des arbres, story
 *    18-60 — hors chaîne groupe).
 * Ne pas les confondre : `TAXO_CHAIN` est posée localement ici, pas dérivée de `TAXO_FILTER_COLS`.
 */
export type TaxoCol = 'regne' | 'phylum' | 'classe' | 'group2' | 'ordre' | 'famille'

/** Chaîne taxonomique fiche — ordonnée du plus HAUT au plus PROFOND, fermée (§5.1). */
export const TAXO_CHAIN: readonly TaxoCol[] = [
  'regne',
  'phylum',
  'classe',
  'group2',
  'ordre',
  'famille',
] as const

/** Axe store qui PORTE un maillon de chaîne. */
export type DrillStoreAxis = 'taxo' | 'groupe'

/**
 * Table déclarative **maillon → axe store porteur** (ADR-18D-01/-03). `group2` est le SEUL
 * maillon stocké sur l'axe store `groupe` (`group2_inpn`) — il n'est PAS un `TaxoFilterCol`,
 * d'où l'axe séparé. Tous les autres maillons sont des `TaxoFilterCol` valides portés par
 * l'axe `taxo` (+ qualificatif `taxoCol`). Deux axes store gardés SÉPARÉS (pas de fusion —
 * ADR-18D-01) ; cette table est ce qui permet à `getFicheDrillLevel` de lire les deux axes et
 * d'en dériver UN niveau courant unique, et à `popTaxoChain` de re-pointer le bon axe.
 *
 * Source UNIQUE de ce routage : consommée par `filterEngine.ts` (branche `groupe`) et par
 * `getFicheDrillLevel`/`popTaxoChain` ci-dessous — jamais ré-écrite ailleurs.
 */
export const MAILLON_STORE_AXIS: Record<TaxoCol, DrillStoreAxis> = {
  regne: 'taxo',
  phylum: 'taxo',
  classe: 'taxo',
  group2: 'groupe',
  ordre: 'taxo',
  famille: 'taxo',
}

/** `true` si l'axe porte au moins une valeur (null / [] / undefined = non contraint). */
function axisFilled(v: string | string[] | number | number[] | null | undefined): boolean {
  return v != null && (!Array.isArray(v) || v.length > 0)
}

/**
 * Prédicat « ce maillon est ACTIF d'après les deux axes store » (fourni à `resolveTaxoChain`).
 * `group2` est lu sur l'axe `groupe` (group2_inpn) ; tout autre maillon sur l'axe `taxo`
 * (+ qualificatif `taxoCol`). C'est la spécificité fiche que `taxoChain` ne porte PAS (lecture
 * de DEUX axes — ADR-18D-01) ; elle reste à l'adaptateur, l'algorithme de chaîne est délégué.
 */
function isMaillonActif(filters: FicheFilterState, c: TaxoCol): boolean {
  if (MAILLON_STORE_AXIS[c] === 'groupe') return axisFilled(filters.groupe)
  return axisFilled(filters.taxo) && (filters.taxoCol ?? null) === c
}

export interface FicheDrillLevel {
  /** Chaîne descendante VISIBLE = `TAXO_CHAIN` tronquée sous le rang de la fiche. */
  chain: TaxoCol[]
  /**
   * Premier cran sous la borne = niveau de DÉPART affiché. `null` ⇒ pas de descendance
   * (rang feuille `famille`/`espece`/`genre`). Saute `group2` (premier rang linnéen sous la
   * borne — cf. Q2 en tête de module).
   */
  floor: TaxoCol | null
  /** Niveau dérivé DES FILTRES (les deux axes). `null` ⇒ au plancher, rien de descendu. */
  currentCol: TaxoCol | null
  /** Prochain cran descendant après `currentCol`. `null` ⇒ feuille atteinte (ADR-18D-05). */
  nextCol: TaxoCol | null
}

/**
 * Dérivation PURE du niveau de drill courant d'une fiche, **bornée par le rang de la fiche**
 * (ADR-18D-01/-02 ; table de vérité §6).
 *
 * `rangFiche` est la borne **statique** (SSR-hint), JAMAIS dérivée des filtres : la chaîne est
 * tronquée sous ce rang et `getFicheDrillLevel` ne produit JAMAIS un `currentCol`/`nextCol`/
 * `floor` au-dessus de lui (borne dure AC1.4). Lit les DEUX axes store (`groupe`=group2_inpn
 * ET `taxo`/`taxoCol`) et en dérive UN `currentCol` unique (le maillon actif le plus profond,
 * façon `getTaxonomicDrillLevel` territoire — du plus profond au plus haut).
 */
export function getFicheDrillLevel(
  rangFiche: TaxonRang,
  filters: FicheFilterState,
): FicheDrillLevel {
  // Adaptateur mince (S6) : délègue l'algorithme de chaîne au réducteur PUR commun `taxoChain`.
  //  - `root = rangFiche` : la chaîne est tronquée SOUS le rang de la fiche (borne dure AC1.4).
  //    Les rangs feuilles `famille`/`espece`/`genre` ne sont pas un maillon descendant (resp.
  //    dernier maillon / hors chaîne) ⇒ `root` ∉ chaîne descendante ⇒ chaîne vide. La cast est
  //    sûre : `taxoChain` n'utilise `root` que via `indexOf` (rangFiche hors `TAXO_CHAIN` ⇒ -1).
  //  - `floorSkip: ['group2']` : le départ saute group2 (premier rang linnéen — group2 reste
  //    réservé dans la chaîne, sa dégénérescence runtime = 18-66).
  //  - lecture des DEUX axes store (`isMaillonActif`) = spécificité fiche conservée à l'adaptateur.
  const { chain, floor, currentCol, nextCol } = resolveTaxoChain<TaxoCol>({
    chain: TAXO_CHAIN,
    root: rangFiche as unknown as TaxoCol,
    floorSkip: ['group2'],
    isActive: (c) => isMaillonActif(filters, c),
  })
  return { chain, floor, currentCol, nextCol }
}

/**
 * Terminal de drill PROPRE À LA CARTE (story 18-66, Q4 / ADR-18D-05). La profondeur de feuille
 * **diffère par graphe** (confirmé par-carte au cadrage) — un seul booléen `isLeaf` global de fiche
 * serait FAUX :
 *  - `'group2'` : vues group2 PLATES (heatmap/pie/swarm/chord/evolution/groupes) — ne posent QUE le
 *    maillon `group2` (un seul cran descendant possible) ;
 *  - `'famille'` : sunburst — descend les maillons linnéens jusqu'à la **famille** (cran terminal de
 *    la chaîne, `nextCol===null`), sans aller à l'espèce (son clic n'émet que `ordre`/`famille`) ;
 *  - `'nom_valide'` : treemap — pousse jusqu'à l'**espèce** (`nom_valide`, story 18-60) — un cran SOUS
 *    la famille, **hors chaîne groupe** (le moteur ci-dessus ignore `nom_valide`).
 */
export type FicheDrillTerminal = 'group2' | 'famille' | 'nom_valide'

/**
 * Une carte taxonomique est-elle à SA feuille (story 18-66, ADR-18D-05) ? Dérivé PAR CARTE depuis
 * le `currentCol` du moteur (18-63) + le `terminal` propre à la carte — JAMAIS un flag global.
 *
 * Sémantique « comme côté territoire » (`canDrillDown = levelIdx < dernier`,
 * `HeatmapMoisGroupe.tsx`) : la carte est feuille quand le niveau courant a **atteint (ou dépassé)**
 * son terminal — plus aucune descente possible. La feuille `'nom_valide'` (treemap, hors chaîne) se
 * lit directement sur l'axe `taxo` car le moteur de chaîne ne connaît pas l'espèce.
 *
 * Conséquence par-carte (AC3) : sur un même taxon, group2 posé ⇒ une vue group2 plate est feuille
 * pendant que le sunburst (terminal famille) et le treemap (terminal espèce) ne le sont pas encore.
 */
export function isFicheDrillLeaf(
  rangFiche: TaxonRang,
  filters: FicheFilterState,
  terminal: FicheDrillTerminal,
): boolean {
  // Feuille treemap = espèce posée. `nom_valide` est HORS chaîne (18-60) ⇒ lecture directe de l'axe
  // (le moteur projetterait `currentCol=null`, ce qui mentirait sur la profondeur réelle de l'arbre).
  if (terminal === 'nom_valide') return (filters.taxoCol ?? null) === 'nom_valide'

  const { chain, currentCol } = getFicheDrillLevel(rangFiche, filters)
  const ti = chain.indexOf(terminal)
  if (ti === -1) {
    // Terminal absent de la chaîne tronquée — deux cas distincts :
    //  - `'group2'` : il est AU-DESSUS de la borne (fiche `ordre`/`famille`, group2 plus large que le
    //    rang) ⇒ le drill groupe est INERTE d'emblée = feuille immédiate (AC7). Les vues group2 plates
    //    NE sont PAS gatées par rang ⇒ cet état est ATTEIGNABLE et doit être signalé.
    //  - `'famille'` : chaîne vide (fiche `famille`/`espèce`) ⇒ les arbres sunburst/treemap sont gatés
    //    par `passesHierarchyGate` (jamais rendus sous famille) ⇒ état NON atteignable en prod ⇒ on
    //    renvoie `false` (pas de feuille artificielle ; affordance par défaut conservée — non-régr.).
    return terminal === 'group2'
  }
  // Position courante dans la chaîne tronquée (`-1` = plancher, rien de descendu).
  const ci = currentCol ? chain.indexOf(currentCol) : -1
  return ci >= ti
}

/**
 * Helper PUR de remontée d'UN cran (ADR-18D-03 ; futur moteur de `useFicheDrillBack.popOneLevel`,
 * story 18-64) : retire le **dernier maillon** de la chaîne (le `currentCol` courant) en
 * re-pointant le **bon axe store** (table `MAILLON_STORE_AXIS`) :
 *  - `currentCol === 'group2'` ⇒ vide l'axe `groupe` ;
 *  - sinon ⇒ vide l'axe `taxo` + son qualificatif `taxoCol` (couplage taxo ⟺ taxoCol).
 *
 * Garde dure : appelé au PLANCHER (`currentCol === null`), retourne l'état **inchangé**
 * (no-op sûr, jamais d'exception — AC3.9). Ne descend JAMAIS sous `floor` (il ne fait que
 * RETIRER) et ne remonte JAMAIS au-dessus de la borne (`currentCol` est toujours ∈ chaîne
 * tronquée, donc strictement sous le rang de la fiche). Co-localisé ici (et non dans
 * `filterEngine.ts`) car il dépend de la chaîne DÉRIVÉE (`currentCol`), pas du seul état brut.
 */
export function popTaxoChain(
  rangFiche: TaxonRang,
  filters: FicheFilterState,
): FicheFilterState {
  const { currentCol } = getFicheDrillLevel(rangFiche, filters)
  if (currentCol === null) return filters // no-op au plancher (AC3.9) — état inchangé
  if (MAILLON_STORE_AXIS[currentCol] === 'groupe') {
    return { ...filters, groupe: null }
  }
  return { ...filters, taxo: null, taxoCol: null }
}

/* ────────────────────────────────────────────────────────────────────────────
 * Story S1 (correctif drill gestuel + grisage terminal, ADR-18Cx-01 D2/D3).
 *
 * Bloc 100 % ADDITIF posé À CÔTÉ du moteur 18-63 (réutilisé tel quel, jamais muté).
 * Fournit à S2 (câblage `onSelect`) et S3 (grisage des renderers) le **modèle de drill
 * terminal** : au niveau terminal d'une carte, on CONSERVE la fratrie du parent (les frères
 * du nœud cliqué) au lieu de s'effondrer sur un cercle unique (D3). Le moteur
 * `FicheDrillTerminal`/`isFicheDrillLeaf` (issu de 18-66) est CONSERVÉ — il sert S1/S2/S3 ;
 * seule l'ancienne surface UI feuille a été retirée par S4 (ADR-18Cx-01 D3).
 *
 * Garde-fou pureté (§8.1) PRÉSERVÉ : aucune nouvelle importation (NI store, NI query, NI
 * React, NI `pg`, NI drill territoire). Le type de row lu est une interface MINIMALE locale
 * (`DrillAscendanceRow`), pas un import de la couche query/store (AC7).
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Rang terminal (plafond de drill) propre à une CARTE — story S1, ADR-18Cx-01 D2.
 * Domaine distinct de `FicheDrillTerminal` (l.177, 18-66) : la bulle `groupes` descend
 * désormais jusqu'à `famille` (plus seulement `group2`), d'où l'inclusion de `ordre`.
 */
export type DrillTerminalCol = 'group2' | 'ordre' | 'famille' | 'nom_valide'

/** Niveau du nœud drillé dans la chaîne descendante étendue (`null` = plancher). */
export type DrillLevelCol = 'group2' | 'ordre' | 'famille' | 'nom_valide'

/**
 * Cartes dont le terminal NATUREL est l'espèce (treemap/swarm) — D2. Toute autre carte
 * (et toute clé inconnue) plafonne à `famille`. `pieGroupes` retourne `famille` ICI :
 * l'arrêt anticipé à `ordre` pour lisibilité (>12 parts) est un arbitrage de **rendu** (S3),
 * PAS du moteur — documenté, non encodé.
 */
const TERMINAL_RANG_EXCEPTIONS: Record<string, DrillTerminalCol> = {
  treemapTaxo: 'nom_valide',
  swarmplotEspeces: 'nom_valide',
}

/**
 * Rang terminal d'une carte (PUR). Défaut `'famille'` ; exceptions par-carte espèce.
 * Clé inconnue ⇒ `'famille'` (jamais d'exception). Story S1, AC1.
 */
export function terminalRangFor(chart: string): DrillTerminalCol {
  return TERMINAL_RANG_EXCEPTIONS[chart] ?? 'famille'
}

/**
 * Ligne d'ascendance MINIMALE lue pour dériver la fratrie (lecture seule). PAS un import
 * de la couche query/store (AC7, garde-fou pureté §8.1) : l'appelant (S2/S3) mappe
 * `group2_inpn → group2` au point d'appel. Les datasets charts portent déjà cette
 * ascendance dénormalisée (cube `especes` nativement ; charts « par groupe » après S0).
 */
export interface DrillAscendanceRow {
  group2?: string | null // mappé depuis group2_inpn par l'appelant
  ordre?: string | null
  famille?: string | null
  nom_valide?: string | null
}

/**
 * Modèle de drill terminal (ADR-18Cx-01 D3). Au terminal (`terminal: true`), `siblings`
 * est la **cohorte complète au niveau `level` partageant le même parent** que `selectedNode`
 * (selectedNode inclus) — JAMAIS réduite au singleton `[selectedNode]` quand la cohorte
 * réelle compte ≥2 membres (AC4). À tout niveau au-dessus du terminal, `siblings` porte aussi
 * la cohorte parent (matière du grisage S3) ; au plancher tout est `null`/`false`/`[]`.
 */
export interface FicheDrillModel {
  level: DrillLevelCol | null // null = plancher
  selectedNode: string | null // null = plancher
  terminal: boolean // true ssi level === terminalRangFor(chart)
  siblings: string[] // cohorte au niveau `level` sous le même parent ; jamais singleton artificiel
}

/**
 * Chaîne descendante ÉTENDUE (parent = maillon précédent). Posée à partir de `TAXO_CHAIN`
 * (cohérence, pas de duplication arbitraire) : on retire les rangs au-dessus de `group2`
 * (ils ne sont pas des niveaux de drill terminal) et on ajoute `nom_valide` (feuille espèce
 * hors chaîne groupe, story 18-60). Parent de `group2` = racine de la fiche (toute la cohorte).
 */
const DRILL_DESCENT_CHAIN: readonly DrillLevelCol[] = [
  ...TAXO_CHAIN.filter((c): c is 'group2' | 'ordre' | 'famille' =>
    c === 'group2' || c === 'ordre' || c === 'famille',
  ),
  'nom_valide',
] as const

/** Garde de type : `c` est-il un niveau de drill terminal (∈ `DRILL_DESCENT_CHAIN`) ? */
function isDrillLevelCol(c: string): c is DrillLevelCol {
  return (DRILL_DESCENT_CHAIN as readonly string[]).includes(c)
}

/** Valeur du nœud sélectionné pour un `level` donné (lecture des deux axes store). */
function readSelectedNode(filters: FicheFilterState, level: DrillLevelCol): string | null {
  if (level === 'group2') {
    const g = filters.groupe
    return Array.isArray(g) ? (g[0] ?? null) : (g ?? null)
  }
  // ordre / famille / nom_valide : portés par l'axe `taxo` (premier élément du set).
  return filters.taxo?.[0] ?? null
}

/**
 * MODÈLE de drill terminal d'une carte (PUR, déterministe — story S1, AC2–AC7).
 *
 * 1. `level`/`selectedNode` = nœud actif le plus PROFOND. `nom_valide` (hors chaîne groupe,
 *    18-60) est lu directement de l'axe `taxo` (miroir `isFicheDrillLeaf` l.198) car il est
 *    le plus profond ; sinon on délègue à `getFicheDrillLevel(...).currentCol` (group2/ordre/
 *    famille). Plancher ⇒ tout `null`/`false`/`[]`.
 * 2. `terminal = level !== null && level === terminalRangFor(chart)`.
 * 3. `siblings` = cohorte distincte au niveau `level` partageant le même parent que
 *    `selectedNode`, dérivée des `rows` (le parent N'EST PAS dans l'état de filtre — point de
 *    conception : on lit l'ascendance dénormalisée des rows). `selectedNode` toujours présent.
 *    `parentCol` = maillon précédent de `DRILL_DESCENT_CHAIN` ; `level === 'group2'` ⇒ racine
 *    (toute la cohorte). Parent `null` (cul-de-sac S0) ⇒ cohorte partageant `null` (jamais throw,
 *    jamais singleton artificiel — AC6). JAMAIS réduit au singleton (AC4).
 *
 * Consommateurs aval (hors S1) : S2 câble `onSelect`, S3 grise les frères ≠ `selectedNode`.
 */
export function resolveDrill(
  chart: string,
  rangFiche: TaxonRang,
  filters: FicheFilterState,
  rows: readonly DrillAscendanceRow[],
): FicheDrillModel {
  // 1) Niveau + nœud sélectionné (le plus profond). nom_valide d'abord (hors chaîne, le + bas).
  let level: DrillLevelCol | null
  if (axisFilled(filters.taxo) && (filters.taxoCol ?? null) === 'nom_valide') {
    level = 'nom_valide'
  } else {
    // `currentCol` peut valoir un maillon AU-DESSUS de `group2` (regne/phylum/classe) sur une
    // fiche haute où le sunburst descend les rangs linnéens — ces niveaux ne sont PAS des niveaux
    // de drill terminal (hors `DRILL_DESCENT_CHAIN`) ET leur fratrie n'est pas dérivable des rows
    // (`DrillAscendanceRow` ne porte que group2/ordre/famille/nom_valide). On retombe au plancher
    // (modèle inerte) plutôt que de fabriquer un `level`/singleton fantôme que S3 griserait à tort.
    const cur = getFicheDrillLevel(rangFiche, filters).currentCol
    level = cur !== null && isDrillLevelCol(cur) ? cur : null
  }

  if (level === null) {
    return { level: null, selectedNode: null, terminal: false, siblings: [] }
  }

  const selectedNode = readSelectedNode(filters, level)
  if (selectedNode === null) {
    // Niveau dérivé mais pas de valeur lisible (état incohérent) ⇒ plancher sûr.
    return { level: null, selectedNode: null, terminal: false, siblings: [] }
  }

  // 2) Terminal par-carte.
  const terminal = level === terminalRangFor(chart)

  // 3) Fratrie = cohorte au niveau `level` partageant le parent de `selectedNode`, dérivée des
  //    rows (le parent N'EST PAS dans l'état de filtre fiche — axe taxo unique). Délégué au
  //    helper rows-based commun `deriveChainSiblings` (S6, Q2(b) : provenance rows côté fiche ;
  //    le territoire dérive SA fratrie autrement — exclusion du filtre propre dans le conteneur).
  const siblings = deriveChainSiblings<DrillLevelCol>({
    descentChain: DRILL_DESCENT_CHAIN,
    level,
    selectedNode,
    rows,
  })

  return { level, selectedNode, terminal, siblings }
}
