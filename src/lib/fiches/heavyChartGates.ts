// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Prédicats de GATE des charts lourds (story 16-6, T3/T4 — A.10).
 *
 * *« Le vrai livrable n'est pas le sunburst, c'est le garde-fou de dégénérescence. »*
 *
 * Deux prédicats PURS (entrée → booléen, aucune dépendance React/rendu/store) :
 *  - {@link passesHierarchyGate} : profondeur suffisante pour mériter sunburst/treemap ;
 *  - {@link passesStatusMassGate} : masse critique d'espèces à statut pour sankey/bump
 *    (réutilisable par waffle 16-5 au rendu 16-7).
 *
 * ⚠️ Frontière 16-6 → 16-7 : 16-6 **possède la logique** (prédicat + seuils nommés). Son
 * **application au rendu** (masquage de la forme, fallback `<DonneesLimitees>`/mention
 * sobre, `getColSpan`) est 16-7. Ne PAS appliquer ces prédicats à un rendu ici.
 */

import { LR_STATUT_CATEGORIES } from '@/lib/especeStatuts'
import type { TaxonSaisonGroupePoint, TaxonStatutCubeEspece, TaxonStructureEspece } from '@/types/fiche-taxon'
import {
  GROUP_CARDINALITY_GATE_MIN_GROUPS,
  FAMILLE_CARDINALITY_GATE_MIN_FAMILIES,
  ESPECE_CARDINALITY_GATE_MIN_ESPECES,
  HIERARCHY_GATE_MIN_DIRECT_CHILDREN,
  HIERARCHY_GATE_MIN_POPULATED_LEVELS,
  STATUS_MASS_GATE_MIN_SPECIES,
} from '@/lib/ficheThresholds'
import type { TaxoHierarchyNode } from './heavyChartTransforms'

/** Rangs pour lesquels la forme hiérarchique dégénère par construction (≤ famille). */
const DEGENERATE_RANGS = new Set(['famille', 'genre', 'espece'])

/** Profondeur maximale de descendance peuplée sous un nœud (feuille = 0). */
function maxPopulatedDepth(node: TaxoHierarchyNode): number {
  if (!node.children || node.children.length === 0) return 0
  return 1 + Math.max(...node.children.map(maxPopulatedDepth))
}

/**
 * Gate de dégénérescence/rang (sunburst, treemap) — A.10.
 *
 * Retourne `false` (→ ne pas monter la forme) **sauf si** le taxon a une vraie
 * profondeur : ≥ {@link HIERARCHY_GATE_MIN_DIRECT_CHILDREN} enfants directs (au premier
 * nœud branchant) ET ≥ {@link HIERARCHY_GATE_MIN_POPULATED_LEVELS} niveaux descendants
 * peuplés. Le « tronc » mono-enfant (chaîne d'ascendance jusqu'au taxon de la fiche) est
 * traversé d'abord — le branchement utile commence au taxon lui-même.
 *
 * En pratique vrai pour règne/phylum/classe/ordre, **faux** à famille et en dessous.
 *
 * @param root  arbre `buildTaxoHierarchy` (ou tout `TaxoHierarchyNode`), `null` → false.
 * @param rang  rang du taxon de la fiche (raccourci : ≤ famille → false d'emblée).
 */
export function passesHierarchyGate(
  root: TaxoHierarchyNode | null,
  rang?: string,
): boolean {
  if (rang && DEGENERATE_RANGS.has(rang)) return false
  if (!root) return false

  // Descendre le tronc mono-enfant jusqu'au premier nœud branchant.
  let node = root
  while (node.children && node.children.length === 1) {
    node = node.children[0]
  }

  const directChildren = node.children?.length ?? 0
  if (directChildren < HIERARCHY_GATE_MIN_DIRECT_CHILDREN) return false
  if (maxPopulatedDepth(node) < HIERARCHY_GATE_MIN_POPULATED_LEVELS) return false
  return true
}

/** Une espèce porte-t-elle un statut de conservation signifiant (LR menacée / protégée / ZNIEFF) ? */
export function isEspeceAStatut(e: TaxonStatutCubeEspece): boolean {
  return (
    e.protege ||
    e.znieff ||
    (!!e.lrCode && (LR_STATUT_CATEGORIES as readonly string[]).includes(e.lrCode))
  )
}

/**
 * Seuil de garde « masse critique d'espèces à statut » (sankey, bump — réutilisable par
 * waffle 16-5) — A.10. Retourne `false` en-dessous de
 * {@link STATUS_MASS_GATE_MIN_SPECIES} espèces *à statut* (esprit
 * `DONNEES_LIMITEES_THRESHOLD`, appliqué au **nombre d'espèces à statut**, PAS au
 * `nb_obs` brut). Sous le seuil → la forme spectaculaire ne s'affiche pas (application = 16-7).
 */
export function passesStatusMassGate(
  especes: ReadonlyArray<TaxonStatutCubeEspece>,
): boolean {
  const nbAStatut = especes.reduce((n, e) => (isEspeceAStatut(e) ? n + 1 : n), 0)
  return nbAStatut >= STATUS_MASS_GATE_MIN_SPECIES
}

