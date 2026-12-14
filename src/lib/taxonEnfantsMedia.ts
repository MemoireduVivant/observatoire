// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Galerie des « espèces filles » d'un taxon supra — helpers **purs** (story 18-23).
 *
 * Aucune dépendance `pg`, `fetch`, ni `process.env` : ce module est importé par
 *   - la route de serving `/api/taxons/[rang]/[cd_ref]/enfants-media` (2 SQL :
 *     COUNT total + SELECT top-N × 1 photo) + mapping de lignes,
 *   - les tests unitaires (fixtures, sans appel réseau — AC7).
 *
 * Objectif (story 18-48) : rendre la **diversité illustrée** d'une famille/ordre/
 * classe/phylum/règne par un **round-robin stratifié** (1 espèce de chaque
 * sous-groupe, puis on reboucle) + un **pick photo seedé** (la photo d'une espèce
 * varie selon le contexte de fiche et la semaine). N slides = N espèces distinctes,
 * chacune cliquable vers sa fiche (carrousel story 18-24). Réutilise le périmètre
 * catalogue verrouillé (`catalogueRangCol`), le sous-niveau (`taxoSubgroupCol`), et la
 * forme photo `MediaPhoto` + le set `LICENSES_COMMERCIAL` de `taxonMedia.ts` (13-3).
 *
 * ⚠️ PIÈGE N°1 (AC2/AC6) — filtre licence partagé EXISTS == LATERAL + COUNT
 * POST-filtre : quand le flag `photos_nc_allowed` est `false`, la clause de
 * restriction aux licences commerciales est insérée À L'IDENTIQUE dans le `EXISTS`
 * du CTE `eligibles` (stratification sur les espèces réellement affichables) ET dans
 * le sous-select du `JOIN LATERAL`. Le `COUNT(*) OVER () AS n_photos` du pick seedé est
 * calculé DANS ce sous-select déjà filtré : un modulo sur un total brut viserait un
 * `idx` éliminé par la licence ⇒ `WHERE p.idx = …` ne matche rien ⇒ `LATERAL` INNER ⇒
 * espèce évaporée du carrousel. Le `JOIN LATERAL ... ON true` étant un INNER join, une
 * espèce sans photo *éligible* ne produit aucune ligne → exclue du carrousel (voulu :
 * pas de slide vide). `filterByTenant` n'est donc PAS appliqué en JS pour cette route.
 *
 * Noms (série `backlog-noms-fr`, D-N4) : la route sert le `nom_vern` TaxRef BRUT (`nom`, `null`
 * sans vernaculaire) et le `nom_valide`, séparés ; c'est le carrousel qui nomme l'espèce au rendu
 * (`nomAffichableTaxon`). noms-fr-exempt: donnée brute par contrat, nommée par `EnfantsPhotoCarousel`.
 */

import type { TaxonRangSupra } from './taxonRang'
import { catalogueRangCol, taxoSubgroupCol } from './taxonRang'
import { LICENSES_COMMERCIAL, type MediaPhoto } from './taxonMedia'

/** Nombre max d'espèces filles illustrées (1 photo chacune) dans la galerie. */
export const ENFANTS_MEDIA_LIMIT = 10

/** Une espèce fille illustrée : identité minimale + 1 photo (la `default_photo`). */
export interface EnfantMedia {
  cd_ref: number
  /**
   * `NULLIF(nom_vern, '')` : le `nom_vern` TaxRef BRUT (la liste « Citron (Le), Limon (Le), … »),
   * `null` sans vernaculaire. Jamais affiché tel quel : le carrousel en tire le nom français.
   */
  nom: string | null
  nom_valide: string
  nb_obs: number
  photo: MediaPhoto
}

/**
 * Payload renvoyé par la route. `especes: []` = aucune espèce fille à photo (ou
 * table/VM absente) → l'UI (carrousel 18-24) dégrade gracieusement. `nbEspecesTotal`
 * = compte de TOUTES les espèces filles (avec OU sans photo) pour le label « N sur M ».
 */
export interface EnfantsMediaPayload {
  especes: EnfantMedia[]
  nbEspecesTotal: number
}

