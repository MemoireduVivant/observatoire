// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un point (une année) ouvre une
 * étiquette (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME `onSelect`.
 * Souris et clavier : inchangés. Un halo entoure le point étiqueté.
 *
 * Présentation PURE (props-in / events-out) de la COURBE D'ACCUMULATION cumulative
 * (aire en `xScale` linéaire révélant les trous d'années, story prep-postepic16-9, T1).
 *
 * EXTRAITE de `AccumulationCurve` côté territoire — **rendu identique** mais découplée du
 * store ET **métrique-agnostique** : la donnée cumulée (`data`), les libellés
 * (`yLegend`/`serieId`/`cumulUnit`/`deltaLabel`), le surlignage (`activeSelection`), le
 * geste de clic (`onSelect`) et le miroir de comparaison (`mirrorLayer` + handlers hover)
 * arrivent en props. Le territoire l'alimente en « espèces cumulées » ; la fiche en
 * « observations cumulées » — mêmes pixels, métrique différente (A.14 #1 : organe de rendu
 * UNIQUE, jamais dupliqué).
 *
 * N'importe AUCUN de `useAppStore`/`useFicheStore`/`filterObservations`/`applyFilterEvent`.
 * Conserve les hooks visuels autorisés (`useChartRamp`/`useComparisonScale`/
 * `useChartRenderMode`). Tooltip STANDARD `ChartTooltipContent` (P2, comme prep-postepic16-4).
 */

import { useMemo } from 'react'
import { Line, isPoint } from '@nivo/line'
import { ResponsiveWrapper } from '@nivo/core'
import { useChartRamp } from '@/hooks/useChartRamp'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloCercle } from './haloEtiquette'
import { useComparisonScale } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMax, resolveScaleMaxNumerique } from '@/lib/comparisonScaleFallback'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import { showHoverDecorations } from '@/lib/charts/hoverDecorations'
import { anneesDeLEtendue, interieurDuTrace, ticksPour } from '@/lib/charts/graduations'
import { formatNumberFull } from '@/utils/formatters'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import type { ChartActiveSelection, ChartSelection } from './types'

const GRAY_COLOR = '#d1d5db'

/** Point d'accumulation cumulative — `x` = année, `y` = cumul, `previousY` = cumul de l'année précédente. */
export interface AccumulationPoint {
  x: number
  y: number
  previousY?: number
}

export const ACCUMULATION_CURVE_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 30, bottom: 60, left: 80 },
  'export-capture':    { top: 50, right: 30, bottom: 60, left: 80 },
  'export-fullscreen': { top: 30, right: 30, bottom: 60, left: 80 },
}

export interface AccumulationCurvePresentationProps {
  /** Points cumulés prêts à projeter (triés, `previousY` renseigné par l'adaptateur/conteneur). */
  data: AccumulationPoint[]
  /** Légende de l'axe Y (ex. « Espèces cumulées » / « Observations cumulées »). */
  yLegend: string
  /** Unité du tooltip pour le cumul (ex. « espèces cumulées » / « observations cumulées »). */
  cumulUnit: string
  /** Fabrique la ligne delta du tooltip (ex. `n => `+${n} observation(s) cette année``). */
  deltaLabel: (n: number) => string
  /** Identifiant de la série Nivo (label interne). Défaut neutre `'Accumulation'`. */
  serieId?: string
  /** Geste émis au clic point (`annee`). Absent ⇒ courbe non cliquable (affordance off). */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : année(s) sélectionnée(s) (couche custom + atténuation P6). */
  activeSelection?: ChartActiveSelection
  /** Clé d'échelle Y partagée (mode comparaison territoire). Défaut `'AccumulationCurve'`. */
  scaleKey?: string
  /** Layer miroir comparaison (construit par le conteneur territoire ; fiche : undefined). */
  mirrorLayer?: unknown
  /** Handlers hover miroir (construits par le conteneur). Reçoivent l'année du point survolé. */
  onPointMouseEnter?: (year: number) => void
  onPointMouseMove?: (year: number) => void
  onPointMouseLeave?: () => void
}

/** Normalise une valeur de surlignage (scalaire | tableau | null) en Set d'années (lookup O(1)). */
function getSelectedYears(value: ChartActiveSelection['value'] | undefined): Set<number> {
  if (value === null || value === undefined) return new Set()
  if (Array.isArray(value)) return new Set(value.map(Number))
  return new Set([Number(value)])
}

/** Le point du maillage tel que `@nivo/line` le passe au clic et à l'infobulle. */
interface PointAccumulation {
  color: string
  data: { x: number | string | Date; y: number | string | Date; previousY?: number }
}

