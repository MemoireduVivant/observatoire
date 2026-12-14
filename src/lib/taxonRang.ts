// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Whitelist serveur des rangs taxonomiques supra **routables** (fiches taxon
 * multi-rang, Epic 9). Architecture §1.4.
 *
 * Un « rang supra » est un rang taxonomique au-dessus de l'espèce pour lequel
 * on sait construire une fiche : on filtre une VM `observatoire_*` sur sa
 * colonne-rang dénormalisée (`regne`/`phylum`/`classe`/`ordre`/`famille`) — le
 * grain auquel les VMs sont déjà agrégées (cf. `docs/sql-geonature.md`, grain commun).
 *
 * `genre` est volontairement **exclu** (décision archi D1) : la colonne `genre`
 * n'existe pas dénormalisée dans les VMs `observatoire_*`, donc le rang genre
 * n'est pas routable par match colonne-nom. Ne PAS l'ajouter sans une VM/colonne
 * dédiée.
 *
 * Codes `id_rang` (`RANG_ID`) confirmés présents sur `taxonomie.taxref` de
 * une instance en service au spike Story 9-1 (2026-06-03) :
 *   KD=Règne, PH=Phylum, CL=Classe, OR=Ordre, FM=Famille (table
 *   `taxonomie.bib_taxref_rangs`). En cas de bascule sur une instance dont les
 *   codes divergeraient, ajuster `RANG_ID` aux valeurs réelles.
 *
 * Module **isomorphe** (importable serveur ET client) : aucune dépendance `pg`
 * ni `process.env`. Les valeurs sont des constantes statiques whitelistées,
 * donc interpolables dans un template literal SQL côté serveur (jamais une
 * entrée utilisateur — cf. `perimetreSupra` dans `taxonStatsQueries.ts`).
 */

import { translateTaxonLabel } from '@/utils/formatters'

/** Rangs supra routables, du plus haut au plus bas (ordre du fil d'Ariane). */
export const TAXON_RANGS_SUPRA = ['regne', 'phylum', 'classe', 'ordre', 'famille'] as const

export type TaxonRangSupra = (typeof TAXON_RANGS_SUPRA)[number]

/**
 * Nom de la **colonne-rang dénormalisée** dans les VMs `observatoire_*` pour
 * chaque rang. Constante serveur whitelistée → interpolable en SQL (la VALEUR
 * `lb_nom` filtrée reste, elle, un paramètre positionnel `$N`).
 */
export const RANG_COL: Record<TaxonRangSupra, string> = {
  regne: 'regne',
  phylum: 'phylum',
  classe: 'classe',
  ordre: 'ordre',
  famille: 'famille',
}

/**
 * Code `id_rang` TaxRef correspondant — utilisé par `getTaxonIdentite` (Story
 * 9-3) pour la garde de cohérence rang↔cd_ref (`WHERE id_rang = $2`).
 * Confirmé sur une instance en service au spike Story 9-1.
 */
export const RANG_ID: Record<TaxonRangSupra, string> = {
  regne: 'KD',
  phylum: 'PH',
  classe: 'CL',
  ordre: 'OR',
  famille: 'FM',
}

/**
 * Libellé français affichable de chaque rang supra (Title case). Sert au
 * surtitre de l'identité fiche taxon (Story 9-7, affiché en majuscules via la
 * classe `uppercase`) et aux libellés de retour contextuels. `phylum` →
 * « Embranchement » (terme français, UX §3.3).
 */
export const RANG_LIBELLE: Record<TaxonRangSupra, string> = {
  regne: 'Règne',
  phylum: 'Embranchement',
  classe: 'Classe',
  ordre: 'Ordre',
  famille: 'Famille',
}

/**
 * Sujet d'une fiche taxon supra, « Rang : Nom » (« Classe : Mammifères »). Story
 * `backlog-export-png-2` (D3) : SOURCE UNIQUE de l'en-tête de la fiche ET de l'en-tête du PNG,
 * qui ne peuvent plus diverger. Le nom passe par `translateTaxonLabel` : français s'il existe,
 * latin sinon, jamais les deux. Sans nom (`'—'`, le repli de l'identité SSR, ou vide) : le
 * libellé de rang seul.
 */
