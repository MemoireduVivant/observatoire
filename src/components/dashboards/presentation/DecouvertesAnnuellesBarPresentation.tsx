// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du « Rythme de découverte » — un histogramme
 * Nivo où **chaque barre est une année**, Y = nombre de nouvelles espèces observées pour la
 * PREMIÈRE fois cette année-là (story 18-58, commit ①).
 *
 * EXTRAITE de `DecouvertesAnnuellesBar` côté territoire — **rendu identique** mais découplée
 * du store : les points (`[{ année, 'Nouvelles espèces' }]`) arrivent DÉJÀ PROJETÉS, le
 * surlignage (`activeSelection`), le geste de clic (`onSelect`) et le miroir de comparaison
 * (`mirrorLayer` + handlers, construits par le conteneur) arrivent en props. La normalisation
 * du calcul « première année » reste au conteneur (`buildDecouvertesData` territoire,
 * `decouvertesFromRows` fiche) — la présentation ne fait QUE projeter+colorer+émettre.
 *
 * N'importe AUCUN de `useAppStore`/`useFicheStore`/`filterObservations`/`applyFilterEvent`.
 * Conserve les hooks visuels autorisés (`useChartRamp`/`useComparisonScale`/`useChartRenderMode`).
 * Tooltip **standard** `ChartTooltipContent` (parité P2 — remplace l'ancien `DecouvertesTooltip`
 * ad-hoc, comme la présentation jumelle 18-57).
 */

import { useMemo } from 'react'
import { Bar } from '@nivo/bar'
import { ResponsiveWrapper } from '@nivo/core'
import { getContrastTextColor, sampleRamp } from '@/utils/colors'
import { isValueInFilter } from '@/utils/filterHelpers'
import { useChartRamp } from '@/hooks/useChartRamp'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { coucheHaloBarres } from './haloEtiquette'
import { useComparisonScale } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMax, resolveScaleMaxNumerique } from '@/lib/comparisonScaleFallback'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import { anneesEtiquetees, interieurDuTrace, ticksPour } from '@/lib/charts/graduations'
import { formatNumberFull } from '@/utils/formatters'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import type { ChartActiveSelection, ChartSelection } from './types'

const GRAY_COLOR = '#d1d5db'

// Clé de série et datum : définis dans le constructeur pur (story backlog-vue-tableau-5), que la
// Vue tableau lit aussi ; réexportés ici pour les adaptateurs existants.
import { DECOUVERTES_SERIE_KEY, type DecouvertesAnnuellesBarDatum } from '@/lib/charts/construire/decouvertes'
export { DECOUVERTES_SERIE_KEY, type DecouvertesAnnuellesBarDatum }

export const DECOUVERTES_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 20, bottom: 60, left: 70 },
  'export-capture':    { top: 50, right: 20, bottom: 60, left: 70 },
  'export-fullscreen': { top: 30, right: 20, bottom: 60, left: 70 },
}

export interface DecouvertesAnnuellesBarPresentationProps {
  /** Points DÉJÀ projetés : `[{ année: '2020', 'Nouvelles espèces': 12 }]`, triés croissant. */
  points: DecouvertesAnnuellesBarDatum[]
  /** Geste émis au clic barre (`annee`). Absent ⇒ barres non cliquables (affordance off). */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : année(s) sélectionnée(s) — les autres barres sont grisées (P6). */
  activeSelection?: ChartActiveSelection
  /**
   * Disclaimer d'effort d'observation (P-EFFORT, story 18-58, Décision J) — un comptage filtré
   * temporellement peut tromper (un creux = moindre prospection, pas une absence). Rendu en
   * légende discrète sous le graphique quand fourni.
   */
  effortDisclaimer?: string
  /** Clé d'échelle Y partagée (mode comparaison). Défaut : `DecouvertesAnnuellesBar`. */
  scaleKey?: string
  /** Layer miroir comparaison (construit par le conteneur). */
  mirrorLayer?: unknown
  /** Handlers hover miroir (construits par le conteneur). */
  onBarMouseEnter?: (datum: { indexValue: string | number }) => void
  onBarMouseLeave?: () => void
}

