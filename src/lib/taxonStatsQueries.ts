// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Interface d'**isolation du choix W1** (architecture §4.3) pour l'agrégation
 * des statistiques d'un taxon supra (Epic 9).
 *
 * « W1 » est la décision : « comment traduire `cd_ref` d'un taxon supra → les
 * observations de sa descendance ? ». Le spike Story 9-1 (2026-06-03) a tranché
 * pour **(b) match colonne-nom** : filtrer la VM `observatoire_*` existante sur
 * sa colonne-rang dénormalisée (`WHERE famille = $1`, valeur = `lb_nom` du
 * taxon résolu par `getTaxonIdentite`). Mesuré sur une base réelle (~2M lignes) :
 * R1 famille ~185 ms, R4 liste espèces ~310 ms, R5 mailles ~170 ms (warm) —
 * sous SLO. La stratégie match-colonne reste utilisée pour phéno / top /
 * espèces / mailles.
 *
 * ⚠️ **Plan C VM DÉCLENCHÉ (story prep-postepic9-1, 2026-06-04)** : le KPI du
 * rang RÈGNE a franchi le SLO 1 s (~1,2 s live mesuré, vs ~0,9 s au spike — la
 * VM a grossi ; `COUNT(DISTINCT cd_ref)+COUNT(DISTINCT insee)` sur ~2M lignes,
 * Seq Scan incompressible car Animalia = 99,99 % des lignes). La VM
 * `${DB_SCHEMA}.observatoire_taxon_rangs` (grain `(rang × nom_taxon)`, KPI
 * précalculés, archi §1.7) est désormais créée — voir
 * `scripts/create_web_mv_taxon_rangs.sql`. **Seul le KPI** lit la VM via
 * `buildTaxonKpiFromRangsSql` (lookup ~0,1 ms) ; la route fait un fallback
 * gracieux vers `buildTaxonKpiSql` (live) si la VM est absente (instance mdv) ou
 * ne contient pas le taxon. Les autres agrégations restent en match-colonne.
 *
 * ⚠️ **Point de verrouillage architectural** : `perimetreSupra` reste la SEULE
 * fonction à modifier pour une bascule du périmètre de descendance (phéno / top /
 * espèces / mailles). Scénario restant : (b) → (a) CTE récursive sur
 * `taxonomie.taxref` si la dénormalisation VM s'avérait inexacte (homonymie).
 */
import { RANG_COL, type TaxonRangSupra } from './taxonRang'
import { SQL_EST_ESPECE } from './especeComptable'
import { classifyStatuts, LR_STATUT_CATEGORIES, type RegionRef } from './especeStatuts'
import { getTerritoireConfig } from './territoireConfig'
// B13' / D7 — la grille de mailles servie est décidée UNE fois, dans ce module. Les deux
// builders ci-dessous la portaient en dur (`'M10'`), sans paramètre de grille : sur un
// tenant dont la grille diffère, la carte de fiche rendait `200 { features: [] }`, sans
// erreur, sans log et sans test rouge. Garde statique : `grilleMaillesCablage.test.ts`.
import { sqlGrilleMailleServie } from './grilleMailles'
import type { GeoFilterParams } from './fiches/geoFilterParams'
import type { EspeceStatutBdc } from '@/types/fiche-espece'
import type {
  TaxonEspeceItem,
  TaxonStatutsAgreges,
  TaxonStatutCubeEspece,
  TaxonStatutsCubePayload,
  TaxonStructureEspece,
  TaxonSaisonGroupePoint,
  TaxonStructureCubePayload,
} from '@/types/fiche-taxon'

/**
 * Résultat de `perimetreSupra` : de quoi composer la clause de filtre de
 * descendance d'une route, sans coupler la route au choix W1.
 *
 * - `whereCol` : nom de colonne **whitelisté** (issu de `RANG_COL`, constante
 *   serveur) — sûr à interpoler dans un template literal SQL.
 * - `param` : la VALEUR (`lb_nom` du taxon) destinée à un paramètre positionnel
 *   `$N` — JAMAIS interpolée.
 *
 * Exemple d'usage côté route (Story 9-4) :
 *   const { whereCol, param } = perimetreSupra('famille', 'Paridae')
 *   pool.query(`SELECT ... FROM ${vm('observatoire_commune')} WHERE ${whereCol} = $1`, [param])
 */
export interface PerimetreSupra {
  /** Nom de colonne whitelisté (interpolable en SQL). */
  whereCol: string
  /** Valeur `lb_nom` à passer en paramètre positionnel `$N`. */
  param: string
}

/**
 * Construit la clause de périmètre taxon pour la stratégie W1 retenue (match
 * colonne-nom). Voir le commentaire de tête : seule cette fonction change si la
 * stratégie bascule.
 *
 * ⚠️ Limite W1 — exactitude : la correspondance `lb_nom` est dénormalisée et
 * peut produire des agrégats biaisés si deux taxa de même rang portent le même
 * `lb_nom` dans des règnes différents (homonymes taxonomiques légaux, légitimes
 * en TaxRef). Ex. : quelques familles/ordres partagent un nom entre Animalia,
 * Plantae et Fungi. Dans ce cas, `WHERE famille = $1` agrège la descendance de
 * toutes les familles homonymes sans erreur SQL — biais silencieux.
 * Si ce cas est confirmé sur des données terrain, basculer vers la stratégie
 * (a) CTE récursive sur `taxonomie.taxref` — cf. commentaire de tête.
 *
 * @param rang  rang supra routable whitelisté (`TaxonRangSupra`)
 * @param lbNom valeur `lb_nom` du taxon (résolue par `getTaxonLbNom`)
 */
export function perimetreSupra(rang: TaxonRangSupra, lbNom: string): PerimetreSupra {
  return { whereCol: RANG_COL[rang], param: lbNom }
}

/* ────────────────────────────────────────────────────────────────────────────
 * Builders SQL d'agrégation supra (Story 9-4).
 *
 * ⚠️ ISOLATION W1 — Tous les builders ci-dessous consomment uniquement un
 * `whereCol` whitelisté (issu de `perimetreSupra` → `RANG_COL`, donc d'une
 * constante serveur) interpolé dans la clause `WHERE ${whereCol} = $1`. La
 * VALEUR filtrée (`lb_nom`) reste **toujours** un paramètre positionnel `$1`,
 * jamais concaténée. Si la stratégie W1 bascule (CTE récursive / Plan C VM),
 * **seule `perimetreSupra` change** : tant qu'elle renvoie un `{ whereCol, param }`
 * exploitable en `WHERE ${whereCol} = $1`, ces builders et les routes 9-4/9-7
 * restent intacts.
 * ──────────────────────────────────────────────────────────────────────────── */

/* ────────────────────────────────────────────────────────────────────────────
 * Filtres stats serveur (story 17-7, Option C — re-fetch paramétré).
 *
 * Patron répliqué de `buildTaxonMaillesSql` (17-6) : des clauses de filtre
 * CONDITIONNELLES (`mois_obs`/`an_obs`) sont ajoutées en `$2…$N`, plus l'axe LIEU
 * (`code_zone` + discriminant `pnr`/`rnn`) GRATUIT en stats (D-STATS.1, ≠ carte 17-6).
 * Absents/vides ⇒ `extraParams = []` ⇒ SQL **byte-identique** à avant 17-7 (AC-7.11).
 * Toutes les VALEURS passent en paramètres positionnels ; seuls des identifiants
 * whitelistés (`codeCol`/`typeCol` issus de `getTerritoireConfig`) sont interpolés.
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Clause LIEU résolue (story 17-7 ; pluriel, story `backlog-filtres-especes-8`) — colonnes
 * whitelistées + valeurs positionnelles. Plusieurs lieux d'UN type : union (« dans au moins un de
 * ces lieux »), somme de zone (Q3 option A, INV-009).
 */
export interface LieuFilter {
  /** Colonne de zone whitelistée (`insee` pour `com`, `code_zone` sinon). */
  codeCol: string
  /**
   * Codes des lieux (≥ 1) → UN paramètre positionnel `$N` (jamais concaténé) : la valeur scalaire
   * sous un lieu (`= $N`, SQL d'avant la story), le tableau sous plusieurs (`= ANY($N::text[])`).
   */
  values: string[]
  /** Colonne discriminante (`type_zone`) pour `pnr`/`rnn` — whitelistée. */
  typeCol?: string
  /** Valeur discriminante (`PNR`/`RNN`) → paramètre positionnel `$N`. */
  typeVal?: string
}

/** Résultat de `resolveLieuVm` : VM à interroger + `codeCol` KPI + clause lieu (ou null). */
export interface LieuVmResolution {
  /** VM `observatoire_{type}` du lieu, ou `observatoire_commune` (défaut). */
  vm: string
  /** `codeCol` de cette VM (pour `COUNT(DISTINCT)` du KPI + clause lieu). */
  codeCol: string
  /** Clause de filtre lieu, ou `null` si pas de lieu valide (source = `com` pleine). */
  lieu: LieuFilter | null
}

