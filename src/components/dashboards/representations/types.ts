// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Epic 23 — SOCLE (contrat de types PUR) des représentations composables de
 * l'arbre du vivant (`/especes`). Fichier **sans `'use client'`, sans React,
 * sans `pool`** : contrat consommable aussi bien par un Client Component (repr,
 * container) que par une fonction pure (adaptateur de données). Le couplage est
 * à sens unique : le socle ne dépend JAMAIS d'une représentation (`TreeTaxonomique`
 * importe ce fichier, jamais l'inverse).
 *
 * Écrit par la story 23-1 depuis le contrat gelé verbatim par l'audit 23-0
 * (`docs/epic23-audit-socle.md` §C / session §P1 FINAL). `TaxoSpecies` et
 * `HierarchySource` (ex-`TreeSource`) y sont **déplacés** depuis
 * `TreeTaxonomique.tsx` ; ce dernier les ré-exporte pour la rétro-compat.
 */
import type { TaxonRangSupra } from '@/lib/taxonRang'

/**
 * Story 10-7 (AD3) — sous-ensemble taxonomique consommé par `buildTaxoTree`.
 * `ReadonlyMap` est covariant en valeur : un `Map<string, SpeciesData>` (mode
 * territoire) reste assignable, et le catalogue espèce (`treeSourceAdapter`) peut
 * fournir des objets narrow. Les champs sont nullables (résolus en `'Inconnu'`).
 */
export interface TaxoSpecies {
  regne: string | null
  phylum: string | null
  classe: string | null
  ordre: string | null
  famille: string | null
  /**
   * cd_ref de l'espèce parente repliée (`cd_ref_sp`, ADR-20-04) — clé de dédup du
   * comptage d'espèces dans `buildTaxoTree`.
   *
   * ⚠️ TROIS états (backlog-comptage-especes-rangs-supra) :
   * - `undefined` : la source ne porte pas le champ. C'est le cas du mode TERRITOIRE
   *   (son `observedCdRefs` est déjà déduit aux représentants d'espèce via
   *   `buildSpeciesRepresentatives`) et des fixtures dégradées ⇒ repli sur `cd_ref`,
   *   comptage historique.
   * - `null` : le taxon n'est PAS une espèce (genre, famille, ordre…) ⇒ il n'entre pas
   *   dans l'arbre du tout. C'est ce qui fait disparaître les nœuds auto-référents
   *   (« Chiroptera » comme feuille de l'arbre des espèces) PAR CONSTRUCTION, sans
   *   aucune règle d'affichage (décision D5 / AC négatif N3).
   * - valeur : espèce repliée (sous-espèce → parente).
   *
   * Lire via `especeKeyNum`/`cleEspece` de `src/lib/especeComptable.ts`. */
  cdRefSp?: number | null
}

/**
 * Coordonnée d'un nœud dans une représentation de l'arbre du vivant — la **monnaie
 * du socle** (audit §C, session §P1 FINAL). Union discriminée `kind` :
 * - `supra`   : nœud interne (règne→famille) — arbre / icicle / sunburst / table ;
 * - `species` : feuille espèce (table 23-2) — navigation seule (`/espece/[cd_ref]`).
 *
 * **Invariant encodé par le type** : `SupraCoord` (`Extract<NodeCoord, {kind:'supra'}>`)
 * exclut structurellement `{kind:'species'}`. Comme `RepresentationProps.activeSelection`
 * est typée `SupraCoord | null`, une espèce **ne peut pas** habiter la sélection active :
 * le compilateur — pas une convention orale — interdit d'y placer une espèce, donc
 * **aucune branche morte `if (coord.kind === 'species')`** dans un futur container de
 * cross-filter. 3 canaux orthogonaux : filtrer (supra) / naviguer (espèce) / survoler
 * (les deux).
 */
export type NodeCoord =
  | { kind: 'supra'; rang: TaxonRangSupra; lbNom: string } // nœuds internes : arbre/icicle/sunburst
  | { kind: 'species'; cdRef: number } // feuilles espèces (table) — navigation only

export type SupraCoord = Extract<NodeCoord, { kind: 'supra' }>

