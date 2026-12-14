// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helpers serveur pour les routes/Server Components qui ont besoin d'une
 * identité minimale d'une espèce (cd_ref, noms, groupe INPN).
 *
 * Story 8-1 (architecture §4.7). Utilisé par `app/espece/[cd_ref]/page.tsx`
 * pour générer le `<title>` métadata et décider `notFound()` avant d'hydrater
 * le Client Component.
 *
 * SQL hardcodé `taxonomie.taxref` : schéma source GeoNature, identique sur
 * toutes les instances (`web` comme `mdv`). Ne PAS utiliser
 * `vm()` ici — `vm()` est réservé aux tables applicatives `${DB_SCHEMA}.*`.
 *
 * Filtre `cd_nom = cd_ref` : impose un taxon valide TaxRef. Un synonyme
 * (`cd_nom <> cd_ref`) ne doit pas avoir de fiche dédiée, l'utilisateur
 * arrive forcément depuis une table territoire qui a déjà résolu sur
 * `cd_ref`.
 *
 * Story 9-2 : consulte `resolveFicheBypass` avant `pool.query` pour les
 * tests E2E fiche valide sans DB. Inerte en prod (OBS_E2E_BYPASS_SECRET absent).
 * ⚠️ 9-3 : appeler resolveFicheBypass(reqHeaders, cdRef, 'taxon') en tête
 * de getTaxonIdentite, même pattern.
 *
 * Story `backlog-sensibilite-5a` (B8, B9) — RÈGLE D'EXISTENCE : un taxon a une fiche si TaxRef le
 * connaît ET s'il a au moins une observation diffusée (couche de diffusion, groupe de l'espèce
 * comme en `sse=1`). Une espèce entièrement `non_diffuse` rend donc exactement la réponse d'un
 * `cd_ref` inconnu, sur chaque surface ; un taxon TaxRef jamais observé aussi. Un message
 * « masqué » distinct fuirait autant que la fiche. Le contrôle vient APRÈS le bypass E2E.
 * Couche absente : `CoucheIndisponibleError` remonte (page en `error.tsx`, routes en 5xx),
 * jamais une fiche servie sans contrôle.
 */
import { cache } from 'react'
import pool from './db'
import { getPerimetreRegnes, sqlFiltreRegne } from './perimetreRegnes'
import { getPerimetrePrevisualise } from './adminConfigEffective'
import { resolveFicheBypass } from './e2eBypass'
import { RANG_COL, RANG_ID, type TaxonRangSupra } from './taxonRang'
import { resolveGroupeEspece } from './fiches/groupeEspece'
import {
  interrogerCouche,
  sqlClauseExisteDiffusee,
  sqlExisteDiffusee,
  type ColonneRangSupra,
  type PredicatTaxon,
} from './sensibilite/lectureObservations'
import type { PerimetreRegnes } from './perimetreRegnesCore'
// Type isomorphe (sans dépendance `pg`) — source canonique dans @/types.
import type { CdRefAncetres } from '@/types/fiche-espece'

export type { CdRefAncetres }

/** Interface minimale pour la lecture des headers HTTP (Headers natif ou ReadonlyHeaders Next.js). */
interface HeadersLike {
  get(name: string): string | null
}

export interface EspeceIdentiteServer {
  cdRef: number
  nomValide: string
  nomVern: string | null
  group2Inpn: string | null
  /** Story 9-3 (additif) : cd_ref des rangs ancêtres → fil d'Ariane espèce cliquable. */
  cdRefAncetres: CdRefAncetres
}

export interface TaxonIdentiteServer {
  cdRef: number
  rang: TaxonRangSupra
  lbNom: string
  regne: string | null
  phylum: string | null
  classe: string | null
  ordre: string | null
  famille: string | null
  /** cd_ref de chaque rang ancêtre (null si non résolu) — alimente le fil d'Ariane cliquable. */
  cdRefAncetres: CdRefAncetres
}

/** Convertit une colonne `cd_ref::text` (nullable) en number | null. */
export function toNumOrNull(v: string | null): number | null {
  return v == null ? null : Number(v)
}

/**
 * Bloc SQL des 5 sous-requêtes scalaires qui résolvent le `cd_ref` de chaque
 * rang ancêtre à partir des noms dénormalisés de la table source
 * (`s.regne`…`s.famille`). Partagé entre `getTaxonIdentite`, `getEspeceIdentite`
 * et la route `/api/especes/[cd_ref]/identite` (même logique, Story 9-3 §1.5).
 *
 * Sous-requêtes scalaires (`LIMIT 1`) plutôt que `LEFT JOIN` : un nom de rang
 * supra peut être porté par plusieurs taxons valides homonymes (familles/ordres
 * entre règnes) ; un join démultiplierait alors la ligne d'identité, et comme
 * l'enveloppe externe n'a pas de `LIMIT 1`, `rows[0]` deviendrait arbitraire.
 * La sous-requête scalaire garantit exactement une valeur (ou NULL) par ancêtre.
 * À utiliser dans le `SELECT` d'une requête dont le `FROM` est aliasé `s`.
 */