/**
 * Résout la VM source + la clause lieu (story 17-7, D-STATS.1 ; pluriel, story
 * `backlog-filtres-especes-8`, AC1/AC3). Sans lieu valide → `observatoire_commune`
 * (= `ficheBaseUniverse`, univers serveur exact), AUCUNE clause lieu. Avec `lieu.type` whitelisté
 * → VM `observatoire_{type}` (UNE seule : un type par sélection) + clause sur `codeCol` (+
 * discriminant `pnr`/`rnn`). Type invalide ⇒ fallback `com` (lieu IGNORÉ, AC-7.5). JAMAIS
 * d'interpolation du paramètre HTTP : seule la whitelist `getTerritoireConfig` fournit
 * `vm`/`codeCol`/`typeCol`/`typeVal`.
 */
export function resolveLieuVm(filters: GeoFilterParams | undefined): LieuVmResolution {
  const com = getTerritoireConfig('com')!
  const fallback: LieuVmResolution = { vm: com.vm, codeCol: com.codeCol, lieu: null }
  if (!filters || filters.lieu === null || filters.lieu.codes.length === 0) return fallback
  const cfg = getTerritoireConfig(filters.lieu.type)
  if (!cfg) return fallback // type_lieu hors whitelist → com, lieu ignoré.
  return {
    vm: cfg.vm,
    codeCol: cfg.codeCol,
    lieu: { codeCol: cfg.codeCol, values: [...filters.lieu.codes], typeCol: cfg.typeCol, typeVal: cfg.typeVal },
  }
}

/**
 * Prédicat de lieu et son paramètre (story `backlog-filtres-especes-8`, AC3) : `= $N` + valeur
 * scalaire sous UN lieu (SQL et paramètres d'avant la story, à l'octet), `= ANY($N::text[])` +
 * tableau sous plusieurs. `codeCol` vient de la whitelist ; les codes ne sont jamais interpolés.
 */
export function predicatLieu(codeCol: string, values: readonly string[], idx: number): { sql: string; param: string | string[] } {
  return values.length === 1
    ? { sql: `${codeCol} = $${idx}`, param: values[0] }
    : { sql: `${codeCol} = ANY($${idx}::text[])`, param: [...values] }
}

/** Clause taxo résolue (story opt-in #1) — colonne whitelistée + valeur positionnelle. */
export interface TaxoClause {
  /**
   * Colonne taxonomique whitelistée (`TAXO_FILTER_COLS` / `taxoSubgroupCol`) — sûre à
   * interpoler. La route GARANTIT la whitelist (jamais le param HTTP brut).
   */
  col: string
  /** Valeur du sous-taxon → paramètre positionnel `$N` (jamais concaténée). */
  value: string
}

/** Options de filtre passées aux builders stats (story 17-7 ; étendu opt-in #1). */
export interface StatsFilterOpts {
  /** Filtres temporels (mois / borne année / set années). */
  filters?: GeoFilterParams
  /** Clause lieu résolue (`resolveLieuVm().lieu`), ou null. */
  lieu?: LieuFilter | null
  /**
   * Set de `cd_ref` résolu SERVEUR (voie D-B, story opt-in #1) depuis les axes
   * `listeRouge`/`statutRegl` (`statutFilterService`). `undefined` ⇒ aucune clause
   * (byte-identique). `[]` ⇒ `cd_ref = ANY('{}')` ⇒ résultat vide honnête (set passant vide).
   */
  cdRefs?: number[]
  /**
   * Valeurs de l'axe `groupe` (`group2_inpn`, multi). `undefined`/`[]` ⇒ aucune clause.
   * Appliqué en `group2_inpn = ANY($N::text[])` (valeurs positionnelles).
   */
  groupes?: string[]
  /**
   * Clause de l'axe `taxo` (sous-taxon). `undefined` ⇒ aucune clause. Inopérant côté
   * espèce (la route ne le pose jamais — pas de descendance).
   */
  taxo?: TaxoClause
  /**
   * `$1` est un GROUPE de `cd_ref` (fiche espèce avec ses sous-espèces, story
   * `backlog-fiche-espece-perimetre-sous-especes`) : le prédicat de périmètre devient
   * `${whereCol} = ANY($1::int[])`. Absent/`false` ⇒ `${whereCol} = $1`, SQL byte-identique.
   * Jamais posé côté taxon (le `$1` y est un `lb_nom`).
   */
  groupeCdRef?: boolean
}

/**
 * Prédicat de PÉRIMÈTRE en `$1` (story `backlog-fiche-espece-perimetre-sous-especes`, Fait 5) :
 * `${col} = $1` (une espèce, un `lb_nom` de taxon) ou `${col} = ANY($1::int[])` (le GROUPE d'une
 * espèce et de ses sous-espèces). ⛔ Jamais `cd_ref_sp = $1` : aucun index ne porte `cd_ref_sp`, et
 * deux VM (`observatoire_espece_temporel`, `observatoire_calendrier_densite`) ne l'ont pas. Le
 * `ANY` sur `cd_ref` sert les index `cd_ref` existants (groupe de 6 identifiants au plus).
 * `col` est une constante serveur whitelistée (jamais un paramètre HTTP).
 */
export function predicatPerimetre(col: string, groupe: boolean | undefined): string {
  return groupe ? `${col} = ANY($1::int[])` : `${col} = $1`
}

/**
 * Construit les clauses `AND …` conditionnelles (story 17-7) à insérer après
 * `WHERE ${whereCol} = $1`, à partir du paramètre positionnel `startIdx`. Ordre
 * STABLE (lieu → discriminant → mois → annee_min → annee_max → annees) pour des
 * indices `$N` déterministes. Aucune clause ⇒ `clause = ''` (byte-identique AC-7.11).
 */
export function buildStatsFilterClauses(
  opts: StatsFilterOpts | undefined,
  startIdx: number,
): { clause: string; extraParams: (number | number[] | string | string[])[] } {
  const clauses: string[] = []
  const extraParams: (number | number[] | string | string[])[] = []
  let idx = startIdx

  const lieu = opts?.lieu
  if (lieu) {
    const p = predicatLieu(lieu.codeCol, lieu.values, idx)
    clauses.push(`AND ${p.sql}`)
    extraParams.push(p.param)
    idx++
    if (lieu.typeCol && lieu.typeVal) {
      clauses.push(`AND ${lieu.typeCol} = $${idx}`)
      extraParams.push(lieu.typeVal)
      idx++
    }
  }

  const filters = opts?.filters
  if (filters) {
    if (filters.mois.length > 0) {
      clauses.push(`AND mois_obs = ANY($${idx}::int[])`)
      extraParams.push(filters.mois)
      idx++
    }
    if (filters.anneeMin !== null) {
      clauses.push(`AND an_obs >= $${idx}`)
      extraParams.push(filters.anneeMin)
      idx++
    }
    if (filters.anneeMax !== null) {
      clauses.push(`AND an_obs <= $${idx}`)
      extraParams.push(filters.anneeMax)
      idx++
    }
    if (filters.annees.length > 0) {
      clauses.push(`AND an_obs = ANY($${idx}::int[])`)
      extraParams.push(filters.annees)
      idx++
    }
  }

  // Axes grain-ligne (story opt-in #1) — APRÈS le temporel pour préserver les indices
  // `$N` (et donc le byte-identique) quand ils sont absents. Ordre stable :
  // cd_refs (D-B LR/statut) → groupe → taxo.
  if (opts?.cdRefs !== undefined) {
    clauses.push(`AND cd_ref = ANY($${idx}::int[])`)
    extraParams.push(opts.cdRefs)
    idx++
  }
  if (opts?.groupes && opts.groupes.length > 0) {
    clauses.push(`AND group2_inpn = ANY($${idx}::text[])`)
    extraParams.push(opts.groupes)
    idx++
  }
  if (opts?.taxo) {
    // `col` est whitelisté par la route (TAXO_FILTER_COLS / taxoSubgroupCol) → interpolable ;
    // la VALEUR reste un paramètre positionnel `$N`.
    clauses.push(`AND ${opts.taxo.col} = $${idx}`)
    extraParams.push(opts.taxo.value)
    idx++
  }

  const clause = clauses.length > 0 ? '\n            ' + clauses.join('\n            ') : ''
  return { clause, extraParams }
}

/**
 * KPI supra : `SUM(nb_obs)`, `COUNT(DISTINCT cd_ref_sp)` (= `nb_especes`, ADR-20-04 —
 * remplace `nb_communes`), `COUNT(DISTINCT ${codeCol})` (= `nb_zones`), `MIN/MAX(an_obs)`.
 * Calculé sur la VM grain fin (`observatoire_commune`) → `codeCol` = `insee`.
 *
 * Story 17-7 : `opts` (filtres temporels + lieu) ajoute des clauses CONDITIONNELLES
 * en `$2…$N` (patron 17-6) et retourne `{ sql, extraParams }`. Absent ⇒ `extraParams`
 * vide ⇒ SQL byte-identique (AC-7.11). L'appelant passe `[whereParam, ...extraParams]`.
 */
