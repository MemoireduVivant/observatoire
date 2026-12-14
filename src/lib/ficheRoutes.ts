// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Construction centralisée des URLs des fiches taxon (espèce + rangs supra).
 *
 * Story 10-6 (Epic 10) — AC1/AC2 exigent que les liens `/espece/[cd_ref]` et
 * `/taxon/[rang]/[cd_ref]` soient produits par un **helper de route**, jamais
 * concaténés à la main au call-site (cohérence + non-régression liens 10-9).
 *
 * Conventions (docs/routing-fiches.md) :
 *  - `/espece/[cd_ref]` : route canonique fiche espèce (Epic 8).
 *  - `/taxon/[rang]/[cd_ref]` : fiche taxon supra (Epic 9), `rang` ∈ whitelist
 *    `TAXON_RANGS_SUPRA` (`regne`…`famille`, `genre` exclu — non routable).
 *  - `?from=` : href de retour contextuel, validé côté route par `parseFromHref`
 *    (anti open-redirect). On l'encode TOUJOURS via `encodeURIComponent` ; une
 *    valeur falsy (null/undefined/'') n'ajoute pas le query param.
 *
 * Module isomorphe (aucune dépendance `pg` / `process.env`) — importable client
 * et serveur. Miroir du pattern de `FicheTaxonLink` (qui ne couvre que `/espece`).
 */
import type { TaxonRangSupra } from '@/lib/taxonRang'

/**
 * Requête de la fiche : les filtres hérités de l'accueil Espèce d'abord, puis `?from=` encodé.
 * Chaîne vide si rien n'est à écrire.
 *
 * `heritage` (story `backlog-filtres-especes-11-heritage-fiche`) : les paramètres que produit
 * `heritageDepuisAccueil`, jamais composés à la main au call-site. Vide ou absent ⇒ forme d'avant la
 * story, byte pour byte (AC8).
 */
function requete(fromHref?: string | null, heritage?: URLSearchParams | null): string {
  const parts: string[] = []
  const h = heritage?.toString() ?? ''
  if (h) parts.push(h)
  if (fromHref) parts.push(`from=${encodeURIComponent(fromHref)}`)
  return parts.length > 0 ? `?${parts.join('&')}` : ''
}

/**
 * Fragment d'ancre du bloc « Détail des statuts » de la fiche espèce (story
 * `backlog-statuts-s5`, AC3 — cible de la pilule des cards `/especes`).
 *
 * ⚠️ **Constante PARTAGÉE, et c'est tout l'enjeu** : elle est écrite par le producteur du lien
 * ({@link especeFicheHref}) et par la cible (`BlocStatutsEspece`). Deux littéraux se
 * désynchroniseraient en **silence** — le lien resterait valide, la fiche s'ouvrirait, seul le
 * saut ne se ferait pas. Garde : `src/lib/__tests__/ancreStatutsFiche.test.ts`.
 */
export const ANCRE_STATUTS_ESPECE = 'statuts-espece'

/**
 * L'ancre de la table des espèces d'une fiche taxon (`TaxonEspecesTable`), visée par le lien
 * « voir les N espèces » de la répartition par liste rouge (`BlocRepartitionLr`). Partagée pour la
 * même raison que la précédente, et lue par `CLE_DE_L_ANCRE` (story `backlog-bandeau-5`).
 */
export const ANCRE_ESPECES_DU_TAXON = 'especes-du-taxon'

/**
 * URL canonique de la fiche espèce `/espece/[cd_ref]`.
 *
 * `ancre` = fragment (`#…`) ajouté **après** le `?from=`, l'ordre imposé par la syntaxe d'URL.
 */
export function especeFicheHref(
  cdRef: number | string,
  fromHref?: string | null,
  ancre?: string | null,
  heritage?: URLSearchParams | null
): string {
  return `/espece/${String(cdRef)}${requete(fromHref, heritage)}${ancre ? `#${ancre}` : ''}`
}

/** URL de la fiche taxon supra `/taxon/[rang]/[cd_ref]`. */
export function taxonFicheHref(
  rang: TaxonRangSupra,
  cdRef: number | string,
  fromHref?: string | null,
  heritage?: URLSearchParams | null
): string {
  return `/taxon/${rang}/${String(cdRef)}${requete(fromHref, heritage)}`
}

/** Rang d'une fiche, du point de vue des routes : l'espèce n'est pas un rang supra. */
export type FicheRang = 'espece' | TaxonRangSupra

/**
 * Chemin canonique de la fiche COURANTE — sans query, sans `?from=`.
 *
 * ⭐ **C'est la valeur à écrire dans le `?from=` des liens SORTANTS de cette fiche**
 * (fil d'Ariane, descente vers les sous-groupes, tables d'espèces…), story
 * `backlog-retour-fiche-monde-intrinseque` (S3/D6).
 *
 * ⚠️ **Ne JAMAIS propager le `fromHref` REÇU** à un lien sortant. Le modèle est
 * mono-niveau : chaque retour doit défaire EXACTEMENT le dernier saut. Repasser la
 * provenance héritée fait sortir la page courante de la chaîne — le visiteur clique
 * « Oiseaux » depuis le merle et son bouton retour ne connaît déjà plus le merle.
 * C'est le symptôme S3, et il ne fait aucun bruit : les liens restent valides, la
 * navigation fonctionne, seul le retour ment d'un cran de plus à chaque saut.
 *
 * ⛔ Pas de pile encodée (`?from=a,b,c`) : surface open-redirect multipliée par la
 * profondeur, longueur d'URL non bornée (QR codes), et un lien copié-collé
 * transporterait le parcours de celui qui l'a copié.
 *
 * Sert aussi de `canonicalPath` de partage — c'est le même chemin, et en avoir deux
 * fabriques serait exactement la duplication que ce module existe pour éviter.
 */
export function ficheCanonicalPath(rang: FicheRang, cdRef: number | string): string {
  return rang === 'espece' ? especeFicheHref(cdRef) : taxonFicheHref(rang, cdRef)
}
