// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Epic 23 (story 23-2, AC1) — pipeline PUR de mise à plat de l'arbre du vivant pour la
 * représentation TABLE (`role="tree"`). Transforme la hiérarchie produite par
 * `buildTaxoTree` + `computeAggregates` (DATA-ADAPTER partagé, audit §D-2) en une **liste
 * plate ORDONNÉE de lignes VISIBLES**, pilotée par un `Set<nodeKey>` des nœuds dépliés.
 *
 * **Pur** : aucun `'use client'`, aucun React, aucun `pool`, aucun `@nivo/tree`. La liste
 * plate est la source de l'ordre de navigation clavier (↑/↓ = ligne précédente/suivante) ;
 * le rendu DOM nesté (`role="group"`) de `TaxoTreeTable` réutilise le MÊME comparateur de
 * fratrie (`compareSiblings`) + le MÊME `Set` déplié → parité d'ordre DOM ↔ nav garantie.
 *
 * **S'ARRÊTE à la Famille** (§P3) : les feuilles de `buildTaxoTree` SONT les familles
 * (level 5, sans enfants) — les espèces vivent en Zone 5, JAMAIS dans la table. L'arrêt
 * est donc structurel (aucun cran espèce à couper).
 *
 * **Métrique** : `value` = richesse spécifique = `COUNT(DISTINCT cd_ref_sp)` (ADR-20-04,
 * INV-F), déjà agrégée par `computeAggregates` — JAMAIS `nb_obs` (déféré backlog-nb-obs-metric).
 */
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { SupraCoord, TaxoSpecies } from '@/components/dashboards/representations/types'
import { LEVEL_TO_RANG, type TaxonDatum } from './buildTaxoTree'
import { ligneeRangsRenseignes } from '@/lib/taxonLignee'
import { libelleNoeudTaxo } from './libelleTaxon'
import { comparerNomsAffiches } from '@/lib/nomsFr/nomAffichableTaxon'

/** Ordre des fratries dans la table (AC6). Défaut `alpha` ; bascule `richesse` décroissante. */
export type SiblingSort = 'alpha' | 'richesse'

/** Une ligne VISIBLE de la table (un nœud supra règne→famille). */
export interface FlatRow {
  /** Coordonnée du socle (`{kind:'supra', rang, lbNom}`) — monnaie du cross-filter. */
  coord: SupraCoord
  /** Clé de nœud interne `"${rang}:${lbNom}"` (monnaie du socle) — dépliage + refs DOM. */
  nodeKey: string
  rang: TaxonRangSupra
  lbNom: string
  /**
   * Rang TAXONOMIQUE du nœud : 1=règne … 5=famille. **Invariant au raccourcissement de la
   * chaîne** — un ordre reste `4` même rendu deux crans plus haut.
   *
   * ⛔ **Ce n'est PLUS l'`aria-level`, ni l'indentation, ni la clé de reconstruction de la
   * hiérarchie** (story `backlog-rangs-taxo-compaction-trou-mobile`) : voir `depth`.
   */
  level: number
  // INV-008 (énoncé canonique: docs/invariants/README.md) — @invariant:INV-008
  /**
   * Profondeur dans l'arbre RENDU : 1 = racine visible, +1 par cran. C'est elle que lisent
   * `aria-level`, l'indentation et la reconstruction du rendu imbriqué.
   *
   * ⛔ **Elle existe parce que `level` a cessé de la valoir, et l'écart est MUET.** Depuis la
   * compaction, deux frères peuvent porter des rangs différents : sous `Chordata`, `Aves`
   * (classe, `level` 3) et `Squamata` (ordre, `level` 4) sont au MÊME cran. Un rendu qui
   * reconstruit la hiérarchie en comparant les `level` — « le suivant est plus profond, donc
   * c'est mon enfant » — faisait de `Squamata` un enfant d'`Aves`, et le **retirait du DOM**
   * tant qu'`Aves` n'était pas déplié : une branche entière disparue, sans une erreur, sans
   * un test rouge. Mesuré le 2026-09-22 sur `TaxoTreeTable`.
   *
   * ⚠️ Sur un arbre à lignées complètes, `depth === level` partout : c'est pourquoi la faute
   * est invisible aux fixtures d'avant, qui sont toutes complètes.
   */
  depth: number
  /** `aria-posinset` (1-based) dans la fratrie triée. */
  posInSet: number
  /** `aria-setsize` (taille de la fratrie triée). */
  setSize: number
  /** A des enfants dans la hiérarchie (nœud interne) → porte `aria-expanded`. */
  hasChildren: boolean
  /** Est déplié (n'a de sens que si `hasChildren`). */
  isExpanded: boolean
  /** Richesse spécifique du sous-arbre = COUNT(DISTINCT cd_ref_sp) (ADR-20-04, INV-F). */
  value: number
  /**
   * Le nœud agrège les taxons dont CE rang n'est pas renseigné — drapeau ÉMIS par
   * `buildTaxoTree`, propagé tel quel (story `backlog-arbre-inconnu-libelle-honnete`, D3).
   * Gouverne le libellé honnête ET la non-activation de la ligne. Jamais redéduit de `lbNom`.
   */
  isUnknown: boolean
  /** Story `backlog-filtres-especes-10` : espèces retenues par les filtres et total du catalogue,
   *  recopiés de `TaxonDatum`. Absents sans filtre ; `retenues: 0` = ligne éteinte (`etatNoeud`). */
  retenues?: number
  total?: number
}