export function buildTaxonKpiSql(
  vmName: string,
  codeCol: string,
  whereCol: string,
  opts?: StatsFilterOpts,
): { sql: string; extraParams: (number | number[] | string | string[])[] } {
  const { clause, extraParams } = buildStatsFilterClauses(opts, 2)
  // INV-004 (énoncé canonique: docs/invariants/README.md)
  // @invariant:INV-004
  // [20-2b / ADR-20-04] Le « nombre d'espèces » replie sous-espèce → espèce parente :
  // COUNT(DISTINCT cd_ref_sp) (colonne posée par 20-2 sur observatoire_*). Symétrique du
  // COUNT(DISTINCT cd_ref_sp) territoire — ferme l'incohérence fiche↔territoire (§7 lien #7).
  // Byte-identique à la VM observatoire_taxon_rangs (AC1) → parité live↔VM garantie (AC16).
  const sql = `SELECT
            COALESCE(SUM(nb_obs), 0)::bigint        AS nb_obs,
            COUNT(DISTINCT cd_ref_sp)::bigint       AS nb_especes,
            COUNT(DISTINCT ${codeCol})::bigint      AS nb_zones,
            MIN(an_obs)::int                        AS an_min,
            MAX(an_obs)::int                        AS an_max
           FROM ${vmName}
          WHERE ${whereCol} = $1${clause}`
  return { sql, extraParams }
}

/**
 * KPI supra **précalculé** — lecture O(log n) de la VM `observatoire_taxon_rangs`
 * (Plan C, archi §1.7, déclenché story prep-postepic9-1 car le KPI règne a franchi
 * le SLO 1 s : ~1,2 s live → ~0,1 ms VM sur une base réelle).
 *
 * Même contrat de sortie que `buildTaxonKpiSql` (colonnes nb_obs / nb_especes /
 * nb_zones / an_min / an_max) → la route peut basculer de l'un à l'autre sans
 * remapper. `rang` (whitelisté `TaxonRangSupra`) et `nom_taxon` (`lb_nom`) passent
 * tous deux en paramètres positionnels `$1`/`$2`.
 *
 * La VM est **optionnelle** (multi-tenant) : la route catche `42P01/42703` (VM
 * absente sur une instance mdv) ET le cas 0 ligne (taxon hors VM / refresh en
 * retard) → fallback vers `buildTaxonKpiSql` (requête live). Voir
 * `scripts/create_web_mv_taxon_rangs.sql`.
 */
export function buildTaxonKpiFromRangsSql(vmRangs: string): string {
  return `SELECT
            nb_obs,
            nb_especes,
            nb_zones,
            an_min,
            an_max
           FROM ${vmRangs}
          WHERE rang = $1 AND nom_taxon = $2`
}

/* ────────────────────────────────────────────────────────────────────────────
 * Builders VM-variant « chemin FROID » (story backlog-perf-fiche-taxon, T1/T2/T3).
 *
 * Ces builders lisent les 2 VMs agrégats précalculées au lieu de scanner+agréger
 * `observatoire_commune` (2M lignes) sur les gros taxa. Ils sont **strictement
 * réservés au chemin NON FILTRÉ** (cube de montage / cold load) — exactement comme
 * `buildTaxonKpiFromRangsSql` (Plan C KPI). Le chemin FILTRÉ (re-fetch 17-7) reste
 * sur les builders live, car les VMs droppent les axes zone/mois/cd_ref/groupe.
 *
 * Contrat multi-tenant IDENTIQUE au KPI Plan C : la route tente la VM, puis FALLBACK
 * GRACIEUX vers le builder live si la VM est absente (42P01/42703, instance mdv) OU
 * ne renvoie aucune ligne (taxon absent / refresh en retard).
 *
 * Params positionnels : `$1` = rang (whitelisté `TaxonRangSupra`), `$2` = nom_taxon
 * (`lb_nom`, résolu serveur). Aucune interpolation d'entrée HTTP.
 *
 * ⚠️ SÉMANTIQUE BYTE-IDENTIQUE aux builders live homonymes (même SUM / COUNT DISTINCT /
 * GROUP BY / filtres NULL / ORDER BY) → parité VM≡live. Garde-fou : tests unitaires de
 * forme (taxonStatsQueries.test.ts) + golden byte-identique déféré
 * (scripts/spike_perf_taxon_golden.ts, à lancer post-refresh contre la DB).
 * ──────────────────────────────────────────────────────────────────────────── */

/* ⛔ [backlog-comptage-especes-1-lot-comptage, D9] `buildTaxonPhenoFromTemporelSql` et
 * `buildTaxonAnMoisFromTemporelSql` ont été SUPPRIMÉS avec la VM `observatoire_taxon_temporel`
 * qu'ils lisaient : zéro appelant depuis `backlog-comptage-obs-distinctes-1-fiches` (la phéno et
 * l'an×mois de la fiche taxon lisent `comptageObsDistinctes.ts`). Ne pas les recréer : ils
 * sommaient des RATTACHEMENTS de zone, c'est-à-dire la pente fausse que ce lot supprime. */

/** Évolution annuelle (SUM + COUNT DISTINCT cd_ref_sp) depuis la VM species. ≡ {@link buildTaxonAnnuelSql} non filtré. */
export function buildTaxonAnnuelFromEspecesSql(vmEspeces: string): string {
  return `SELECT
            an_obs::int                    AS an_obs,
            SUM(nb_obs)::bigint            AS nb_obs,
            COUNT(DISTINCT cd_ref_sp)::int AS nb_especes
           FROM ${vmEspeces}
          WHERE rang = $1 AND nom_taxon = $2
            AND an_obs IS NOT NULL
          GROUP BY an_obs
          ORDER BY an_obs`
}

/**
 * Rythme de découverte (première année par cd_ref_sp) depuis la VM species. ≡ {@link buildTaxonDecouvertesSql} non filtré.
 * `SQL_EST_ESPECE` : la VM porte aussi les lignes non-espèce, que le groupe NULL compterait comme une espèce.
 */
export function buildTaxonDecouvertesFromEspecesSql(vmEspeces: string): string {
  return `SELECT premier_an::int AS an_obs, COUNT(*)::int AS nb_especes
           FROM (
             SELECT cd_ref_sp, MIN(an_obs)::int AS premier_an
               FROM ${vmEspeces}
              WHERE rang = $1 AND nom_taxon = $2
                AND an_obs IS NOT NULL
                AND ${SQL_EST_ESPECE}
              GROUP BY cd_ref_sp
           ) t
          GROUP BY premier_an
          ORDER BY premier_an`
}

/** Cube structure (obs par cd_ref × année + ascendance) depuis la VM species. ≡ {@link buildTaxonStructureSql} non filtré. */
export function buildTaxonStructureFromEspecesSql(vmEspeces: string): string {
  return `SELECT
            cd_ref::text         AS cd_ref,
            MAX(cd_ref_sp)::text AS cd_ref_sp,
            MAX(nom_valide)      AS nom_valide,
            MAX(nom_vern)        AS nom_vern,
            MAX(group2_inpn)     AS group2_inpn,
            MAX(famille)         AS famille,
            MAX(ordre)           AS ordre,
            MAX(classe)          AS classe,
            MAX(phylum)          AS phylum,
            MAX(regne)           AS regne,
            an_obs::int          AS an_obs,
            SUM(nb_obs)::bigint  AS nb_obs
           FROM ${vmEspeces}
          WHERE rang = $1 AND nom_taxon = $2
            AND an_obs IS NOT NULL
          GROUP BY cd_ref, an_obs
          ORDER BY cd_ref::int, an_obs`
}

/** Cube statuts pass 1 (obs par cd_ref × année) depuis la VM species. ≡ {@link buildTaxonStatutsCubeObsSql} non filtré. */
export function buildTaxonStatutsCubeFromEspecesSql(vmEspeces: string): string {
  return `SELECT
            cd_ref::text         AS cd_ref,
            MAX(cd_ref_sp)::text AS cd_ref_sp,
            MAX(group2_inpn)     AS group2_inpn,
            an_obs::int          AS an_obs,
            SUM(nb_obs)::bigint  AS nb_obs
           FROM ${vmEspeces}
          WHERE rang = $1 AND nom_taxon = $2
            AND an_obs IS NOT NULL
          GROUP BY cd_ref, an_obs
          ORDER BY cd_ref::int, an_obs`
}

/**
 * Liste des espèces descendantes (repli cd_ref_sp) depuis la VM species, via le
 * REPRÉSENTANT **précalculé** `repr_cd_ref` (+ noms) — story T3. ≡ {@link buildTaxonEspecesSql}
 * non filtré, mais **ZÉRO array_agg par requête** : `repr_cd_ref`/`repr_nom_*` sont constants
 * par `cd_ref_sp` (matérialisés dans la VM, formule byte-identique — cf. create script). Le
 * `MAX()` sur ces colonnes constantes = la valeur du représentant. ⚠️ Tie-break d'ordre
 * `cd_ref_sp::int` (PAS le cd_ref représentatif) = LYNCHPIN de parité cold↔filtré 18-37/18-56.
 *
 * ⚠️ [backlog-comptage-especes-rangs-supra] `AND ${SQL_EST_ESPECE}` — même filtre que le
 * pendant live {@link buildTaxonEspecesSql}, et il DOIT rester dans les deux : ces deux
 * builders sont censés être byte-identiques (golden `spike_perf_taxon_golden.ts`), donc
 * n'en filtrer qu'un ferait diverger le chemin froid du chemin filtré sans rien casser.
 */
