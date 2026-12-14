// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un point ouvre l'étiquette de sa
 * catégorie liste rouge (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME
 * `onSelect`. Souris et clavier : inchangés. Un halo entoure le point touché.
 *
 * Présentation PURE (props-in / events-out) du « bump » trajectoire des catégories
 * liste rouge par année (story 16-6, T1). Extraite de `BumpStatutsLR` côté territoire
 * — **rendu identique**, découplée du store. Reçoit ses `LineSerie[]` **déjà projetées**.
 *
 * Conserve `useChartRenderMode` + la mesure de largeur (override marge `right` compact)
 * — layout PUR, pas de store. N'importe AUCUN `useAppStore`/`applyFilterEvent`.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { ResponsiveLine, isPoint } from '@nivo/line'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloCercle } from './haloEtiquette'
import { isValueInFilter } from '@/utils/filterHelpers'
import { LR_COLORS } from '@/utils/colors'
import { libelleCategorieLR } from '@/utils/lrMapping'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import { showHoverDecorations } from '@/lib/charts/hoverDecorations'
import { legendeSeries } from '@/lib/charts/legendeSeries'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import type { ChartSelection } from './types'

const GRAY_COLOR = '#d1d5db'

const LR_FULL_NAMES: Record<string, string> = {
  CR: 'En danger critique',
  EN: 'En danger',
  VU: 'Vulnérable',
  NT: 'Quasi menacé',
  LC: 'Préoccupation mineure',
  DD: 'Données insuffisantes',
  NA: 'Non applicable',
}

/**
 * Halo du point touché : la valeur étiquetée est la CATÉGORIE (ce que filtre le bouton), l'année
 * est celle du point touché, retenue par la présentation. Ne prend aucun toucher.
 */
function makeHaloLayer(categorie: string, annee: number) {
  return function HaloEtiquette({ points }: { points: readonly { seriesId: string | number; x: number; y: number; data: { x: unknown } }[] }) {
    const cible = points.find((p) => String(p.seriesId) === categorie && Number(p.data.x) === annee)
    if (!cible) return null
    return <HaloCercle cx={cible.x} cy={cible.y} r={4} />
  }
}

export type BumpLineSerie = { id: string; data: { x: number; y: number | null }[] }

export const BUMP_STATUTS_LR_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 20, right: 110, bottom: 55, left: 65 },
  'export-capture':    { top: 50, right: 110, bottom: 55, left: 65 },
  'export-fullscreen': { top: 30, right: 110, bottom: 55, left: 65 },
}

