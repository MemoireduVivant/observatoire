// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Contrat unique des query params géo filtrés (story 17-6, T1 ; étendu story 17-7, T1).
 *
 * Forme du payload :
 *   ?mois=5,6              → mois (1–12, CSV)
 *   ?annee_min=2010        → borne inférieure année
 *   ?annee_max=2022        → borne supérieure année
 *   ?annees=2018,2019      → set d'années cliqués (CSV)
 *   ?lieu=80021,80100      → code_zone des lieux, CSV (re-fetch stats serveur, story 17-7 ;
 *                            pluriel depuis la story backlog-filtres-especes-8)
 *   ?type_lieu=com         → type de territoire de TOUS ces lieux (résolu via whitelist côté SQL)
 *   ?sse=1                 → fiche espèce avec ses sous-espèces (périmètre, pas filtre)
 *
 * Tous absents/vides ⇒ URL nue ⇒ comportement stateless d'avant 17-6
 * (invariant de non-régression AC-CARTE.10 / AC-7.11).
 *
 * ⚠️ Axes `lieu`/`type_lieu` (story 17-7, D-STATS.1) : `{ type, codes[] }`, UN SEUL type par
 * sélection (une seule VM). Le contrat SINGULIER AC-7.5 de la story 17-7 est ÉTENDU par la story
 * `backlog-filtres-especes-8-lieu-pluriel-fiche` (AC1) : un lieu unique est le cas `codes` de
 * longueur 1, et produit exactement les paramètres d'avant. Honorés UNIQUEMENT par les routes
 * `/stats`, `/statuts` et `/obs-distinctes`
 * (re-fetch des surfaces lourdes), JAMAIS par la carte (17-6 D-CARTE.1 exclut le lieu).
 * La carte sérialise via `serializeGeoFilters` (lieu-free) ; les stats via
 * `serializeStatsFilters` (lieu-aware). Le parseur expose `lieu`/`typeLieu` bruts ; la
 * VALIDATION whitelist (`getTerritoireConfig`) + résolution VM vivent dans la couche SQL
 * (`resolveLieuVm`, `taxonStatsQueries.ts`) — ce module reste PUR (pas d'import env).
 *
 * ⚠️ Le `?lieu=` + `?type_lieu=` du **share-link de page** (`ficheShareState.ts`) a la même forme
 * (CSV de `code_zone` + type), restaurée dans `filters.geographic` + `filters.typeLieu`. Contextes
 * d'URL disjoints (page, route API), même grammaire.
 *
 * Pur (pas d'I/O, pas de store) — importable route + hook.
 */

import type { FicheFilterState } from './types'
import { isTaxoFilterCol } from './types'
import { groupeSousEspecesActif, lireSousEspeces, PARAM_SOUS_ESPECES } from './perimetreEspece'
import { MAX_CODES_LIEU } from '@/lib/especes/filtresAccueilUrl'

/**
 * Lieu(x) d'une sélection (story `backlog-filtres-especes-8-lieu-pluriel-fiche`, AC1) : un TYPE de
 * territoire et ses `code_zone`. Un seul type par sélection ⇒ une seule VM (`config.vm`). Le lieu
 * unique est `codes` de longueur 1. Même forme que l'accueil Espèce (`filtresAccueilUrl.ts`).
 */
export interface LieuSelection {
  /** Type de territoire (`com`/`epci`/`znieff`/…), VALIDÉ par la whitelist côté SQL. */
  type: string
  /** `code_zone` des lieux, non vides, dédoublonnés, au plus `MAX_CODES_LIEU`. */
  codes: string[]
}

/** Représentation parsed côté serveur (valeurs validées ou null). */
export interface GeoFilterParams {
  /** Mois filtrés (sous-ensemble de 1–12). Vide = pas de filtre mois. */
  mois: number[]
  /** Borne inférieure année incluse, ou null. */
  anneeMin: number | null
  /** Borne supérieure année incluse, ou null. */
  anneeMax: number | null
  /** Set d'années cliqués. Vide = pas de filtre set. */
  annees: number[]
  /**
   * Lieu(x) (story 17-7 ; pluriel, story `backlog-filtres-especes-8`). `null` = pas de filtre
   * lieu ⇒ source `observatoire_commune` (= `ficheBaseUniverse`). Codes BRUTS (texte paramétré
   * `$N` côté SQL, jamais concaténé) ; `type` brut ici, VALIDÉ contre la whitelist
   * `getTerritoireConfig` à la résolution VM (`resolveLieuVm`). Type invalide ⇒ lieu ignoré
   * (fallback `observatoire_commune`).
   */
  lieu: LieuSelection | null
  /**
   * Axes grain-ligne (story opt-in #1) — l'override serveur (17-7) honore désormais
   * TOUS les axes, plus seulement mois/année/lieu. Émis par `serializeStatsFilters`
   * (canal STATS), JAMAIS par `serializeGeoFilters` (base partagée carte 18-37 + share
   * link `ficheShareState`, qui ont leur propre convention `cd_refs`/`lr`/`regl`).
   *
   * `listeRouge` : codes IUCN (`VU`/`EN`…) — RÉSOLUS côté serveur en set de `cd_ref`
   *   (voie D-B, `statutFilterService`), JAMAIS interpolés en SQL (matchés en JS via
   *   `classifyStatuts`). Vide = pas de filtre.
   */
  listeRouge: string[]
  /**
   * `statutRegl` : tags réglementaires (`protege`/`znieff`) — comme `listeRouge`,
   * résolus serveur en set de `cd_ref` (D-B). Vide = pas de filtre.
   */
  statutRegl: string[]
  /**
   * `taxo` : valeur du sous-taxon ciblé (axe `single`, ex. `'Paridae'`). Appliqué en
   * `{col} = $N` (la colonne vient de `taxoCol`, ou du sous-niveau immédiat du rang).
   * Inopérant côté espèce (pas de descendance). `null` = pas de filtre.
   */
  taxo: string | null
  /**
   * `taxoCol` : colonne ciblée par `taxo` — VALIDÉE contre `TAXO_FILTER_COLS`
   * (whitelist runtime). `null` ⇒ la route défaute au sous-niveau immédiat du rang
   * (`taxoSubgroupCol`). Whitelistée ⇒ sûre à interpoler en SQL.
   */
  taxoCol: string | null
  /**
   * `groupe` : valeurs `group2_inpn` (axe `multi`). Appliqué en
   * `group2_inpn = ANY($N::text[])` (valeurs en paramètre positionnel). Vide = pas de filtre.
   */
  groupe: string[]
  /**
   * `sse=1` : la fiche ESPÈCE porte sur l'espèce AVEC ses sous-espèces (story
   * `backlog-fiche-espece-perimetre-sous-especes`, D3). Seul `1` compte (parseur strict). Le serveur
   * résout le groupe (`groupeEspece.ts`), jamais une liste reçue du client. Ignoré par les routes
   * taxon et territoire, et par une fiche de sous-espèce (le groupe s'y réduit à elle-même).
   *
   * ⚠️ PÉRIMÈTRE, PAS FILTRE : `isGeoFilterEmpty` ne le lit pas, le chemin froid d'une route reste
   * froid (VM de comptage distinct) quand seul `sse=1` est posé.
   */
  sousEspeces: boolean
}

/**
 * Composantes du lieu dans une clé d'ETag (story `backlog-filtres-especes-8`) : `[codes CSV, type]`,
 * `[null, null]` sans lieu. Sous un lieu, exactement les deux valeurs d'avant la story (`lieu`,
 * `typeLieu`) : aucun ETag existant ne change de valeur.
 */
export function lieuEtag(p: Pick<GeoFilterParams, 'lieu'>): [string | null, string | null] {
  return p.lieu ? [p.lieu.codes.join(','), p.lieu.type] : [null, null]
}

/** `true` si aucun paramètre filtre n'est contraint (payload stateless). */
export function isGeoFilterEmpty(p: GeoFilterParams): boolean {
  return (
    p.mois.length === 0 &&
    p.anneeMin === null &&
    p.anneeMax === null &&
    p.annees.length === 0 &&
    p.lieu === null &&
    p.listeRouge.length === 0 &&
    p.statutRegl.length === 0 &&
    p.taxo === null &&
    p.groupe.length === 0
  )
}

// ─── Sérialisation (côté client / hook) ─────────────────────────────────────

/**
 * Sérialise les filtres pour le re-fetch **stats** serveur (story 17-7) — `mois`/
 * `annee`/`annees` (foyer 17-6 via `serializeGeoFilters`) **+** `lieu`/`type_lieu`.
 *
 * Le `lieu` est passé RÉSOLU par l'appelant (`{ type, codes }`, `resolveStatsLieu`) : l'axe
 * `geographic` ne porte que des `code_zone`, le type vient de `filters.typeLieu` ou, à défaut,
 * d'`availableTerritoires`. `null` ⇒ aucun param lieu (source `com`).
 *
 * Distinct de `serializeGeoFilters` (carte 17-6, lieu-free, D-CARTE.1) : le lieu est
 * GRATUIT en stats (agrégat sur la VM `observatoire_{type}`) mais EXCLU de la carte
 * (mismatch de partition mailles). Plusieurs lieux d'UN type : CSV de codes + un `type_lieu`.
 */
export function serializeStatsFilters(
  filters: FicheFilterState,
  lieu: LieuSelection | null,
  currentYear: number | undefined,
): URLSearchParams {
  const params = serializeGeoFilters(filters)
  // Story comptage 3 (D5) — l'exclusion de l'ANNÉE EN COURS voyage jusqu'au serveur. Elle n'était
  // jamais transmise : le mode dégradé montrait l'année en cours que le client, lui, excluait. Elle
  // se traduit en borne `annee_max = min(annee_max, currentYear - 1)` — ⛔ AUCUN paramètre nouveau,
  // donc aucune liste `netlify-vary` à toucher, et la route n'a rien à apprendre. Miroir de
  // `excludeIncompleteYearBound` côté client (`crossFilterDerive.ts`). `currentYear` INJECTÉ.
  if (filters.excludeIncompleteYear === true && typeof currentYear === 'number') {
    const max = filters.annee?.max ?? null
    params.set('annee_max', String(max !== null ? Math.min(max, currentYear - 1) : currentYear - 1))
  }
  const codes = lieu ? lieu.codes.filter((c) => c !== '') : []
  if (lieu && lieu.type && codes.length > 0) {
    params.set('lieu', codes.join(','))
    params.set('type_lieu', lieu.type)
  }

  // Axes grain-ligne (story opt-in #1) — émis UNIQUEMENT par le canal STATS. PAS dans
  // `serializeGeoFilters` : sa sortie est partagée par la carte (`useFicheMaillesData`,
  // qui filtre LR/statut via le canal client `cd_refs` 18-37) et par le share-link de page
  // (`serializeFicheShareState`, convention propre `lr`/`regl`/`taxo`). Les y ajouter
  // doublonnerait ces deux canaux hors-scope de cette story.
  const lr = toFilterArray(filters.listeRouge)
  if (lr.length > 0) params.set('liste_rouge', lr.join(','))

  const regl = toFilterArray(filters.statutReglementaire)
  if (regl.length > 0) params.set('statut_regl', regl.join(','))

  // taxo = axe single (1 valeur) + colonne ciblée optionnelle (`taxo_col`).
  const taxo = toFilterArray(filters.taxo)
  if (taxo.length > 0) {
    params.set('taxo', taxo[0])
    if (filters.taxoCol) params.set('taxo_col', filters.taxoCol)
  }

  const groupe = toFilterArray(filters.groupe)
  if (groupe.length > 0) params.set('groupe', groupe.join(','))

  return params
}

/** Normalise une valeur d'axe fiche (scalaire | tableau | null) en tableau de chaînes non vides. */
function toFilterArray(v: string | string[] | null | undefined): string[] {
  if (v == null) return []
  return (Array.isArray(v) ? v : [v]).map((s) => String(s).trim()).filter((s) => s !== '')
}

/**
 * Convertit l'état de filtre fiche en URLSearchParams pour les routes GeoJSON.
 * Params absents ⇒ aucun ajout (URL nue si filtre vide → non-régression AC-CARTE.10).
 *
 * ⚠️ NE sérialise PAS le `lieu` (axe `geographic`) : la carte (17-6) l'exclut, et le
 * share-link (`ficheShareState.ts`) ajoute son propre `?lieu=` CSV par-dessus. Le
 * re-fetch stats (17-7) utilise `serializeStatsFilters` (lieu-aware) à la place.
 */
export function serializeGeoFilters(filters: FicheFilterState): URLSearchParams {
  const params = new URLSearchParams()

  // mois
  const mois =
    filters.temporal === null
      ? []
      : Array.isArray(filters.temporal)
        ? filters.temporal
        : [filters.temporal]
  if (mois.length > 0) {
    params.set('mois', mois.join(','))
  }

  // borne année
  if (filters.annee != null) {
    if (filters.annee.min !== null) params.set('annee_min', String(filters.annee.min))
    if (filters.annee.max !== null) params.set('annee_max', String(filters.annee.max))
  }

  // set années cliqués
  const annees = filters.selectedAnnees ?? []
  if (annees.length > 0) {
    params.set('annees', annees.join(','))
  }

  // Périmètre de la fiche espèce (story `backlog-fiche-espece-perimetre-sous-especes`, D3). Émis ICI,
  // dans la base partagée, pour qu'il suive d'un coup la carte (mailles, points), le re-fetch stats
  // et le lien de partage « Vue filtrée ». « Espèce seule » (défaut) ⇒ aucun paramètre : URLs nues.
  if (groupeSousEspecesActif(filters)) params.set(PARAM_SOUS_ESPECES, '1')

  return params
}

// ─── Parsing + validation (côté serveur / route) ────────────────────────────

/**
 * Parse et valide les query params d'une URL GeoJSON filtrée.
 * Valeurs invalides / hors-plage ⇒ silencieusement ignorées (AC-CARTE.11).
 */
export function parseGeoFilterParams(url: URL): GeoFilterParams {
  return parseGeoFilterSearchParams(url.searchParams)
}

/**
 * Variante `URLSearchParams` du parseur géo (story 17-7, T1) — FOYER UNIQUE du
 * bornage temporel `mois`/`annee_min`/`annee_max`/`annees`. `parseGeoFilterParams(url)`
 * délègue ici ; le sérialiseur d'état fiche complet (`ficheShareState.ts`) la réutilise
 * pour ne PAS dupliquer un 2ᵉ parseur temporel (AC-7.4). Pure, server-safe.
 */
export function parseGeoFilterSearchParams(sp: URLSearchParams): GeoFilterParams {
  const mois = parseCsvIntegers(sp.get('mois') ?? '', 1, 12)

  const anneeMinRaw = parseInteger(sp.get('annee_min') ?? '')
  const anneeMaxRaw = parseInteger(sp.get('annee_max') ?? '')
  const anneeMin = isReasonableYear(anneeMinRaw) ? anneeMinRaw : null
  const anneeMax = isReasonableYear(anneeMaxRaw) ? anneeMaxRaw : null

  const annees = parseCsvIntegers(sp.get('annees') ?? '', 1800, 2200)

  // Lieu(x) (story 17-7 ; pluriel, story `backlog-filtres-especes-8`, AC1/AC7) : CSV de codes bruts
  // (texte paramétré côté SQL) + UN type brut (1ᵉʳ jeton : un seul type par sélection). La
  // validation whitelist du `type_lieu` et la résolution VM vivent dans la couche SQL
  // (`resolveLieuVm`). Ici : longueur bornée, codes dédoublonnés, au plus `MAX_CODES_LIEU` (la
  // mesure de la story 0 ne fixe aucune limite de performance sur la voie VM : le plafond est
  // celui de l'accueil, partagé), et les DEUX exigés (un lieu sans type est inexploitable → ignoré).
  const codesLieu = [...new Set(parseCsvTokens(sp.get('lieu'), Number.POSITIVE_INFINITY))].slice(0, MAX_CODES_LIEU)
  const typeLieuRaw = parseSingleToken(sp.get('type_lieu'))
  const lieu: LieuSelection | null =
    codesLieu.length > 0 && typeLieuRaw !== null ? { type: typeLieuRaw, codes: codesLieu } : null

  // Axes grain-ligne (story opt-in #1). Bornage défensif (lien forgé) : nombre de tokens
  // ET longueur bornés. `listeRouge`/`statutRegl` ne touchent JAMAIS le SQL (matchés en JS
  // via `classifyStatuts`) ; `groupe`/`taxo` partent en paramètres positionnels `$N`. Seul
  // `taxoCol` est interpolé en SQL → validé STRICTEMENT contre `TAXO_FILTER_COLS`.
  const listeRouge = parseCsvTokens(sp.get('liste_rouge'))
  const statutRegl = parseCsvTokens(sp.get('statut_regl'))
  const taxo = parseSingleToken(sp.get('taxo'))
  const taxoColRaw = parseSingleToken(sp.get('taxo_col'))
  const taxoCol = taxoColRaw !== null && isTaxoFilterCol(taxoColRaw) ? taxoColRaw : null
  const groupe = parseCsvTokens(sp.get('groupe'))
  // Périmètre espèce (D3), strict : seul `1` compte (un `sse=true` forgé ne pose rien).
  const sousEspeces = lireSousEspeces(sp)

  return {
    mois,
    anneeMin,
    anneeMax,
    annees,
    lieu,
    listeRouge,
    statutRegl,
    taxo,
    taxoCol,
    groupe,
    sousEspeces,
  }
}

// ─── Helpers internes ────────────────────────────────────────────────────────

function parseCsvIntegers(raw: string, min: number, max: number): number[] {
  if (!raw.trim()) return []
  return raw
    .split(',')
    .map((s) => parseInteger(s.trim()))
    .filter((n): n is number => n !== null && n >= min && n <= max)
}

/**
 * Token texte unique borné (story 17-7) — trim, rejette le vide et les valeurs > 64
 * caractères (anti-payload absurde / défense en profondeur ; un code_zone ou un type
 * fait < 32 car.). Sépare sur la 1ʳᵉ virgule par sécurité (axe à valeur unique).
 */
function parseSingleToken(raw: string | null): string | null {
  if (raw === null) return null
  const first = raw.split(',')[0].trim()
  if (!first || first.length > 64) return null
  return first
}

/**
 * CSV de tokens texte borné (story opt-in #1) — trim, rejette le vide et les tokens > 64
 * caractères, cape le nombre de tokens (anti-payload absurde / lien forgé, défense en
 * profondeur). Les valeurs partent ensuite soit en paramètres positionnels `$N` (groupe),
 * soit en matching JS (LR/statut) — jamais concaténées au SQL.
 */
function parseCsvTokens(raw: string | null, maxCount = 64): string[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '' && s.length <= 64)
    .slice(0, maxCount)
}

function parseInteger(s: string): number | null {
  if (!s) return null
  const n = Number(s)
  return Number.isInteger(n) ? n : null
}

function isReasonableYear(n: number | null): n is number {
  return n !== null && n >= 1800 && n <= 2200
}