export const ANCESTORS_SELECT = `(SELECT a.cd_ref FROM taxonomie.taxref a WHERE a.cd_nom = a.cd_ref AND a.id_rang = 'KD' AND a.lb_nom = s.regne LIMIT 1)::text   AS cd_ref_regne,
       (SELECT a.cd_ref FROM taxonomie.taxref a WHERE a.cd_nom = a.cd_ref AND a.id_rang = 'PH' AND a.lb_nom = s.phylum LIMIT 1)::text  AS cd_ref_phylum,
       (SELECT a.cd_ref FROM taxonomie.taxref a WHERE a.cd_nom = a.cd_ref AND a.id_rang = 'CL' AND a.lb_nom = s.classe LIMIT 1)::text  AS cd_ref_classe,
       (SELECT a.cd_ref FROM taxonomie.taxref a WHERE a.cd_nom = a.cd_ref AND a.id_rang = 'OR' AND a.lb_nom = s.ordre LIMIT 1)::text   AS cd_ref_ordre,
       (SELECT a.cd_ref FROM taxonomie.taxref a WHERE a.cd_nom = a.cd_ref AND a.id_rang = 'FM' AND a.lb_nom = s.famille LIMIT 1)::text AS cd_ref_famille`

/** Ligne brute des colonnes `cd_ref_*` ancêtres. */
export interface AncetresRow {
  cd_ref_regne: string | null
  cd_ref_phylum: string | null
  cd_ref_classe: string | null
  cd_ref_ordre: string | null
  cd_ref_famille: string | null
}

export function mapAncetres(row: AncetresRow): CdRefAncetres {
  return {
    regne: toNumOrNull(row.cd_ref_regne),
    phylum: toNumOrNull(row.cd_ref_phylum),
    classe: toNumOrNull(row.cd_ref_classe),
    ordre: toNumOrNull(row.cd_ref_ordre),
    famille: toNumOrNull(row.cd_ref_famille),
  }
}

const EMPTY_ANCETRES: CdRefAncetres = {
  regne: null,
  phylum: null,
  classe: null,
  ordre: null,
  famille: null,
}

/**
 * Le groupe de l'espèce a-t-il au moins une observation diffusée (B8) ? Second temps de la règle,
 * joué seulement quand l'espèce seule n'en a pas. Couche illisible : `CoucheIndisponibleError`,
 * jamais `true` par défaut.
 */
async function aDesObservationsDiffusees(predicat: PredicatTaxon, perimetre: PerimetreRegnes): Promise<boolean> {
  const q = sqlExisteDiffusee(predicat, perimetre)
  const r = await interrogerCouche(() => pool.query<{ existe: boolean }>(q.sql, q.params))
  return r.rows[0]?.existe === true
}

// Requête DB pure mise en cache par (cdRef) — déduplique les doubles appels
// generateMetadata + page body dans le même cycle de rendu serveur.
const _queryEspeceIdentiteDB = cache(async (cdRef: number): Promise<EspeceIdentiteServer | null> => {
  // Périmètre taxonomique du tenant (story backlog-perimetre-regnes-admin) : hors périmètre,
  // la CTE ne rend AUCUNE ligne ⇒ `null` ⇒ `notFound()` côté page. Délibérément une 404 et
  // non une fiche vide : une URL partagée avant le réglage ne doit pas continuer de servir
  // un taxon que l'instance n'expose plus.
  const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
  const filtreEspece = sqlFiltreRegne('tx', 2, perimetre)
  // B8 : l'existence de l'espèce SEULE, dans la même requête (un aller-retour de moins).
  const diffusee = sqlClauseExisteDiffusee({ kind: 'espece', colonneCdRef: 'tx.cd_ref' }, perimetre, 2 + filtreEspece.params.length)
  const result = await interrogerCouche(() =>
    pool.query<
      {
        cd_ref: string
        lb_nom: string
        nom_vern: string | null
        group2_inpn: string | null
        diffusee: boolean | null
      } & AncetresRow
    >(
      `WITH self AS (
         SELECT tx.cd_ref, tx.lb_nom, tx.nom_vern, tx.group2_inpn,
                tx.regne, tx.phylum, tx.classe, tx.ordre, tx.famille,
                ${diffusee.clause} AS diffusee
           FROM taxonomie.taxref tx
          WHERE tx.cd_nom = tx.cd_ref AND tx.cd_ref = $1${filtreEspece.clause}
          LIMIT 1
       )
       SELECT s.cd_ref::text AS cd_ref,
              s.lb_nom,
              s.nom_vern,
              s.group2_inpn,
              s.diffusee,
              ${ANCESTORS_SELECT}
         FROM self s`,
      [cdRef, ...filtreEspece.params, ...diffusee.params]
    )
  )
  if (result.rows.length === 0) return null
  const row = result.rows[0]
  // B8 : sans observation diffusée de l'espèce seule, le groupe de la fiche en `sse=1` (espèce et
  // sous-espèces observées) : une espèce dont seules des sous-espèces sont diffusées garde sa
  // fiche. Seul un `true` lu ouvre la fiche : une colonne absente ou NULL la ferme.
  if (row.diffusee !== true) {
    const groupe = await resolveGroupeEspece(cdRef, true)
    if (groupe.length < 2 || !(await aDesObservationsDiffusees({ kind: 'espece', groupe }, perimetre))) return null
  }
  return {
    cdRef: Number(row.cd_ref),
    nomValide: row.lb_nom,
    nomVern: row.nom_vern,
    group2Inpn: row.group2_inpn,
    cdRefAncetres: mapAncetres(row),
  }
})