/** Clé de nœud interne — monnaie du socle `"${rang}:${lbNom}"`. */
export function nodeKeyFor(rang: TaxonRangSupra, lbNom: string): string {
  return `${rang}:${lbNom}`
}

/**
 * Comparateur de fratrie DÉTERMINISTE (golden byte-stable). Exporté pour que le rendu DOM
 * nesté de `TaxoTreeTable` trie **exactement** comme le flatten → l'ordre DFS de la table
 * (index de roving tabindex) coïncide avec l'ordre de `flattenTaxoTree` (nav ↑/↓).
 * - `alpha` : libellé AFFICHÉ croissant, le latin départage (série `backlog-noms-fr`, suite
 *   « tris ») : la ligne montre « Mammifères » et « Oiseaux », pas `Aves` et `Mammalia` ;
 * - `richesse` : `value` décroissante, tie-break `alpha`.
 *
 * ⚠️ Le libellé est celui que la ligne rend (`libelleNoeudTaxo`, bucket compris), pas un second
 * calcul : un tri qui nommerait autrement que la ligne la rangerait sous une lettre qu'elle ne
 * montre pas.
 */
export function compareSiblings(sort: SiblingSort): (a: TaxonDatum, b: TaxonDatum) => number {
  const nom = (n: TaxonDatum) => ({
    principal: libelleNoeudTaxo(n.name, LEVEL_TO_RANG[n.level ?? 0], n.isUnknown),
    secondaire: n.name,
  })
  const alpha = (a: TaxonDatum, b: TaxonDatum) => comparerNomsAffiches(nom(a), nom(b))
  if (sort === 'richesse') {
    return (a, b) => (b.value ?? 0) - (a.value ?? 0) || alpha(a, b)
  }
  return alpha
}

/**
 * Met à plat l'arbre en une liste de lignes VISIBLES (DFS pré-ordre). La racine « Vivant »
 * (level 0) n'est PAS émise (c'est le conteneur `role="tree"` lui-même) ; on part de ses
 * enfants règnes (level 1, toujours visibles). Les enfants d'un nœud ne sont émis que si son
 * `nodeKey` ∈ `expandedKeys`. Chaque fratrie est triée par `compareSiblings(sort)` AVANT le
 * calcul de `aria-posinset`/`aria-setsize` (l'ordre annoncé suit le tri, AC6).
 */
export function flattenTaxoTree(
  root: TaxonDatum | null,
  expandedKeys: ReadonlySet<string>,
  sort: SiblingSort = 'alpha'
): FlatRow[] {
  if (!root || !root.children) return []
  const cmp = compareSiblings(sort)
  const rows: FlatRow[] = []

  const walk = (siblings: TaxonDatum[], depth: number) => {
    const ordered = [...siblings].sort(cmp)
    const setSize = ordered.length
    ordered.forEach((node, i) => {
      const level = node.level ?? 0
      const rang = LEVEL_TO_RANG[level]
      // Défense : un nœud sans rang supra (hors 1..5) n'a pas sa place dans la table.
      if (!rang) return
      const hasChildren = !!node.children && node.children.length > 0
      const nodeKey = nodeKeyFor(rang, node.name)
      const isExpanded = hasChildren && expandedKeys.has(nodeKey)
      rows.push({
        coord: { kind: 'supra', rang, lbNom: node.name },
        nodeKey,
        rang,
        lbNom: node.name,
        level,
        depth,
        posInSet: i + 1,
        setSize,
        hasChildren,
        isExpanded,
        isUnknown: node.isUnknown === true,
        value: node.value ?? 0,
        ...(node.retenues !== undefined ? { retenues: node.retenues, total: node.total } : {}),
      })
      if (isExpanded && node.children) walk(node.children, depth + 1)
    })
  }

  walk(root.children, 1)
  return rows
}

/**
 * Clés d'ANCÊTRES (règne → parent, nœud cible EXCLU) d'une sélection active, pour l'auto-
 * dépliage (AC5 IN) : la table déplie le chemin vers `activeSelection` afin que la ligne
 * `aria-current` soit visible. Renvoie `[]` si la cible est introuvable. Recherche par
 * (rang→level, lbNom) — pas par cd_ref (la table n'en a pas besoin pour le dépliage).
 */