export function buildTaxonEspecesFromEspecesSql(vmEspeces: string): string {
  return `SELECT
            repr_cd_ref::text     AS cd_ref,
            MAX(repr_nom_vern)    AS nom_vern,
            MAX(repr_nom_valide)  AS nom_valide,
            MAX(repr_group2_inpn) AS group2_inpn,
            SUM(nb_obs)::bigint   AS nb_obs
           FROM ${vmEspeces}
          WHERE rang = $1 AND nom_taxon = $2 AND ${SQL_EST_ESPECE}
          GROUP BY cd_ref_sp, repr_cd_ref
          ORDER BY SUM(nb_obs) DESC, cd_ref_sp::int ASC`
}

/**
 * Évolution annuelle (Epic 16, story 16-1) — grain `(an_obs)` sur la VM
 * `observatoire_*`. `SUM(nb_obs)` + `COUNT(DISTINCT cd_ref_sp)` (= `nb_especes`,
 * ADR-20-04, sert `richesseAnnuelle` taxon). Builder **générique** réutilisé côté espèce
 * (`whereCol='cd_ref'`, valeur `cd_ref` entier en `$1`, `nb_especes` trivialement
 * = 1 → ignoré au mapping payload espèce) et côté taxon supra
 * (`whereCol=RANG_COL[rang]`, valeur `lb_nom` en `$1`). Directive A.9 : zéro
 * duplication de builder. Richesse = `COUNT(DISTINCT cd_ref_sp)`, jamais `COUNT(*)`.
 */
export function buildTaxonAnnuelSql(
  vmName: string,
  whereCol: string,
  opts?: StatsFilterOpts,
): { sql: string; extraParams: (number | number[] | string | string[])[] } {
  const { clause, extraParams } = buildStatsFilterClauses(opts, 2)
  // [20-2b] richesse annuelle repliée sur cd_ref_sp (sous-espèce → espèce parente).
  const sql = `SELECT
            an_obs::int                    AS an_obs,
            SUM(nb_obs)::bigint            AS nb_obs,
            COUNT(DISTINCT cd_ref_sp)::int AS nb_especes
           FROM ${vmName}
          WHERE ${predicatPerimetre(whereCol, opts?.groupeCdRef)}${clause}
            AND an_obs IS NOT NULL
          GROUP BY an_obs
          ORDER BY an_obs`
  return { sql, extraParams }
}

/**
 * Rythme de découverte (story 18-58) — nombre de NOUVELLES espèces par année (`COUNT(*)`
 * sur la première année `MIN(an_obs)` PAR `cd_ref`) sur la VM `observatoire_*`. La première
 * année est calculée dans une **sous-requête `MIN(an_obs) GROUP BY cd_ref`**, PUIS comptée par
 * année de primeur.
 *
 * ⚠️ Le `clause` (filtres INCL. borne année) est appliqué **DANS la sous-requête `MIN`** → la
 * primeur est calculée **within-window** (parité STRICTE territoire `buildDecouvertesData` :
 * `filterObservations(...)` PUIS `firstYearByCdRef` min ; décision Étape 0 PO 2026-06-24). Une
 * espèce vraiment vue avant la borne mais re-observée dans la fenêtre RÉAPPARAÎT comme découverte
 * de sa première année DANS la fenêtre.
 *
 * Builder **générique** (espèce `whereCol='cd_ref'` / taxon `whereCol=RANG_COL[rang]`, valeur en
 * `$1`) — directive A.9 zéro duplication ; non consommé côté fiche espèce (découverte triviale,
 * taxon-only, Décision A). `whereCol` whitelisté (constante serveur, sûr à interpoler).
 */
export function buildTaxonDecouvertesSql(
  vmName: string,
  whereCol: string,
  opts?: StatsFilterOpts,
): { sql: string; extraParams: (number | number[] | string | string[])[] } {
  const { clause, extraParams } = buildStatsFilterClauses(opts, 2)
  // [20-2b] « découverte » repliée sur l'ESPÈCE (cd_ref_sp) : la première année d'une espèce =
  // première obs de n'importe lequel de ses taxons infra (la SSES vue en 2015 et l'espèce vue en
  // 2010 → découverte 2010). GROUP BY cd_ref_sp + MIN(an_obs) sur l'espèce repliée, puis COUNT
  // des cd_ref_sp par première année. Cohérent avec « une espèce compte une fois » (KPI/richesse).
  // [backlog-noms-fr-0] `SQL_EST_ESPECE` : sans lui, les taxons au genre ou à la famille formaient
  // un groupe NULL compté comme UNE espèce découverte (le pendant client `decouvertesFromRows`
  // l'écarte déjà par `especeKey`).
  const sql = `SELECT premier_an::int AS an_obs, COUNT(*)::int AS nb_especes
           FROM (
             SELECT cd_ref_sp, MIN(an_obs)::int AS premier_an
               FROM ${vmName}
              WHERE ${whereCol} = $1${clause}
                AND an_obs IS NOT NULL
                AND ${SQL_EST_ESPECE}
              GROUP BY cd_ref_sp
           ) t
          GROUP BY premier_an
          ORDER BY premier_an`
  return { sql, extraParams }
}

/**
 * Phéno annualisée — grain `(an_obs × mois_obs)` sur la VM `observatoire_*`
 * (Epic 16, story 16-1). Miroir SQL **exact** de `/api/territoires/pheno-annuel`
 * (`GROUP BY an_obs, mois_obs`) avec la dimension `an_obs` ajoutée à
 * `buildTaxonPhenoSql`. Builder générique (espèce `cd_ref` / taxon `RANG_COL`).
 */
export function buildTaxonAnMoisSql(
  vmName: string,
  whereCol: string,
  opts?: StatsFilterOpts,
): { sql: string; extraParams: (number | number[] | string | string[])[] } {
  const { clause, extraParams } = buildStatsFilterClauses(opts, 2)
  const sql = `SELECT
            an_obs::int         AS an_obs,
            mois_obs::int       AS mois_obs,
            SUM(nb_obs)::bigint AS nb_obs
           FROM ${vmName}
          WHERE ${predicatPerimetre(whereCol, opts?.groupeCdRef)}${clause}
            AND an_obs   IS NOT NULL
            AND mois_obs IS NOT NULL
          GROUP BY an_obs, mois_obs
          ORDER BY an_obs, mois_obs`
  return { sql, extraParams }
}

/**
 * Grain journalier **précalculé** (Epic 17, story 17-4) — lecture de la VM
 * `observatoire_calendrier_densite` (grain `(cd_ref × date_iso)` + colonnes de
 * périmètre supra) au lieu du scan live des observations. Le spike 17-3 a mesuré le live cold
 * supra à 7,9 s > SLO 800 ms → matérialisation.
 *
 * **Sémantiquement identique** au repli `sqlJournalierCouche` de l'accesseur des observations
 * (AC-4.3, parité VM ≡ repli ; C5 de la story `backlog-sensibilite-5b`) :
 * la VM porte exactement `to_char(date_min,'YYYY-MM-DD')` + `COUNT(*)` avec le
 * filtre `date_min IS NOT NULL` seul (pas de mono-mois ni d'exclusions). Le
 * `SUM(nb_obs)` regroupe les N `cd_ref` d'un supra sur la même date ; côté espèce
 * le `(cd_ref, date_iso)` est déjà unique → `SUM` idempotent (un seul builder).
 *
 * `whereCol` whitelisté (`'cd_ref'` espèce ou `RANG_COL[rang]` supra, constante
 * serveur) → sûr à interpoler ; la VALEUR reste un paramètre positionnel `$1`.
 * `vmName` est résolu par `vm()` côté service — jamais interpolé depuis un
 * paramètre HTTP (multi-tenant).
 */
export function buildJournalierDensiteVmSql(vmName: string, whereCol: string, groupe = false): string {
  return `
    SELECT
      date_iso,
      SUM(nb_obs)::bigint AS nb_obs
    FROM ${vmName}
    WHERE ${predicatPerimetre(whereCol, groupe)}
    GROUP BY date_iso
    ORDER BY date_iso
  `
}