/**
 * Story 10-7 (AD3) — source hiérarchique injectée (mode `/especes`), débaptisée
 * de `TreeSource` par 23-1.
 * - `speciesData` : taxonomie par `cd_ref` (clé `String(cd_ref)`) — alimente `buildTaxoTree`.
 * - `observedCdRefs` : **catalogue complet** (C1 — jamais réduit par un chip).
 * - `cdRefByNode` : **re-keyé 23-1** `"${rang}:${lbNom}"` (rang textuel = monnaie du
 *   socle) → cd_ref TaxRef du nœud supra (card 10-8). Anciennement `"${level}:${lbNom}"`
 *   (index numérique @nivo) ; ce string `level:name` **reste interne** au rendu @nivo/tree
 *   (focus / couleur / marquage), il ne fuit jamais dans cette map de contrat (audit §D-1).
 */
export interface HierarchySource {
  speciesData: ReadonlyMap<string, TaxoSpecies>
  observedCdRefs: ReadonlySet<string>
  cdRefByNode: ReadonlyMap<string, number>
  /**
   * Story `backlog-arbre-couleurs-2` (D2-6) : `"${rang}:${lbNom}"` → `group2_inpn` partagé par TOUTES
   * les espèces sous le nœud (« Reptiles » sous `Squamata`). Absent quand le nœud mêle plusieurs
   * groupes (`Chordata` porte Amphibiens et Reptiles) : l'infobulle n'invente pas de groupe. Champ
   * absent hors catalogue espèce (mode territoire).
   */
  groupeParNoeud?: ReadonlyMap<string, string>
  /**
   * Story `backlog-filtres-especes-10` — ce que les filtres de l'accueil ont gardé, et comment
   * l'arbre le montre. Absent = aucun filtre : l'arbre est rendu tel qu'avant la story.
   *
   * ⚠️ **Un champ de la SOURCE, pas une 5ᵉ prop du contrat** : les sept représentations lisent déjà
   * leur arbre par `arbreDeSource(source)` ; le filtrage y entre sans élargir `RepresentationProps`
   * (axe INV-B) ni faire savoir au host qui en a besoin (INV-A).
   *
   * ⛔ `observedCdRefs` reste le catalogue COMPLET (C1) : la sélection est un second ensemble, jamais
   * une réduction du premier. C'est ce qui permet de dire « 4 sur 61 ».
   */
  filtrage?: FiltrageArbre
}

/**
 * Le filtrage injecté dans la source (story `backlog-filtres-especes-10`, AC1).
 * - `selection` : `String(cd_ref)` des taxons retenus par les filtres (même clé qu'`observedCdRefs`) ;
 * - `mode` : `'griser'` garde l'arbre entier et éteint ce qui est hors sélection, `'retirer'` élague
 *   en amont du layout. Le mode `auto` est RÉSOLU par la page avant d'arriver ici (hystérésis).
 */
export interface FiltrageArbre {
  selection: ReadonlySet<string>
  mode: 'griser' | 'retirer'
}

/**
 * Contrat FINAL des représentations composables (audit §C, verbatim). 4 props +
 * `onHover?` — 3 canaux ORTHOGONAUX :
 * - **Filtrer** : `activeSelection` (IN) + `onFilterNode` (OUT), `SupraCoord` seulement
 *   (supra → `applyFilterEvent`/`setTaxoFocus`, name-based ; `null` = clear) ;
 * - **Naviguer** : `onNavigateSpecies` (OUT), `cdRef: number` (espèce →
 *   `router.push('/espece/[cd_ref]')`). Jamais un filtre (règle d'or A6 « naviguer ≠ filtrer ») ;
 * - **Survoler** : `onHover?` (OUT), `NodeCoord` (les deux `kind`) — highlight visuel, PAS filtre.
 *
 * ⚠️ En 23-1 ce contrat est **écrit mais pas encore consommé** par une représentation :
 * l'adoption par un container `/especes` (adaptation store ↔ contrat) arrive en 23-2/23-4.
 */
export interface RepresentationProps {
  source: HierarchySource
  activeSelection: SupraCoord | null // cross-filter IN — SEUL le supra est cross-filtrable
  onFilterNode: (coord: SupraCoord | null) => void // cross-filter OUT (supra → applyFilterEvent ; null = clear)
  onNavigateSpecies: (cdRef: number) => void // navigation OUT (espèce → router.push /espece/[cd_ref])
  onHover?: (coord: NodeCoord | null) => void // hover : les deux kinds (highlight visuel, PAS filtre)
}