export interface BumpStatutsLRPresentationProps {
  /** Séries Nivo (1 par catégorie LR), `y` = COUNT(DISTINCT cd_ref) par année (non-additif). */
  series: BumpLineSerie[]
  /** Max des valeurs (échelle log). */
  yMax: number
  /** Geste émis au clic point (`redListCategory`). `noop` par défaut. */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : catégorie(s) LR sélectionnée(s). */
  activeLR?: string | number | Array<string | number> | null
  /** Valeurs comparées `Map<lr, Map<année, count>>` (tooltip miroir). */
  comparisonValuesByYear?: Map<string, Map<number, number>>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function BumpStatutsLRPresentation({
  series,
  yMax,
  onSelect,
  activeLR = null,
  comparisonValuesByYear,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: BumpStatutsLRPresentationProps) {
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect
  const isHighlighting = activeLR !== null
  const clickDebounceRef = useRef(0)
  const etiquette = useEtiquetteTactile(activeLR)
  // L'année du dernier point touché : l'étiquette ne retient que la catégorie, le halo vise le point.
  const [anneeTouchee, setAnneeTouchee] = useState<number | null>(null)
  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const haloLayer = useMemo(
    () => (mode === 'dashboard' && etiquette.valeurEtiquetee !== null && anneeTouchee !== null
      ? makeHaloLayer(String(etiquette.valeurEtiquetee), anneeTouchee)
      : null),
    [mode, etiquette.valeurEtiquetee, anneeTouchee],
  )
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(0)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const isCompact = containerWidth > 0 && containerWidth < 800
  // backlog-mobile-3 (D1, D4) — une seule catégorie LR : la légende (sans geste) part, et sa réserve
  // (110, ou 80 en compact) avec elle.
  const legende = legendeSeries({
    nbSeries: series.length,
    geste: false,
    reserve: { cote: 'right', avec: isCompact ? 80 : 110, sans: 20 },
    legende: {
      anchor: 'right' as const,
      direction: 'column' as const,
      translateX: 105,
      itemWidth: 85,
      itemHeight: 22,
      symbolSize: 12,
      symbolShape: 'circle' as const,
    },
  })
  const chartMargin = resolveMargin(BUMP_STATUTS_LR_MARGINS, mode, legende.marge)

  const clippedLinesLayer = useMemo(() => {
    const CLIP_ID = 'bump-lr-inner-clip'
    return function ClippedLines({ lineGenerator, series: s, innerWidth, innerHeight }: any) {
      return (
        <>
          <defs>
            <clipPath id={CLIP_ID}>
              <rect x={0} y={0} width={innerWidth} height={innerHeight} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${CLIP_ID})`}>
            {s.map((serie: any) => (
              <path
                key={serie.id}
                d={lineGenerator(serie.data.map((d: any) => {
                  const p = d.position
                  if (!p || typeof p.y !== 'number' || !isFinite(p.y)) return p
                  return { x: p.x, y: Math.max(0, Math.min(innerHeight, p.y)) }
                })) ?? ''}
                fill="none"
                stroke={serie.color}
                strokeWidth={2.5}
              />
            ))}
          </g>
        </>
      )
    }
  }, [])

  const hasComparison =
    !!comparisonValuesByYear && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (catCode: string, seriesColor: string, count: number, year: number): Omit<ChartTooltipContentProps, 'actions'> => {
    const baseColor = LR_COLORS[catCode] ?? seriesColor
    const fullName = LR_FULL_NAMES[catCode] ?? libelleCategorieLR(catCode)
    const compCount: number | null = hasComparison
      ? (comparisonValuesByYear!.get(catCode)?.get(year) ?? null)
      : null
    return {
      color: baseColor,
      label: `${catCode} — ${fullName}`,
      value: count,
      unit: `espèce${count > 1 ? 's' : ''}`,
      context: { key: 'Année', value: String(year) },
      currentTerritoireLabel: hasComparison ? currentTerritoireLabel : undefined,
      comparison: hasComparison ? {
        value: compCount,
        territoireLabel: comparisonTerritoireLabel!,
      } : undefined,
    }
  }

  if (series.length === 0) {
    return <NoDataAnimation message="Aucune donnée disponible" />
  }

  // Enveloppe `h-full` : la racine qui lit le geste au `pointerdown`. Le `ref` de mesure reste
  // sur le div intérieur (`racineProps` porte son propre `ref`, il l'écraserait).
  return (
    <div className="h-full" {...etiquette.racineProps}>
    <div ref={containerRef} className="h-full overflow-visible">
      <ResponsiveLine
        data={series}
        margin={chartMargin}
        xScale={{ type: 'point' }}
        yScale={{ type: 'log', base: 10, min: 0.8, max: yMax * 1.2, nice: false } as any}
        curve="monotoneX"
        layers={haloLayer
          ? ['grid', 'markers', 'axes', clippedLinesLayer, 'points', 'mesh', 'legends', haloLayer as never]
          : ['grid', 'markers', 'axes', clippedLinesLayer, 'points', 'mesh', 'legends']}
        colors={(serie) => {
          const id = String(serie.id)
          const baseColor = LR_COLORS[id] ?? '#999'
          if (isHighlighting && !isValueInFilter(activeLR, id)) return GRAY_COLOR
          return baseColor
        }}
        lineWidth={2.5}
        pointSize={8}
        pointColor={{ theme: 'background' }}
        pointBorderWidth={2}
        pointBorderColor={{ from: 'serieColor' }}
        enableGridX={false}
        axisTop={null}
        axisBottom={{
          tickSize: 5,
          tickPadding: 5,
          tickRotation: -35,
          legend: 'Année',
          legendPosition: 'middle',
          legendOffset: 45,
        }}
        axisLeft={{
          tickSize: 5,
          tickPadding: 5,
          legend: 'Nb espèces',
          legendPosition: 'middle',
          legendOffset: -55,
          tickValues: [1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000],
        }}
        axisRight={null}
        useMesh={true}
        // spec-export-png-sans-infobulle — le crosshair est un `<line>` DANS le SVG, donc
        // invisible au filtre de capture (`html-to-image` ne visite pas l'intérieur d'un
        // `<svg>`). Il se coupe AU RENDU, sinon ses pointillés restent dans le PNG.
        enableCrosshair={showHoverDecorations(mode)}
        // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4). Sous le mesh, passer
        // d'un point à l'autre n'émet que `onMouseMove` (curseurGraphique.ts).
        onMouseEnter={(point, evenement) => surEntreeDatum(evenement, isFilterable && isPoint(point))}
        onMouseMove={(point, evenement) => surEntreeDatum(evenement, isFilterable && isPoint(point))}
        onMouseLeave={(_point, evenement) => surSortieDatum(evenement)}
        onClick={isFilterable
          ? (point) => {
              if (!isPoint(point)) return
              const now = Date.now()
              if (now - clickDebounceRef.current < 400) return
              clickDebounceRef.current = now
              const catCode = String(point.seriesId)
              const year = Number(point.data.x)
              setAnneeTouchee(year)
              etiquette.surSelection({
                sel: { dim: 'redListCategory', value: catCode },
                libelle: LR_FULL_NAMES[catCode] ?? libelleCategorieLR(catCode),
                contenu: contenuDe(catCode, String(point.seriesColor), Number(point.data.y), year),
                onSelect: onSelect!,
              })
            }
          : undefined}
        tooltip={({ point }) => {
          // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
          if (etiquette.auDoigt(isFilterable)) return null
          return (
            <ChartTooltipContent
              {...contenuDe(String(point.seriesId), String(point.seriesColor), Number(point.data.y), Number(point.data.x))}
              actions={isFilterable ? ['Cliquez pour filtrer par catégorie liste rouge'] : undefined}
            />
          )
        }}
        legends={legende.legends}
      />
    </div>
    </div>
  )
}