/**
 * Grain journalier d'un SOUS-ENSEMBLE de `cd_ref` (Epic 18, story 18-59 — re-query
 * SUPRA discriminant). Lit la VM `observatoire_calendrier_densite` en agrégeant
 * `SUM(nb_obs)/jour` sur le set de `cd_ref` matchant les filtres LR/réglementaire/
 * groupe (résolu CLIENT depuis `obsFiltrables`, jamais reçu en clair côté périmètre).
 *
 * ⚠️ Le spike AC-S1 (base réelle, 3,19 M lignes) impose l'**agrégation serveur** : envoyer
 * le grain `(cd_ref × date_iso)` au client explose (Animalia 8,3 Mo gzip) ; le collapsé
 * `SUM(nb_obs)/jour` reste 36–78 Ko. On ne renvoie donc QUE l'agrégé.
 *
 * - `$1` = set `cd_ref` (`ANY($1::int[])`) — valeur positionnelle, JAMAIS concaténée ;
 * - `$2` = `lb_nom` du taxon (ceinture-bretelles : la clause `${rangCol} = $2` borne le
 *   set au périmètre du taxon courant, anti set cross-taxon injecté — décision H).
 *
 * `rangCol` est whitelisté (`RANG_COL[rang]`, constante serveur) → sûr à interpoler ;
 * `vmName` est résolu par `vm()` côté service (multi-tenant), jamais depuis un param HTTP.
 * Sémantique BYTE-IDENTIQUE à {@link buildJournalierDensiteVmSql} (mêmes lignes, filtrées
 * en plus par le set `cd_ref`) → aucune divergence vs le calendrier non filtré.
 *
 * La PK `(cd_ref, date_iso)` de la VM sert le `ANY(cd_ref)` (leading column `cd_ref`) :
 * aucun index neuf (décision H). Le bench AC-S7 (AuRA) tranche un éventuel repli.
 */
export function buildJournalierBySetSql(vmName: string, rangCol: string): string {
  return `
    SELECT
      date_iso,
      SUM(nb_obs)::bigint AS nb_obs
    FROM ${vmName}
    WHERE cd_ref = ANY($1::int[])
      AND ${rangCol} = $2
    GROUP BY date_iso
    ORDER BY date_iso
  `
}

/**
 * Phénologie supra : `SUM(nb_obs) GROUP BY mois_obs` (12 mois) sur la descendance.
 * Story 17-7 : `opts` ajoute lieu + filtres temporels (le mois cliqué reste visible
 * côté client via le surlignage — ici on filtre la matière selon `opts`).
 */
export function buildTaxonPhenoSql(
  vmName: string,
  whereCol: string,
  opts?: StatsFilterOpts,
): { sql: string; extraParams: (number | number[] | string | string[])[] } {
  const { clause, extraParams } = buildStatsFilterClauses(opts, 2)
  const sql = `SELECT
            mois_obs::int            AS mois_obs,
            SUM(nb_obs)::bigint      AS nb_obs
           FROM ${vmName}
          WHERE ${predicatPerimetre(whereCol, opts?.groupeCdRef)}${clause}
            AND mois_obs IS NOT NULL
          GROUP BY mois_obs
          ORDER BY mois_obs`
  return { sql, extraParams }
}

/**
 * Liste des espèces descendantes présentes (bloc D2). Pas de `LIMIT` : le spike 9-1
 * mesure max ~604 espèces (classe Aves), payload modéré → la limitation top-20 est
 * faite côté UI (W2, Story 9-8).
 *
 * [20-2c / ADR-20-04] REGROUPE par `cd_ref_sp` (espèce repliée : sous-espèce → parente,
 * colonne posée par 20-2 sur `observatoire_*`) : une SSES et son espèce comptent pour UNE
 * seule ligne d'espèce (`SUM(nb_obs)`), fermant la dissonance « liste montre la SSES,
 * compteur dit N-1 » (le KPI `nb_especes` replie déjà sur `cd_ref_sp` depuis 20-2b). Miroir
 * SERVEUR de `foldEspecesByRepr` (client) — règle du représentant BYTE-IDENTIQUE :
 *   `array_agg(col ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1]`
 * = l'espèce elle-même si observée (label binôme propre), sinon le `min(cd_ref)` observé.
 * Le `cd_ref` de sortie est ce REPRÉSENTANT (identité/statut/navigation), pas `cd_ref_sp`.
 *
 * ⚠️ TIE-BREAK d'ORDRE = `cd_ref_sp::int` (PAS le cd_ref représentatif) — LYNCHPIN de parité
 * avec le tri client `foldEspecesByRepr` (AC9, contrat 18-37 cold↔filtré). ⚠️ `nom_valide` d'un
 * taxon n'est jamais null → `array_agg(...)[1]` du représentant est fiable pour le binôme ;
 * `nom_vern` peut être null (l'UI retombe sur `nom_valide || cd_ref`). Divergence VOULUE vs
 * l'ancien `MAX(nom_vern)` (un vern non-null quelconque) : ici le vern du cd_ref REPRÉSENTATIF
 * (souvent l'ES) → cohérence nom↔représentant.
 *
 * `whereCol` reste résolu par whitelist `RANG_COL`/`'cd_ref'` (`perimetreSupra`), `$1`
 * positionnel — aucune interpolation d'entrée HTTP. [Source: `docs/sql-geonature.md`]
 *
 * ⚠️ [backlog-comptage-especes-rangs-supra, décision Q1-bis] `AND ${SQL_EST_ESPECE}` :
 * un taxon déterminé au genre ou à la famille n'a plus de ligne dans une liste intitulée
 * « espèces ». Sans ce filtre, tous ces taxons tomberaient dans un unique GROUPE NULL
 * (`GROUP BY cd_ref_sp`) et la liste afficherait UNE ligne fantôme cumulant les
 * observations de ~1 460 taxons sans rapport. Le filtre ne retire AUCUNE observation du
 * produit : `nb_obs` du KPI et la fiche du parent sont servis par d'autres requêtes (D4/AC5).
 */
export function buildTaxonEspecesSql(vmName: string, whereCol: string): string {
  return `SELECT
            (array_agg(cd_ref      ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1]::text AS cd_ref,
            (array_agg(nom_vern    ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1]       AS nom_vern,
            (array_agg(nom_valide  ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1]       AS nom_valide,
            (array_agg(group2_inpn ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1]       AS group2_inpn,
            SUM(nb_obs)::bigint AS nb_obs
           FROM ${vmName}
          WHERE ${whereCol} = $1 AND ${SQL_EST_ESPECE}
          GROUP BY cd_ref_sp
          ORDER BY SUM(nb_obs) DESC, cd_ref_sp::int ASC`
}

/**
 * Cube statuts — pass 1 « obs par espèce × groupe × année » (Epic 16, story
 * 16-2, insight A.12). Grain le plus fin préservant l'identité `cd_ref` :
 * `GROUP BY cd_ref, an_obs` sur la VM grain fin (`observatoire_commune`).
 *
 * `group2_inpn` est fonctionnellement déterminé par `cd_ref` → `MAX()` agrégateur
 * neutre (même pattern que `buildTaxonEspecesSql`). `an_obs IS NOT NULL` (la
 * dimension année est porteuse du cube). La pass 2 reste `buildTaxonStatutsSql`
 * (statuts BDC des `cd_ref` retournés) — **réutilisée telle quelle**, non
 * réécrite. Le client dénombre 1× par espèce (jamais `COUNT(*)`) : sur `cd_ref` pour
 * l'**attribution de statut** (INV-004 — le statut ne replie jamais) et sur `cd_ref_sp`
 * (remonté ci-dessous) pour le **repli volume** du cube (sankey/bump/chord dégradés).
 */
export function buildTaxonStatutsCubeObsSql(
  vmName: string,
  whereCol: string,
  opts?: StatsFilterOpts,
): { sql: string; extraParams: (number | number[] | string | string[])[] } {
  const { clause, extraParams } = buildStatsFilterClauses(opts, 2)
  // [20-2b] `cd_ref_sp` (MAX = neutre, 1:1 avec cd_ref) remonté pour que le repli cube
  // (sankey/bump/chord en mode dégradé volume) dénombre les espèces sur cd_ref_sp comme le grain.
  const sql = `SELECT
            cd_ref::text        AS cd_ref,
            MAX(cd_ref_sp)::text AS cd_ref_sp,
            MAX(group2_inpn)    AS group2_inpn,
            an_obs::int         AS an_obs,
            SUM(nb_obs)::bigint AS nb_obs
           FROM ${vmName}
          WHERE ${whereCol} = $1${clause}
            AND an_obs IS NOT NULL
          GROUP BY cd_ref, an_obs
          ORDER BY cd_ref::int, an_obs`
  return { sql, extraParams }
}

/**
 * 2ᵉ passe statuts : récupère tous les statuts BDC des `cd_ref` retournés par
 * la liste espèces. `= ANY($1::int[])` → un seul aller-retour pour l'ensemble.
 */
export function buildTaxonStatutsSql(): string {
  return `SELECT
            cd_ref::int                     AS cd_ref,
            COALESCE(cd_type_statut,    '') AS cd_type_statut,
            COALESCE(code_statut,       '') AS code_statut,
            COALESCE(label_statut,      '') AS label_statut,
            cd_sig,
            COALESCE(lb_type_statut,    '') AS lb_type_statut,
            regroupement_type
           FROM taxonomie.v_bdc_status
          WHERE cd_ref = ANY($1::int[])`
}

