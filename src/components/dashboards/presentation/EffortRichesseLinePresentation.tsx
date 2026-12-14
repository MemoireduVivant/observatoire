// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du graphique « Effort vs Richesse »
 * (2 séries normalisées par année : effort = observations, richesse = espèces distinctes,
 * chacune rapportée à son max ; valeurs brutes au tooltip). Story 18-57, commit ①.
 *
 * EXTRAITE de `EffortRichesseLine` côté territoire — **rendu identique** mais découplée du
 * store : les 2 séries arrivent en **valeurs BRUTES** (`{ an_obs, value }`), la présentation
 * **absorbe la normalisation `% du max`** par série (comme 18-49 a déplacé l'échelle hybride
 * dans la présentation). Le surlignage (`activeSelection`), le geste de clic (`onSelect`) et
 * la logique de comparaison/miroir sont locaux à la présentation : `useMirrorHover` /
 * `useIsComparisonMode` / `makeMirrorLineLayer` sont des hooks de contexte **no-op hors
 * provider de comparaison** → inertes en fiche (aucune branche conditionnelle de hook).
 *
 * N'importe AUCUN de `useAppStore`/`useFicheStore`/`filterObservations`/`applyFilterEvent`.
 * Conserve les hooks visuels autorisés (`useChartRamp`/`useChartRenderMode`). Tooltip stable
 * via refs (patch critique 6-3).
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un point ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME `onSelect`. L'infobulle
 * ad hoc ne s'affiche plus au doigt (AC9) : le bandeau la remplace, espèces en valeur et
 * observations en contexte. Souris et clavier : inchangés. Un halo entoure les deux points de
 * l'année étiquetée.
 */

import React, { useCallback, useMemo, useRef } from 'react'
import { ResponsiveLine, isPoint } from '@nivo/line'
import { formatNumberFull } from '@/utils/formatters'
import NoDataAnimation from '@/components/NoDataAnimation'
import { useChartRamp } from '@/hooks/useChartRamp'
import { sampleRamp, tooltipPalette } from '@/utils/colors'
import { useMirrorHover } from '@/hooks/useMirrorHover'
import { makeMirrorLineLayer } from '@/lib/mirrorLayers'
import { useIsComparisonMode } from '@/contexts/ComparisonScaleContext'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import { showHoverDecorations } from '@/lib/charts/hoverDecorations'
import { legendeSeries } from '@/lib/charts/legendeSeries'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloCercle } from './haloEtiquette'
import type { ChartActiveSelection, ChartSelection } from './types'

const GRAY_COLOR = '#d1d5db'

/**
 * Identifiants de série FIGÉS : les couleurs (index), le surlignage (`seriesId`) et le tooltip
 * (lookup par id) les indexent. L'ordre attendu dans `series` est `[richesse, effort]`.
 */
export const EFFORT_RICHESSE_SERIE_IDS = { richesse: 'Espèces', effort: 'Observations' } as const

/** Point d'une série « effort vs richesse » en VALEUR BRUTE. */
export interface EffortRichesseRawPoint {
  an_obs: number
  value: number
}

/** Série brute prête à normaliser par la présentation. */
export interface EffortRichesseRawSerie {
  id: string
  data: EffortRichesseRawPoint[]
}

export const EFFORT_RICHESSE_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 30, bottom: 70, left: 70 },
  'export-capture':    { top: 50, right: 30, bottom: 70, left: 70 },
  'export-fullscreen': { top: 30, right: 30, bottom: 70, left: 70 },
}

export interface EffortRichesseLinePresentationProps {
  /**
   * 2 séries VALEURS BRUTES, ordre `[richesse (Espèces), effort (Observations)]`. La présentation
   * absorbe la normalisation `% du max` par série (valeurs brutes conservées au tooltip).
   */
  series: EffortRichesseRawSerie[]
  /** Geste émis au clic point (`annee`). Absent ⇒ courbe non cliquable (affordance off). */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : année(s) sélectionnée(s) (layer SVG custom + grisage P6). */
  activeSelection?: ChartActiveSelection
}

interface NormPoint { x: number; y: number; rawValue: number }
interface NormSerie { id: string; data: NormPoint[] }

