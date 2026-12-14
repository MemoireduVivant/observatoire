// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-vue-derivee-du-filtre-1` (D1) : **d'où l'arbre du vivant est regardé**,
 * fonction PURE du filtre et de la racine de zoom. Sans React, sans store, sans `pool`.
 *
 * Deux états, deux questions :
 *  - le **filtre** (store) dit CE QUE je regarde. Seule vérité de sélection ;
 *  - la **racine de zoom** (état de présentation de la page, jamais Zustand) dit D'OÙ je le
 *    regarde. Elle n'est écrite que par le double clic (et Maj+Entrée), par le clic sur un
 *    ancêtre du fil principal quand un zoom existe, et par la remise à `null`.
 *
 * La racine EFFECTIVE de la vue se dérive des deux. Elle vaut la racine de zoom tant que le taxon
 * filtré est cette racine ou l'un de ses descendants, et `null` (vue globale) sinon. D'où
 * l'invariant visible : « la vue est zoomée » implique « un filtre est posé ». Aucun état ne peut
 * montrer un dessin zoomé sous « Sélectionnez un taxon ».
 *
 * ⛔ **L'ascendance se résout dans l'ARBRE, jamais dans le filtre** : `setLineageFocus` pose UNE
 * clé et remet les autres à `null` (poser Oiseaux ne pose pas Animalia). Lire le filtre pour
 * savoir si Passériformes est sous Oiseaux ne répondrait donc jamais oui.
 *
 * ⛔ **Deux formats d'identifiant coexistent** (`level:name` de `focusNodeKey`, `rang:lbNom` de
 * `partitionNodeId`) : on ne parse jamais l'un pour fabriquer l'autre. La cible est un
 * `SupraCoord` dérivé directement des clés du filtre, et `partitionNodeId` produit l'id.
 */
import type { SupraCoord } from '@/components/dashboards/representations/types'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { TaxoFilterState } from '@/lib/treeFocus'
import type { TaxonDatum } from './buildTaxoTree'
import { findDatumChain, partitionNodeId, partitionPath } from './partitionLayout'

/**
 * Rangs du PLUS PROFOND au moins profond, avec leur clé de filtre. Même ordre que
 * `FILTER_LEVELS` de `deriveFocusKey` (`treeFocus.ts`), dont cette fonction est la jumelle en
 * monnaie du socle (`SupraCoord`) au lieu de la clé interne `level:name`.
 */
const RANGS_DU_PLUS_PROFOND: ReadonlyArray<readonly [TaxonRangSupra, keyof TaxoFilterState]> = [
  ['famille', 'selectedFamille'],
  ['ordre', 'selectedOrdre'],
  ['classe', 'selectedClasse'],
  ['phylum', 'selectedPhylum'],
  ['regne', 'selectedRegne'],
]

/**
 * TOUS les taxons filtrés au rang le plus profond renseigné, `[]` sans filtre taxonomique. Pur.
 *
 * ⚠️ **Toutes les valeurs, pas la première** : les listes déroulantes du panneau Filtres sont
 * multi-sélection (`applyFilterEvent`), donc zoomé sur Oiseaux, y ajouter Insectes donne
 * `selectedClasse = ['Aves', 'Insecta']`. Juger la vue sur le seul premier élément la laisserait
 * zoomée sur Oiseaux sous des KPI qui couvrent les deux (revue de code du 2026-09-29).
 */
export function ciblesDepuisFiltre(filters: TaxoFilterState | null | undefined): SupraCoord[] {
  if (!filters) return []
  for (const [rang, key] of RANGS_DU_PLUS_PROFOND) {
    const raw = filters[key]
    const noms = (Array.isArray(raw) ? raw : [raw]).filter((n): n is string => !!n)
    if (noms.length > 0) return noms.map((lbNom) => ({ kind: 'supra', rang, lbNom }))
  }
  return []
}

/**
 * Le taxon filtré le plus profond, ou `null` sans filtre taxonomique. Une valeur multi-sélection
 * prend son premier élément (règle de `deriveFocusKey`). Pur. ⚠️ Pour décider de la vue, passer
 * par `ciblesDepuisFiltre` (toutes les valeurs), jamais par celle-ci.
 */
export function cibleDepuisFiltre(filters: TaxoFilterState | null | undefined): SupraCoord | null {
  return ciblesDepuisFiltre(filters)[0] ?? null
}

/** Même nœud (`rang` + `lbNom`, identité d'`isActive`). `null` n'égale rien, pas même `null`. */
export function memeNoeud(a: SupraCoord | null, b: SupraCoord | null): boolean {
  return !!a && !!b && a.rang === b.rang && a.lbNom === b.lbNom
}

/**
 * Racine effective de la vue (règles D1). `null` = vue globale.
 *
 *  - pas de racine de zoom, pas de filtre, ou arbre absent ⇒ `null` ;
 *  - chaque cible est la racine de zoom ou l'un de ses descendants ⇒ la racine de zoom ;
 *  - la racine de zoom n'a aucun enfant (feuille : famille, ou rang compacté) ⇒ `null` ;
 *  - une cible est hors du sous-arbre, ou l'une des deux est introuvable dans l'arbre (refresh de
 *    VM) ⇒ `null`. Jamais une racine qui ferait rendre une vue vide.
 *
 * L'ascendance est celle du dessin : `partitionPath` (donc `findDatumChain`, première occurrence
 * en pré-ordre en cas d'homonymie), la même chaîne que celle que `buildPartition` re-roote.
 */
export function racineEffective(
  root: TaxonDatum | null,
  racineZoom: SupraCoord | null,
  cibles: SupraCoord | readonly SupraCoord[] | null,
): SupraCoord | null {
  const liste: readonly SupraCoord[] = cibles === null ? [] : Array.isArray(cibles) ? cibles : [cibles as SupraCoord]
  if (!root || !racineZoom || liste.length === 0) return null
  const idRacine = partitionNodeId(racineZoom)
  // ⛔ Une racine SANS enfant (famille, ou rang supra dont toutes les espèces s'arrêtent là depuis
  // la compaction des rangs vides) ferait rendre un dessin VIDE : `buildPartition` omet la racine.
  // `isDrillableNode` ne teste que le niveau, cette garde teste l'arbre (revue du 2026-09-29).
  const noeudRacine = findDatumChain(root, idRacine)?.at(-1)
  if (!noeudRacine?.children?.length) return null
  // Multi-sélection : la vue ne reste zoomée que si CHAQUE taxon filtré est dans le sous-arbre.
  const toutesDedans = liste.every((cible) =>
    partitionPath(root, partitionNodeId(cible)).some((maillon) => maillon.id === idRacine)
  )
  return toutesDedans ? racineZoom : null
}
