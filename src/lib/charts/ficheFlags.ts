// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Cascade de flags FICHE des capacités de graphique (Epic 19, ADR-19-05 / -06, §5.5).
 *
 * Module PUR (importe seulement `ChartCapability` du port) — aucune dépendance DB / React /
 * store. Importé par `adminConfig.ts` (pour typer `features.fiche?`) ET par les hosts
 * (`ficheChartHost` / `territoireChartHost`) — placé en `src/lib/charts/` (transverse) pour
 * éviter de traîner les dépendances serveur de `adminConfig.ts` (pg pool, next/cache) dans
 * un module consommé côté client.
 *
 * ⚠️ PIÈGE MERGE JSONB (ADR-19-05) — concerne l'ÉCRITURE SQL côté ops (migration tenant) :
 * l'opérateur `||` de merge JSONB Postgres est SHALLOW. `value || '{"fiche":{…}}'` REMPLACE
 * tout le sous-objet `fiche` (écrase les voisines). Pour ajouter/modifier UNE clé fiche sans
 * perte : `jsonb_set(value,'{fiche,chart_embed}','true')`. Cf. §6 du cadrage (override AuRA).
 */
import type { ChartCapability } from './ChartHost'

/** Les 6 clés `chart_*` de `admin_config.features` (espace de noms ADMIN, pas sémantique). */
export type ChartFeatureKey =
  | 'chart_info'
  | 'chart_fullscreen'
  | 'chart_table'
  | 'chart_data_export'
  | 'chart_png_export'
  | 'chart_embed'

/**
 * Surcharges PAR-SURFACE FICHE des 6 toggles `chart_*` — toutes OPTIONNELLES (clé absente
 * ⇒ hérite du global via la cascade). AUCUNE clé `csv` (ADR-19-07). Forme injectée dans
 * `AdminConfig['features'].fiche?`.
 */
export interface FicheFeatureOverrides {
  chart_info?: boolean
  chart_fullscreen?: boolean
  chart_table?: boolean
  chart_data_export?: boolean
  chart_png_export?: boolean
  chart_embed?: boolean
}

/**
 * Sous-ensemble STRUCTUREL de `AdminConfig['features']` requis par la cascade (les 6
 * globaux `chart_*` + l'optionnel `fiche`). Défini ici (et non importé d'`adminConfig.ts`)
 * pour éviter un cycle d'import. `AdminConfig['features']` (clés requises) est assignable
 * à ce type (clés optionnelles = plus permissif) — d'où la compatibilité au call-site.
 */
export interface FicheFlagFeatures extends FicheFeatureOverrides {
  fiche?: FicheFeatureOverrides
}

/**
 * Défauts SÉMANTIQUES des capacités fiche — clés = `ChartCapability`
 * (`info`/`fullscreen`/`table`/`png`/`embed`), PAS les clés `chart_*` de `admin_config`.
 * La cascade `flagFiche` fait le pont entre les deux espaces de noms.
 *
 * ⚠️ DIVERGENCE DÉLIBÉRÉE vs `DEFAULT_ADMIN_CONFIG.features` territoire (ADR-19-06) :
 * `fullscreen` ET `table` sont ON par défaut côté fiche (outils de LECTURE sans fuite de
 * donnée), alors que le territoire a `chart_fullscreen:false`/`chart_table:false`.
 * NE PAS ALIGNER — la fiche est une vitrine de lecture, le territoire un dashboard piloté.
 */
export const DEFAULT_FICHE: Record<ChartCapability, boolean> = {
  info: true,
  fullscreen: true,
  table: true,
  png: false,
  embed: false,
}

/**
 * Pont EXPLICITE `ChartCapability → clé chart_*` (table à 5 entrées — il n'existe pas de
 * capability pour `chart_data_export` : l'export de données n'est PAS une `ChartCapability`,
 * ADR-19-07 exclut `csv`). Testé entrée par entrée.
 */