/** Normalise une série brute en % de son max (valeurs brutes conservées pour le tooltip). */
function normalizeSerie(serie: EffortRichesseRawSerie): NormSerie {
  const max = Math.max(0, ...serie.data.map((p) => p.value)) || 1
  return {
    id: serie.id,
    data: serie.data.map((p) => ({
      x: p.an_obs,
      y: Math.round((p.value / max) * 100),
      rawValue: p.value,
    })),
  }
}

/** Normalise une valeur de surlignage (scalaire | tableau | null) en Set d'années (lookup O(1)). */
function getSelectedYears(value: ChartActiveSelection['value'] | undefined): Set<number> {
  if (value === null || value === undefined) return new Set()
  if (Array.isArray(value)) return new Set(value.map(Number))
  return new Set([Number(value)])
}

export default function EffortRichesseLinePresentation({
  series,
  onSelect,
  activeSelection,
}: EffortRichesseLinePresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect

  const serieColors = useMemo(() => [sampleRamp(0, chartRamp), sampleRamp(0.7, chartRamp)], [chartRamp])
  // Refs pour le tooltip stable (pattern CalendarObservations — patch critique 6-3).
  const serieColorsRef = useRef(serieColors)
  serieColorsRef.current = serieColors

  // Normalisation % du max — ABSORBÉE par la présentation (la fiche/le territoire fournissent du brut).
  const lineData = useMemo<NormSerie[]>(() => series.map(normalizeSerie), [series])

  const activeValue = activeSelection?.value ?? null
  const selectedYears = useMemo(() => getSelectedYears(activeValue), [activeValue])
  const isHighlighting = selectedYears.size > 0
  const etiquette = useEtiquetteTactile(activeValue)
  const { auDoigt, surSelection, valeurEtiquetee } = etiquette

  // Lookup année → valeurs brutes pour le tooltip point.
  const byYearRef = useRef<Map<string, { especes: number; observations: number }>>(new Map())
  useMemo(() => {
    const map = new Map<string, { especes: number; observations: number }>()
    const espSerie = lineData.find((s) => s.id === EFFORT_RICHESSE_SERIE_IDS.richesse)
    const obsSerie = lineData.find((s) => s.id === EFFORT_RICHESSE_SERIE_IDS.effort)
    const allYears = new Set<number>()
    espSerie?.data.forEach((d) => allYears.add(d.x))
    obsSerie?.data.forEach((d) => allYears.add(d.x))
    allYears.forEach((y) => {
      map.set(String(y), {
        especes: espSerie?.data.find((d) => d.x === y)?.rawValue ?? 0,
        observations: obsSerie?.data.find((d) => d.x === y)?.rawValue ?? 0,
      })
    })
    byYearRef.current = map
    return map
  }, [lineData])

  const handleClick = useCallback((point: { data: { x: number } }) => {
    const year = Number(point.data.x)
    if (!Number.isFinite(year) || !year || !onSelect) return
    const vals = byYearRef.current.get(String(year))
    surSelection({
      sel: { dim: 'annee', value: year },
      // Le bandeau rend `ChartTooltipContent` : une valeur et un contexte. Espèces en valeur,
      // observations en contexte, la même lecture que l'infobulle ad hoc de la souris.
      contenu: {
        color: serieColorsRef.current[0],
        label: String(year),
        value: vals?.especes ?? 0,
        unit: (vals?.especes ?? 0) > 1 ? 'espèces' : 'espèce',
        isFiltered: selectedYears.has(year),
        context: { key: 'Observations', value: formatNumberFull(vals?.observations ?? 0) },
      },
      onSelect,
    })
  }, [onSelect, surSelection, selectedYears])

  // Miroir comparaison — inerte hors provider (hooks contexte no-op en fiche).
  const resolveYearObsValue = useCallback((year: number) => {
    const obsSerie = lineData.find((s) => s.id === EFFORT_RICHESSE_SERIE_IDS.effort)
    return obsSerie?.data.find((d) => d.x === year)?.rawValue ?? null
  }, [lineData])

  const isComparison = useIsComparisonMode()
  /** Le prédicat du clic (`handleClick`), que le curseur lit aussi (backlog-cliquables-4). */
  const pointCliquable = (point: Parameters<typeof isPoint>[0]) => {
    if (!isFilterable || !isPoint(point)) return false
    const year = Number(point.data.x)
    return Number.isFinite(year) && !!year
  }

  const { mirrorKey: mirrorYear, mirrorValue, onLocalEnter, onLocalMove, onLocalLeave } =
    useMirrorHover<number>({
      chartType: 'line',
      dataKey: 'year',
      enabled: isComparison && mode === 'dashboard',
      resolveValue: resolveYearObsValue,
    })

  // Couleur miroir : utilise la couleur de la série Observations (serieColors[1]).
  const mirrorPalette = useMemo(() => tooltipPalette(serieColors[1]), [serieColors])

  // Tooltip stable — défini via useMemo, lectures dynamiques via refs (patch critique 6-3).
  const EffortRichesseTooltip = useMemo(() => {
    return function EffortTooltip({ point }: { point: { data: { x: number | null } } }) {
      // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1, AC9).
      if (auDoigt(isFilterable)) return null
      const year = point.data.x
      const vals = year != null ? byYearRef.current.get(String(year)) : undefined
      const colors = serieColorsRef.current
      return (
        <div
          className="bg-white/90 backdrop-blur-md rounded-lg p-3 text-sm shadow-xl min-w-[220px]"
          style={{ border: '1px solid rgba(45, 80, 22, 0.3)' }}
        >
          {year != null && (
            <div className="font-semibold mb-2" style={{ color: '#2d5016' }}>{year}</div>
          )}
          {vals && (
            <>
              <div className="flex items-center gap-2 text-gray-700">
                <span className="inline-block w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: colors[0] }} />
                <span><span className="font-bold">{formatNumberFull(vals.especes)}</span> espèce{vals.especes > 1 ? 's' : ''}</span>
              </div>
              <div className="flex items-center gap-2 text-gray-700 mt-1">
                <span className="inline-block w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: colors[1] }} />
                <span><span className="font-bold">{formatNumberFull(vals.observations)}</span> observation{vals.observations > 1 ? 's' : ''}</span>
              </div>
            </>
          )}
          {isFilterable && (
            <div className="text-xs text-gray-400 pt-1 border-t border-gray-200 mt-1">
              Cliquez pour filtrer par année
            </div>
          )}
        </div>
      )
    }
  }, [isFilterable, auDoigt])

  // Custom SVG layer : highlight colored points sur les années sélectionnées (+ miroir comparaison).
  const layers = useMemo(() => {
    const base: unknown[] = ['grid', 'markers', 'axes', 'areas', 'crosshair', 'lines', 'points', 'slices', 'mesh', 'legends']
    if (isHighlighting) {
      const pointsIdx = base.indexOf('points')
      base.splice(pointsIdx + 1, 0, ({ points }: { points: { id: string; x: number; y: number; seriesId: string; data: { x: number } }[] }) => {
        const targets = points.filter((p) => selectedYears.has(Number(p.data.x)))
        if (targets.length === 0) return null
        return (
          <g>
            {targets.map((target) => {
              const serieIdx = target.seriesId === EFFORT_RICHESSE_SERIE_IDS.richesse ? 0 : 1
              const color = serieColors[serieIdx]
              return (
                <g key={target.id}>
                  <circle cx={target.x} cy={target.y} r={10} fill={color} opacity={0.2} />
                  <circle cx={target.x} cy={target.y} r={6} fill="white" stroke={color} strokeWidth={3} />
                </g>
              )
            })}
          </g>
        )
      })
    }
    // Halo de l'année étiquetée (au doigt), autour de ses deux points, au tableau de bord seulement.
    if (mode === 'dashboard' && valeurEtiquetee !== null) {
      base.splice(base.indexOf('points') + 1, 0, ({ points }: { points: { id: string; x: number; y: number; data: { x: number } }[] }) => (
        <>
          {points
            .filter((p) => Number(p.data.x) === Number(valeurEtiquetee))
            .map((p) => <HaloCercle key={p.id} cx={p.x} cy={p.y} r={3} />)}
        </>
      ))
    }
    if (mirrorYear !== null && mirrorValue !== null) {
      base.push(makeMirrorLineLayer({
        matchKey: (x) => Number(x),
        targetKey: mirrorYear,
        value: mirrorValue,
        color: serieColors[1],
        palette: mirrorPalette,
        label: String(mirrorYear),
        unit: 'observations',
      }))
    }
    return base
  }, [isHighlighting, selectedYears, serieColors, mirrorYear, mirrorValue, mirrorPalette, mode, valeurEtiquetee])

  // Garde sur l'absence de POINTS, pas de séries : l'adaptateur fiche
  // (ficheAnnuelToEffortRichesseProps) émet toujours 2 séries — vides quand le
  // taxon n'a aucune donnée annuelle (fallback VM absente). Sans le `every`, la
  // garde serait morte en fiche (carte fantôme au lieu du fallback NoData).
  if (lineData.length === 0 || lineData.every((s) => s.data.length === 0)) {
    return <NoDataAnimation message="Aucune donnée disponible pour cette comparaison" />
  }

  // backlog-mobile-3 (D4) — deux séries par construction : la règle est branchée et ne retire rien.
  // Pas de réserve : la marge du bas porte aussi les années de l'axe.
  const legende = legendeSeries({
    nbSeries: lineData.length,
    geste: false,
    legende: {
      anchor: 'bottom' as const,
      direction: 'row' as const,
      justify: false,
      translateX: 0,
      translateY: 60,
      itemsSpacing: 20,
      itemDirection: 'left-to-right' as const,
      itemWidth: 120,
      itemHeight: 20,
      symbolSize: 12,
      symbolShape: 'circle' as const,
    },
  })

  return (
    <div className="h-full" {...etiquette.racineProps}>
    <ResponsiveLine
      data={lineData}
      margin={resolveMargin(EFFORT_RICHESSE_MARGINS, mode)}
      xScale={{ type: 'point' }}
      yScale={{ type: 'linear', min: 0, max: 100, stacked: false }}
      curve="monotoneX"
      lineWidth={isHighlighting ? 2 : 3}
      pointSize={isHighlighting ? 4 : 5}
      pointColor={{ theme: 'background' }}
      pointBorderWidth={2}
      pointBorderColor={isHighlighting ? GRAY_COLOR : { from: 'serieColor' }}
      colors={isHighlighting ? [GRAY_COLOR, GRAY_COLOR] : serieColors}
      enableGridX={false}
      layers={layers as never}
      useMesh={true}
      // spec-export-png-sans-infobulle — le crosshair est un `<line>` DANS le SVG, donc
      // invisible au filtre de capture (`html-to-image` ne visite pas l'intérieur d'un
      // `<svg>`). Il se coupe AU RENDU, sinon ses pointillés restent dans le PNG.
      enableCrosshair={showHoverDecorations(mode)}
      onClick={isFilterable ? (handleClick as never) : undefined}
      onMouseEnter={(point, evenement) => {
        surEntreeDatum(evenement, pointCliquable(point))
        if (!isPoint(point)) return
        const year = Number(point.data.x)
        if (Number.isFinite(year)) onLocalEnter(year)
      }}
      // Sous le mesh, passer d'un point à l'autre n'émet que `onMouseMove` (curseurGraphique.ts).
      onMouseMove={(point, evenement) => {
        surEntreeDatum(evenement, pointCliquable(point))
        if (!isPoint(point)) return
        const year = Number(point.data.x)
        if (Number.isFinite(year)) onLocalMove(year)
      }}
      onMouseLeave={(_point, evenement) => {
        surSortieDatum(evenement)
        onLocalLeave()
      }}
      tooltip={EffortRichesseTooltip as never}
      axisBottom={{
        tickSize: 5,
        tickPadding: 5,
        tickRotation: -45,
        legend: null,
        format: (v) => String(v),
      }}
      axisLeft={{
        tickSize: 5,
        tickPadding: 5,
        tickRotation: 0,
        legend: '% du maximum',
        legendOffset: -55,
        legendPosition: 'middle',
        format: (v) => `${Math.round(Number(v))}%`,
      }}
      legends={legende.legends}
      animate={true}
      motionConfig="gentle"
    />
    </div>
  )
}
