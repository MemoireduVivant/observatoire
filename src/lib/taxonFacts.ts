// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Capsules Savoir (« Le saviez-vous ») — helpers **purs**.
 * Socle : story backlog-capsule-savoir-mvp. Évolution **v2** (story
 * backlog-capsule-savoir-v2) : le payload passe d'UN fait à une **liste ordonnée de
 * ≤ 5 faits** (accordéon), les faits **propres** du taxon d'abord, complétés par les
 * faits **hérités** de l'ascendance jusqu'à 5.
 *
 * Aucune dépendance `pg`, `fetch`, ni `process.env` : ce module est importé par
 *   - les routes de serving `/api/especes/[cd_ref]/fait` et
 *     `/api/taxons/[rang]/[cd_ref]/fait` (SQL SELECT + résolution d'ascendance),
 *   - les tests unitaires (fixtures, sans DB).
 *
 * Séparer la logique pure de l'I/O (`pool.query` dans les routes) garde la
 * **résolution** — le cœur de la story — testable hors DB (byte-déterministe).
 *
 * ── Résolution « jusqu'à 5 » À LA LECTURE (jamais pré-calculée) ────────────────
 * Le corpus (`taxon_facts`) attache un ou plusieurs faits (`fact_rank` 0..4) à des
 * **nœuds porteurs** (espèces emblématiques + groupes structurants). Pour une fiche :
 *   1. on sert d'abord ses faits **propres** (`served_cd_ref = cdRef`) ;
 *   2. puis, pour compléter jusqu'à 5, les faits **hérités** en remontant l'ascendance
 *      (ancêtre le plus proche d'abord : espèce parente → famille → … → règne) ;
 *   3. dédup par `id`, tri interne `validated_by_human DESC, fact_rank ASC`.
 * Les cd_ref des ancêtres viennent des colonnes dénormalisées `cd_ref_{rang}` du
 * catalogue (`observatoire_especes_catalogue`, mêmes colonnes que `taxonPath.ts`).
 * Chaque fait porte le nœud réellement servi (`served_*` + `served_nom_vern` pour
 * l'étiquette « Chez les {vernaculaire} », AC6) et un booléen `herite`.
 */

import { nomFrancaisEspece } from './nomVernaculaire'
import type { TaxonRangSupra } from './taxonRang'

/** Nombre maximal de faits servis par fiche (accordéon). */
export const MAX_FAITS = 5

/** Rang du nœud réellement servi (espèce ∨ rang supra). */
export type ServedRang = TaxonRangSupra | 'espece'

/**
 * Ligne brute de `taxon_facts` (telle que renvoyée par `pg`). v2 : porte `id`
 * (clé de déduplication) et `fact_rank` (ordre intra-nœud).
 */
export interface TaxonFactRow {
  id: number
  cd_ref: number
  fact_rank: number
  titre: string
  texte: string
  source: string | null
  source_url: string | null
}

/** Champs éditoriaux d'un fait (sans provenance du nœud porteur). */
export interface Fait {
  titre: string
  texte: string
  source: string | null
  source_url: string | null
}

/**
 * Un fait **servi** : ses champs éditoriaux + le nœud réellement porteur. `herite`
 * vaut `true` quand `served_cd_ref ≠ cdRef` demandé (fait de groupe) → l'UI affiche
 * l'étiquette « Chez les {served_nom_vern} ». `served_nom` reste le nom **scientifique**
 * (repli si le vernaculaire est absent).
 */
export interface FaitServi extends Fait {
  served_cd_ref: number
  served_rang: ServedRang
  served_nom: string | null
  served_nom_vern: string | null
  herite: boolean
}

/** Payload de la route (liste ≤ 5). `faits: []` = aucun fait → `<CapsuleSavoir>` rend `null`. */
export interface FaitsPayload {
  faits: FaitServi[]
}

/** Réponse « aucun fait » — partagée route (absence + fallback PG_UNDEFINED). */
export const EMPTY_FAITS: FaitsPayload = { faits: [] }

/** Un candidat de la chaîne d'ascendance (ordre = priorité, plus spécifique d'abord). */
export interface AncestryCandidate {
  cdRef: number
  rang: ServedRang
  nom: string | null
}

/**
 * Sous-ensemble du catalogue nécessaire à la résolution d'ascendance : nom de
 * l'espèce + noms & cd_ref des 5 rangs supra dénormalisés. `cd_ref_{rang}` peut
 * arriver en `string` (numeric pg) → coercé par `toPositiveInt`.
 */
export interface CatalogueAncestryRow {
  nom_valide: string | null
  regne: string | null
  phylum: string | null
  classe: string | null
  ordre: string | null
  famille: string | null
  cd_ref_regne: number | string | null
  cd_ref_phylum: number | string | null
  cd_ref_classe: number | string | null
  cd_ref_ordre: number | string | null
  cd_ref_famille: number | string | null
}

/**
 * Rangs supra du **plus spécifique au moins spécifique** (famille → règne) — l'ordre
 * de priorité de remontée d'ascendance. Chaque entrée porte la clé du nom et celle du
 * cd_ref dans une ligne catalogue.
 */
const SUPRA_ORDER: ReadonlyArray<{
  rang: TaxonRangSupra
  nameKey: keyof CatalogueAncestryRow
  cdRefKey: keyof CatalogueAncestryRow
}> = [
  { rang: 'famille', nameKey: 'famille', cdRefKey: 'cd_ref_famille' },
  { rang: 'ordre', nameKey: 'ordre', cdRefKey: 'cd_ref_ordre' },
  { rang: 'classe', nameKey: 'classe', cdRefKey: 'cd_ref_classe' },
  { rang: 'phylum', nameKey: 'phylum', cdRefKey: 'cd_ref_phylum' },
  { rang: 'regne', nameKey: 'regne', cdRefKey: 'cd_ref_regne' },
]

/** Coerce un cd_ref (number | numeric-string) en entier strictement positif, ou null. */
function toPositiveInt(v: number | string | null | undefined): number | null {
  if (v == null) return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isInteger(n) && n > 0 ? n : null
}

/**
 * SQL de serving (v2) : récupère **tous** les faits validés (`fact_rank` 0..4) pour un
 * ensemble de cd_ref candidats (la fiche + son ascendance) en UNE requête. `$1` =
 * tableau d'entiers (`int[]`), paramètre positionnel — jamais concaténé. `table` =
 * `vm('taxon_facts')` (constante serveur résolue par `DB_SCHEMA`), sûre en template
 * literal. Le gate `validated_by_human = true` est le contrat du bloc permanent
 * (surface publique). `id`/`fact_rank` sont projetés pour la dédup + le tri intra-nœud.
 * ⚠️ v2 : plus de filtre `fact_rank = 0` — l'accordéon lit tous les rangs d'un nœud.
 */
export function buildFactSelectSql(table: string): string {
  return `SELECT id, cd_ref, fact_rank, titre, texte, source, source_url
            FROM ${table}
           WHERE cd_ref = ANY($1::int[])
             AND validated_by_human = true
           ORDER BY validated_by_human DESC, fact_rank ASC`
}

/**
 * SQL de lecture des noms **vernaculaires** (AC6) des nœuds candidats. Source :
 * `taxonomie.taxref` (schéma source GeoNature, hardcodé comme `ref_geo`, jamais
 * via `vm()`). Filtre `cd_nom = cd_ref` → uniquement les taxons VALIDES (le vernaculaire
 * du nœud porteur, pas d'un synonyme). `$1` = tableau de cd_ref candidats (int[]).
 */
export function buildVernSelectSql(): string {
  return `SELECT cd_ref, nom_vern
            FROM taxonomie.taxref
           WHERE cd_ref = ANY($1::int[])
             AND cd_nom = cd_ref`
}

/**
 * Normalise un `nom_vern` TaxRef (souvent multi-noms « Renard roux, Renard commun ») en
 * gardant le **premier** segment, ou `null` si vide. Le repli sur le nom scientifique
 * est décidé côté UI (l'absence de vernaculaire n'est jamais une erreur).
 *
 * ⚠️ DÉLÈGUE à `nomFrancaisEspece()` (premier segment, ou surcharge éditoriale) — une seule grammaire du `nom_vern` dans
 * le dépôt (story `backlog-titre-fiche-nom-vernaculaire`). Cette fonction ne faisait
 * que couper à la virgule : depuis que le H1 de fiche retire aussi l'article postposé,
 * garder les deux implémentations affichait DEUX noms différents pour le même taxon
 * sur la MÊME page — H1 « Citron », capsule « Chez les Citron (Le) ». Ne pas
 * réimplémenter le découpage ici : le corriger à un seul endroit doit corriger les deux.
 */
export function firstVernacular(nomVern: string | null | undefined, cdRef?: number | null): string | null {
  // backlog-noms-fr-1 : le `cd_ref` porte la surcharge éditoriale d'une espèce (même nom que le H1).
  return nomFrancaisEspece(cdRef, nomVern)
}

/**
 * SQL de lecture de la ligne catalogue portant l'ascendance dénormalisée. `whereCol`
 * est **whitelisté** (`'cd_ref'` pour l'espèce, `catalogueRangCol(rang)` pour un supra)
 * → sûr à interpoler ; `$1` = cd_ref entier en paramètre positionnel. `LIMIT 1` : pour
 * un supra, n'importe quelle ligne descendante porte la même ascendance.
 */
export function buildCatalogueAncestrySql(table: string, whereCol: string): string {
  return `SELECT nom_valide, regne, phylum, classe, ordre, famille,
                 cd_ref_regne, cd_ref_phylum, cd_ref_classe, cd_ref_ordre, cd_ref_famille
            FROM ${table}
           WHERE ${whereCol} = $1
           LIMIT 1`
}

/**
 * Chaîne d'ascendance d'une **espèce** (ordre de priorité : soi → espèce parente →
 * famille → … → règne). `cdRefSp` (repli infra-spécifique, `taxref_species_map`) n'est
 * ajouté que s'il diffère du cd_ref demandé (sous-espèce). Les rangs supra dont le
 * cd_ref est absent (rang non classé) sont sautés — jamais de candidat cassé.
 */
export function especeAncestryCandidates(
  reqCdRef: number,
  cdRefSp: number | null,
  catRow: CatalogueAncestryRow | null,
): AncestryCandidate[] {
  const out: AncestryCandidate[] = []
  const speciesNom = catRow?.nom_valide ?? null
  out.push({ cdRef: reqCdRef, rang: 'espece', nom: speciesNom })
  if (cdRefSp != null && cdRefSp !== reqCdRef) {
    out.push({ cdRef: cdRefSp, rang: 'espece', nom: speciesNom })
  }
  if (catRow) {
    for (const lvl of SUPRA_ORDER) {
      const cd = toPositiveInt(catRow[lvl.cdRefKey])
      if (cd == null) continue
      out.push({ cdRef: cd, rang: lvl.rang, nom: (catRow[lvl.nameKey] as string | null) ?? null })
    }
  }
  return out
}

/**
 * Chaîne d'ascendance d'un **rang supra** (ordre : soi → rangs strictement supérieurs,
 * famille→…→règne). Le nom de soi vient de la colonne dénormalisée du catalogue quand
 * elle est disponible ; les ancêtres sont ceux qui suivent `rang` dans `SUPRA_ORDER`.
 */
export function supraAncestryCandidates(
  rang: TaxonRangSupra,
  reqCdRef: number,
  catRow: CatalogueAncestryRow | null,
): AncestryCandidate[] {
  const out: AncestryCandidate[] = []
  const startIdx = SUPRA_ORDER.findIndex((l) => l.rang === rang)
  const selfNom =
    catRow && startIdx >= 0 ? ((catRow[SUPRA_ORDER[startIdx].nameKey] as string | null) ?? null) : null
  out.push({ cdRef: reqCdRef, rang, nom: selfNom })
  if (catRow && startIdx >= 0) {
    for (let i = startIdx + 1; i < SUPRA_ORDER.length; i++) {
      const lvl = SUPRA_ORDER[i]
      const cd = toPositiveInt(catRow[lvl.cdRefKey])
      if (cd == null || cd === reqCdRef) continue
      out.push({ cdRef: cd, rang: lvl.rang, nom: (catRow[lvl.nameKey] as string | null) ?? null })
    }
  }
  return out
}

/** Liste dédupliquée des cd_ref candidats (paramètre `$1` des SELECT `taxon_facts`/taxref). */
export function candidateCdRefs(candidates: readonly AncestryCandidate[]): number[] {
  return [...new Set(candidates.map((c) => c.cdRef))]
}

/** Regroupe les faits par cd_ref porteur, chaque groupe trié `fact_rank ASC` (stable). */
function groupByCdRef(factRows: readonly TaxonFactRow[]): Map<number, TaxonFactRow[]> {
  const byCd = new Map<number, TaxonFactRow[]>()
  for (const r of factRows) {
    const arr = byCd.get(r.cd_ref)
    if (arr) arr.push(r)
    else byCd.set(r.cd_ref, [r])
  }
  // Tri intra-nœud : validated_by_human DESC (no-op — serving strict = tous validés) puis
  // fact_rank ASC. Le tri est ré-appliqué ici pour être byte-déterministe hors de l'ORDER BY SQL.
  for (const arr of byCd.values()) arr.sort((a, b) => a.fact_rank - b.fact_rank)
  return byCd
}

/**
 * Résout la LISTE de faits (v2) : parcourt les candidats dans l'ordre de priorité
 * (propres d'abord, puis groupe du plus proche au plus lointain) et accumule leurs faits
 * jusqu'au plafond `cap`. Dédup par `id` (un même fait ne peut apparaître deux fois).
 * Pure (testable). `vernByCd` mappe chaque cd_ref porteur → nom vernaculaire (AC6).
 * Aucun candidat porteur (ou aucune ligne) → `{ faits: [] }`.
 */
export function resolveFaitsPayload(
  reqCdRef: number,
  candidates: readonly AncestryCandidate[],
  factRows: readonly TaxonFactRow[],
  vernByCd: ReadonlyMap<number, string | null>,
  cap: number = MAX_FAITS,
): FaitsPayload {
  if (factRows.length === 0) return EMPTY_FAITS
  const byCd = groupByCdRef(factRows)
  const seenIds = new Set<number>()
  const faits: FaitServi[] = []
  for (const c of candidates) {
    const rows = byCd.get(c.cdRef)
    if (!rows) continue
    for (const row of rows) {
      if (seenIds.has(row.id)) continue
      seenIds.add(row.id)
      faits.push({
        titre: row.titre,
        texte: row.texte,
        source: row.source,
        source_url: row.source_url,
        served_cd_ref: c.cdRef,
        served_rang: c.rang,
        served_nom: c.nom,
        served_nom_vern: vernByCd.get(c.cdRef) ?? null,
        herite: c.cdRef !== reqCdRef,
      })
      if (faits.length >= cap) return { faits }
    }
  }
  return faits.length === 0 ? EMPTY_FAITS : { faits }
}