/** Réponse vide partagée (absence d'espèce + fallback 42P01/42703). */
export const EMPTY_ENFANTS_MEDIA: EnfantsMediaPayload = { especes: [], nbEspecesTotal: 0 }

/** Ligne brute renvoyée par `pg` (SELECT top-N, déjà triée `nb_obs DESC`). */
export interface EnfantMediaRow {
  cd_ref: number
  nom: string | null
  nom_valide: string
  // int Postgres → number ; tolère string par robustesse (pg peut renvoyer un texte).
  nb_obs: string | number
  url: string
  license: string | null
  attribution: string | null
  author: string | null
  source_url: string | null
}

/**
 * Clause SQL `license IN ('cc0','cc-by','cc-by-sa')` dérivée du set
 * `LICENSES_COMMERCIAL` (valeurs whitelistées, constantes — aucune entrée
 * utilisateur, donc sûres en littéral). Insensible à la casse via `lower(...)`.
 */
function commercialLicenseClause(): string {
  const list = Array.from(LICENSES_COMMERCIAL)
    .map((l) => `'${l}'`)
    .join(', ')
  return `lower(tm.license) IN (${list})`
}

/**
 * SQL de sélection **round-robin stratifié × 1 photo seedée** d'un taxon supra
 * (stories 18-23 + 18-48). Trois rôles :
 *
 *  1. **CTE `eligibles`** (AC1/AC2) : filtre la VM catalogue (Epic 10-1) sur sa
 *     colonne `cd_ref_{rang}` (entier, `$1`) RESTREINTE aux espèces **illustrées**
 *     (`EXISTS` sur la table media avec la MÊME clause licence que le LATERAL — sinon
 *     une strate dont le top `nb_obs` n'a pas de photo serait sous-représentée par une
 *     ligne fantôme évincée). Calcule un `ROW_NUMBER() OVER (PARTITION BY
 *     taxoSubgroupCol(rang) ORDER BY nb_obs DESC)` = rang de l'espèce DANS sa strate.
 *  2. **`JOIN LATERAL` seedé** (AC5/AC6) : au lieu de la `default_photo` figée, choisit
 *     la photo par offset déterministe `idx = (($2 + cd_ref) % n_photos)`, où `idx` et
 *     `n_photos` sont calculés DANS un sous-select **déjà filtré licence** (le
 *     `COUNT(*) OVER ()` post-filtre garantit que le modulo ne vise jamais une photo
 *     éliminée — sinon `LATERAL` INNER ⇒ espèce évaporée). `$2` = `seedBase` injecté
 *     par la route (rotation hebdo + décalage inter-niveau, helper `taxonMediaSeed`).
 *     Le `ROW_NUMBER` du pick est ordonné `tm.rang ASC, tm.url ASC` : `tm.url` (clé de
 *     conflit du seed, donc unique par `cd_ref`) est un tie-break **déterministe** —
 *     sans lui, deux photos de même `rang` produiraient un `idx` instable entre runs,
 *     cassant la garantie cache-compatible / déterministe du pick (AC5/AC8).
 *  3. **Interclassement** (AC3) : `ORDER BY rn_groupe ASC, nb_obs DESC, cd_ref ASC`
 *     produit `strateA#1, strateB#1, …, strateA#2, …` ⇒ diversité au lieu d'un mur
 *     monotone. Au rang famille, `taxoSubgroupCol='nom_valide'` ⇒ `rn_groupe=1` partout
 *     ⇒ dégénère en `nb_obs DESC` pur = comportement historique (AC4, régression-zéro).
 *
 * `catalogueRangCol(rang)` et `taxoSubgroupCol(rang)` sont les seuls identifiants
 * interpolés (colonnes whitelistées, `rang` validé en amont par `isTaxonRangSupra`).
 * `$1` (cd_ref entier), `$2` (seedBase) et `$3` (limite) sont positionnels.
 * `catalogueTable`/`mediaTable` sont des `vm(...)` (constantes serveur).
 */
