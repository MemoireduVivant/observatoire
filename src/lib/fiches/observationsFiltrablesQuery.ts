// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lib SQL **pure** (aucun I/O) — construction de l'UNION cross-VM `observatoire_*`
 * du **contrat « grain-ligne fiche »** (story 17-2, Epic 17 — parité de filtrage
 * totale). Sibling de `territoiresQuery.ts` (15-5), dont elle reprend la mécanique
 * d'assemblage `$N` positionnelle, `resolveBreakdownEntries` et le fallback par type.
 *
 * **Différence décisive vs `territoiresQuery.ts`** : la story 15-5 **somme**
 * `cd_ref` (jeté) → grain `(type × zone × an × mois)`. Ici on **conserve** `cd_ref`
 * dans le `GROUP BY` → grain `(type_territoire × code_zone × an_obs × mois_obs ×
 * cd_ref)` et on remonte les **colonnes taxonomiques dénormalisées** (déjà
 * présentes dans la VM, fonctionnellement déterminées par `cd_ref` → `MAX()`
 * agrégateur neutre, pattern `buildTaxonStructureSql`). C'est la matière que le
 * moteur de filtres (câblé en 17-5) cross-filtrera sur les axes taxo/LR/réglementaire.
 *
 * **Grain MOIS figé (verdict spike 17-3, BLOQUANT)** : `B/A = 21,26×` ❌ et
 * `B_gzip = 529,4 Ko` ❌ → branche conservatrice. La route lit la **VM**
 * `observatoire_*` (grain mois, rapide et borné — spike 9-1 ~185 ms famille warm),
 * **JAMAIS** les observations (où vit le jour, hors SLO). **PAS** de colonne `jour`,
 * **PAS** d'axe jour.
 *
 * **Statuts joints PAR `cd_ref`** (A2) : la 2ᵉ passe `buildTaxonStatutsSql` +
 * `classifyStatuts` (réutilisés tels quels, zéro duplication) produit un lookup
 * `statutsParEspece` keyed `cd_ref` — cardinalité **bornée par la VM** (≤ nb
 * d'espèces du taxon), jamais par les observations. Forme normalisée (statuts non
 * répétés sur chaque ligne `(zone × an × mois)`) → économie de payload (SLO gzip
 * < 500 Ko). Le moteur 17-5 joindra ligne ↔ statut côté client (miroir `dataJoiner`).
 *
 * Garanties de sécurité SQL (AC-2.5, `docs/sql-geonature.md`, `src/lib/dbSchema.ts`) : aucune
 * concaténation de valeur (`cd_ref`/`lb_nom` en `$1` partagé, `type_zone` pnr/rnn
 * en positionnel) ; seuls des **identifiants whitelistés** (constantes serveur)
 * sont interpolés (`config.vm` via `vm()`, `config.codeCol`/`nomCol`/`typeCol`,
 * `whereCol` issu de `RANG_COL`/`'cd_ref'`). La liste des types vient **toujours**
 * de `getTerritoireConfig` (whitelist), jamais du param HTTP.
 *
 * Pureté : n'importe ni `pool`/`pg` ni `process.env`. Consommée par le service
 * d'exécution (`observationsFiltrablesService.ts`, fallback 42P01 + garde-seuil
 * nb_obs + ETag) et par les tests unitaires.
 */
import { getTerritoireConfig } from '../territoireConfig'
import { classifyStatuts, type RegionRef } from '../especeStatuts'
import { toNumber, type TaxonStatutRow } from '../taxonStatsQueries'
import type { EspeceStatutBdc } from '@/types/fiche-espece'
import {
  resolveBreakdownEntries,
  type BreakdownEntry,
} from './territoiresQuery'

// Ré-export : le service et les tests consomment ces helpers depuis le module
// query (un seul point d'import pour le contrat 17-2).
export { resolveBreakdownEntries, type BreakdownEntry } from './territoiresQuery'

/**
 * Statut classé d'une espèce (versant fiche grain-ligne) — projection
 * `classifyStatuts` réduite aux 3 drapeaux exploités par le moteur 17-5.
 */
