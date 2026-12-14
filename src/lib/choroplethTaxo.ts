// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Contrat de **filtre 1-dimension** du choroplèthe (story backlog-choropleth-a).
 *
 * Le modèle historique du choroplèthe est **4 dimensions plates corrélées**
 * (`group2_inpn ∧ ordre ∧ famille ∧ cd_ref`), rendues logiquement redondantes par
 * la cascade UI (une famille implique son ordre implique son groupe). Ce module
 * porte le modèle **1D équivalent** : une seule paire `{ rang, valeur }` suffit à
 * exprimer n'importe quelle sélection de l'ancien quadruplet. Il n'ampute AUCUNE
 * capacité — il retire de la redondance.
 *
 * Module **pur** (aucun `pool`, aucun `vm()`, aucune `process.env`) : whitelist de
 * dimensions + résolveur de colonne, testables à 100 % en unitaire et importables
 * des deux routes (`/api/choropleth/suggestions`, `/api/territoires/choropleth`).
 * Les VALEURS restent toujours des paramètres positionnels `$N` ; seules les
 * COLONNES (issues d'ici, constantes serveur whitelistées) sont interpolables.
 *
 * ⚠️ **Réutilise `RANG_COL`** (`taxonRang.ts`, D5) pour les rangs supra — on ne
 * réimplémente pas la table colonne↔rang. On n'ÉTEND PAS `RANG_COL`/`TaxonRangSupra`
 * avec `'groupe'` (comme le suggérait la lettre de D5) : ce type pilote le routage
 * des fiches taxon (`isTaxonRangSupra`, `/taxon/[rang]/[id]`, genre exclu — D3) et y
 * injecter `'groupe'` rendrait `/taxon/groupe/X` routable par accident. La dimension
 * `'groupe'` (= `group2_inpn`, l'entrée « cascade » de l'écran) vit donc ici, à côté
 * de `RANG_COL`, sans le polluer.
 */
import { RANG_COL } from './taxonRang'

/**
 * Dimensions filtrables du choroplèthe, de la plus générale à la plus fine.
 * `groupe` = `group2_inpn` (entrée cascade, AC3) ; `regne…famille` = rangs supra
 * (colonnes dénormalisées des VMs `observatoire_*`) ; `espece` = grain `cd_ref_sp`
 * (ADR-20-04, branche entière — cf. {@link resolveChoroplethFilter}).
 */
export const CHOROPLETH_DIMS = [
  'groupe',
  'regne',
  'phylum',
  'classe',
  'ordre',
  'famille',
  'espece',
] as const

export type ChoroplethDim = (typeof CHOROPLETH_DIMS)[number]

/** Dimensions « texte » (filtrées par `lb_nom` / `group2_inpn`) — `espece` exclue (branche entière). */
export type ChoroplethDimTexte = Exclude<ChoroplethDim, 'espece'>

/**
 * Colonne VM (`observatoire_*` / `observatoire_especes_catalogue`) de chaque
 * dimension texte. Réutilise `RANG_COL` pour les supra (D5, ne pas réimplémenter) ;
 * `groupe` → `group2_inpn`. Whitelist serveur (constantes) → sûre à interpoler ;
 * la VALEUR filtrée reste un paramètre positionnel `$N`.
 */
export const CHOROPLETH_DIM_COL: Record<ChoroplethDimTexte, string> = {
  groupe: 'group2_inpn',
  ...RANG_COL, // regne, phylum, classe, ordre, famille
}

/** Libellé pluriel affichable de chaque dimension (catégories de la réponse suggestions, AC1). */
export const CHOROPLETH_DIM_LABEL: Record<ChoroplethDim, string> = {
  groupe: 'Groupes',
  regne: 'Règnes',
  phylum: 'Embranchements',
  classe: 'Classes',
  ordre: 'Ordres',
  famille: 'Familles',
  espece: 'Espèces',
}

/**
 * Ordre **déterministe** des catégories en mode recherche (AC1), du plus spécifique
 * au plus général (l'exemple d'AC1 place `espece` puis `famille`). L'arbitrage UX
 * final revient à la story B ; ici c'est le contrat serveur stable.
 */
export const CHOROPLETH_SEARCH_ORDER: readonly ChoroplethDim[] = [
  'espece',
  'famille',
  'ordre',
  'classe',
  'phylum',
  'regne',
]

/**
 * Sous-niveau immédiat pour la **descente** (AC4, `?parent=<rang>:<valeur>`) :
 * `groupe`→`ordre`, `regne`→`phylum`, `phylum`→`classe`, `classe`→`ordre`,
 * `ordre`→`famille`, `famille`→`espece`. `espece` est une feuille → `null`.
 * (Le `genre` est absent des VMs — D3 — donc `famille` descend directement à l'espèce.)
 */
const CHILD_DIM: Record<ChoroplethDim, ChoroplethDim | null> = {
  groupe: 'ordre',
  regne: 'phylum',
  phylum: 'classe',
  classe: 'ordre',
  ordre: 'famille',
  famille: 'espece',
  espece: null,
}

/** Garde de type : `v` est-il une dimension choroplèthe whitelistée ? */
export function isChoroplethDim(v: string): v is ChoroplethDim {
  return (CHOROPLETH_DIMS as readonly string[]).includes(v)
}

/** Dimension enfant directe (AC4), ou `null` si feuille (`espece`) / dimension inconnue. */
export function childDimOf(dim: string): ChoroplethDim | null {
  return isChoroplethDim(dim) ? CHILD_DIM[dim] : null
}

/** Filtre 1D résolu : colonne whitelistée (interpolable) + valeur positionnelle. */
export interface ChoroplethFilterResolved {
  /** Colonne SQL whitelistée (issue de {@link CHOROPLETH_DIM_COL} ou `cd_ref_sp`). */
  col: string
  /** Valeur → paramètre positionnel `$N` : `number` (cd_ref_sp) pour `espece`, sinon `string`. */
  value: string | number
}

/**
 * Résout `{ rang, valeur }` en `{ col, value }` filtrable, ou `null` si invalide
 * (rang hors whitelist ⇒ la route répond **400**, jamais une interpolation SQL — AC5).
 *
 * ⚠️ **Deux branches, pas une** (D6) :
 *  - `espece` → colonne `cd_ref_sp` (ADR-20-04, grain espèce replié sous-espèce →
 *    espèce parente) ; `valeur` est parsée en **entier**, invalide ⇒ `null` (400) ;
 *  - dimension texte → colonne `CHOROPLETH_DIM_COL[rang]`, `valeur` texte (`lb_nom` /
 *    `group2_inpn`) passée telle quelle en paramètre positionnel.
 */
export function resolveChoroplethFilter(
  rang: string,
  valeur: string,
): ChoroplethFilterResolved | null {
  if (!isChoroplethDim(rang)) return null
  if (rang === 'espece') {
    const n = parseInt(valeur, 10)
    // `≤ 0` : aucun `cd_ref` n'est nul ou négatif ; `choroValeur=0` venait de la fausse espèce
    // du groupe NULL des suggestions (backlog-noms-fr-0) et filtrait une carte grise.
    if (!Number.isFinite(n) || n <= 0) return null
    return { col: 'cd_ref_sp', value: n }
  }
  // Valeur texte vide/blanche ⇒ null (route → 400) : sans cette garde, `?rang=groupe&valeur=`
  // produirait `WHERE group2_inpn = ''` → 0 ligne silencieuse (carte grise) au lieu d'un
  // refus explicite. Symétrique du rejet de l'id espèce non entier.
  if (valeur.trim() === '') return null
  return { col: CHOROPLETH_DIM_COL[rang], value: valeur }
}

// ─── Modèle de filtre 1D UNIQUE côté client (story backlog-choropleth-b) ──────────
//
// Le store portait 5 champs corrélés (`choroplethGroup2 ∧ ordre ∧ famille ∧ cd_ref ∧
// especeNom`). Ils MEURENT (AC4/AC10) au profit d'un seul objet `{ kind, rang, id,
// label }`. La corrélation était logiquement redondante (une famille implique son
// ordre) : le modèle 1D exprime la même capacité sans la redondance.

/**
 * Filtre choroplèthe actif — modèle 1D (AC10). Source de vérité UNIQUE de la sélection
 * taxonomique de la carte d'accueil. `null` = aucun filtre (mode « non filtré »).
 */
export interface ChoroplethFiltre {
  /** `'espece'` → grain `cd_ref_sp` (ADR-20-04) ; `'supra'` → dimension texte (groupe/rang supra). */
  kind: 'espece' | 'supra'
  /** Dimension whitelistée — source unique colonne↔rang, jamais une entrée HTTP brute. */
  rang: ChoroplethDim
  /** `cd_ref_sp` (number) pour une espèce ; `lb_nom`/`group2_inpn` (string) sinon. */
  id: number | string
  /** Libellé affichable (chip légende AC9 + sidebar AC8). */
  label: string
}

/**
 * Fabrique un {@link ChoroplethFiltre} VALIDÉ, ou `null` si `rang` est hors whitelist
 * (AC10/AC11) ou si l'id espèce n'est pas entier — la seule porte d'entrée d'un filtre,
 * pour qu'aucun « filtre fantôme » (rang illisible) ne puisse être posé.
 */
export function makeChoroplethFiltre(
  rang: string,
  id: number | string,
  label: string,
): ChoroplethFiltre | null {
  if (!isChoroplethDim(rang)) return null
  if (rang === 'espece') {
    const n = typeof id === 'number' ? id : parseInt(id, 10)
    // `≤ 0` ⇒ `null`, symétrique de `resolveChoroplethFilter` (backlog-noms-fr-0).
    if (!Number.isFinite(n) || n <= 0) return null
    return { kind: 'espece', rang, id: n, label }
  }
  // Id supra vide/blanc ⇒ `null` (jamais un « filtre fantôme ») — symétrique de la garde de
  // `resolveChoroplethFilter` (l3 `valeur.trim() === ''`). Sans elle, un `choropleth_default`
  // stocké `{rang:'groupe', valeur:'   '}` (blanc, qui passe `z.string().min(1)`) produirait
  // `WHERE group2_inpn = '   '` → carte grise silencieuse, violant le contrat « illisible ⇒ null ».
  if (String(id).trim() === '') return null
  return { kind: 'supra', rang, id: String(id), label }
}

/**
 * Aiguillage filtré/non-filtré **UNIQUE** (AC11) — remplace le `choroplethGroup2 !== null`
 * disséminé dans les deux `useEffect` de l'ex-panneau du choroplèthe (aujourd'hui
 * `useChoroplethData`), `Map`, `Sidebar`, `Legend`.
 * Un seul call-site à changer si la sémantique de « filtre actif » évolue.
 */
export function isChoroplethFiltre(f: ChoroplethFiltre | null): f is ChoroplethFiltre {
  return f !== null
}

// ─── Policy tenant `allowed_ranks` (D1/D2) — patron share_menu → share_config (14-5) ──

/** Vocabulaire LEGACY du scalaire `max_filter_level` (jamais DROP — D1). */
export type ChoroplethMaxFilterLevel = 'group2' | 'ordre' | 'famille' | 'species'

/**
 * Politique par défaut = **toutes les dimensions** (D1/D2). Une instance vierge n'a
 * aucune restriction : la recherche est pleinement utile out-of-the-box (les rangs
 * supra regne/phylum/classe, introduits par la recherche story A, sont exposés).
 */
export const CHOROPLETH_ALLOWED_RANKS_DEFAULT: readonly ChoroplethDim[] = CHOROPLETH_DIMS

/**
 * Shim read-only du legacy `max_filter_level` (« profondeur max » scalaire de la cascade)
 * → ensemble de dimensions cascade. La cascade historique ne traversait QUE
 * groupe→ordre→famille→espèce : le shim ne produit donc jamais regne/phylum/classe
 * (une instance legacy ne les a jamais eus). D1 : « faire survivre le vocabulaire de la
 * cascade dans un monde sans cascade ». Jamais DROP.
 */
const MAX_FILTER_LEVEL_SHIM: Record<ChoroplethMaxFilterLevel, ChoroplethDim[]> = {
  group2: ['groupe'],
  ordre: ['groupe', 'ordre'],
  famille: ['groupe', 'ordre', 'famille'],
  species: ['groupe', 'ordre', 'famille', 'espece'],
}

/**
 * Résout la policy `allowed_ranks` (D1/D2). Cascade STRICTE :
 *  1. `allowed_ranks` (nouveau format) présent → filtré à la whitelist `ChoroplethDim`
 *     (un tableau explicitement vide = zéro dimension, comme `share_config` `tabs:[]`) ;
 *  2. sinon `max_filter_level` legacy → shim ;
 *  3. sinon → défaut permissif (toutes dimensions).
 *
 * ⚠️ Ne throw JAMAIS (D5) : `max_filter_level` n'est PAS un contrôle de diffusion
 * (vérifié 2026-07-21), c'est une policy d'affichage — le repli permissif est sûr.
 */
export function resolveAllowedRanks(
  raw: { allowed_ranks?: unknown; max_filter_level?: unknown } | null | undefined,
): ChoroplethDim[] {
  const allowed = raw?.allowed_ranks
  if (Array.isArray(allowed)) {
    const filtered = allowed.filter(
      (r): r is ChoroplethDim => typeof r === 'string' && isChoroplethDim(r),
    )
    // Vide APRÈS filtrage mais tableau initialement vide ⇒ intention « couper tout ».
    // Vide car uniquement du bruit ⇒ on retombe sur la cascade legacy/défaut ci-dessous.
    if (filtered.length > 0 || allowed.length === 0) return [...new Set(filtered)]
  }
  const level = raw?.max_filter_level
  if (typeof level === 'string' && level in MAX_FILTER_LEVEL_SHIM) {
    return [...MAX_FILTER_LEVEL_SHIM[level as ChoroplethMaxFilterLevel]]
  }
  return [...CHOROPLETH_ALLOWED_RANKS_DEFAULT]
}