export function sujetTaxon(rang: TaxonRangSupra, lbNom: string): string {
  const libelle = RANG_LIBELLE[rang]
  return lbNom && lbNom !== '—' ? `${libelle} : ${translateTaxonLabel(lbNom)}` : libelle
}

/** Ordre canonique des rangs (haut → bas), pour l'affichage du fil d'Ariane. */
export const RANG_ORDER: readonly TaxonRangSupra[] = TAXON_RANGS_SUPRA

/**
 * Nom de la **colonne `cd_ref_{rang}` dénormalisée** dans la VM catalogue
 * (`observatoire_especes_catalogue`, Epic 10-1) pour un rang supra donné. C'est le
 * point UNIQUE de résolution du « périmètre catalogue » d'un taxon supra : filtrer
 * la descendance d'un taxon = `WHERE c.{catalogueRangCol(rang)} = $1` (`$1` = cd_ref
 * **entier** du taxon supra). Partagé par les stories 13-2 (agrégation répartition)
 * et 13-3 (espèce représentative pour les photos) — D7 : un seul
 * endroit à corriger si la stratégie de périmètre change (ex. bascule sur une CTE
 * récursive en cas d'homonymie inter-règne avérée).
 *
 * Valeur whitelistée (constante serveur dérivée de `RANG_COL`) → interpolable en
 * SQL ; le `rang` doit être validé en amont par `isTaxonRangSupra`.
 */
export function catalogueRangCol(rang: TaxonRangSupra): string {
  return `cd_ref_${RANG_COL[rang]}`
}

/** Garde de type : `v` est-il un rang supra routable whitelisté ? */
export function isTaxonRangSupra(v: string): v is TaxonRangSupra {
  return (TAXON_RANGS_SUPRA as readonly string[]).includes(v)
}

/**
 * Colonne du **sous-niveau immédiat DISPONIBLE** d'un rang supra (story opt-in #1, T3) —
 * source UNIQUE serveur du défaut de l'axe `taxo` quand le client n'a pas posé de colonne
 * explicite (`taxo_col` absent ⇒ chemin dropdown 17-5) :
 *
 *   regne→phylum, phylum→classe, classe→ordre, ordre→famille (colonnes `RANG_COL`),
 *   **famille→`nom_valide` (ESPÈCE)** : le `genre` étant absent des VMs (archi D1), on
 *   affine au plus fin disponible.
 *
 * Valeur whitelistée (colonne réelle des VMs `observatoire_*`) → sûre à interpoler en SQL.
 * Miroir serveur de `ficheTaxoSubgroupKey` (selectors.ts, côté moteur client) — cette
 * dernière délègue ici pour rester l'unique source de vérité du sous-niveau.
 */
export function taxoSubgroupCol(rang: TaxonRangSupra): string {
  switch (rang) {
    case 'regne':
      return RANG_COL.phylum
    case 'phylum':
      return RANG_COL.classe
    case 'classe':
      return RANG_COL.ordre
    case 'ordre':
      return RANG_COL.famille
    case 'famille':
      return 'nom_valide' // genre absent (D1/Q4) → affinage à l'espèce
  }
}

/**
 * Rangs **descriptibles** : les 5 supra + `espece`. Whitelist de la route
 * `/api/taxons/[rang]/[cd_ref]/description` (story prep-postepic10-11), dont la
 * table `taxon_descriptions` est clé `(cd_ref, rang)` et porte des lignes
 * espèce (rang `'espece'`, cd_ref = TaxRef P3186) ET supra (cd_ref résolu à
 * l'ingestion). Contrairement aux autres routes `/api/taxons/*` (stats, mailles,
 * especes) qui filtrent une VM par colonne-rang dénormalisée et excluent donc
 * `espece`, la route description sert TOUS les nœuds de l'arbre `/especes` —
 * espèce comprise. `genre` reste exclu (non routable, archi D1).
 *
 * Le `rang` validé ici part en **paramètre positionnel** dans le SQL de serving
 * (`WHERE cd_ref = $1 AND rang = $2`) — c'est une VALEUR, jamais un identifiant
 * interpolé. La whitelist sert de garde 400 précoce (parité avec les routes
 * sœurs), pas de protection anti-injection (déjà assurée par le param positionnel).
 */