export interface StatutEspece {
  /** Code Liste Rouge le plus critique (CR/EN/VU/NT/LC/DD/NA/NE…) ou null. */
  lrCode: string | null
  /**
   * Portée de la ligne Liste Rouge retenue (story `backlog-statuts-s2`) — `cd_type_statut` et
   * `cd_sig` de la ligne que `classifyStatuts` a choisie. Avec `lrCode`, ils forment l'identité
   * de FILTRE que l'axe `listeRouge` porte désormais (`StatutFiltrable`).
   *
   * ⚠️ **Optionnels, et le repli est GRACIEUX** : un feed antérieur à S2 (ou une fixture de
   * test) ne les porte pas ⇒ `makeStatutAccessors` produit la clé COURTE (« toutes portées »),
   * c'est-à-dire le comportement d'avant la story, sans erreur ni décompte faussé. Ne PAS les
   * rendre obligatoires : cela transformerait un repli silencieux et correct en 500.
   */
  lrTypeStatut?: string | null
  lrCdSig?: string | null
  protege: boolean
  znieff: boolean
}

/**
 * Ligne du contrat « grain-ligne fiche » : une UNION row 15-5 **enrichie** de
 * `cd_ref` (conservé, non sommé) et des colonnes taxonomiques dénormalisées.
 */
export interface ObservationFiltrableRow {
  /** Clé de type whitelistée (`com`/`epci`/`znieff`/`ens`/`pnr`/`rnn`/`mailles`). */
  type_territoire: string
  code_zone: string
  nom_zone: string
  an_obs: number
  mois_obs: number
  cd_ref: string
  /**
   * [20-2b / ADR-20-04] Espèce repliée (sous-espèce → espèce parente, `cd_ref_sp`).
   *
   * ⚠️ TROIS états (backlog-comptage-especes-rangs-supra) : `undefined` = feed sans la
   * colonne ⇒ repli gracieux sur `cd_ref` ; `null` = le taxon n'est PAS une espèce
   * (genre, famille…) ⇒ non comptable ; valeur = espèce repliée. Tout COMPTAGE
   * (KPI/richesse/scatter/radar/sankey/…) passe par `especeKey()` de
   * `src/lib/especeComptable.ts` — **jamais** `cd_ref_sp ?? cd_ref`, qui confond les deux
   * premiers états. Le STATUT (`statutsParEspece[cd_ref]`) reste keyed `cd_ref` (INV-004).
   * (snake_case = convention grain-ligne 17-2, ≠ `'Cd Ref Sp'` Title Case du feed territoire.)
   */
  cd_ref_sp?: string | null
  nom_valide: string | null
  nom_vern: string | null
  group1_inpn: string | null
  group2_inpn: string | null
  ordre: string | null
  famille: string | null
  classe: string | null
  phylum: string | null
  regne: string | null
  nb_obs: number
}

/**
 * Payload des routes `/observations-filtrables`. Cas nominal :
 * `{ rows, statutsParEspece }`. Cas dégradé honnête (AC-2.3, défense en
 * profondeur route) : `{ rows: [], statutsParEspece: {}, donneesPartielles: true,
 * count }` quand `nb_obs ≥ DONNEES_TROP_VOLUMINEUSES_THRESHOLD` — l'UI (17-5)
 * désactive alors le cross-filtering taxo/LR/réglementaire, **sans** matérialiser
 * le gros dataset.
 */
export interface ObservationsFiltrablesPayload {
  rows: ObservationFiltrableRow[]
  /** Lookup statut keyed `cd_ref` (forme normalisée, anti-répétition payload). */
  statutsParEspece: Record<string, StatutEspece>
  donneesPartielles?: boolean
  count?: number
}

/** Payload vide cohérent (toutes VMs absentes, ou périmètre vide). */
export const OBSERVATIONS_FILTRABLES_VIDE: ObservationsFiltrablesPayload = {
  rows: [],
  statutsParEspece: {},
}

/**
 * Colonnes taxonomiques dénormalisées remontées par `MAX()` (agrégateur neutre :
 * fonctionnellement déterminées par `cd_ref`, qui est dans le `GROUP BY`).
 */
const TAXO_COLS = [
  'nom_valide',
  'nom_vern',
  'group1_inpn',
  'group2_inpn',
  'ordre',
  'famille',
  'classe',
  'phylum',
  'regne',
] as const

