// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `createTerritoireChartActionsHost` — implémentation TERRITOIRE du `ChartActionsHost`
 * (Epic 19, ADR-19-11). Fabrique PURE : le call-site (19-10) fournit les données déjà calculées
 * (flags globaux, nom_zone/type, filtres/période déjà formatés, orgName, setter de mode) ; la
 * fabrique ne crée AUCUNE donnée neuve.
 *
 *  - `isEnabled(cap)` = politique territoire : flags GLOBAUX via `CAPABILITY_TO_FEATURE_KEY[cap]`
 *    avec la convention **`!== false`** (`undefined`/`null` ⇒ tout ON) — équivalent-comportement
 *    à l'intersection `capabilities` de `territoireChartHost` (parité ZoneDashboards) ;
 *  - `getExportCardMeta(chartId)` : `title` ← `STATS_REGISTRY[chartId].title` ; `subjectLine` =
 *    `type : nom_zone`, `subjectName` = nom_zone ; filtres/période/footer assemblés depuis l'input ;
 *  - `setRenderMode(mode)` route vers le setter de Contexte injecté (ADR-19-02) — JAMAIS le store.
 *
 * `CAPABILITY_TO_FEATURE_KEY` est IMPORTÉ de `ficheFlags` (jamais redéfini, AC7).
 *
 * @see ./chartActionsHost.ts · src/lib/statsRegistry/territoireChartHost.ts (parité `isEnabled`)
 */
import type { ChartCapability } from '@/lib/charts/ChartHost'
import type { ChartRenderMode } from '@/contexts/ChartRenderContext'
import { CAPABILITY_TO_FEATURE_KEY, type FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import type { ChartActionsHost, ChartExportCardMeta } from './chartActionsHost'
import { MENTION_DIFFUSION } from '@/lib/sensibilite/textesDiffusion'
import { formatPeriode } from './periodeExport'

export interface TerritoireChartActionsHostInput {
  /**
   * Flags territoire GLOBAUX (`adminFeaturesConfig` = `AdminConfig['features'] | null`).
   * Convention `!== false` : capacité ON sauf si la clé `chart_*` vaut explicitement `false`.
   */
  features: FicheFlagFeatures | null
  /** Nom du territoire (`nom_zone`) — `subjectName`, et le « Nom » de `subjectLine`. */
  nomZone: string
  /** Type de territoire (libellé), le « Type » de `subjectLine` ; absent/vide ⇒ le nom seul. */
  typeLabel?: string
  /** Résumé de filtres DÉJÀ formaté par le call-site (`formatFiltersForExport`). */
  filtersSummary?: string
  /** Jetons du nom de fichier, des mêmes parts (`jetonsFiltresTerritoire`, story `backlog-export-png-3`). */
  filenameTokens?: string[]
  /** Bornes de période (années) DÉJÀ filtrées (`periodeExportTerritoire`), assemblées en `periodSummary`. */
  periodeDebut: number
  periodeFin: number
  /** Marque tenant (footer) — `adminConfig.seo.title`, fallback côté call-site. */
  orgName: string
  /** Setter de mode de Contexte injecté (ADR-19-02) — territoire = `<ChartRenderStoreBridge>`. */
  setRenderMode: (mode: ChartRenderMode) => void
  /**
   * Crédit de la carte, lu À L'APPEL de `getExportCardMeta` (le fond peut changer entre deux
   * exports sans que le host soit recréé). Posé sur la méta des seules statistiques `kind: 'map'`.
   */
  creditCarte?: () => string
  /**
   * Story `backlog-sensibilite-7` (AC8) : le territoire porte-t-il une observation non précise ?
   * Vrai ⇒ la mention, au caractère près celle de l'écran, sous chaque PNG. Absent : aucune.
   */
  mentionDiffusion?: boolean
}

export function createTerritoireChartActionsHost(
  input: TerritoireChartActionsHostInput,
): ChartActionsHost {
  // Story `backlog-export-png-1` (D4) : `2000–2020`, même écriture que le pied de page PDF. Les
  // bornes arrivent DÉJÀ filtrées (`periodeExportTerritoire`, au call-site).
  const periodSummary = formatPeriode(input.periodeDebut, input.periodeFin)
  // Story `backlog-export-png-2` (D2) : « Parc naturel régional : PNR … » ; sans type, le nom seul.
  // La même ligne sous le titre et dans le pied de page (D4).
  const subjectLine = input.typeLabel
    ? `${input.typeLabel} : ${input.nomZone}`
    : input.nomZone

  return {
    world: 'territoire',
    isEnabled: (cap: ChartCapability): boolean =>
      input.features?.[CAPABILITY_TO_FEATURE_KEY[cap]] !== false,
    getExportCardMeta: (chartId: string): ChartExportCardMeta => {
      const stat = STATS_REGISTRY.find((s) => s.key === chartId)
      const creditCarte = stat?.kind === 'map' ? input.creditCarte?.().trim() : undefined
      return {
        title: stat?.title ?? chartId,
        subjectLine,
        subjectName: input.nomZone,
        filtersSummary: input.filtersSummary,
        filenameTokens: input.filenameTokens,
        periodSummary,
        footerLabel: `${input.orgName} · ${subjectLine}`,
        ...(creditCarte ? { creditCarte } : {}),
        ...(input.mentionDiffusion ? { mentionDiffusion: MENTION_DIFFUSION } : {}),
      }
    },
    setRenderMode: (mode: ChartRenderMode): void => input.setRenderMode(mode),
  }
}