export function buildEnfantsMediaSql(
  catalogueTable: string,
  mediaTable: string,
  rang: TaxonRangSupra,
  ncAllowed: boolean
): string {
  const col = catalogueRangCol(rang)
  const sub = taxoSubgroupCol(rang)
  // Fragment licence partagé À L'IDENTIQUE par le EXISTS du CTE et le sous-select du
  // LATERAL (AC2/AC6) : même `ncAllowed` ⇒ même périmètre de photos éligibles.
  const licence = ncAllowed ? '' : ` AND ${commercialLicenseClause()}`
  return `WITH eligibles AS (
              SELECT c.cd_ref,
                     NULLIF(c.nom_vern, '')                         AS nom,
                     c.nom_valide,
                     c.nb_obs,
                     ROW_NUMBER() OVER (
                       PARTITION BY c.${sub}
                       ORDER BY c.nb_obs DESC, c.cd_ref ASC
                     ) AS rn_groupe
                FROM ${catalogueTable} c
               WHERE c.${col} = $1
                 AND EXISTS (
                   SELECT 1 FROM ${mediaTable} tm
                    WHERE tm.cd_ref = c.cd_ref${licence}
                 )
            )
            SELECT e.cd_ref, e.nom, e.nom_valide, e.nb_obs,
                   m.url, m.license, m.attribution, m.author, m.source_url
              FROM eligibles e
              JOIN LATERAL (
                SELECT p.url, p.license, p.attribution, p.author, p.source_url
                  FROM (
                    SELECT tm.url, tm.license, tm.attribution, tm.author, tm.source_url,
                           ROW_NUMBER() OVER (ORDER BY tm.rang ASC, tm.url ASC) - 1 AS idx,
                           COUNT(*)     OVER ()                         AS n_photos
                      FROM ${mediaTable} tm
                     WHERE tm.cd_ref = e.cd_ref${licence}
                  ) p
                 WHERE p.idx = (($2 + e.cd_ref) % p.n_photos)
              ) m ON true
             ORDER BY e.rn_groupe ASC, e.nb_obs DESC, e.cd_ref ASC
             LIMIT $3`
}

/**
 * SQL du **COUNT total des espèces filles** (avec OU sans photo) — `nbEspecesTotal`
 * (AC2). Même VM catalogue, même périmètre `cd_ref_{rang}` que le SELECT (cohérence
 * transactionnelle), `$1` = cd_ref entier positionnel. Lookup index trivial.
 *
 * `COUNT(DISTINCT c.cd_ref_sp)` (PAS `COUNT(*)`) : le « nombre d'espèces filles » est
 * un compte d'ESPÈCES distinctes = `COUNT(DISTINCT cd_ref_sp)` (ADR-20-04, story
 * backlog-cd-ref-sp-comptage-especes ; le commentaire de la VM
 * `create_web_mv_especes_catalogue.sql` impose déjà cette dédup) — une sous-espèce
 * et son espèce parente ne comptent que pour une. `cd_ref_sp` est une colonne de la
 * VM catalogue (constante, whitelistée par construction du SQL), interpolable.
 */
export function buildEnfantsCountSql(catalogueTable: string, rang: TaxonRangSupra): string {
  const col = catalogueRangCol(rang)
  return `SELECT COUNT(DISTINCT c.cd_ref_sp)::int AS nb_especes_total
            FROM ${catalogueTable} c
           WHERE c.${col} = $1`
}

/**
 * Mappe les lignes DB (SELECT top-N, ordre `nb_obs DESC` porté par le SQL) + le
 * COUNT séparé en payload (AC2). `nb_obs` → `number` ; `photo` reconstituée depuis
 * les colonnes media. `nom` est le `nom_vern` brut (ou `null`), nommé au rendu.
 */
export function mapEnfantsMediaRows(
  rows: EnfantMediaRow[],
  nbEspecesTotal: number
): EnfantsMediaPayload {
  return {
    especes: rows.map((r) => ({
      cd_ref: r.cd_ref,
      nom: r.nom,
      nom_valide: r.nom_valide,
      nb_obs: Number(r.nb_obs),
      photo: {
        url: r.url,
        license: r.license,
        attribution: r.attribution,
        author: r.author,
        source_url: r.source_url,
      },
    })),
    nbEspecesTotal,
  }
}