/**
 * Construit le SQL agrégé d'UNION ALL cross-VM `{ sql, params }` au grain
 * `(type_territoire × code_zone × an_obs × mois_obs × cd_ref)`.
 *
 * `whereParam` (cd_ref espèce ou lb_nom taxon) est **partagé** par toutes les
 * branches en `$1` ; `type_territoire` et `type_zone` (pnr/rnn) sont ajoutés en
 * positionnels successifs. Chaque branche agrège au grain cible (`GROUP BY
 * codeCol, an_obs, mois_obs, cd_ref`, `SUM(nb_obs)`, taxo en `MAX()`) ; l'enveloppe
 * externe refait le `GROUP BY` complet (no-op sur le volume — chaque branche a un
 * `type_territoire` distinct — mais shape canonique fidèle au pattern 15-5).
 *
 * Appelée avec **une seule** entrée, elle produit la requête mono-type réutilisée
 * par le fallback 42P01 (un type absent sort de l'UNION).
 *
 * @param entries   branches à assembler (≥ 1) — issues de `resolveBreakdownEntries`
 * @param whereCol  colonne de périmètre whitelistée (`'cd_ref'` ou `RANG_COL[rang]`)
 * @param whereParam valeur de périmètre (cd_ref entier ou lb_nom) → toujours `$1`
 */
export function buildObservationsFiltrablesAggQuery(
  entries: BreakdownEntry[],
  whereCol: string,
  whereParam: string | number
): { sql: string; params: (string | number)[] } {
  const params: (string | number)[] = [whereParam]
  const taxoMaxInner = TAXO_COLS.map((c) => `        MAX(${c}) AS ${c}`).join(',\n')
  const taxoMaxOuter = TAXO_COLS.map((c) => `      MAX(${c}) AS ${c}`).join(',\n')

  const branches = entries.map(({ type, config }) => {
    const typeIdx = params.push(type) // index 1-based du type (valeur positionnelle)
    let typeFilter = ''
    if (config.typeCol && config.typeVal) {
      const tvIdx = params.push(config.typeVal)
      typeFilter = ` AND ${config.typeCol} = $${tvIdx}`
    }
    return `      SELECT
        $${typeIdx}::text        AS type_territoire,
        ${config.codeCol}::text  AS code_zone,
        MAX(${config.nomCol})    AS nom_zone,
        an_obs,
        mois_obs,
        cd_ref::text             AS cd_ref,
        cd_ref_sp::text          AS cd_ref_sp,
${taxoMaxInner},
        SUM(nb_obs)::bigint      AS nb_obs
      FROM ${config.vm}
      WHERE ${whereCol} = $1${typeFilter}
      GROUP BY ${config.codeCol}, an_obs, mois_obs, cd_ref, cd_ref_sp`
  })

  const inner = branches.join('\n      UNION ALL\n')

  const sql = `
    SELECT
      type_territoire,
      code_zone,
      nom_zone,
      an_obs,
      mois_obs,
      cd_ref,
      cd_ref_sp,
${taxoMaxOuter},
      SUM(nb_obs)::bigint AS nb_obs
    FROM (
${inner}
    ) u
    GROUP BY type_territoire, code_zone, nom_zone, an_obs, mois_obs, cd_ref, cd_ref_sp`

  return { sql, params }
}

/**
 * Garde nb_obs **cheap** (AC-2.3, A3) : `SUM(nb_obs)` + `MIN/MAX(an_obs)` sur la
 * seule VM grain fin `observatoire_commune` (couvre toute la base), filtrée par le
 * périmètre. **Connue AVANT** de matérialiser l'UNION lourde → décide la bascule
 * `donneesPartielles` (seuil = **nb_obs**, pas nb de lignes — sémantique distincte
 * de `TERRITOIRES_TOO_LARGE_THRESHOLD`). Alimente aussi le proxy ETag (nb_obs +
 * an_min + an_max changent au REFRESH VM).
 *
 * @param vmName  VM grain fin (`observatoire_commune` résolue via `getTerritoireConfig`)
 * @param whereCol colonne de périmètre whitelistée (`'cd_ref'` ou `RANG_COL[rang]`)
 */
export function buildObservationsFiltrablesGardeQuery(
  vmName: string,
  whereCol: string
): string {
  return `SELECT
            COALESCE(SUM(nb_obs), 0)::bigint AS nb_obs,
            MIN(an_obs)::int                 AS an_min,
            MAX(an_obs)::int                 AS an_max
           FROM ${vmName}
          WHERE ${whereCol} = $1`
}