/**
 * Set `cd_ref` distincts du PÉRIMÈTRE (story opt-in #1, voie D-B). Brique de la
 * résolution serveur LR/statut → set `cd_ref` (`statutFilterService`) : on liste les
 * `cd_ref` présents sous le périmètre (`WHERE ${whereCol} = $1`) en honorant les clauses
 * temporel/lieu de `opts` (cohérence avec l'agrégat principal — Dev Notes « idempotence
 * temporel × cd_ref »). On NE pose PAS ici les clauses cd_refs/groupe/taxo (elles sont
 * appliquées à la requête PRINCIPALE qui intersecte) : `opts` ne porte que filters/lieu.
 *
 * `whereCol` whitelisté (`'cd_ref'` espèce ou `RANG_COL[rang]` supra) → sûr à interpoler ;
 * la VALEUR (`lb_nom`/`cd_ref`) reste un paramètre positionnel `$1`. `vmName` résolu par
 * `resolveLieuVm`/`vm()` — jamais depuis un paramètre HTTP (multi-tenant).
 */
export function buildPerimetreCdRefsSql(
  vmName: string,
  whereCol: string,
  opts?: StatsFilterOpts,
): { sql: string; extraParams: (number | number[] | string | string[])[] } {
  const { clause, extraParams } = buildStatsFilterClauses(opts, 2)
  const sql = `SELECT DISTINCT cd_ref::int AS cd_ref
           FROM ${vmName}
          WHERE ${predicatPerimetre(whereCol, opts?.groupeCdRef)}${clause}`
  return { sql, extraParams }
}

/**
 * Carte mailles supra : densité `nb_obs` par maille agrégée sur la descendance.
 * Miroir exact de `/api/especes/[cd_ref]/mailles` (JOIN `geom_simplified` sur la
 * **grille servie**, cf. spike 9-1 W1-S5), seule la clause WHERE change.
 *
 * ⛔ **La grille n'est plus écrite ici** (B13'/D7) : elle vient de `sqlGrilleMailleServie`
 * (`src/lib/grilleMailles.ts`), seul endroit du dépôt qui la nomme.
 *
 * Story 17-6 : `filters` optionnel ajoute des clauses temporelles (`an_obs` /
 * `mois_obs`) **additives** à partir de `$2`. Absent/vide → SQL identique à
 * avant 17-6 (AC-CARTE.10, invariant byte-identique sans filtre). `extraParams`
 * est vide en l'absence de filtre : l'appelant passe `[whereParam, ...extraParams]`.
 */
export function buildTaxonMaillesSql(
  maillesVm: string,
  geomVm: string,
  whereCol: string,
  filters?: import('./fiches/geoFilterParams').GeoFilterParams,
  cdRefs?: number[],
  /** `$1` est un groupe d'espèce (story sous-espèces) ⇒ `cd_ref = ANY($1::int[])`. Défaut : SQL inchangé. */
  groupe = false,
): { sql: string; extraParams: (number | number[])[] } {
  const extraParams: (number | number[])[] = []
  const clauses: string[] = []
  let idx = 2

  if (filters) {
    if (filters.mois.length > 0) {
      clauses.push(`AND mois_obs = ANY($${idx}::int[])`)
      extraParams.push(filters.mois)
      idx++
    }
    if (filters.anneeMin !== null) {
      clauses.push(`AND an_obs >= $${idx}`)
      extraParams.push(filters.anneeMin)
      idx++
    }
    if (filters.anneeMax !== null) {
      clauses.push(`AND an_obs <= $${idx}`)
      extraParams.push(filters.anneeMax)
      idx++
    }
    if (filters.annees.length > 0) {
      clauses.push(`AND an_obs = ANY($${idx}::int[])`)
      extraParams.push(filters.annees)
      idx++
    }
  }

  // Story 18-37 — option B spike : set cd_ref filtrés passé par le client (intersection
  // LR/statut côté application, VM mailles inchangée). `cdRefs` absent/undefined ⇒ SQL
  // byte-identique à 17-6 (invariant non-régression). `cdRefs=[]` ⇒ `ANY('{}')` ⇒ carte vide.
  if (cdRefs !== undefined) {
    clauses.push(`AND cd_ref = ANY($${idx}::int[])`)
    extraParams.push(cdRefs)
  }

  const filterClause = clauses.length > 0 ? '\n      ' + clauses.join('\n      ') : ''

  // Story B10 (AC16) — `an_min`/`an_max` : la PÉRIODE couverte par la maille, pour le panneau
  // au clic. ⛔ Deux agrégats de plus dans un `GROUP BY` qui existait déjà : **aucune requête
  // supplémentaire, aucune jointure, aucun parcours de plus** — c'est ce qui permet de tenir
  // l'AC sans déclencher sa clause de repli. L'ensemble de mailles et `nb_obs` sont
  // inchangés : la parité avec `buildTaxonMaillesGpkgSql` (le GPKG reflète la carte) porte sur
  // ces deux-là, et elle tient.
  // ⚠️ `an_obs` est NULLABLE dans la VM (cf. les `an_obs IS NOT NULL` des builders voisins) :
  // `MIN`/`MAX` ignorent les NULL et rendent NULL si la maille n'a que ça. Le panneau
  // n'affiche alors pas de période, il n'en invente pas une.
  const sql = `
    SELECT
      agg.code_zone,
      agg.nb_obs,
      agg.an_min,
      agg.an_max,
      g.geometry_json                    AS geometry
    FROM (
      SELECT code_zone::text AS code_zone,
             SUM(nb_obs)::bigint AS nb_obs,
             MIN(an_obs)::int AS an_min,
             MAX(an_obs)::int AS an_max
      FROM ${maillesVm}
      WHERE ${predicatPerimetre(whereCol, groupe)}${filterClause}
      GROUP BY code_zone
    ) agg
    JOIN ${geomVm} g
      ON g.area_code = agg.code_zone
     AND ${sqlGrilleMailleServie('g')}
    ORDER BY agg.nb_obs DESC
  `

  return { sql, extraParams }
}

/**
 * Feed WKB des mailles pour l'**export GeoPackage** d'une fiche espèce/taxon
 * (Story 14-7). Frère de `buildTaxonMaillesSql` (17-6) : **même** agrégation
 * (`${maillesVm} WHERE ${whereCol} = $1 GROUP BY code_zone`, JOIN `${geomVm}` sur la
 * **grille servie**), donc **exactement l'ensemble de mailles + `nb_obs` de la carte de
 * répartition affichée** — le GPKG reflète la carte à l'octet près. ⚠️ La parité passe
 * par le fait que les DEUX lisent `sqlGrilleMailleServie` (B13'/D7) : tant que la grille
 * était recopiée dans chacun, elle pouvait diverger d'un builder à l'autre en silence.
 *
 * Deux seules différences avec le feed GeoJSON de la carte :
 *  1. La géométrie sort en **WKB** (`ST_AsBinary(ST_GeomFromGeoJSON(g.geometry_json::text))`)
 *     et non en GeoJSON brut : `gpkgBuilder` consomme du WKB. La conversion est
 *     faite **côté PostGIS** (aucune lib JS, aucun encodeur maison) — `geom_simplified`
 *     n'expose que `geometry_json` (GeoJSON `json`, EPSG:4326), pas de WKB natif.
 *     Un GeoJSON étant EPSG:4326 par spec, le WKB reconstruit est cohérent avec
 *     `wrapWkbAsGpkg(srsId = 4326)`.
 *  2. **Aucun filtre temporel** : parité avec le GPKG territoire (14-1) qui exporte
 *     le territoire ENTIER non filtré. L'espèce/taxon est exportée entière.
 *
 * Sources résolues via `vm()` (multi-tenant impératif — `web` **et** `mdv`) : jamais
 * de `web.*` ni `ref_geo.l_areas` hardcodé. `whereCol` est whitelisté (`'cd_ref'`
 * pour l'espèce, `RANG_COL[rang]` via `perimetreSupra` pour le supra) → interpolable ;
 * la VALEUR filtrée (`cdRef`/`lbNom`) passe **toujours** en `$1`.
 *
 * ⚠️ **cd_ref seul, sans repli `cd_ref_sp`** (décision 14-7, cohérence carte) : sur
 * une fiche *sous-espèce*, les observations rattachées au `cd_ref` de l'**espèce
 * parente** (ou d'une autre sous-espèce) **ne sont pas** agrégées — conséquence
 * assumée, identique à la carte mailles (`buildTaxonMaillesSql`). Aucune jointure
 * `taxref_species_map`.
 */
export function buildTaxonMaillesGpkgSql(
  maillesVm: string,
  geomVm: string,
  whereCol: string,
  /** `$1` est un groupe d'espèce (story sous-espèces). Défaut : SQL inchangé. */
  groupe = false,
): string {
  return `
    SELECT
      agg.code_zone,
      agg.nb_obs,
      ST_AsBinary(ST_GeomFromGeoJSON(g.geometry_json::text)) AS geom_wkb
    FROM (
      SELECT code_zone::text AS code_zone, SUM(nb_obs)::bigint AS nb_obs
      FROM ${maillesVm}
      WHERE ${predicatPerimetre(whereCol, groupe)}
      GROUP BY code_zone
    ) agg
    JOIN ${geomVm} g
      ON g.area_code = agg.code_zone
     AND ${sqlGrilleMailleServie('g')}
    ORDER BY agg.nb_obs DESC
  `
}

