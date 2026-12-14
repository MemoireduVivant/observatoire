// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StatsKeys } from '@/lib/statsRegistry'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { useAppStore } from '@/store/useAppStore'
import type { FilterState } from '@/types'
import { captureChartWithExportCard } from './exportCardCapture'
import { useAccordeonStore } from '@/store/accordeonStore'
import { exportCaptureFilter } from './exportCaptureFilter'
import { resolveOrgName } from './orgName'
import { formatFiltersForExport } from './filterHelpers'
import { createTerritoireChartActionsHost } from '@/lib/chart-actions/createTerritoireChartActionsHost'
import type { SpeciesData } from './dataJoiner'

/**
 * Calcule les années min/max d'observation depuis speciesData.
 * Utilisé pour le header "Période" des PNG canoniques (ChartExportCard).
 */
export function computePeriodeFromSpecies(
  speciesData: Map<string, SpeciesData> | null | undefined,
): { periodeDebut: number; periodeFin: number } {
  const currentYear = new Date().getFullYear()
  if (!speciesData || speciesData.size === 0) return { periodeDebut: currentYear, periodeFin: currentYear }
  let min = Infinity
  let max = -Infinity
  speciesData.forEach((sp) =>
    sp.observations.forEach((obs) => {
      const year = obs['An Obs']
      if (!Number.isFinite(year)) return
      if (year < min) min = year
      if (year > max) max = year
    })
  )
  return {
    periodeDebut: min === Infinity ? currentYear : min,
    periodeFin: max === -Infinity ? currentYear : max,
  }
}

export interface ExportChartsOptions {
  whiteBackground?: boolean
  /**
   * Si true, chaque PNG est wrappé dans un ChartExportCard (header titre + filtres + période,
   * footer source). Utilisé pour PNG individuel et ZIP. Par défaut false (ex: PDF qui a son
   * propre layout react-pdf natif).
   */
  wrapInExportCard?: boolean
  /** Métadonnées requises si wrapInExportCard=true */
  filtersSnapshot?: FilterState
  territoireNom?: string
  territoireType?: string
  /**
   * Période DÉJÀ filtrée par l'appelant (`periodeExportTerritoire` sur `filtersSnapshot`, story
   * `backlog-export-png-1`) : le lot l'écrit telle quelle, jamais l'étendue des données seule.
   */
  periodeDebut?: number
  periodeFin?: number
  /** Nom de l'observatoire pour le footer — si absent, résolu via /api/site-info */
  orgName?: string
  /**
   * Story backlog-sensibilite-7 (AC8) : la zone exportée porte-t-elle une observation non précise ?
   * Vrai ⇒ la mention de l'écran sous chaque PNG du lot. Posé par l'appelant, qui connaît la zone
   * exportée : le store ne la porte pas (`activeTerritoireCode` n'est écrit nulle part).
   */
  mentionDiffusion?: boolean
}

/** Attente après le montage des sections fermées de l'accordéon, avant la première capture. */
const ATTENTE_SECTIONS_MONTEES_MS = 500

/**
 * Capture tous les graphiques visibles comme images PNG.
 * @param statsOrder - Tableau des clés de stats dans l'ordre d'affichage
 * @param options - Options : fond blanc, wrapping ChartExportCard, etc.
 * @returns Map statKey → data URL PNG
 */