export function ancestorKeysOf(
  root: TaxonDatum | null,
  target: SupraCoord | null
): string[] {
  if (!root || !target) return []
  const targetLevel = Object.entries(LEVEL_TO_RANG).find(([, r]) => r === target.rang)?.[0]
  if (targetLevel === undefined) return []
  const wantLevel = Number(targetLevel)

  let found: string[] | null = null
  const walk = (node: TaxonDatum, ancestors: string[]) => {
    if (found) return
    const level = node.level ?? 0
    const rang = LEVEL_TO_RANG[level]
    if (rang && node.name === target.lbNom && level === wantLevel) {
      found = ancestors
      return
    }
    if (!node.children) return
    // Le nœud courant devient un ancêtre de sa descendance (sauf la racine level 0).
    const nextAncestors = rang ? [...ancestors, nodeKeyFor(rang, node.name)] : ancestors
    for (const child of node.children) walk(child, nextAncestors)
  }
  walk(root, [])
  return found ?? []
}

/**
 * Clés à déplier pour **révéler la famille d'une ESPÈCE sélectionnée** (zone 5). Renvoie les
 * quatre ancêtres règne→ordre ; la **famille est EXCLUE** — c'est la ligne qu'on veut voir
 * apparaître, et c'est une feuille (la déplier n'aurait aucun effet).
 *
 * ⚠️ **Pourquoi le chemin se lit dans `speciesData` et pas dans l'arbre.** Un
 * `ancestorKeysOf(root, {rang:'famille', lbNom})` trouverait la **première** famille de ce nom
 * en DFS — or l'homonymie inter-règne existe, et le visiteur atterrirait alors dans la mauvaise
 * branche. La ligne de catalogue de l'espèce porte SA lignée, sans ambiguïté.
 *
 * ⚠️ **La clé de lookup est le `cd_ref` sélectionné, JAMAIS `cd_ref_sp`.** `cd_ref_sp` est la
 * clé de *comptage* (ADR-20-04) ; ici on cherche la ligne de catalogue que la zone 5 a posée
 * dans `activeNode`. Pour une sous-espèce, l'espèce parente peut très bien être absente du
 * catalogue servi — le dépliage retomberait alors à `[]`, sans un mot.
 *
 * ⚠️ **Rangs vides : la chaîne est celle du RÉSOLVEUR** (`ligneeRangsRenseignes`, story
 * `backlog-rangs-taxo-compaction-trou-mobile`), la même que celle dont `buildTaxoTree`
 * construit les nœuds. C'est une condition de fonctionnement, pas une élégance : une
 * seconde règle de nommage produirait des clés décalées d'un cran par rapport à l'arbre,
 * donc absentes de lui — dépliage sans effet, zéro erreur, zéro test rouge.
 *
 * ⛔ **Ne PAS indexer par position** (`noms[level - 1]`, ce que faisait cette fonction quand
 * la lignée comptait toujours cinq maillons) : depuis la compaction, le rang d'un maillon
 * n'est plus son index. Le rang est porté par le maillon lui-même, exactement pour ça.
 */
export function ancestorKeysOfSpecies(
  speciesData: ReadonlyMap<string, TaxoSpecies>,
  cdRef: number | null
): string[] {
  if (cdRef == null) return []
  const sp = speciesData.get(String(cdRef))
  if (!sp) return []
  const lignee = ligneeRangsRenseignes(sp)
  // Les ANCÊTRES seuls : le dernier maillon est la feuille où l'espèce atterrit, il n'a rien
  // à déplier. Sur une lignée complète cela redonne exactement règne→ordre, comme avant.
  return lignee.slice(0, -1).map((seg) => nodeKeyFor(seg.rang, seg.nom))
}

/**
 * Dépliage AU REPOS (aucune sélection) : **un règne unique s'ouvre, plusieurs restent
 * repliés**.
 *
 * Terrain (capture du 2026-08-07, instance en service) : la représentation Tableau s'ouvrait sur
 * une seule ligne, « Animaux », qu'il fallait cliquer pour que l'écran montre quoi que ce soit —
 * un règne unique ne pose aucune question, l'ouvrir ne prend donc aucune décision à la place du
 * visiteur. Dès qu'il y a plusieurs règnes (une instance flore en aurait), le choix redevient
 * réel : on n'en privilégie aucun et le premier clic revient au visiteur.
 *
 * ⚠️ **Un seul cran**, jamais la descente récursive des branches à enfant unique : au-delà du
 * règne, chaque niveau ouvert repousse hors écran ce que le visiteur cherche.
 */
export function defaultExpandedKeys(root: TaxonDatum | null): string[] {
  const regnes = root?.children ?? []
  if (regnes.length !== 1) return []
  const seul = regnes[0]
  const rang = LEVEL_TO_RANG[seul.level ?? 0]
  if (!rang) return []
  return [nodeKeyFor(rang, seul.name)]
}
