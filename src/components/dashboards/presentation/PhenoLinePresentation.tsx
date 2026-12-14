// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) de la phénologie mensuelle en courbe
 * (story 16-5, T1). Extraite de `PhenoLine` côté territoire — **rendu identique**,
 * découplée du store : la série finale (`data`), le surlignage mois (`activeSelection`),
 * l'événement de clic (`onSelect`) et le miroir de comparaison (`mirrorLayer` + handlers
 * hover) arrivent en props.
 *
 * Conserve les hooks visuels autorisés (`useChartRamp`/`useComparisonScale`/
 * `useChartRenderMode`). N'importe AUCUN store / `filterObservations` / `applyFilterEvent`.
 *
 * Story backlog-smartphone-10 (pilote) : AU DOIGT, le premier toucher d'un mois ouvre une
 * étiquette (`useEtiquetteTactile`, bandeau en bas d'écran) au lieu de filtrer ; son bouton rejoue
 * le MÊME `onSelect`. Souris et clavier : inchangés. Un halo entoure le point étiqueté.
 */

import { useMemo } from 'react'
import { ResponsiveLine, isPoint } from '@nivo/line'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { useChartRamp } from '@/hooks/useChartRamp'
import { isValueInFilter } from '@/utils/filterHelpers'
import { useComparisonScale } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMax, resolveScaleMaxNumerique } from '@/lib/comparisonScaleFallback'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import { showHoverDecorations } from '@/lib/charts/hoverDecorations'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import type { ChartActiveSelection, ChartSelection } from './types'
import { LegendeNonLocalise, MotifHachures, useIdHachures } from '../hachuresNonLocalise'

const GRAY_COLOR = '#d1d5db'

export interface PhenoLineSerie {
  id: string
  data: { x: string; y: number }[]
}

const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
]

// Custom layer : highlight les points des mois sélectionnés
function makeMonthHighlightLayer(selectedMois: number | number[] | null, rampColor: string) {
  return function PhenoHighlightLayer({ points }: { points: any[] }) {
    const targets = points.filter((p: any) => {
      const monthIdx = MONTH_NAMES.indexOf(p.data.x as string) + 1
      return isValueInFilter(selectedMois, monthIdx)
    })
    if (targets.length === 0) return null
    return (
      <g>
        {targets.map((target: any) => (
          <g key={target.id}>
            <circle cx={target.x} cy={target.y} r={10} fill={rampColor} opacity={0.2} />
            <circle cx={target.x} cy={target.y} r={6} fill="white" stroke={rampColor} strokeWidth={3} />
          </g>
        ))}
      </g>
    )
  }
}

/**
 * Halo du mois étiqueté (D8) : un anneau blanc puis un anneau sombre AUTOUR du point, plus large
 * que les anneaux « mois filtré » (r 10) pour ne pas s'y confondre (AN2). Ne prend aucun toucher.
 */
function makeHaloLayer(mois: number) {
  return function HaloEtiquette({ points }: { points: any[] }) {
    const cible = points.find((p: any) => MONTH_NAMES.indexOf(p.data.x as string) + 1 === mois)
    if (!cible) return null
    return (
      <g pointerEvents="none" data-halo-etiquette="">
        <circle cx={cible.x} cy={cible.y} r={13} fill="none" stroke="white" strokeWidth={5} />
        <circle cx={cible.x} cy={cible.y} r={14} fill="none" stroke="#1f2937" strokeWidth={2.5} />
      </g>
    )
  }
}

/**
 * Story backlog-sensibilite-7 (AC5) : hachures DERRIÈRE la courbe, sur toute la hauteur, pour les
 * mois dont toutes les observations sont non localisées précisément. La bande d'un mois va de
 * mi-chemin du mois précédent à mi-chemin du suivant (échelle `point` : pas régulier).
 */