/** Ligne brute renvoyée par `buildObservationsFiltrablesGardeQuery`. */
export interface ObservationsGardeDbRow {
  nb_obs: string | number | null
  an_min: number | null
  an_max: number | null
}

/** Ligne brute renvoyée par l'UNION (bigint → string ; entiers → number). */
export interface ObservationFiltrableDbRow {
  type_territoire: string
  code_zone: string
  nom_zone: string | null
  an_obs: number | string | null
  mois_obs: number | string | null
  cd_ref: string | null
  cd_ref_sp: string | null
  nom_valide: string | null
  nom_vern: string | null
  group1_inpn: string | null
  group2_inpn: string | null
  ordre: string | null
  famille: string | null
  classe: string | null
  phylum: string | null
  regne: string | null
  nb_obs: number | string | null
}

/** Mappe les lignes brutes vers la shape publique `ObservationFiltrableRow[]`. */
export function mapObservationFiltrableRows(
  rows: ObservationFiltrableDbRow[]
): ObservationFiltrableRow[] {
  return rows.map((row) => ({
    type_territoire: row.type_territoire,
    code_zone: row.code_zone,
    nom_zone: row.nom_zone ?? '',
    an_obs: toNumber(row.an_obs),
    mois_obs: toNumber(row.mois_obs),
    cd_ref: row.cd_ref ?? '',
    // [20-2b] Reporté TEL QUEL : c'est ce qui préserve les trois états. Le repli
    // `?? row.cd_ref` d'origine transformait « pas une espèce » (NULL SQL) en une espèce
    // comptable — exactement le sur-comptage que la couche SQL vient de retirer.
    cd_ref_sp: row.cd_ref_sp,
    nom_valide: row.nom_valide,
    nom_vern: row.nom_vern,
    group1_inpn: row.group1_inpn,
    group2_inpn: row.group2_inpn,
    ordre: row.ordre,
    famille: row.famille,
    classe: row.classe,
    phylum: row.phylum,
    regne: row.regne,
    nb_obs: toNumber(row.nb_obs),
  }))
}

/**
 * Compose le lookup `statutsParEspece` (keyed `cd_ref`) **côté serveur** à partir
 * des lignes brutes de la 2ᵉ passe statuts (`buildTaxonStatutsSql`). Regroupe par
 * `cd_ref`, classe via `classifyStatuts` (réutilisé tel quel, **zéro
 * duplication** — même pattern que `composeTaxonEspecesPayload`/`composeTaxonStatutsCube`),
 * et ne retient que `lrCode`/`protege`/`znieff`. Statuts **non répétés** sur les
 * lignes `(zone × an × mois)` → gain gzip direct (SLO 500 Ko).
 */
export function composeStatutsParEspece(
  statutRows: TaxonStatutRow[],
  regionRef: RegionRef = [],
  /**
   * Liste rouge PRÉFÉRÉE du tenant (story `backlog-statuts-s6`), déjà gatée. `null` ⇒
   * comportement byte-identique à avant la story. ⚠️ Ce lookup pilote le cross-filter de la
   * fiche : le laisser tomber ferait filtrer sur un code que le badge n'affiche plus.
   */
  listePreferee: string | null = null
): Record<string, StatutEspece> {
  const parEspece = new Map<number, EspeceStatutBdc[]>()
  for (const row of statutRows) {
    const { cd_ref, ...statut } = row
    const liste = parEspece.get(cd_ref)
    if (liste) liste.push(statut)
    else parEspece.set(cd_ref, [statut])
  }

  const out: Record<string, StatutEspece> = {}
  for (const [cdRef, statuts] of parEspece) {
    const classed = classifyStatuts(statuts, regionRef, listePreferee)
    out[String(cdRef)] = {
      lrCode: classed.lr ? classed.lr.code.toUpperCase() : null,
      // Story `backlog-statuts-s2` — la portée de la ligne retenue voyage avec son code.
      // `?? null` est ici LÉGITIME (contrairement au `cd_ref_sp` d'INV-004) : ces deux champs
      // n'ont que DEUX états (portée connue / portée absente), pas trois.
      lrTypeStatut: classed.lr?.cd_type_statut ?? null,
      lrCdSig: classed.lr?.cd_sig ?? null,
      protege: classed.protection !== null,
      znieff: classed.determinante !== null,
    }
  }
  return out
}
