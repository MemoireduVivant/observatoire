// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Définition UNIQUE de « ce qui est comptable comme espèce ».
 *
 * Story backlog-comptage-especes-rangs-supra (décision D2) — le prédicat vit dans la
 * couche donnée (`taxref_species_map` → colonne `cd_ref_sp`), et ce module est sa seule
 * traduction JS. Aucune représentation, aucun dashboard, aucune route ne redécide.
 *
 * ────────────────────────────────────────────────────────────────────────────────
 * INV-004 (énoncé canonique: docs/invariants/README.md)
 * @invariant:INV-004
 *
 * `cd_ref_sp` a **TROIS** états, et deux d'entre eux s'écrivent pareil en JavaScript :
 *
 * | valeur      | ce que ça veut dire                              | clé de comptage |
 * |-------------|--------------------------------------------------|-----------------|
 * | `undefined` | le feed **ne porte pas** la colonne (VM d'un      | `cd_ref`        |
 * |             | tenant antérieure à la story 20-2)               | (repli gracieux)|
 * | `null`      | la colonne est là et vaut NULL ⇒ le taxon         | `null`          |
 * |             | n'atteint aucun rang espèce (genre, famille…)    | (non comptable) |
 * | `string`    | espèce repliée (sous-espèce → espèce parente)    | la valeur       |
 *
 * ⚠️ `r.cd_ref_sp ?? r.cd_ref` CONFOND `undefined` et `null` — c'est l'écriture qui
 * régnait avant cette story, et elle est fausse dans exactement un sens : elle rebaptise
 * espèce le taxon que le SQL vient d'en exclure. Le KPI serveur (corrigé, car
 * `COUNT(DISTINCT)` ignore les NULL) et le KPI client (non corrigé) divergeraient alors
 * de +18,4 % sur la même page — le bug d'origine, déplacé d'un étage, sans un mot.
 *
 * ⚠️ Et l'erreur symétrique coûte autant : traiter `undefined` comme non comptable
 * ferait afficher **0 espèce** à tout tenant dont la VM ne porte pas encore la colonne.
 * Silencieux, en production, sur un tenant payant. Les deux replis existent, ils ont des
 * sens opposés, et seul ce module a le droit de les distinguer.
 *
 * L'ATTRIBUTION DE STATUT, elle, ne replie jamais : elle reste keyée sur le `cd_ref`
 * réel (INV-004, seconde moitié — cf. `statutsFromRows`).
 * ────────────────────────────────────────────────────────────────────────────────
 */

/**
 * PRIMITIVE — les quatre formes de ligne du dépôt (snake_case serveur, Title Case du
 * feed territoire, camelCase de l'arbre, numérique du catalogue) se ramènent toutes à
 * ce choix-là. Un seul endroit décide, les wrappers ne font que présenter.
 *
 * @param cdRef    identité du taxon (le repli quand la colonne est absente)
 * @param cdRefSp  la colonne `cd_ref_sp` telle qu'elle arrive — `undefined` / `null` / valeur
 */
// INV-004 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-004
export function cleEspece<T extends string | number>(
  cdRef: T,
  cdRefSp: T | null | undefined
): T | null {
  return cdRefSp === undefined ? cdRef : cdRefSp
}

/** Ligne portant de quoi décider si elle compte pour une espèce. */
export interface LigneComptable {
  cd_ref: string
  cd_ref_sp?: string | null
}

/** Idem, au grain du feed territoire (Title Case, cf. `dataJoiner`). */
export interface LigneComptableFeed {
  'Cd Ref': string
  'Cd Ref Sp'?: string | null
}

/** Idem, au grain numérique du catalogue `/especes` (`EspeceCatalogue`). */
export interface LigneComptableNum {
  cd_ref: number
  cd_ref_sp?: number | null
}

/**
 * Clé de dédup « une espèce = une entrée », ou `null` si la ligne n'est pas une espèce.
 *
 * Tout `Set` de comptage d'espèces se remplit avec ça, et saute les `null`.
 */
export function especeKey(r: LigneComptable): string | null {
  return cleEspece(r.cd_ref, r.cd_ref_sp)
}

/** Pendant feed territoire de {@link especeKey}. */
export function especeKeyFeed(o: LigneComptableFeed): string | null {
  return cleEspece(o['Cd Ref'], o['Cd Ref Sp'])
}

/** Pendant numérique de {@link especeKey} (catalogue `/especes`). */
export function especeKeyNum(r: LigneComptableNum): number | null {
  return cleEspece(r.cd_ref, r.cd_ref_sp)
}

/** `true` si la ligne compte pour une espèce (rang espèce ou infra, ou feed sans colonne). */
export function estEspece(r: LigneComptable): boolean {
  return especeKey(r) !== null
}

/** Pendant feed territoire de {@link estEspece}. */
export function estEspeceFeed(o: LigneComptableFeed): boolean {
  return especeKeyFeed(o) !== null
}

/**
 * Ajoute la clé d'espèce d'une ligne à un `Set`, en ignorant les non-espèces.
 * Sucre pour le motif le plus répandu du dépôt (`set.add(r.cd_ref_sp ?? r.cd_ref)`),
 * afin que le site d'appel ne puisse pas « oublier » le cas `null`.
 */
export function addEspece(set: Set<string>, r: LigneComptable): void {
  const k = especeKey(r)
  if (k !== null) set.add(k)
}

/** Pendant feed territoire de {@link addEspece}. */
export function addEspeceFeed(set: Set<string>, o: LigneComptableFeed): void {
  const k = especeKeyFeed(o)
  if (k !== null) set.add(k)
}

/** Pendant numérique de {@link addEspece} (catalogue `/especes`, arbre du vivant). */
export function addEspeceNum(set: Set<number>, r: LigneComptableNum): void {
  const k = especeKeyNum(r)
  if (k !== null) set.add(k)
}

/** Compte les espèces distinctes d'une collection de lignes (non-espèces exclues). */
export function compteEspeces(rows: Iterable<LigneComptable>): number {
  const set = new Set<string>()
  for (const r of rows) addEspece(set, r)
  return set.size
}

/** Pendant feed territoire de {@link compteEspeces}. */
export function compteEspecesFeed(rows: Iterable<LigneComptableFeed>): number {
  const set = new Set<string>()
  for (const o of rows) addEspeceFeed(set, o)
  return set.size
}

/**
 * Fragment SQL à poser dans un `WHERE` sur les LISTES d'espèces (pas sur les comptages,
 * qui sont déjà corrects : `COUNT(DISTINCT)` ignore les NULL nativement).
 *
 * Une liste intitulée « espèces » qui contiendrait un genre rejouerait, une ligne plus
 * bas, le mensonge que le compteur vient d'arrêter de dire (décision Q1-bis / D1).
 */
export const SQL_EST_ESPECE = 'cd_ref_sp IS NOT NULL'