function makeHachuresLayer(mois: ReadonlySet<number>, idMotif: string) {
  return function HachuresMois({ points, innerHeight, innerWidth }: { points: any[]; innerHeight: number; innerWidth: number }) {
    if (points.length < 2) return null
    const pas = Math.abs(points[1].x - points[0].x)
    const cibles = points.filter((p: any) => mois.has(MONTH_NAMES.indexOf(p.data.x as string) + 1))
    if (cibles.length === 0) return null
    return (
      <g pointerEvents="none" data-hachures-mois="">
        <defs>
          <MotifHachures id={idMotif} />
        </defs>
        {cibles.map((p: any) => (
          // Bornée à la zone de tracé : la bande de janvier et de décembre ne déborde pas sur les axes.
          <rect
            key={p.id}
            x={Math.max(0, p.x - pas / 2)}
            y={0}
            width={Math.min(innerWidth, p.x + pas / 2) - Math.max(0, p.x - pas / 2)}
            height={innerHeight}
            fill={`url(#${idMotif})`}
          />
        ))}
      </g>
    )
  }
}

export const PHENO_LINE_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 20, bottom: 80, left: 80 },
  'export-capture':    { top: 50, right: 20, bottom: 80, left: 80 },
  'export-fullscreen': { top: 30, right: 20, bottom: 80, left: 80 },
}

export interface PhenoLinePresentationProps {
  /** Série finale : une courbe `Observations` sur 12 mois (x = nom de mois). */
  data: PhenoLineSerie[]
  /** Geste émis au clic point (`mois`). `noop` par défaut. */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : mois sélectionné(s) (1..12). */
  activeSelection?: ChartActiveSelection
  /** Max d'échelle Y partagé (mode comparaison). Défaut : auto. */
  scaleKey?: string
  /** Layer miroir comparaison (construit par le conteneur). */
  mirrorLayer?: unknown
  /** Handlers hover miroir (construits par le conteneur), reçoivent l'index de mois 1..12. */
  onPointMouseEnter?: (monthIndex: number) => void
  onPointMouseMove?: (monthIndex: number) => void
  onPointMouseLeave?: () => void
  /**
   * Story backlog-sensibilite-7 (AC5) : mois (1..12) dont toutes les observations, sous les
   * filtres actifs, sont non localisées précisément. Absent ou vide : aucune hachure (fiches,
   * feed sans les champs), le rendu d'avant la story.
   */
  moisNonLocalises?: ReadonlySet<number>
}

const AUCUN_MOIS: ReadonlySet<number> = new Set()

