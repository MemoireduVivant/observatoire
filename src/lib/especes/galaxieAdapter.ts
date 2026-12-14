// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Epic 23 (story 23-8) — DATA-ADAPTER PUR `TaxonDatum → graphe FLAT @nivo/network` de la GALAXIE
 * de l'arbre du vivant. **Sans `'use client'`, sans React, sans `@nivo/network`, sans `pool`** :
 * fonction pure golden-testable, co-localisée avec `buildTaxoTree.ts`/`partitionLayout.ts` (la
 * galaxie a son PROPRE moteur `@nivo/network`, ÉTRANGER à la famille `d3.partition` — elle ne
 * réutilise que CE cran d'adaptation + le mapping couleur par phylum en LECTURE, jamais la
 * géométrie, calculée par la simulation `d3-force` interne à Nivo).
 *
 * ⚠️ **Depuis la story 26-9, la galaxie est la DERNIÈRE repr Nivo de `/especes`** : la Mosaïque a
 * été portée sur un layout `d3.treemap` maison et `treemapAdapter.ts` a été supprimé avec elle. Les
 * renvois ci-dessous à « le treemap » décrivent donc l'ÉTAT ANTÉRIEUR, gardé parce qu'il explique
 * pourquoi CET adapter existe — ils ne pointent plus vers du code vivant.
 *
 * **Delta n°1 vs le treemap = la FORME.** `@nivo/network` ne prend PAS un arbre imbriqué
 * (`children`) mais un **graphe plat** `{ nodes: [{id, …}], links: [{source, target}] }` où
 * `source`/`target` référencent des `node.id`. L'adapter APLATIT `buildTaxoTree` par DFS.
 *
 * **Delta n°2 = l'IDENTITÉ (même piège que le treemap).** `buildTaxoTree` produit
 * `UNKNOWN_BUCKET` (`'Inconnu'`) à CHAQUE niveau + des homonymes taxonomiques ⇒ un `id` en collision
 * fusionnerait des nœuds et mal câblerait les liens. L'adapter désambiguïse chaque `id` en
 * `` `${lbNom}|${compteur DFS}` `` — convention héritée de l'ex-`treemapAdapter.ts` (`id.split('|')[0]`
 * = label). Les `links` référencent CES ids uniques ⇒ jamais d'arête orpheline.
 *
 * **Delta n°3 = l'AGRÉGATION.** Contrairement au treemap (où Nivo somme les feuilles via `d3.sum`),
 * `@nivo/network` **n'agrège rien** : l'adapter DOIT porter une `richness` agrégée sur CHAQUE nœud
 * retenu (feuille ET interne) pour dimensionner le rayon des astres. On appelle donc
 * `computeAggregates(root)` (qui pose déjà `value` agrégé sur les internes) puis on lit `node.value`.
 * ⚠️ `computeAggregates` **mute l'arbre** (pose `value` sur les internes) — SÛR ici car le wrapper
 * `/especes` construit un arbre FRAIS à chaque `useMemo` (jamais un arbre partagé) ; le golden en
 * fait autant (une fixture par cas). `buildPartition` (mapping couleur) ne lit QUE les feuilles
 * (`children ? 0 : value`), donc les valeurs internes posées ici ne le perturbent pas.
 *
 * **Bornage (soupape de scope, story §AC3, leçon Epic 18 « no silent caps »).** La taxo `/especes`
 * a des CENTAINES de familles ⇒ un réseau force-dirigé de 500+ nœuds est un hairball illisible
 * (contraire au JOB « contempler ») ET coûteux (`d3-force` ~O(n²)/itération). On retient donc les
 * **grands embranchements** : `Vivant → règne → phylum → classe` (`maxLevel = 3`, ~dizaines de
 * nœuds), la « galaxie des grands embranchements » — belle et lisible. Ce n'est PAS une troncature
 * muette d'un top-N : c'est une profondeur BORNÉE assumée par le label honnête (« vue d'ambiance,
 * pas de navigation fine »). Les rangs plus profonds (ordre/famille) ne sont pas dessinés, mais leur
 * richesse REMONTE dans la `richness` agrégée de leur classe (via `computeAggregates`) — le rayon
 * d'un astre-classe reflète donc sa richesse spécifique TOTALE. Réglable via `options.maxLevel`.
 *
 * **Métrique (INV-F, ADR-20-04)** : `richness = COUNT(DISTINCT cd_ref_sp)` agrégée — JAMAIS
 * `nb_obs` (divergence assumée vs la galaxie TERRITOIRE, qui pèse par observations). Additivité
 * §D-1 : un `cd_ref_sp` vit dans une seule famille → la somme reste juste.
 */
import type { TaxonRangSupra } from '@/lib/taxonRang'
// ⚠️ Plus de `UNKNOWN_BUCKET` : ce module lit le drapeau `isUnknown` ÉMIS par `buildTaxoTree`,
// il ne compare plus au jeton (D3).
import { LEVEL_TO_RANG, computeAggregates, type TaxonDatum } from './buildTaxoTree'