/**
 * Halo de l'année étiquetée : un anneau AUTOUR du point, plus large que les pastilles « année
 * filtrée » (r 10) pour ne pas s'y confondre (AN2). Ne prend aucun toucher.
 */
function makeHaloLayer(annee: number) {
  return function HaloEtiquette({ points }: { points: { x: number; y: number; data: { x: number } }[] }) {
    const cible = points.find((p) => Number(p.data.x) === annee)
    if (!cible) return null
    return <HaloCercle cx={cible.x} cy={cible.y} r={9} />
  }
}

/** Couche custom : pastilles colorées sur les années surlignées (P6 — la donnée n'est PAS filtrée). */
function makeHighlightLayer(selectedYears: Set<number>, rampColor: string) {
  return function AccumulationHighlightLayer({ points }: { points: { id: string; x: number; y: number; data: { x: number } }[] }) {
    const targets = points.filter((p) => selectedYears.has(Number(p.data.x)))
    if (targets.length === 0) return null
    return (
      <g>
        {targets.map((target) => (
          <g key={target.id}>
            <circle cx={target.x} cy={target.y} r={10} fill={rampColor} opacity={0.2} />
            <circle cx={target.x} cy={target.y} r={6} fill="white" stroke={rampColor} strokeWidth={3} />
          </g>
        ))}
      </g>
    )
  }
}

