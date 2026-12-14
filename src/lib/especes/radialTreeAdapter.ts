// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T2) — **adapter PUR** `TaxonDatum` → arbre du radial tree. Aucun `'use client'`,
 * aucun React, aucun SVG, aucun `pool`. Il fait exactement deux choses : **donner à chaque nœud une
 * identité stable** et **monter la vue demandée** (vue globale à la profondeur du tenant, ou vue
 * zoomée : le sous-arbre d'un taxon, seul, sa racine au centre).
 *
 * ⭐ **L'identité stable est une PROPRIÉTÉ DE CONSTRUCTION, pas un correctif** (D9). L'adapter
 * Galaxie fabrique ses ids en `` `${lbNom}|${compteur DFS}` `` (`galaxieAdapter.ts:131`) : le
 * compteur change quand la profondeur change, donc l'identité n'est pas stable sous expansion —
 * c'était l'objet de la story 26-10, **abandonnée** (ADR-26-19). Ici l'id est le **chemin
 * taxonomique complet** (`Animalia/Insecta/Coleoptera`) : il ne peut pas bouger quand on re-roote,
 * puisqu'il ne dépend que de la position dans la taxonomie. C'est aussi le format de l'ancien
 * `?open=` (AC-R12), que la page ne fait plus que LIRE (`lienOpenHerite.ts`).
 *
 * ⛔ **`galaxieAdapter.ts` reste INTACT et son schéma d'id n'est PAS réutilisé** (D13 : la Galaxie
 * vit, ADR-26-19). Ce module est neuf.
 *
 * ⚠️ **Homonymie — pourquoi un CHEMIN et pas un nom.** `buildTaxoTree` produit un bucket
 * `UNKNOWN_BUCKET` (`'Inconnu'`) **à chaque niveau** : un id nominal collerait `Animalia/Inconnu` et
 * `Plantae/Inconnu` sur la même clé, et zoomer sur l'un ouvrirait l'autre. Le chemin complet les
 * désambiguïse **par construction**. Le bucket reste **non filtrable** (miroir strict de la table) —
 * le gate est au clic, côté composant, comme dans les autres reprs.
 *
 * ⚠️ **`classeIndex` / `siblingIndex` viennent de `partitionLayout.ts`, ils ne sont PAS recalculés
 * ici** : ce sont les entrées de `colorForNode`, le point de verrouillage unique de la couleur. Deux
 * tables d'index = deux couleurs pour `Aves` sur la même page, sans qu'aucun test ne rougisse.
 */
import type { SupraCoord } from '@/components/dashboards/representations/types'
// ⚠️ Plus de `UNKNOWN_BUCKET` : ce module lit le drapeau `isUnknown` ÉMIS par `buildTaxoTree`,
// il ne compare plus au jeton (D3).
import { type TaxonDatum } from './buildTaxoTree'
import {
  buildAncres,
  buildSiblingIndex,
  champsAncre,
  champsEpingle,
  champsLignee,
  findDatumChain,
  nodeCoordOf,
  partitionNodeId,
  tableLignee,
} from './partitionLayout'
import { REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from './reglagesArbre'

/** Séparateur des segments de chemin (aussi celui de l'ancien `?open=`, AC-R12). */
export const PATH_SEPARATOR = '/'

/**
 * Un nœud MONTÉ de la couronne. Satisfait structurellement `RadialTreeDatum` (`radialTreeLayout.ts`)
 * — le noyau géométrique n'a besoin que de `name` / `value` / `children`, tout le reste est du
 * métier que la géométrie ignore.
 */
export interface RadialDatum {
  /** **Identité STABLE** = chemin taxonomique complet depuis le règne (`Animalia/Insecta`).
   *  Racine synthétique `Vivant` → `''` (chaîne vide), jamais `'Vivant'` : elle n'est pas un taxon
   *  et ne doit jamais pouvoir désigner une racine de vue. */
  id: string
  name: string
  /** Rang taxonomique ABSOLU (1=Règne … 5=Famille ; 0=racine). Invariant sous re-root,
   *  ⚠️ à ne pas confondre avec `RadialTreeNode.depth`, qui est la profondeur DANS LA VUE. */
  level: number
  /** Richesse spécifique agrégée `COUNT(DISTINCT cd_ref_sp)` (INV-F / ADR-20-04). Jamais `nb_obs`. */
  value: number
  /** Coordonnée du socle — monnaie du cross-filter. `null` pour la racine (level 0, non filtrable). */
  coord: SupraCoord | null
  /** Bucket « Inconnu » → **non filtrable** (miroir strict de la table). */
  isUnknown: boolean
  /** Index DFS de la CLASSE ancêtre (`-1` au-dessus de la classe) — entrée de `colorForNode`. */
  classeIndex: number
  /** Index dans la fratrie, en ordre d'INSERTION — entrée de `colorForNode` (tronc). */
  siblingIndex: number
  /** Story `backlog-arbre-couleurs-2` (D2-3) : `level` de l'ancre quand ce n'est pas une classe,
   *  entrée de `colorForNode`, et du `teinteLabel` de la Couronne. */
  niveauAncre?: number
  /** Story `backlog-arbre-couleurs-3` : lignée de couleur (`champsLignee`), en mode lignée seulement. */
  lignee?: { j: number; demiLargeur: number }
  /** Story `backlog-arbre-couleurs-6` : `cd_ref` de l'ancre épinglée (`champsEpingle`), sous épingle seulement. */
  cdRefAncre?: number
  /** Nombre de descendants dans le catalogue **COMPLET** (hors soi). Sert au budget de la vue
   *  zoomée (C2) et à l'affordance « ce nœud ne s'ouvrira pas entièrement » (AC13) : sans lui, la
   *  question « est-ce que ça tient ? » exigerait de re-parcourir l'arbre source à chaque survol.
   *  ⚠️ Depuis l'abrogation de l'option B (`backlog-especes-vue-derivee-du-filtre-2`), c'est le SEUL
   *  terme du budget : le sous-arbre zoomé est dessiné seul, sans squelette autour. Le compte
   *  « au-delà du squelette » (`subtreeBeyond`) a disparu avec lui. */
  subtreeSize: number
  /** `true` si le nœud a des enfants dans le catalogue mais qu'AUCUN n'est monté dans cette vue. */
  hasHiddenChildren: boolean
  /** Story `backlog-filtres-especes-10` : espèces retenues par les filtres et total du catalogue
   *  (« 4 sur 61 »), recopiés de `TaxonDatum`. Absents sans filtre ; `retenues: 0` = éteint. */
  retenues?: number
  total?: number
  /**
   * Story `backlog-couronne-labels-1` (T2) : espèces dont la lignée s'ARRÊTE sur ce nœud interne,
   * recopiées de `TaxonDatum.ownValue` (INV-008). Sans elles, `valeurPropre` rendait 0 sur tout nœud
   * interne de la Couronne : la part propre ne pesait pas dans le tri des branches. Lu aussi par la
   * garde du repli (`radialChaines.ts`) : un nœud qui porte des espèces n'est pas un simple passage.
   */
  ownValue?: number
  /**
   * Story `backlog-couronne-labels-1` (D1-2) : maillons d'une chaîne d'enfants uniques absorbés
   * par ce nœud au rendu (`replierChaines`), du plus haut au plus bas. Absent hors repli.
   */
  chaine?: readonly MaillonReplie[]
  /** Story `backlog-couronne-labels-3` (D3-1) : les frères DESSINÉS de ce nœud n'ont pas tous son
   *  `level` (`fratrieMixte`), posé après repli par `replierChaines`. Le rang s'écrit alors sous le
   *  libellé. Absent sur une fratrie homogène et sur la racine de la vue. */
  fratrieMixte?: true
  children?: RadialDatum[]
}

/** Un maillon absorbé par le repli : ce qu'il faut pour le NOMMER (titre central, infobulle). */
export interface MaillonReplie {
  id: string
  name: string
  level: number
  coord: SupraCoord | null
  isUnknown: boolean
}

/**
 * Ce que la vue monte : **description, pas politique**. Les valeurs viennent d'ailleurs : `baseLevel`
 * du résolveur de profondeur tenant (`radialTreeDepth.ts`), `racine` du moteur de la vue zoomée
 * (`radialTreeExpansion.ts`, `vueZoomee`). Ce module ne décide rien, il exécute. C'est ce qui le
 * garde testable sans fixture de configuration.
 */
export interface RadialViewSpec {
  /** Vue GLOBALE : rang le plus profond monté. Ex. `5` = Règne→Famille. Ignoré sous `racine`. */
  baseLevel: number
  /**
   * Vue ZOOMÉE (story `backlog-especes-vue-derivee-du-filtre-2`, C1) : le sous-arbre de ce nœud,
   * seul, sa racine au centre ; ou `null` (vue globale). Chemin introuvable ⇒ repli silencieux
   * sur la vue globale.
   */
  racine: {
    /** Chemin de la racine de vue (`Animalia/Insecta`). */
    path: string
    /** Rang le plus profond monté SOUS la racine. Ses enfants directs le sont toujours (plancher). */
    level: number
  } | null
}

/**
 * Un nœud est-il monté SOUS la racine d'une vue zoomée ? Prédicat UNIQUE, partagé par le montage
 * (`buildRadialTree`) et par le compte du moteur (`vueZoomee`) : deux règles jumelles divergeraient,
 * et le compteur annoncerait une vue que le montage ne produit pas (le défaut qu'AC-R4 avait déjà
 * attrapé sous l'option B).
 *
 * ⚠️ **Le plancher porte sur les ENFANTS DIRECTS, pas sur un numéro de rang** (INV-008) : depuis la
 * compaction des rangs, un ordre peut être le frère d'une classe (classe non renseignée). Tronqué
 * « au rang suivant » par le seul `level`, il disparaîtrait de l'écran avec sa branche, sans erreur.
 */
export function estMonteSousRacine(childLevel: number, enfantDeLaRacine: boolean, racineLevel: number): boolean {
  return enfantDeLaRacine || childLevel <= racineLevel
}

/**
 * Chemin de la Couronne (`Animalia/Chordata/Aves`) d'une coordonnée du filtre. Pur.
 *
 * ⚠️ Résolu par `findDatumChain`, donc la MÊME première occurrence en pré-ordre que
 * `racineEffective` et `buildPartition` : en cas d'homonymie, la Couronne centre le même nœud que
 * l'Empilement et le Rayonnement. `null` si l'arbre, la coordonnée ou le nœud manquent.
 */
export function cheminDepuisCoord(root: TaxonDatum | null, coord: SupraCoord | null): string | null {
  if (!root || !coord) return null
  const chaine = findDatumChain(root, partitionNodeId(coord))
  if (!chaine || chaine.length < 2) return null
  return chaine
    .slice(1)
    .map((d) => d.name)
    .join(PATH_SEPARATOR)
}

/**
 * Localise un nœud de l'arbre SOURCE par son chemin (segments comparés sur `name`, premier enfant
 * qui correspond). Rend le nœud, le chemin de son parent, sa profondeur et son rang ; `null` si un
 * segment ne résout pas (chemin vide, périmé, mal orthographié).
 */
export function trouverParChemin(
  root: TaxonDatum,
  path: string
): { node: TaxonDatum; parentPath: string; depth: number; level: number } | null {
  if (!path) return null
  const segments = path.split(PATH_SEPARATOR)
  let courant = root
  let level = root.level ?? 0
  for (const seg of segments) {
    const suivant = courant.children?.find((c) => c.name === seg)
    if (!suivant) return null
    courant = suivant
    level = suivant.level ?? level + 1
  }
  return {
    node: courant,
    parentPath: segments.slice(0, -1).join(PATH_SEPARATOR),
    depth: segments.length,
    level,
  }
}

/**
 * Construit la vue radiale depuis la hiérarchie partagée (`buildTaxoTree` + `computeAggregates`).
 *
 * Deux régimes, une seule fonction de montage :
 *  - **vue globale** (`racine: null`) : un nœud est monté si son rang tient dans `baseLevel`.
 *    Strictement inchangée depuis 26-11 (profondeur tenant, clamp à la lecture) ;
 *  - **vue zoomée** (`racine` posée) : la construction part du nœud de `racine.path`, qui devient la
 *    racine du dessin, et monte ses descendants selon `estMonteSousRacine`. Rien hors de son
 *    sous-arbre n'est monté (C1 : l'option B et son squelette sont abrogés).
 *
 * ⚠️ **`racine.path` introuvable ⇒ repli SILENCIEUX sur la vue globale**, jamais `null`, jamais un
 * throw (chemin périmé après un refresh de VM TaxRef) : c'est déjà la discipline de
 * `buildPartition` sur un `rootId` périmé.
 *
 * `root` nul (catalogue vide) → `null`.
 */
export function buildRadialTree(
  root: TaxonDatum | null,
  spec: RadialViewSpec,
  reglages: ReglagesArbre = REGLAGES_ARBRE_DEFAUT,
): RadialDatum | null {
  if (!root) return null

  // Index de couleur TOUJOURS depuis l'arbre COMPLET (stabilité de teinte sous re-root : Oiseaux
  // garde sa couleur une fois centré). Mêmes fonctions que `buildPartition`, keyées par identité
  // d'objet `TaxonDatum`.
  const ancres = buildAncres(root)
  const { classeOf, niveauAncreOf } = ancres
  const demi = tableLignee(ancres.nbAncres, reglages)
  const siblingOf = buildSiblingIndex(root)

  // Taille de sous-arbre, calculée une fois sur l'arbre COMPLET (le budget raisonne sur le
  // catalogue, pas sur ce qui est déjà monté).
  const sizeOf = new Map<TaxonDatum, number>()
  const measure = (n: TaxonDatum): number => {
    let total = 0
    n.children?.forEach((c) => {
      total += 1 + measure(c)
    })
    sizeOf.set(n, total)
    return total
  }
  measure(root)

  const cible = spec.racine ? trouverParChemin(root, spec.racine.path) : null
  const racineLevel = spec.racine?.level ?? 0

  const build = (n: TaxonDatum, parentPath: string, depth: number, estRacineDeVue: boolean): RadialDatum => {
    const level = n.level ?? depth
    // La racine `Vivant` ne contribue AUCUN segment : le chemin commence au règne (`Animalia/…`).
    const id = level === 0 ? '' : parentPath ? `${parentPath}${PATH_SEPARATOR}${n.name}` : n.name

    const enfants = n.children ?? []
    const montes: RadialDatum[] = []
    for (const c of enfants) {
      const childLevel = c.level ?? depth + 1
      const monte = cible
        ? estMonteSousRacine(childLevel, estRacineDeVue, racineLevel)
        : childLevel <= spec.baseLevel
      if (monte) montes.push(build(c, id, depth + 1, false))
    }

    return {
      id,
      name: n.name,
      level,
      value: n.value ?? 0,
      coord: nodeCoordOf(n.name, level),
      // Drapeau ÉMIS par `buildTaxoTree`, jamais redéduit du nom (D3).
      isUnknown: n.isUnknown === true,
      classeIndex: classeOf.get(n) ?? -1,
      siblingIndex: siblingOf.get(n) ?? 0,
      ...champsAncre(niveauAncreOf, n),
      ...champsLignee(ancres, demi, n),
      ...champsEpingle(ancres.cdRefAncreOf, reglages, n),
      subtreeSize: sizeOf.get(n) ?? 0,
      // ⚠️ **`<`, pas `=== 0`** (code-review 26-11) : un nœud dont une PARTIE des enfants est montée
      // en a quand même de cachés, et son anneau doit le dire.
      hasHiddenChildren: montes.length < enfants.length,
      ...(n.retenues !== undefined ? { retenues: n.retenues, total: n.total } : {}),
      // Posé seulement s'il existe, comme `retenues` : les goldens des arbres sans part propre
      // restent identiques à l'octet près.
      ...(n.ownValue !== undefined ? { ownValue: n.ownValue } : {}),
      ...(montes.length > 0 ? { children: montes } : {}),
    }
  }

  return cible ? build(cible.node, cible.parentPath, cible.depth, true) : build(root, '', 0, false)
}

/** Aplatit la vue montée en liste (pré-ordre DFS) — comptage de budget et recherche par id. */
export function flattenRadial(root: RadialDatum | null): RadialDatum[] {
  if (!root) return []
  const out: RadialDatum[] = []
  const visit = (n: RadialDatum) => {
    out.push(n)
    n.children?.forEach(visit)
  }
  visit(root)
  return out
}

/** Retrouve un nœud par son chemin dans une vue MONTÉE. `null` si le chemin ne résout pas. */
export function findByPath(root: RadialDatum | null, path: string): RadialDatum | null {
  if (!root) return null
  let found: RadialDatum | null = null
  const visit = (n: RadialDatum) => {
    if (found) return
    if (n.id === path) {
      found = n
      return
    }
    // Élagage : inutile de descendre dans une branche qui ne préfixe pas le chemin cherché.
    if (n.id === '' || path.startsWith(n.id + PATH_SEPARATOR)) n.children?.forEach(visit)
  }
  visit(root)
  return found
}