/**
 * Un nœud au format `@nivo/network` (`id` globalement unique), enrichi des métadonnées de contrat
 * lues au clic/hover/coloriage. `id` = `${lbNom}|${compteur DFS}` (anti-collision) ; `lbNom` = nom
 * BRUT affiché / clé de reconstruction de la `SupraCoord` ET de coloriage (jamais le disambig).
 */
export interface GalaxieNode {
  /** Identité GLOBALEMENT unique (`${lbNom}|${compteur DFS}`) — exigence `@nivo/network`. */
  id: string
  /** Nom BRUT du taxon (`= id.split('|')[0]`) — reconstruit la `SupraCoord` + clé de coloriage. */
  lbNom: string
  /** `0=Vivant … 5=Famille` (hérité de `TaxonDatum.level`). */
  level: number
  /** `LEVEL_TO_RANG[level]` (1..5 → regne/phylum/classe/ordre/famille) ; `null` pour la racine Vivant. */
  rang: TaxonRangSupra | null
  /** Bucket « Inconnu » (taxonomie absente) → **non filtrable** au clic (miroir strict de la table). */
  isUnknown: boolean
  /** Richesse spécifique AGRÉGÉE (`COUNT(DISTINCT cd_ref_sp)`, ADR-20-04) — dimensionne le rayon. */
  richness: number
  /** Story `backlog-filtres-especes-10` : espèces retenues par les filtres et total du catalogue,
   *  recopiés de `TaxonDatum`. Absents sans filtre ; `retenues: 0` = éteint (`etatNoeud`). */
  retenues?: number
  total?: number
}

/** Une arête `parent.id → enfant.id` — `source`/`target` référencent des `GalaxieNode.id` uniques. */
export interface GalaxieLink {
  source: string
  target: string
}

/** Le graphe plat consommé par `ResponsiveNetwork` (`{ nodes, links }`). */
export interface GalaxieNetwork {
  nodes: GalaxieNode[]
  links: GalaxieLink[]
}

export interface GalaxieAdapterOptions {
  /**
   * Profondeur MAX retenue (bornage, §AC3). Défaut `3` (= classe) : `Vivant → règne → phylum →
   * classe`, la « galaxie des grands embranchements ». Les niveaux plus profonds (ordre/famille)
   * sont OMIS du dessin mais leur richesse remonte dans la `richness` de leur classe.
   */
  maxLevel?: number
  /**
   * Inclure la racine `Vivant` (level 0) comme **hub central non filtrable** (défaut `true`) : les
   * règnes y sont reliés ⇒ un seul composant connexe centré (« la galaxie a un centre »). `false` ⇒
   * les règnes sont des racines sans parent (le réseau est une forêt de sous-galaxies par règne).
   */
  includeRoot?: boolean
}

const DEFAULT_MAX_LEVEL = 3 // classe — grands embranchements (soupape de scope)

/**
 * Aplatit la hiérarchie `buildTaxoTree` en graphe FLAT `@nivo/network` à ids globalement uniques +
 * liens parent→enfant, borné à `options.maxLevel`. Pré-ordre DFS ; `root` nul (catalogue vide) →
 * `{ nodes: [], links: [] }` (le wrapper rend un cadre vide plutôt que de crasher Nivo).
 */
export function taxoTreeToNetwork(
  root: TaxonDatum | null,
  options: GalaxieAdapterOptions = {}
): GalaxieNetwork {
  if (!root) return { nodes: [], links: [] }

  const maxLevel = options.maxLevel ?? DEFAULT_MAX_LEVEL
  const includeRoot = options.includeRoot ?? true

  // Pose la `value` agrégée (`COUNT(DISTINCT cd_ref_sp)`) sur les nœuds internes — voir en-tête pour
  // pourquoi la mutation est sûre. Nécessaire car `@nivo/network` n'agrège rien lui-même.
  computeAggregates(root)

  const nodes: GalaxieNode[] = []
  const links: GalaxieLink[] = []
  let counter = 0 // compteur DFS monotone → disambig d'id (aucune collision possible)

  const walk = (node: TaxonDatum, parentId: string | null) => {
    const level = node.level ?? 0
    if (level > maxLevel) return // bornage : rangs plus profonds omis (leur richesse a déjà remonté)

    // Racine `Vivant` non incluse comme hub → on ne crée pas de nœud, on descend vers les règnes
    // comme racines (parentId reste null → aucune arête orpheline).
    if (level === 0 && !includeRoot) {
      node.children?.forEach((c) => walk(c, null))
      return
    }

    const lbNom = node.name
    const id = `${lbNom}|${counter++}`
    nodes.push({
      id,
      lbNom,
      level,
      rang: LEVEL_TO_RANG[level] ?? null,
      // Drapeau ÉMIS par `buildTaxoTree`, jamais redéduit du nom (D3).
      isUnknown: node.isUnknown === true,
      richness: node.value ?? 0,
      ...(node.retenues !== undefined ? { retenues: node.retenues, total: node.total } : {}),
    })
    // Lien vers l'id-unique-parent (jamais vers un nom brut — collisionnerait sur les homonymes).
    if (parentId !== null) links.push({ source: parentId, target: id })

    node.children?.forEach((c) => walk(c, id))
  }

  walk(root, null)
  return { nodes, links }
}