export async function getEspeceIdentite(
  cdRef: number,
  reqHeaders?: HeadersLike | null
): Promise<EspeceIdentiteServer | null> {
  // 9-2 : bypass E2E — inerte si OBS_E2E_BYPASS_SECRET est absent (prod/dev normal)
  const bypass = resolveFicheBypass(reqHeaders, cdRef, 'espece')
  if (bypass) {
    return {
      cdRef: bypass.cdRef,
      nomValide: bypass.lbNom,
      nomVern: bypass.nomVern ?? null,
      group2Inpn: bypass.group2Inpn ?? null,
      // Le bypass fixture ne porte pas la lignée ancêtre → fil non cliquable en E2E (acceptable).
      cdRefAncetres: { ...EMPTY_ANCETRES },
    }
  }
  // Story 9-3 : enrichi des 5 cd_ref ancêtres (CTE self + LEFT JOIN ON lb_nom).
  return _queryEspeceIdentiteDB(cdRef)
}

/**
 * Résolution serveur **légère** du `lb_nom` d'un taxon supra à partir de son
 * `cd_ref` + rang (Story 9-4, architecture §4.2-A).
 *
 * Les routes `/api/taxons/[rang]/[cd_ref]/*` ne reçoivent que `cd_ref` ; elles
 * ont besoin du `lb_nom` pour composer la clause de périmètre `perimetreSupra`
 * (`WHERE famille = $1`, valeur = `lb_nom`). Le `lb_nom` est **toujours** résolu
 * serveur, **jamais** reçu du client (sinon n'importe qui pourrait forger un
 * périmètre arbitraire).
 *
 * Requête volontairement minimale (un seul `SELECT lb_nom`) plutôt que
 * `getTaxonIdentite` complet (5 sous-requêtes ancêtres) : les routes de données
 * n'ont pas besoin du fil d'Ariane. `id_rang = $2` (= `RANG_ID[rang]`) en
 * **paramètre positionnel** garantit la cohérence rang↔cd_ref (un cd_ref de
 * famille interrogé en `/api/taxons/ordre/...` → `null` → payload vide).
 *
 * Retourne `null` si le couple (cd_ref, rang) n'existe pas → la route renvoie un
 * payload vide cohérent (pas de crash, pas de fuite).
 *
 * Pas de bypass E2E ici (contrairement à `getTaxonIdentite`) : le bypass sert la
 * garde d'identité SSR ; les routes de données E2E sont couvertes en 9-9.
 */
export async function getTaxonLbNom(
  rang: TaxonRangSupra,
  cdRef: number
): Promise<string | null> {
  // Périmètre taxonomique du tenant (story backlog-perimetre-regnes-admin) : ce résolveur
  // est le passage OBLIGÉ des routes de données taxon (`perimetreSupra` en dépend). Hors
  // périmètre ⇒ `null` ⇒ chaque route rend son payload vide, sans filtrer une à une.
  const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
  const filtre = sqlFiltreRegne('tx', 3, perimetre)
  // B8 : un taxon sans observation diffusée rend `null`, la réponse d'un taxon inconnu.
  const diffuse = existeSupraCorrele(rang, perimetre, 3 + filtre.params.length)
  const result = await interrogerCouche(() =>
    pool.query<{ lb_nom: string }>(
      `SELECT tx.lb_nom
         FROM taxonomie.taxref tx
        WHERE tx.cd_nom = tx.cd_ref AND tx.cd_ref = $1 AND tx.id_rang = $2${filtre.clause}
          AND ${diffuse.clause}
        LIMIT 1`,
      [cdRef, RANG_ID[rang], ...filtre.params, ...diffuse.params]
    )
  )
  return result.rows[0]?.lb_nom ?? null
}