export default function AccumulationCurvePresentation({
  data,
  yLegend,
  cumulUnit,
  deltaLabel,
  serieId = 'Accumulation',
  onSelect,
  activeSelection,
  scaleKey = 'AccumulationCurve',
  mirrorLayer,
  onPointMouseEnter,
  onPointMouseMove,
  onPointMouseLeave,
}: AccumulationCurvePresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const rampColor = chartRamp[1] || chartRamp[0]
  const isFilterable = !!onSelect

  const activeValue = activeSelection?.value ?? null
  const selectedYears = useMemo(() => getSelectedYears(activeValue), [activeValue])
  const isHighlighting = selectedYears.size > 0
  const etiquette = useEtiquetteTactile(activeValue)
  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const anneeEtiquetee = mode === 'dashboard' && etiquette.valeurEtiquetee !== null
    ? Number(etiquette.valeurEtiquetee)
    : null

  const localMax = useMemo(
    () => (data.length === 0 ? 0 : Math.max(...data.map((d) => d.y))),
    [data],
  )
  const sharedMax = useComparisonScale(scaleKey, localMax)
  const scaleMax = resolveScaleMax(sharedMax, localMax)

  // Story 7-23 AC1 (porté ici) — xScale linear pour révéler les gaps temporels (années manquantes).
  const yearBounds = useMemo(() => {
    if (data.length === 0) return null
    const years = data.map((d) => d.x)
    return { min: Math.min(...years), max: Math.max(...years) }
  }, [data])

  // backlog-mobile-6 (D4) — l'échelle est linéaire : toutes les années de l'étendue sont des
  // positions, présentes ou non dans la donnée.
  const anneesEtendue = useMemo(
    () => (yearBounds ? anneesDeLEtendue(yearBounds.min, yearBounds.max) : []),
    [yearBounds],
  )

  const layers = useMemo(() => {
    const base: unknown[] = ['grid', 'markers', 'axes', 'areas', 'crosshair', 'lines', 'points', 'slices', 'mesh', 'legends']
    if (isHighlighting) {
      const pointsIdx = base.indexOf('points')
      base.splice(pointsIdx + 1, 0, makeHighlightLayer(selectedYears, rampColor))
    }
    if (mirrorLayer) base.push(mirrorLayer)
    if (anneeEtiquetee !== null) base.push(makeHaloLayer(anneeEtiquetee))
    return base
  }, [isHighlighting, selectedYears, rampColor, mirrorLayer, anneeEtiquetee])

  /**
   * Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. Le delta de
   * l'année vit dans le pied `actions` de l'infobulle : l'étiquette, sans `actions`, ne le porte pas.
   */
  const contenuDe = (point: PointAccumulation): Omit<ChartTooltipContentProps, 'actions'> => ({
    color: point.color,
    label: String(point.data.x),
    value: point.data.y as number,
    unit: cumulUnit,
  })

  /** L'année d'un point, `null` hors d'une année valide : le prédicat du clic et du curseur. */
  const anneeDuPoint = (point: PointAccumulation): number | null => {
    const year = Number(point.data.x)
    return Number.isFinite(year) && year ? year : null
  }
  const pointCliquable = (point: Parameters<typeof isPoint>[0]) =>
    isFilterable && isPoint(point) && anneeDuPoint(point as PointAccumulation) !== null

  const handleClick = (point: PointAccumulation) => {
    const year = anneeDuPoint(point)
    if (year === null) return
    etiquette.surSelection({
      sel: { dim: 'annee', value: year },
      contenu: contenuDe(point),
      onSelect: onSelect!,
    })
  }

  if (data.length === 0) {
    return <NoDataAnimation message="Aucune donnée d'accumulation disponible" />
  }

  const margin = resolveMargin(ACCUMULATION_CURVE_MARGINS, mode)

  // Enveloppe `h-full` : la racine qui lit le geste au `pointerdown`.
  return (
    <div className="h-full" {...etiquette.racineProps}>
    <ResponsiveWrapper>
      {(taille) => {
        // backlog-mobile-6 (D5) — graduations depuis la taille que Nivo mesure et dessine.
        const { largeur, hauteur } = interieurDuTrace(taille, margin)
        const ticksY = ticksPour(hauteur, { type: 'lineaire', max: resolveScaleMaxNumerique(sharedMax, localMax, 0), entiers: true })
        return (
          <Line
            width={taille.width}
            height={taille.height}
            data={[{ id: serieId, data }]}
            margin={margin}
            // backlog-mobile-6 — domaine exact : un `nice` l'étendrait de quelques années et
            // resserrerait les étiquettes sous l'écart que `ticksPour` garantit.
            xScale={{ type: 'linear', min: yearBounds?.min ?? 'auto', max: yearBounds?.max ?? 'auto', nice: false }}
            yScale={{ type: 'linear', min: 0, max: scaleMax, stacked: false, nice: false }}
            curve="monotoneX"
            enableArea
            areaOpacity={isHighlighting ? 0.06 : 0.15}
            lineWidth={isHighlighting ? 2 : 3}
            pointSize={isHighlighting ? 4 : 6}
            pointColor={{ theme: 'background' }}
            pointBorderWidth={isHighlighting ? 2 : 3}
            pointBorderColor={isHighlighting ? GRAY_COLOR : { from: 'serieColor' }}
            colors={[isHighlighting ? GRAY_COLOR : rampColor]}
            enableGridX={false}
            gridYValues={ticksY}
            axisBottom={{
              tickSize: 5,
              tickPadding: 5,
              tickRotation: 0,
              legend: null,
              tickValues: ticksPour(largeur, { type: 'annees', valeurs: anneesEtendue }),
              format: (v) => String(v),
            }}
            axisLeft={{
              tickSize: 5,
              tickPadding: 5,
              tickRotation: 0,
              legend: yLegend,
              legendOffset: -65,
              legendPosition: 'middle',
              tickValues: ticksY,
              format: (v) => formatNumberFull(Number(v)),
            }}
            layers={layers as never}
            useMesh
            // spec-export-png-sans-infobulle — le crosshair est un `<line>` DANS le SVG, donc
            // invisible au filtre de capture (`html-to-image` ne visite pas l'intérieur d'un
            // `<svg>`). Il se coupe AU RENDU, sinon ses pointillés restent dans le PNG.
            enableCrosshair={showHoverDecorations(mode)}
            isInteractive
            onClick={isFilterable ? (handleClick as never) : undefined}
            onMouseEnter={(point, evenement) => {
              surEntreeDatum(evenement, pointCliquable(point))
              if (!isPoint(point)) return
              const year = Number(point.data.x)
              if (Number.isFinite(year)) onPointMouseEnter?.(year)
            }}
            // Sous le mesh, passer d'un point à l'autre n'émet que `onMouseMove` (curseurGraphique.ts).
            onMouseMove={(point, evenement) => {
              surEntreeDatum(evenement, pointCliquable(point))
              if (!isPoint(point)) return
              const year = Number(point.data.x)
              if (Number.isFinite(year)) onPointMouseMove?.(year)
            }}
            onMouseLeave={(_point, evenement) => {
              surSortieDatum(evenement)
              onPointMouseLeave?.()
            }}
            tooltip={({ point }) => {
              // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
              if (etiquette.auDoigt(isFilterable)) return null
              const cumul = point.data.y as number
              const prev = (point.data as { previousY?: number }).previousY
              const nouvelles = prev !== undefined ? cumul - prev : undefined
              const actions: string[] = []
              if (nouvelles !== undefined && nouvelles > 0) actions.push(deltaLabel(nouvelles))
              if (isFilterable) actions.push('Cliquez pour filtrer par année')
              return (
                <ChartTooltipContent
                  {...contenuDe(point)}
                  actions={actions.length > 0 ? actions : undefined}
                />
              )
            }}
            animate
            motionConfig="gentle"
          />
        )
      }}
    </ResponsiveWrapper>
    </div>
  )
}