export const TAXON_RANGS_DESCRIPTIBLES = [...TAXON_RANGS_SUPRA, 'espece'] as const

export type TaxonRangDescriptible = (typeof TAXON_RANGS_DESCRIPTIBLES)[number]

/** Garde de type : `v` est-il un rang descriptible whitelisté (supra + espece) ? */
export function isTaxonRangDescriptible(v: string): v is TaxonRangDescriptible {
  return (TAXON_RANGS_DESCRIPTIBLES as readonly string[]).includes(v)
}

// ─── Seuil de rang par visualisation (story backlog-fiche-admin-seuil-rang-visu) ───

/**
 * Sens du seuil de rang d'une visu fiche (surface admin lisible, story
 * backlog-fiche-admin-seuil-rang-visu) :
 *  - `'haut'` (défaut système) : « du haut JUSQU'AU plancher » — visible des rangs hauts
 *    jusqu'au seuil INCLUS, masquée en dessous (ex. Top familles → seuil `ordre` :
 *    visible règne/phylum/classe/ordre, masquée famille) ;
 *  - `'bas'`  : inversion — masquée AU-DESSUS du seuil, visible à partir du seuil INCLUS
 *    et en dessous. Affordance offerte (icône ⇅), AUCUNE visu seedée ne l'utilise au départ.
 */
export const SENS_RANG_SEUIL = ['haut', 'bas'] as const
export type RangSeuilSens = (typeof SENS_RANG_SEUIL)[number]

/**
 * **L'UNIQUE inégalité du système de seuil de rang** (story
 * backlog-fiche-admin-seuil-rang-visu, T1/AC4). Le rang de la fiche est-il DANS la
 * fenêtre fermée `[rangMin .. rangMax]` (bornes INCLUSES) de `TAXON_RANGS_SUPRA` ?
 *
 * Tout le reste (seuil + sens admin) est un adaptateur PUR vers ces bornes
 * ({@link rangBoundsFromSeuilSens}) : personne ne réécrit `<=`/`>=` ailleurs — c'est le
 * piège n°1 (le sens s'inverse selon qu'on raisonne « profondeur » ou « hauteur » dans
 * `TAXON_RANGS_SUPRA`). Monotone, déterministe, isolée ici.
 *
 * Un rang hors whitelist (indexOf `-1`) sort de la fenêtre par construction (`-1 < 0`) —
 * la décision de fail-open éventuelle appartient à l'appelant (gate), pas à cette primitive.
 */
export function passesRangWindow(
  rangFiche: TaxonRangSupra,
  rangMin: TaxonRangSupra,
  rangMax: TaxonRangSupra,
): boolean {
  const i = TAXON_RANGS_SUPRA.indexOf(rangFiche)
  if (i < 0) return false
  return i >= TAXON_RANGS_SUPRA.indexOf(rangMin) && i <= TAXON_RANGS_SUPRA.indexOf(rangMax)
}

/**
 * Adaptateur PUR « seuil + sens » → bornes `[min, max]` (story
 * backlog-fiche-admin-seuil-rang-visu, T1) — la seule couche qui traduit la surface admin
 * (lisible par un humain) vers le cœur monotone ({@link passesRangWindow}) :
 *  - `'haut'` ⇒ `[regne, seuil]` (du plus haut JUSQU'AU seuil inclus) ;
 *  - `'bas'`  ⇒ `[seuil, famille]` (du seuil inclus jusqu'au plancher).
 *
 * `regne` = premier rang, `famille` = dernier rang de `TAXON_RANGS_SUPRA` (dérivés, jamais
 * codés en dur — suit l'ordre canonique haut→bas).
 */
export function rangBoundsFromSeuilSens(
  seuil: TaxonRangSupra,
  sens: RangSeuilSens,
): { min: TaxonRangSupra; max: TaxonRangSupra } {
  const FIRST = TAXON_RANGS_SUPRA[0]
  const LAST = TAXON_RANGS_SUPRA[TAXON_RANGS_SUPRA.length - 1]
  return sens === 'bas' ? { min: seuil, max: LAST } : { min: FIRST, max: seuil }
}