/** L'`EXISTS` de la couche pour un taxon supra : sa colonne de rang (`RANG_COL`), son `tx.lb_nom`. */
function existeSupraCorrele(rang: TaxonRangSupra, perimetre: PerimetreRegnes, numeroParam: number) {
  return sqlClauseExisteDiffusee(
    { kind: 'supra', colonne: RANG_COL[rang] as ColonneRangSupra, colonneValeur: 'tx.lb_nom' },
    perimetre,
    numeroParam,
  )
}

/**
 * Identité d'un taxon supra (règne…famille) pour la garde SSR de la route
 * `/taxon/[rang]/[id]` (Story 9-3, architecture §1.5).
 *
 * Renvoie `null` (→ `notFound()` côté route) si le `cd_ref` n'existe pas **ou**
 * existe à un **autre rang** que celui annoncé : la CTE `self` impose
 * `id_rang = $2` (= `RANG_ID[rang]`), donc `/taxon/ordre/{cd_ref de famille}`
 * → 404 brandée. `id_rang` passe en **paramètre positionnel** ($2), jamais en
 * interpolation.
 */
// Requête DB pure mise en cache par (rang, cdRef).
const _queryTaxonIdentiteDB = cache(async (rang: TaxonRangSupra, cdRef: number): Promise<TaxonIdentiteServer | null> => {
  // Périmètre taxonomique du tenant (story backlog-perimetre-regnes-admin) — même
  // raisonnement que pour l'espèce : hors périmètre ⇒ 0 ligne ⇒ 404 brandée. Vaut aussi
  // pour la fiche du RÈGNE lui-même (`/taxon/regne/{cd_ref de Plantae}`), qui serait sinon
  // la porte restée ouverte sur tout ce que le réglage vient de retirer.
  const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
  const filtreTaxon = sqlFiltreRegne('tx', 3, perimetre)
  // B8 : même règle que l'espèce, sur la colonne du rang, dans la même requête.
  const diffuse = existeSupraCorrele(rang, perimetre, 3 + filtreTaxon.params.length)
  const result = await interrogerCouche(() => pool.query<
    {
      cd_ref: string
      lb_nom: string
      regne: string | null
      phylum: string | null
      classe: string | null
      ordre: string | null
      famille: string | null
    } & AncetresRow
  >(
    `WITH self AS (
       SELECT tx.cd_ref, tx.lb_nom, tx.id_rang,
              tx.regne, tx.phylum, tx.classe, tx.ordre, tx.famille
         FROM taxonomie.taxref tx
        WHERE tx.cd_nom = tx.cd_ref AND tx.cd_ref = $1 AND tx.id_rang = $2${filtreTaxon.clause}
          AND ${diffuse.clause}
        LIMIT 1
     )
     SELECT s.cd_ref::text AS cd_ref,
            s.lb_nom,
            s.regne, s.phylum, s.classe, s.ordre, s.famille,
            ${ANCESTORS_SELECT}
       FROM self s`,
    [cdRef, RANG_ID[rang], ...filtreTaxon.params, ...diffuse.params]
  ))
  if (result.rows.length === 0) return null
  const row = result.rows[0]
  return {
    cdRef: Number(row.cd_ref),
    rang,
    lbNom: row.lb_nom,
    regne: row.regne,
    phylum: row.phylum,
    classe: row.classe,
    ordre: row.ordre,
    famille: row.famille,
    cdRefAncetres: mapAncetres(row),
  }
})

export async function getTaxonIdentite(
  rang: TaxonRangSupra,
  cdRef: number,
  reqHeaders?: HeadersLike | null
): Promise<TaxonIdentiteServer | null> {
  // 9-2 / AC2 : bypass E2E en tête — inerte si OBS_E2E_BYPASS_SECRET absent.
  // Cohérence : la fixture doit cibler le rang annoncé (rang fixture = code id_rang).
  const bypass = resolveFicheBypass(reqHeaders, cdRef, 'taxon')
  if (bypass && bypass.rang === RANG_ID[rang]) {
    // 9-9 : la lignée ancêtre (si fournie par la fixture) rend le fil cliquable
    // en E2E. Le fil taxon est alimenté par cette identité SSR (non mockable via
    // page.route) — sans `ancetres`, le fil retombe en texte non-lié (dégradation).
    const anc = bypass.ancetres
    return {
      cdRef: bypass.cdRef,
      rang,
      lbNom: bypass.lbNom,
      regne: anc?.labels.regne ?? null,
      phylum: anc?.labels.phylum ?? null,
      classe: anc?.labels.classe ?? null,
      ordre: anc?.labels.ordre ?? null,
      famille: anc?.labels.famille ?? null,
      cdRefAncetres: anc?.cdRef ?? { ...EMPTY_ANCETRES },
    }
  }
  return _queryTaxonIdentiteDB(rang, cdRef)
}