export const CAPABILITY_TO_FEATURE_KEY: Record<ChartCapability, ChartFeatureKey> = {
  info: 'chart_info',
  fullscreen: 'chart_fullscreen',
  table: 'chart_table',
  png: 'chart_png_export',
  embed: 'chart_embed',
}

/**
 * Cascade §5.5 EXACTE : `flagFiche(k) = features.fiche?.[k] ?? features[k] ?? DEFAULT_FICHE[k]`
 * où `k: ChartCapability` est mappé vers sa clé `chart_*` pour lire `features.fiche` puis le
 * global. La surcharge par-surface PRIME, sinon le global, sinon le défaut sémantique fiche.
 *
 * Pas de deep-merge `fiche` en base nécessaire (cf. Dev Notes 19-1) : un `features.fiche`
 * PARTIEL retombe clé par clé sur `features[k]` puis `DEFAULT_FICHE[k]` À LA LECTURE —
 * la cascade EST la défense contre l'absence.
 */
export function flagFiche(features: FicheFlagFeatures, k: ChartCapability): boolean {
  const featureKey = CAPABILITY_TO_FEATURE_KEY[k]
  return features.fiche?.[featureKey] ?? features[featureKey] ?? DEFAULT_FICHE[k]
}

/**
 * Défaut SÉMANTIQUE de l'export de données (CSV) FICHE — story 19-11 (ADR-19-11 renverse ADR-19-07).
 *
 * ⚠️ `data_export` n'est PAS une {@link ChartCapability} (l'enum reste fermé à 5 valeurs — §5.1,
 * AC2/AC15) : l'export de données est piloté par la PRÉSENCE du callback `onDataExport` au call-site
 * (territoire comme fiche), JAMAIS par `host.isEnabled`. Ce défaut vit donc HORS {@link DEFAULT_FICHE}
 * (typé `Record<ChartCapability, …>`) et hors {@link CAPABILITY_TO_FEATURE_KEY} (5 entrées, sans
 * `chart_data_export`). Valeur `false` ALIGNÉE sur `png`/`embed` : un export de données est un egress
 * (un fichier quitte la page), OFF par défaut, ouvert par override tenant
 * `features.fiche.chart_data_export:true` (matrice §6, vitrine AuRA) — cohérent avec la sémantique
 * « vitrine de lecture sans fuite » d'ADR-19-06 (info/fullscreen/table ON ; png/embed/csv OFF).
 *
 * FINDING (type 19-2, AC7) : au baseline 19-9/19-10, `DEFAULT_FICHE` n'a JAMAIS porté de clé
 * `data_export` (data_export n'étant pas une capability) — il n'y a donc aucun défaut antérieur à
 * « ne pas changer ». 19-11 INTRODUIT ce défaut séparé `false` (pas une modif de `DEFAULT_FICHE`).
 */
export const DEFAULT_FICHE_DATA_EXPORT = false

/**
 * Cascade FICHE de l'export de données (CSV) — story 19-11. RÉUTILISE la clé `chart_data_export`
 * (déjà présente dans {@link ChartFeatureKey}/{@link FicheFeatureOverrides}) SANS l'ériger en
 * {@link ChartCapability} : même forme EXACTE que {@link flagFiche} (par-surface ⊃ global ⊃ défaut)
 * mais hors de la table capability↔clé (il n'existe pas de capability pour cette clé — ADR-19-07/19-11) :
 *
 *   `features.fiche?.chart_data_export ?? features.chart_data_export ?? DEFAULT_FICHE_DATA_EXPORT`
 *
 * Le call-site fiche (`FicheCrossFilterBindingBase.chartActions`) ne passe `onDataExport` à
 * `ChartExportButton` que si ce flag est vrai (∩ `buildFicheTableData ≠ null`) — strict miroir du
 * territoire (`ZoneDashboards`, `adminFeaturesConfig.chart_data_export !== false`).
 */
export function flagFicheDataExport(features: FicheFlagFeatures): boolean {
  return features.fiche?.chart_data_export ?? features.chart_data_export ?? DEFAULT_FICHE_DATA_EXPORT
}