/**
 * Gate de cardinalité de la dimension de regroupement (heatmap par groupe) — story 18-7.
 *
 * Masque la heatmap par groupe (`group2_inpn × mois`) quand la dimension de regroupement
 * a **< {@link GROUP_CARDINALITY_GATE_MIN_GROUPS} valeurs distinctes** — généralise le
 * garde-fou de dégénérescence 16-6 ({@link passesHierarchyGate}) à la **cardinalité de
 * série** : une heatmap réduite à une seule ligne « Oiseaux » (toute la descendance dans
 * un seul groupe) est visuellement pauvre et faussement alarmante (la phénologie native
 * couvre déjà le signal temporel mono-groupe).
 *
 * Le comptage **reproduit exactement** ce que rend `saisonGroupeToHeatmap`
 * (`heavyChartTransforms.ts`) : normalisation `group2_inpn || 'Inconnu'` et filtre
 * `mois_obs ∈ [1,12]` — donc le nombre compté = le nombre de lignes effectivement
 * rendues. Un groupe présent uniquement sur des mois invalides (0/13) ne compte pas.
 *
 * @param saison points `cube.structureSaison` (`TaxonSaisonGroupePoint`).
 */
/**
 * Gate de cardinalité GÉNÉRIQUE (story 18-56 — généralisation de `passesGroupCardinalityGate`/18-7 et
 * `passesFamilleCardinalityGate`/18-49). Vrai ssi le nombre de **valeurs distinctes** de `keyFn` sur
 * `items` atteint `min`. Cœur PUR partagé par les trois wrappers de cardinalité (group2 / famille /
 * cd_ref) — un seul endroit où vit le comptage `new Set(...).size >= min`. Aucune dépendance
 * React/rendu/store.
 *
 * @param items  collection à compter (points saison / espèces structure).
 * @param keyFn  extracteur de la clé de cardinalité (normalisation incluse — ex. `|| 'Inconnu'`).
 * @param min    seuil minimal (défaut {@link GROUP_CARDINALITY_GATE_MIN_GROUPS}).
 */
export function passesCardinalityGate<T>(
  items: ReadonlyArray<T>,
  keyFn: (item: T) => string,
  min: number = GROUP_CARDINALITY_GATE_MIN_GROUPS,
): boolean {
  const keys = new Set<string>()
  for (const item of items) keys.add(keyFn(item))
  return keys.size >= min
}

export function passesGroupCardinalityGate(
  saison: ReadonlyArray<TaxonSaisonGroupePoint>,
): boolean {
  return passesCardinalityGate(
    saison.filter((p) => p.mois_obs >= 1 && p.mois_obs <= 12),
    (p) => p.group2_inpn || 'Inconnu',
    GROUP_CARDINALITY_GATE_MIN_GROUPS,
  )
}

/**
 * Gate de cardinalité de la dimension FAMILLE (nuage richesse vs abondance) — story 18-49.
 *
 * Jumeau de {@link passesGroupCardinalityGate} keyé sur `famille` (au lieu de `group2_inpn`) :
 * masque le scatter `scatterRichesse` (`famille × {richesse, abondance}`) quand la dimension de
 * regroupement a **< {@link FAMILLE_CARDINALITY_GATE_MIN_FAMILIES} familles distinctes** — un taxon
 * mono-famille (ex. un ordre à une seule famille) dégénère à **un point unique**, le nuage perd son
 * objet (pas de comparaison sur/sous-prospection inter-familles). Le `minRang:'ordre'` statique ne
 * suffit pas (à l'ordre ~40 % des taxons sont mono-famille).
 *
 * Le comptage **reproduit** la projection de `scatterRichesseFromStructure`/`scatterRichesseFromRows`
 * (normalisation `famille || 'Inconnu'`) — donc le nombre compté = le nombre de points effectivement
 * rendus. Source = espèces du cube `/structure` (`TaxonStructureEspece`).
 *
 * @param especes espèces `cube.structureEspeces` (`TaxonStructureEspece`).
 */
export function passesFamilleCardinalityGate(
  especes: ReadonlyArray<TaxonStructureEspece>,
): boolean {
  return passesCardinalityGate(especes, (e) => e.famille || 'Inconnu', FAMILLE_CARDINALITY_GATE_MIN_FAMILIES)
}

/**
 * Gate de cardinalité de la dimension ESPÈCE (« Top espèces ») — story 18-56. Frère de
 * {@link passesGroupCardinalityGate}/{@link passesFamilleCardinalityGate} keyé sur `cd_ref` : masque
 * le `topEspeces` (barres `cd_ref × nb_obs`) quand le taxon a **< {@link
 * ESPECE_CARDINALITY_GATE_MIN_ESPECES} espèces distinctes** — un taxon **mono-spécifique**
 * (famille/ordre monotypique) dégénère en **barre unique**, le classement perd son objet. Comme les
 * espèces existent à TOUT rang supra, il n'y a PAS de `minRang` statique (≠ scatterRichesse/bumpFamilles)
 * → seul ce gate runtime masque les cas dégénérés. Source = `cd_ref` distincts du cube `/structure`.
 *
 * @param especes espèces `cube.structureEspeces` (`TaxonStructureEspece`).
 */
export function passesEspeceCardinalityGate(
  especes: ReadonlyArray<TaxonStructureEspece>,
): boolean {
  return passesCardinalityGate(especes, (e) => e.cd_ref, ESPECE_CARDINALITY_GATE_MIN_ESPECES)
}