export default function PhenoLinePresentation({
  data,
  onSelect,
  activeSelection,
  scaleKey = 'PhenoLine',
  mirrorLayer,
  onPointMouseEnter,
  onPointMouseMove,
  onPointMouseLeave,
  moisNonLocalises = AUCUN_MOIS,
}: PhenoLinePresentationProps) {
  const idHachures = useIdHachures()
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect

  const rampColor = chartRamp[1] || chartRamp[0]
  const selectedMois = (activeSelection?.value ?? null) as number | number[] | null
  const isHighlightingMois = selectedMois !== null
  const etiquette = useEtiquetteTactile(selectedMois)
  // D8, halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const moisEtiquete = mode === 'dashboard' && typeof etiquette.valeurEtiquetee === 'number'
    ? etiquette.valeurEtiquetee
    : null

  const layers = useMemo(() => {
    const base: any[] = ['grid', 'markers', 'axes', 'areas', 'crosshair', 'lines', 'points', 'slices', 'mesh', 'legends']
    if (moisNonLocalises.size > 0) base.splice(1, 0, makeHachuresLayer(moisNonLocalises, idHachures))
    if (isHighlightingMois) {
      const pointsIdx = base.indexOf('points')
      base.splice(pointsIdx + 1, 0, makeMonthHighlightLayer(selectedMois, rampColor))
    }
    if (mirrorLayer) {
      base.push(mirrorLayer)
    }
    if (moisEtiquete !== null) {
      base.push(makeHaloLayer(moisEtiquete))
    }
    return base
  }, [isHighlightingMois, selectedMois, rampColor, mirrorLayer, moisEtiquete, moisNonLocalises, idHachures])

  const localMax = useMemo(() => {
    if (!data.length) return 0
    return Math.max(...data[0].data.map(d => d.y))
  }, [data])

  const sharedMax = useComparisonScale(scaleKey, localMax)

  if (data.length === 0 || data[0].data.every(d => d.y === 0)) {
    return <NoDataAnimation message="Aucune donnée de phénologie disponible" />
  }

  const maxEchelle = resolveScaleMax(sharedMax, localMax)
  // `getTickValues` a besoin d'un NOMBRE, l'échelle Nivo accepte `'auto'` : DEUX SORTIES de
  // la MÊME décision, jamais un ternaire inliné qui la rejouerait. Un `maxEchelle === 'auto'
  // ? 0 : maxEchelle` écrit ici serait exactement le 4ᵉ idiome que cette story supprime —
  // recopié dans `TopEspecesBarPresentation`, il l'était déjà deux fois. Le plancher `0` est
  // ce que la première garde de `getTickValues` traite depuis toujours.
  const effectiveMax = resolveScaleMaxNumerique(sharedMax, localMax, 0)

  const getTickValues = () => {
    if (effectiveMax === 0) return [0]
    if (effectiveMax <= 5) {
      return Array.from({ length: effectiveMax + 1 }, (_, i) => i)
    } else if (effectiveMax <= 10) {
      return [0, Math.ceil(effectiveMax / 2), effectiveMax]
    } else {
      const step = Math.ceil(effectiveMax / 3)
      return [0, step, step * 2, effectiveMax].filter((v, i, arr) => arr.indexOf(v) === i)
    }
  }

  const margin = resolveMargin(PHENO_LINE_MARGINS, mode)

  /** Le mois d'un point du mesh, `null` hors d'un point ou d'un mois connu. */
  const moisDuPoint = (point: Parameters<typeof isPoint>[0]): number | null => {
    if (!isPoint(point)) return null
    const monthIndex = MONTH_NAMES.indexOf(point.data.x as string) + 1
    return monthIndex < 1 ? null : monthIndex
  }
  /** Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4). */
  const pointCliquable = (point: Parameters<typeof isPoint>[0]) => isFilterable && moisDuPoint(point) !== null

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (label: string, value: number, monthIndex: number) => ({
    color: rampColor,
    label,
    value,
    unit: 'observations',
    isFiltered: isValueInFilter(selectedMois, monthIndex),
  })

  // D2, enveloppe `h-full` : la racine qui lit le geste au `pointerdown`. Le site d'appel garde
  // la hauteur (docs/nivo-patterns.md, « Dimensionner un `Responsive*` »).
  return (
    <div className="h-full relative" {...etiquette.racineProps}>
    <LegendeNonLocalise
      periodes={[...moisNonLocalises].sort((a, b) => a - b).map((m) => MONTH_NAMES[m - 1])}
      className="absolute right-2 bottom-0 z-10 bg-white/80 rounded px-1"
    />
    <ResponsiveLine
      data={data}
      margin={margin}
      xScale={{ type: 'point' }}
      yScale={{
        type: 'linear',
        min: 0,
        max: maxEchelle,
        stacked: false,
        reverse: false
      }}
      yFormat=" >-.0f"
      curve="catmullRom"
      axisTop={null}
      axisRight={null}
      axisBottom={{
        tickSize: 5,
        tickPadding: 5,
        tickRotation: -45,
        legend: null,
        legendOffset: 50,
        legendPosition: 'middle'
      }}
      axisLeft={{
        tickSize: 5,
        tickPadding: 5,
        tickRotation: 0,
        legend: 'Nombre d\'observations',
        legendOffset: -60,
        legendPosition: 'middle',
        format: (value) => Math.floor(value as number).toString(),
        tickValues: getTickValues()
      }}
      enableArea={false}
      lineWidth={isHighlightingMois ? 2 : 3}
      pointSize={isHighlightingMois ? 4 : 6}
      pointColor={{ theme: 'background' }}
      pointBorderWidth={isHighlightingMois ? 2 : 3}
      pointBorderColor={isHighlightingMois ? GRAY_COLOR : { from: 'serieColor' }}
      pointLabelYOffset={-12}
      useMesh={true}
      // spec-export-png-sans-infobulle — le crosshair est un `<line>` DANS le SVG, donc
      // invisible au filtre de capture (`html-to-image` ne visite pas l'intérieur d'un
      // `<svg>`). Il se coupe AU RENDU, sinon ses pointillés restent dans le PNG.
      enableCrosshair={showHoverDecorations(mode)}
      layers={layers}
      colors={[isHighlightingMois ? GRAY_COLOR : rampColor]}
      animate={true}
      motionConfig="gentle"
      markers={selectedMois ? (
        Array.isArray(selectedMois)
          ? selectedMois.map((month: any) => {
              if (typeof month === 'string' && MONTH_NAMES.includes(month)) {
                return {
                  axis: 'x' as const,
                  value: month,
                  lineStyle: { stroke: '#8B4513', strokeWidth: 3, strokeDasharray: '10 8' }
                }
              }
              const monthNumber = typeof month === 'number' ? month : parseInt(month) || 0
              return {
                axis: 'x' as const,
                value: MONTH_NAMES[monthNumber - 1] || 'Janvier',
                lineStyle: { stroke: '#8B4513', strokeWidth: 3, strokeDasharray: '10 8' }
              }
            })
          : (() => {
              const month = selectedMois as any
              if (typeof month === 'string' && MONTH_NAMES.includes(month)) {
                return [{
                  axis: 'x' as const,
                  value: month,
                  lineStyle: { stroke: '#8B4513', strokeWidth: 3, strokeDasharray: '10 8' }
                }]
              }
              const monthNumber = typeof month === 'number' ? month : parseInt(month) || 0
              return [{
                axis: 'x' as const,
                value: MONTH_NAMES[monthNumber - 1] || 'Janvier',
                lineStyle: { stroke: '#8B4513', strokeWidth: 3, strokeDasharray: '10 8' }
              }]
            })()
      ) : []}
      onClick={isFilterable
        ? (point) => {
            const monthIndex = moisDuPoint(point)
            if (monthIndex === null || !isPoint(point)) return
            etiquette.surSelection({
              sel: { dim: 'mois', value: monthIndex },
              libelle: MONTH_NAMES[monthIndex - 1],
              contenu: contenuDe(point.data.xFormatted as string, point.data.y as number, monthIndex),
              onSelect: onSelect!,
            })
          }
        : undefined}
      onMouseEnter={(point, evenement) => {
        surEntreeDatum(evenement, pointCliquable(point))
        const monthIndex = moisDuPoint(point)
        if (monthIndex !== null) onPointMouseEnter?.(monthIndex)
      }}
      // Sous le mesh, passer d'un point à l'autre n'émet que `onMouseMove` (curseurGraphique.ts).
      onMouseMove={(point, evenement) => {
        surEntreeDatum(evenement, pointCliquable(point))
        const monthIndex = moisDuPoint(point)
        if (monthIndex !== null) onPointMouseMove?.(monthIndex)
      }}
      onMouseLeave={(_point, evenement) => {
        surSortieDatum(evenement)
        onPointMouseLeave?.()
      }}
      tooltip={({ point }) => {
        // D6, au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
        if (etiquette.auDoigt(isFilterable)) return null
        const monthIndex = MONTH_NAMES.indexOf(point.data.x as string) + 1
        return (
          <ChartTooltipContent
            {...contenuDe(point.data.xFormatted as string, point.data.y as number, monthIndex)}
            actions={isFilterable ? ['Cliquez pour filtrer par ce mois'] : undefined}
          />
        )
      }}
    />
    </div>
  )
}