export default function DecouvertesAnnuellesBarPresentation({
  points,
  onSelect,
  activeSelection,
  effortDisclaimer,
  scaleKey = 'DecouvertesAnnuellesBar',
  mirrorLayer,
  onBarMouseEnter,
  onBarMouseLeave,
}: DecouvertesAnnuellesBarPresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect

  const activeValue = activeSelection?.value ?? null
  const isHighlighting = activeValue !== null
  // Story backlog-smartphone-11 : au doigt, le premier toucher ouvre une étiquette ; son bouton
  // rejoue le MÊME `onSelect`. Souris et clavier : inchangés.
  const etiquette = useEtiquetteTactile(activeValue)
  const valeurEtiquetee = etiquette.valeurEtiquetee
  const halo = mode === 'dashboard' && valeurEtiquetee !== null ? [coucheHaloBarres(valeurEtiquetee)] : []

  // localMax pour le gradient de couleur (relatif aux données locales) ; sharedMax pour l'échelle Y.
  const localMax = useMemo(() => {
    if (points.length === 0) return 0
    return Math.max(...points.map((d) => (d[DECOUVERTES_SERIE_KEY] as number) || 0))
  }, [points])

  const sharedMax = useComparisonScale(scaleKey, localMax)
  const scaleMax = resolveScaleMax(sharedMax, localMax)
  const annees = useMemo(() => points.map((d) => d.année), [points])

  if (points.length === 0) {
    return <NoDataAnimation message="Aucune donnée de découverte disponible" />
  }

  const margin = resolveMargin(DECOUVERTES_MARGINS, mode)
  /** Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4). */
  const anneeCliquable = (indexValue: string | number): number | null => {
    if (!isFilterable) return null
    return parseInt(indexValue as string) || null
  }

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (year: string, value: number, color: string): Omit<ChartTooltipContentProps, 'actions'> => ({
    color,
    label: DECOUVERTES_SERIE_KEY,
    value,
    unit: value > 1 ? 'espèces observées pour la première fois' : 'espèce observée pour la première fois',
    context: {
      key: 'Année',
      value: year,
      isFiltered: isHighlighting && isValueInFilter(activeValue, parseInt(year)),
    },
  })

  return (
    <div className="flex h-full w-full flex-col" {...etiquette.racineProps}>
      <div className="min-h-0 flex-1">
        <ResponsiveWrapper>
          {(taille) => {
            // backlog-mobile-6 (D5) — graduations depuis la taille que Nivo mesure et dessine.
            const { largeur, hauteur } = interieurDuTrace(taille, margin)
            const ticksY = ticksPour(hauteur, { type: 'lineaire', max: resolveScaleMaxNumerique(sharedMax, localMax, 0), entiers: true })
            return (
              <Bar
                width={taille.width}
                height={taille.height}
                data={points}
                keys={[DECOUVERTES_SERIE_KEY]}
                indexBy="année"
                valueScale={{ type: 'linear', max: scaleMax, nice: false }}
                margin={margin}
                layers={mirrorLayer
                  ? ['grid', 'axes', 'bars', 'totals', ...halo, 'markers', 'legends', 'annotations', mirrorLayer as never]
                  : (['grid', 'axes', 'bars', 'totals', ...halo, 'markers', 'legends', 'annotations'] as never)
                }
                onMouseEnter={(datum, evenement) => {
                  surEntreeDatum(evenement, anneeCliquable(datum.indexValue) !== null)
                  onBarMouseEnter?.(datum)
                }}
                onMouseLeave={(_datum, evenement) => {
                  surSortieDatum(evenement)
                  onBarMouseLeave?.()
                }}
                padding={0.3}
                colors={(bar) => {
                  if (isHighlighting && !isValueInFilter(activeValue, parseInt(bar.indexValue as string))) {
                    return GRAY_COLOR
                  }
                  const value = (bar.data as DecouvertesAnnuellesBarDatum)[DECOUVERTES_SERIE_KEY] as number
                  const t = localMax > 0 ? value / localMax : 0
                  return sampleRamp(t, chartRamp)
                }}
                onClick={isFilterable
                  ? (bar) => {
                      const year = anneeCliquable(bar.indexValue)
                      if (year === null) return
                      etiquette.surSelection({
                        sel: { dim: 'annee', value: year },
                        contenu: contenuDe(String(bar.indexValue), bar.value as number, bar.color),
                        onSelect: onSelect!,
                      })
                    }
                  : undefined}
                borderRadius={4}
                borderColor={{ from: 'color', modifiers: [['darker', 1.6]] }}
                enableGridX={false}
                enableGridY={true}
                gridYValues={ticksY}
                axisBottom={{
                  tickSize: 5,
                  tickPadding: 5,
                  tickRotation: 0,
                  tickValues: anneesEtiquetees(largeur, annees),
                  legend: null,
                }}
                axisLeft={{
                  tickSize: 5,
                  tickPadding: 5,
                  tickRotation: 0,
                  legend: 'Nouvelles espèces',
                  legendPosition: 'middle' as const,
                  legendOffset: -58,
                  tickValues: ticksY,
                  format: (v) => formatNumberFull(Number(v)),
                }}
                labelSkipWidth={12}
                labelSkipHeight={16}
                labelTextColor={(bar) => getContrastTextColor(bar.color)}
                tooltip={({ indexValue, value, color }) => {
                  // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
                  if (etiquette.auDoigt(isFilterable)) return null
                  return (
                    <ChartTooltipContent
                      {...contenuDe(indexValue as string, value, color)}
                      actions={isFilterable ? ['Cliquez pour filtrer par année'] : undefined}
                    />
                  )
                }}
                role="application"
                ariaLabel="Rythme de découverte de nouvelles espèces par année"
                animate={true}
                motionConfig="gentle"
              />
            )
          }}
        </ResponsiveWrapper>
      </div>
      {effortDisclaimer && (
        <p className="mt-1 px-2 text-xs italic text-gray-400">{effortDisclaimer}</p>
      )}
    </div>
  )
}