/**
 * Cube structure — pass 1 « obs par espèce × année + ascendance taxonomique »
 * (Epic 16, story 16-3, insight A.12). Grain le plus fin préservant l'identité
 * `cd_ref` : `GROUP BY cd_ref, an_obs` sur la VM grain fin (`observatoire_commune`).
 *
 * Les colonnes d'ascendance (`group2_inpn`/`famille`/`ordre`/`classe`/`phylum`/
 * `regne`) sont **déjà dénormalisées** dans la VM (`docs/sql-geonature.md`, grain commun) et
 * fonctionnellement déterminées par `cd_ref` → remontées via `MAX()` agrégateur
 * neutre (même pattern que `buildTaxonEspecesSql`). **Aucune** jointure vers les
 * observations, `v_bdc_status` ni `taxref` : la VM porte toute l'ascendance. C'est la
 * **réponse à la garde A.12** — la hiérarchie sunburst/treemap est un rollup pur
 * de ces colonnes côté client, pas une requête lourde isolée.
 *
 * `an_obs IS NOT NULL` (la dimension année est porteuse du cube). Richesse =
 * `COUNT(DISTINCT cd_ref)` côté client, jamais `COUNT(*)` (on compterait les
 * lignes `mois × commune × année`).
 */
export function buildTaxonStructureSql(vmName: string, whereCol: string): string {
  // [20-2b] `cd_ref_sp` (MAX = neutre, 1:1 avec cd_ref) remonté pour que le repli cube du
  // scatter richesse / classement familles (mode dégradé volume) dénombre sur cd_ref_sp.
  return `SELECT
            cd_ref::text         AS cd_ref,
            MAX(cd_ref_sp)::text AS cd_ref_sp,
            MAX(nom_valide)      AS nom_valide,
            MAX(nom_vern)        AS nom_vern,
            MAX(group2_inpn)     AS group2_inpn,
            MAX(famille)         AS famille,
            MAX(ordre)           AS ordre,
            MAX(classe)          AS classe,
            MAX(phylum)          AS phylum,
            MAX(regne)           AS regne,
            an_obs::int          AS an_obs,
            SUM(nb_obs)::bigint  AS nb_obs
           FROM ${vmName}
          WHERE ${whereCol} = $1
            AND an_obs IS NOT NULL
          GROUP BY cd_ref, an_obs
          ORDER BY cd_ref::int, an_obs`
}

/**
 * Cube structure — pass 2 « saisonnalité par groupe » (Epic 16, story 16-3 ;
 * grain enrichi S0/ADR-18Cx-01). Grain `(mois_obs × group2_inpn × ordre × famille)`
 * sur la VM grain fin (`observatoire_commune`) → sert `heatmapGroupe`, `groupes`
 * (bulle) et `pieGroupes`, avec la matière `ordre`/`famille` que le drill gestuel
 * `group2 → ordre → famille` (câblé en S2) ré-agrège côté client sans re-fetch.
 *
 * **Sibling aggregate distinct** du cube par-espèce (A.12 « source phéno
 * distincte ») : ce dernier est année-grainé, pas mois-grainé → cette passe a son
 * propre grain et ne se dérive PAS du cube. Richesse non concernée ici : c'est une
 * intensité `SUM(nb_obs)` par cellule.
 *
 * ⚠️ Garde de parité (AC3, S0) : les filtres restent **exactement**
 * `mois_obs IS NOT NULL AND group2_inpn IS NOT NULL`. **NE PAS** ajouter
 * `ordre IS NOT NULL`/`famille IS NOT NULL` : une obs sans rang inférieur
 * renseigné est réelle ; la dropper changerait les totaux ré-agrégés au niveau
 * `group2` et casserait `groupesBubbleFromSaison`/`heatmapPointsFromRows`. Le
 * cul-de-sac ordre/famille null est géré par le moteur de drill (S1/S2), pas ici.
 */
export function buildTaxonSaisonnaliteGroupeSql(vmName: string, whereCol: string): string {
  return `SELECT
            mois_obs::int        AS mois_obs,
            group2_inpn          AS group2_inpn,
            ordre                AS ordre,
            famille              AS famille,
            SUM(nb_obs)::bigint  AS nb_obs
           FROM ${vmName}
          WHERE ${whereCol} = $1
            AND mois_obs    IS NOT NULL
            AND group2_inpn IS NOT NULL
          GROUP BY mois_obs, group2_inpn, ordre, famille
          ORDER BY mois_obs, group2_inpn, ordre, famille`
}

/** Ligne brute renvoyée par `buildTaxonStatutsSql` (cd_ref + statut BDC). */
export interface TaxonStatutRow extends EspeceStatutBdc {
  cd_ref: number
}

/** Ligne brute renvoyée par `buildTaxonEspecesSql`. */
export interface TaxonEspeceRow {
  cd_ref: string
  nom_vern: string | null
  nom_valide: string | null
  group2_inpn: string | null
  nb_obs: string | number
}

/** Ligne brute renvoyée par `buildTaxonStatutsCubeObsSql` (grain `cd_ref × an_obs`). */
export interface TaxonStatutCubeObsRow {
  cd_ref: string
  /** [20-2b] Espèce repliée (sous-espèce → parente). Optionnel = repli gracieux si feed sans la colonne. */
  cd_ref_sp?: string | null
  group2_inpn: string | null
  an_obs: number
  nb_obs: string | number
}

/** Ligne brute renvoyée par `buildTaxonStructureSql` (grain `cd_ref × an_obs` + ascendance). */
export interface TaxonStructureRow {
  cd_ref: string
  /** [20-2b] Espèce repliée (sous-espèce → parente). Optionnel = repli gracieux si feed sans la colonne. */
  cd_ref_sp?: string | null
  nom_valide: string | null
  nom_vern: string | null
  group2_inpn: string | null
  famille: string | null
  ordre: string | null
  classe: string | null
  phylum: string | null
  regne: string | null
  an_obs: number
  nb_obs: string | number
}

/**
 * Ligne brute renvoyée par `buildTaxonSaisonnaliteGroupeSql` (grain
 * `mois × group2 × ordre × famille`, S0/ADR-18Cx-01). `ordre`/`famille` sont
 * **toujours sélectionnés** par la SQL → requis ici (`null` admis, non filtré).
 */
export interface TaxonSaisonGroupeRow {
  mois_obs: number
  group2_inpn: string
  ordre: string | null
  famille: string | null
  nb_obs: string | number
}

/** Convertit une valeur PostgreSQL (string | number | null | undefined) en number, 0 par défaut. */
export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0
  const n = typeof value === 'string' ? Number(value) : value
  return Number.isFinite(n) ? n : 0
}

export const STATUTS_AGREGES_VIDE: TaxonStatutsAgreges = {
  nbTotal: 0,
  nbLR: 0,
  parCategorie: {},
  nbProtegees: 0,
  nbZnieff: 0,
}

/**
 * Payload cube vide — cas `lbNom === null`, pass 1 sans ligne, ou fallback
 * gracieux `PG_UNDEFINED` (story 16-2). Miroir de `STATUTS_AGREGES_VIDE`.
 */
export const STATUTS_CUBE_VIDE: TaxonStatutsCubePayload = { especes: [] }

/**
 * Payload cube structure vide — cas `lbNom === null`, pass 1 sans ligne, ou
 * fallback gracieux `PG_UNDEFINED` (story 16-3). Miroir de `STATUTS_CUBE_VIDE`.
 */
export const STRUCTURE_CUBE_VIDE: TaxonStructureCubePayload = {
  especes: [],
  saisonnaliteGroupe: [],
}

/**
 * Compose le payload `/especes` (liste enrichie + statuts agrégés) **côté
 * serveur** à partir des lignes brutes des 2 passes SQL.
 *
 * Pour chaque espèce : `classifyStatuts` (réutilisé d'Epic 8) dérive le code LR
 * le plus critique, la protection et le caractère déterminant ZNIEFF. L'agrégat
 * compte `nbLR` sur `LR_STATUT_CATEGORIES` (disparues EX/EW/RE/CR* **+** menacées
 * M3 CR+EN+VU+NT, cf. `especeStatuts.ts` — **pas** `LR_MENACE_CATEGORIES` seule,
 * qui ferait baisser `nbLR` sur les espèces reclassées `RE` par C1),
 * `parCategorie` toutes catégories LR confondues, `nbProtegees`/`nbZnieff` sur la
 * présence d'un statut.
 */