export async function exportChartsAsPNG(
  statsOrder: StatsKeys[],
  options?: ExportChartsOptions,
): Promise<Record<string, string>> {
  const { toPng } = await import('html-to-image')
  const { setChartRenderMode } = useAppStore.getState()
  const chartImages: Record<string, string> = {}

  const wrapInExportCard = options?.wrapInExportCard === true
  if (wrapInExportCard) {
    if (
      options?.filtersSnapshot == null ||
      options?.territoireNom == null ||
      options?.territoireType == null ||
      options?.periodeDebut == null ||
      options?.periodeFin == null
    ) {
      throw new Error('exportChartsAsPNG: wrapInExportCard=true requires filtersSnapshot, territoireNom, territoireType, periodeDebut, periodeFin')
    }
  }

  // Story 19-10 — host territoire PARTAGÉ pour le wrapping `ChartExportCard` méta-driven. Le lot
  // pilote le mode GLOBALEMENT (`setChartRenderMode` ci-dessous, une fois autour de la boucle) ⇒ le
  // `setRenderMode` du host est un NO-OP (sinon chaque capture re-basculerait export-capture→dashboard
  // entre deux graphiques et casserait la capture live du suivant). Construit une seule fois : la
  // méta par graphe est résolue par `host.getExportCardMeta(key)` (titre via `STATS_REGISTRY`).
  const batchHost = wrapInExportCard
    ? createTerritoireChartActionsHost({
        features: useAppStore.getState().adminFeaturesConfig,
        nomZone: options!.territoireNom!,
        typeLabel: options!.territoireType!,
        filtersSummary: formatFiltersForExport(options!.filtersSnapshot!),
        periodeDebut: options!.periodeDebut!,
        periodeFin: options!.periodeFin!,
        orgName: await resolveOrgName(options?.orgName),
        setRenderMode: () => {},
        // Story backlog-sensibilite-7 (AC8) : la mention sous chaque PNG du lot, comme à l'écran.
        mentionDiffusion: options?.mentionDiffusion === true,
      })
    : null

  // Story `backlog-bandeau-4` (D4-13) : en accordéon, les sections fermées ne sont pas montées ou
  // sont `hidden` ; une carte absente du DOM serait sautée sans un mot. L'export vaut toujours
  // « toute la page » : tout est monté et montré le temps de la capture, puis relâché.
  const accordeon = useAccordeonStore.getState()
  const monterLesSections = accordeon.actif
  if (monterLesSections) accordeon.monterTout()

  setChartRenderMode('export-capture')
  await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))
  // Les sections tout juste montées : laisser aux graphiques le temps de se mesurer et de se peindre.
  if (monterLesSections) await new Promise<void>(r => setTimeout(r, ATTENTE_SECTIONS_MONTEES_MS))

  try {
    for (const key of statsOrder) {
      const node = document.querySelector(`[data-chart-key="${key}"]`)
      if (!node || !(node instanceof HTMLElement)) continue

      // Masquer les contrôles UI non pertinents pour l'export
      const statDef = STATS_REGISTRY.find(s => s.key === key)
      const uiControlsToHide = statDef?.exportProfile?.uiControlsToHide ?? []
      const hiddenElements: { el: HTMLElement; originalDisplay: string }[] = []

      for (const selector of uiControlsToHide) {
        node.querySelectorAll(selector).forEach(el => {
          if (el instanceof HTMLElement) {
            hiddenElements.push({ el, originalDisplay: el.style.display })
            el.style.display = 'none'
          }
        })
      }

      try {
        let dataUrl: string
        if (wrapInExportCard) {
          dataUrl = await captureChartWithExportCard(node, batchHost!, key)
        } else {
          // `filter` — même prédicat partagé que le chemin wrappé (`exportCardCapture`) : ce
          // `toPng` vise le DOM LIVE, donc l'infobulle laissée ouverte par le survol est DANS le
          // cadre. Ne jamais ré-inliner ici, le bug reviendrait sur l'autre chemin en silence.
          dataUrl = await toPng(node, {
            pixelRatio: 2,
            filter: exportCaptureFilter,
            ...(options?.whiteBackground ? { backgroundColor: '#ffffff' } : {}),
          })
        }
        chartImages[key] = dataUrl
      } catch {
        // Si la capture échoue pour un graphique, on continue avec les autres
      } finally {
        for (const { el, originalDisplay } of hiddenElements) {
          el.style.display = originalDisplay
        }
      }
    }
  } finally {
    setChartRenderMode('dashboard')
    if (monterLesSections) useAccordeonStore.getState().relacher()
  }

  return chartImages
}