export function composeTaxonEspecesPayload(
  especeRows: TaxonEspeceRow[],
  statutRows: TaxonStatutRow[],
  regionRef: RegionRef = [],
  /**
   * Liste rouge PRÉFÉRÉE du tenant (story `backlog-statuts-s6`), déjà gatée par
   * `gateListePreferee`. `null` ⇒ comportement byte-identique à avant la story.
   * ⚠️ Elle doit traverser jusqu'à `classifyStatuts` : la lâcher ici ferait diverger ce
   * cube du badge de la fiche, sans rien casser de visible (INV-007, par omission).
   */
  listePreferee: string | null = null
): { especes: TaxonEspeceItem[]; statutsAgreges: TaxonStatutsAgreges } {
  if (especeRows.length === 0) {
    return { especes: [], statutsAgreges: STATUTS_AGREGES_VIDE }
  }

  // Regroupe les statuts par cd_ref pour un classement par espèce.
  const statutsParEspece = new Map<number, EspeceStatutBdc[]>()
  for (const row of statutRows) {
    const { cd_ref, ...statut } = row
    const liste = statutsParEspece.get(cd_ref)
    if (liste) liste.push(statut)
    else statutsParEspece.set(cd_ref, [statut])
  }

  const parCategorie: Record<string, number> = {}
  let nbLR = 0
  let nbProtegees = 0
  let nbZnieff = 0

  const especes: TaxonEspeceItem[] = especeRows.map((row) => {
    const cdRef = Number(row.cd_ref)
    const classed = classifyStatuts(statutsParEspece.get(cdRef) ?? [], regionRef, listePreferee)
    const lrCode = classed.lr ? classed.lr.code.toUpperCase() : null
    const protege = classed.protection !== null
    const znieff = classed.determinante !== null

    if (lrCode) {
      parCategorie[lrCode] = (parCategorie[lrCode] ?? 0) + 1
      if ((LR_STATUT_CATEGORIES as readonly string[]).includes(lrCode)) nbLR++
    }
    if (protege) nbProtegees++
    if (znieff) nbZnieff++

    return {
      cd_ref: row.cd_ref,
      nom_vern: row.nom_vern,
      nom_valide: row.nom_valide,
      group2_inpn: row.group2_inpn,
      nb_obs: toNumber(row.nb_obs),
      lrCode,
      protege,
      znieff,
    }
  })

  return {
    especes,
    statutsAgreges: {
      nbTotal: especes.length,
      nbLR,
      parCategorie,
      nbProtegees,
      nbZnieff,
    },
  }
}

/**
 * Compose le **cube statuts** (story 16-2, insight A.12) **côté serveur** à
 * partir des lignes brutes des 2 passes SQL : pass 1 = obs par `cd_ref × an_obs`
 * (`buildTaxonStatutsCubeObsSql`), pass 2 = statuts BDC des `cd_ref`
 * (`buildTaxonStatutsSql`).
 *
 * Émet **une ligne par `cd_ref`** : groupe + statut classé via `classifyStatuts`
 * (réutilisé tel quel, AC4 « zéro duplication ») + la liste de ses années de
 * présence. **Aucune** marginale n'est pré-agrégée ici : le client projette
 * `listesRouges`/`waffleStatuts`/`statutsReglementaires`/`sankeyGroupesStatuts`/
 * `bumpStatutsLR`/`richesseAnnuelle` (versant statut) à partir de cette forme,
 * en gardant `COUNT(DISTINCT cd_ref)` exact même sur la dimension année (non
 * additive — garde-fou décisif, cf. Dev Notes de la story).
 */
export function composeTaxonStatutsCube(
  obsRows: TaxonStatutCubeObsRow[],
  statutRows: TaxonStatutRow[],
  regionRef: RegionRef = [],
  /**
   * Liste rouge PRÉFÉRÉE du tenant (story `backlog-statuts-s6`), déjà gatée par
   * `gateListePreferee`. `null` ⇒ comportement byte-identique à avant la story.
   * ⚠️ Elle doit traverser jusqu'à `classifyStatuts` : la lâcher ici ferait diverger ce
   * cube du badge de la fiche, sans rien casser de visible (INV-007, par omission).
   */
  listePreferee: string | null = null
): TaxonStatutsCubePayload {
  if (obsRows.length === 0) {
    return STATUTS_CUBE_VIDE
  }

  // Regroupe les obs par cd_ref → groupe + années (préserve l'ordre d'arrivée
  // du SQL : ORDER BY cd_ref::int, an_obs).
  const obsParEspece = new Map<
    string,
    { cd_ref_sp?: string | null; group2_inpn: string | null; annees: { an_obs: number; nb_obs: number }[] }
  >()
  for (const row of obsRows) {
    const entry = obsParEspece.get(row.cd_ref)
    if (entry) {
      // group2_inpn fonctionnellement déterminé par cd_ref ; on garde le premier non-null.
      if (entry.group2_inpn === null && row.group2_inpn !== null) {
        entry.group2_inpn = row.group2_inpn
      }
      entry.annees.push({ an_obs: row.an_obs, nb_obs: toNumber(row.nb_obs) })
    } else {
      obsParEspece.set(row.cd_ref, {
        // [20-2b] cd_ref_sp (1:1 avec cd_ref) porté pour le repli du dénombrement cube.
        // ⚠️ Reporté TEL QUEL : `?? null` écraserait `undefined` (colonne absente ⇒ repli
        // gracieux) en `null` (non-espèce), et le cube d'un vieux tenant compterait 0 espèce.
        cd_ref_sp: row.cd_ref_sp,
        group2_inpn: row.group2_inpn,
        annees: [{ an_obs: row.an_obs, nb_obs: toNumber(row.nb_obs) }],
      })
    }
  }

  // Regroupe les statuts par cd_ref (même pattern que composeTaxonEspecesPayload).
  const statutsParEspece = new Map<number, EspeceStatutBdc[]>()
  for (const row of statutRows) {
    const { cd_ref, ...statut } = row
    const liste = statutsParEspece.get(cd_ref)
    if (liste) liste.push(statut)
    else statutsParEspece.set(cd_ref, [statut])
  }

  const especes: TaxonStatutCubeEspece[] = []
  for (const [cdRef, { cd_ref_sp, group2_inpn, annees }] of obsParEspece) {
    const classed = classifyStatuts(statutsParEspece.get(Number(cdRef)) ?? [], regionRef, listePreferee)
    especes.push({
      cd_ref: cdRef,
      // ⚠️ `?? undefined` écraserait `null` (non-espèce) en `undefined` (repli gracieux) :
      // le taxon au genre redeviendrait comptable côté client. Reporté tel quel.
      cd_ref_sp,
      group2_inpn,
      lrCode: classed.lr ? classed.lr.code.toUpperCase() : null,
      protege: classed.protection !== null,
      znieff: classed.determinante !== null,
      annees,
    })
  }

  return { especes }
}

/**
 * Compose le **cube structure** (story 16-3, insight A.12) **côté serveur** à
 * partir des lignes brutes des 2 passes SQL : pass 1 = obs par `cd_ref × an_obs`
 * + ascendance (`buildTaxonStructureSql`), pass 2 = saisonnalité `(mois × groupe)`
 * (`buildTaxonSaisonnaliteGroupeSql`).
 *
 * Émet **une ligne par `cd_ref`** portant sa chaîne d'ascendance taxonomique
 * (issue de la 1ʳᵉ ligne rencontrée — déterministe via `MAX()` SQL) et la liste
 * de ses années de présence. **Aucune** marginale n'est pré-agrégée, **aucune**
 * hiérarchie `{name, children}` n'est émise (garde A.12, AC7) : le payload reste
 * plat. Le client projette `scatterRichesse`/`bumpFamilles`/`accumulationCurve`/
 * `sunburstTaxo`… à partir de cette forme, en gardant `COUNT(DISTINCT cd_ref)`
 * exact même sur la dimension année (non additive).
 *
 * La saisonnalité est une 2ᵉ clé **conceptuellement distincte** du cube par-espèce
 * (sibling aggregate, pas une marginale — A.12).
 */
export function composeTaxonStructureCube(
  structureRows: TaxonStructureRow[],
  saisonRows: TaxonSaisonGroupeRow[]
): TaxonStructureCubePayload {
  // Regroupe les obs par cd_ref → ascendance + années (préserve l'ordre du SQL :
  // ORDER BY cd_ref::int, an_obs).
  const obsParEspece = new Map<string, TaxonStructureEspece>()
  for (const row of structureRows) {
    const entry = obsParEspece.get(row.cd_ref)
    if (entry) {
      entry.annees.push({ an_obs: row.an_obs, nb_obs: toNumber(row.nb_obs) })
    } else {
      obsParEspece.set(row.cd_ref, {
        cd_ref: row.cd_ref,
        // [20-2b] cd_ref_sp (1:1 avec cd_ref) porté pour le repli du dénombrement cube.
        // ⚠️ Reporté TEL QUEL — `?? undefined` transformerait « pas une espèce » en
        // « colonne absente », c'est-à-dire en espèce comptable. Cf. especeComptable.ts.
        cd_ref_sp: row.cd_ref_sp,
        nom_valide: row.nom_valide,
        nom_vern: row.nom_vern,
        group2_inpn: row.group2_inpn,
        famille: row.famille,
        ordre: row.ordre,
        classe: row.classe,
        phylum: row.phylum,
        regne: row.regne,
        annees: [{ an_obs: row.an_obs, nb_obs: toNumber(row.nb_obs) }],
      })
    }
  }

  const saisonnaliteGroupe: TaxonSaisonGroupePoint[] = saisonRows.map((row) => ({
    mois_obs: row.mois_obs,
    group2_inpn: row.group2_inpn,
    ordre: row.ordre,
    famille: row.famille,
    nb_obs: toNumber(row.nb_obs),
  }))

  return { especes: [...obsParEspece.values()], saisonnaliteGroupe }
}
