// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) de la richesse spécifique annuelle empilée
 * par groupe taxonomique (story 16-5, T2). Extraite de `RichesseAnnuelleBar` côté
 * territoire — **rendu identique**, découplée du store.
 *
 * Conserve les hooks visuels autorisés (`useChartRamp`/`useStableColors`/
 * `useComparisonScale`/`useChartRenderMode`). N'importe AUCUN store / `filterObservations`
 * / `getTaxonomicDrillLevel` / `applyFilterEvent`.
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'une barre OU d'une entrée de légende
 * (D4, « 2 temps ») ouvre une étiquette (`useEtiquetteTactile`) au lieu de filtrer ; son bouton
 * rejoue le MÊME `onSelect`. Souris et clavier : inchangés. Un halo entoure la colonne étiquetée.
 */

import { useMemo } from 'react'
import { Bar } from '@nivo/bar'
import { ResponsiveWrapper } from '@nivo/core'
import { getContrastTextColor } from '@/utils/colors'
import { isValueInFilter } from '@/utils/filterHelpers'
import { infobulleTaxon, nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { actionDeGeste } from '@/lib/responsive/etiquetteTactile'
import { useDimensionEstMultiple } from '@/contexts/MultipliciteFiltreContext'
import { coucheHaloBarres } from './haloEtiquette'
import { useComparisonScale } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMax, resolveScaleMaxNumerique } from '@/lib/comparisonScaleFallback'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import { barresAnimees } from '@/lib/charts/animationBarres'
import { legendeSeries } from '@/lib/charts/legendeSeries'
import { anneesEtiquetees, interieurDuTrace, ticksPour } from '@/lib/charts/graduations'
import { formatNumberFull } from '@/utils/formatters'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import type { ChartActiveSelection, ChartSelection, ChartSelectionDim } from './types'

const GRAY_COLOR = '#d1d5db'

export interface RichesseAnnuelleBarDatum {
  year: string
  [key: string]: string | number
}

export const RICHESSE_ANNUELLE_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 180, bottom: 40, left: 80 },
  'export-capture':    { top: 15, right: 180, bottom: 40, left: 80 },
  'export-fullscreen': { top: 30, right: 180, bottom: 40, left: 80 },
}

export interface RichesseAnnuelleBarPresentationProps {
  /** Données finales : une ligne par année, une clé par groupe (richesse = nb espèces). */
  data: RichesseAnnuelleBarDatum[]
  /** Clés empilées (groupes taxonomiques). */
  keys: string[]
  /** Champ de couleur stable (niveau taxo courant ; défaut 'groupe'). */
  colorField?: string
  /** Geste émis au clic barre (`annee`) ou légende (`legendDim`). `noop` par défaut. */
  onSelect?: (sel: ChartSelection) => void
  /** Dimension émise au clic légende (drilldown taxo). Absente → légende non filtrante. */
  legendDim?: ChartSelectionDim
  /**
   * Story `backlog-drill-annuelles-fiche-parite` (AC6/AC7) — dernier niveau disponible : légende
   * non cliquable + tooltip qui ne promet plus rien. JUMELLE stricte de la prop d'`ObservationsAnnuelles`
   * (⚠️ distincte de « `legendDim` absente », qui couvre aussi le repli mono-série — pas un plancher).
   */
  legendTerminal?: boolean
  /** Surlignage : année(s) sélectionnée(s). */
  activeSelection?: ChartActiveSelection
  /** Valeur du filtre taxo courant — badge « Filtré » sur le groupe (tooltip). */
  legendActiveValue?: string | string[] | null
  /** Max d'échelle Y partagé (mode comparaison). */
  scaleKey?: string
  /** Layer miroir comparaison (construit par le conteneur). */
  mirrorLayer?: unknown
  /** Handlers hover miroir (construits par le conteneur). */
  onBarMouseEnter?: (datum: { indexValue: string | number }) => void
  onBarMouseLeave?: () => void
}

/**
 * Série `backlog-noms-fr` (story 4, D4-1) : le nom AFFICHÉ d'une série empilée (légende, infobulle,
 * étiquette). Le niveau change au drill (groupe INPN, ordre, famille) : `nomAffichableValeur` le
 * nomme sans connaître le rang, un groupe INPN ressort tel quel. La clé de série, la couleur stable
 * et la valeur du clic de légende restent latines (D-N2).
 */
const nomSerie = (cle: string) => nomAffichableValeur(cle)

export default function RichesseAnnuelleBarPresentation({
  data,
  keys,
  colorField = 'groupe',
  onSelect,
  legendDim,
  legendTerminal = false,
  activeSelection,
  legendActiveValue,
  scaleKey = 'RichesseAnnuelleBar',
  mirrorLayer,
  onBarMouseEnter,
  onBarMouseLeave,
}: RichesseAnnuelleBarPresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect
  /** Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : l'année de la barre. */
  const anneeCliquable = (d: RichesseAnnuelleBarDatum): number | null => (isFilterable ? parseInt(d.year) || null : null)
  // AC6 — au dernier niveau : ni handler de légende (donc pas de curseur main), ni promesse. Le clic
  // BARRE (année) reste actif, il est orthogonal à la descente taxonomique.
  const legendClickable = !!(legendDim && onSelect && !legendTerminal)

  const activeValue = activeSelection?.value ?? null
  const isHighlighting = activeValue !== null
  const etiquette = useEtiquetteTactile(activeValue)
  const estMultiple = useDimensionEstMultiple()
  const valeurEtiquetee = etiquette.valeurEtiquetee
  // Le halo n'entoure qu'une colonne (année) : une entrée de légende n'a pas de marque à elle seule.
  const halo = mode === 'dashboard' && typeof valeurEtiquetee === 'number' ? [coucheHaloBarres(valeurEtiquetee)] : []

  const stackedMax = useMemo(() => {
    if (!data.length) return 0
    return Math.max(...data.map(d =>
      keys.reduce((sum, k) => sum + ((d[k] as number) || 0), 0)
    ))
  }, [data, keys])

  const sharedMax = useComparisonScale(scaleKey, stackedMax)
  const scaleMax = resolveScaleMax(sharedMax, stackedMax)
  const annees = useMemo(() => data.map(d => d.year), [data])

  // backlog-mobile-3 (D1) — mono-série inerte (fiche espèce) : ni légende, ni sa réserve de marge.
  const legende = legendeSeries({
    nbSeries: keys.length,
    geste: legendClickable,
    reserve: { cote: 'right', avec: RICHESSE_ANNUELLE_MARGINS[mode].right, sans: 20 },
    legende: {
      dataFrom: 'keys' as const,
      anchor: 'bottom-right' as const,
      direction: 'column' as const,
      justify: false,
      translateX: 160,
      translateY: 0,
      itemsSpacing: 2,
      itemWidth: 140,
      itemHeight: 20,
      itemDirection: 'left-to-right' as const,
      itemOpacity: 0.85,
      symbolSize: 20,
      onClick: legendClickable
        ? (legendData: { id: string | number; color?: string }) => {
            const sel: ChartSelection = { dim: legendDim!, value: legendData.id as string }
            const groupe = String(legendData.id)
            // D4 : la légende aussi montre d'abord au doigt. La richesse ne s'additionne pas d'une
            // année sur l'autre (mêmes espèces) : l'étiquette lit la dernière année ventilée.
            const derniere = data[data.length - 1]
            const nom = nomSerie(groupe)
            etiquette.surGeste({
              valeur: groupe,
              contenu: {
                ...infobulleTaxon(nom),
                color: legendData.color ?? GRAY_COLOR,
                value: (derniere?.[groupe] as number) || 0,
                unit: 'espèce(s)',
                isFiltered: isValueInFilter(legendActiveValue ?? null, groupe),
                context: derniere ? { key: 'Année', value: derniere.year } : undefined,
              },
              action: actionDeGeste({
                valeur: groupe,
                libelle: nom.principal,
                courant: legendActiveValue ?? null,
                multiple: estMultiple(legendDim!),
                rejouer: () => onSelect!(sel),
              }),
              direct: () => onSelect!(sel),
            })
          }
        : undefined,
      effects: [{ on: 'hover' as const, style: { itemOpacity: 1 } }],
    },
  })

  const stableColors = useStableColors(keys, colorField, chartRamp)

  const colors = useMemo(() => {
    if (!isHighlighting) return stableColors
    return (bar: { indexValue: string | number; id: string | number }) => {
      const year = parseInt(bar.indexValue as string)
      if (!isValueInFilter(activeValue, year)) return GRAY_COLOR
      const groupIndex = keys.indexOf(bar.id as string)
      return stableColors[groupIndex] || GRAY_COLOR
    }
  }, [isHighlighting, activeValue, stableColors, keys])

  if (!data.length) {
    return <NoDataAnimation message="Aucune donnée disponible" />
  }

  const margin = resolveMargin(RICHESSE_ANNUELLE_MARGINS, mode, legende.marge)

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (groupe: string, value: number, color: string, year: string): Omit<ChartTooltipContentProps, 'actions'> => ({
    ...infobulleTaxon(nomSerie(groupe)),
    color,
    value,
    unit: 'espèce(s)',
    isFiltered: isValueInFilter(legendActiveValue ?? null, groupe),
    context: {
      key: 'Année',
      value: year,
      isFiltered: isHighlighting && isValueInFilter(activeValue, parseInt(year)),
    },
  })

  return (
    <div className="h-full w-full" {...etiquette.racineProps}>
      <ResponsiveWrapper>
        {(taille) => {
          // backlog-mobile-6 (D5) — graduations depuis la taille que Nivo mesure et dessine.
          const { largeur, hauteur } = interieurDuTrace(taille, margin)
          const ticksY = ticksPour(hauteur, { type: 'lineaire', max: resolveScaleMaxNumerique(sharedMax, stackedMax, 0), entiers: true })
          return (
            <Bar
              width={taille.width}
              height={taille.height}
              data={data}
              keys={keys}
              indexBy="year"
              margin={margin}
              layers={mirrorLayer
                ? ['grid', 'axes', 'bars', 'totals', ...halo, 'markers', 'legends', 'annotations', mirrorLayer as never]
                : (['grid', 'axes', 'bars', 'totals', ...halo, 'markers', 'legends', 'annotations'] as never)
              }
              onMouseEnter={(datum, evenement) => {
                surEntreeDatum(evenement, anneeCliquable(datum.data as RichesseAnnuelleBarDatum) !== null)
                onBarMouseEnter?.(datum)
              }}
              onMouseLeave={(_datum, evenement) => {
                surSortieDatum(evenement)
                onBarMouseLeave?.()
              }}
              padding={0.3}
              valueScale={{ type: 'linear', max: scaleMax, nice: false }}
              indexScale={{ type: 'band', round: true }}
              colors={colors}
              borderColor={{ from: 'color', modifiers: [['darker', 1.6]] }}
              gridYValues={ticksY}
              axisTop={null}
              axisRight={null}
              axisBottom={{
                tickSize: 5,
                tickPadding: 5,
                tickRotation: 0,
                tickValues: anneesEtiquetees(largeur, annees),
                legend: null,
                legendPosition: 'middle',
                legendOffset: 50,
              }}
              axisLeft={{
                tickSize: 5,
                tickPadding: 5,
                tickRotation: 0,
                tickValues: ticksY,
                format: (v: number) => formatNumberFull(v),
                legend: 'Richesse spécifique (nb espèces)',
                legendPosition: 'middle',
                legendOffset: -60,
              }}
              labelSkipWidth={12}
              labelSkipHeight={12}
              labelTextColor={(bar) => getContrastTextColor(bar.color)}
              legends={legende.legends}
              legendLabel={(d) => nomSerie(String(d.id)).principal}
              onClick={isFilterable
                ? (bar) => {
                    const annee = (bar.data as RichesseAnnuelleBarDatum).year
                    const year = anneeCliquable(bar.data as RichesseAnnuelleBarDatum)
                    if (year === null) return
                    etiquette.surSelection({
                      sel: { dim: 'annee', value: year },
                      contenu: contenuDe(bar.id as string, bar.value as number, bar.color, annee),
                      onSelect: onSelect!,
                    })
                  }
                : undefined}
              tooltip={({ id, value, color, data: barDatum }) => {
                // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
                if (etiquette.auDoigt(isFilterable)) return null
                const year = (barDatum as RichesseAnnuelleBarDatum).year
                return (
                  <ChartTooltipContent
                    {...contenuDe(id as string, value, color, year)}
                    actions={isFilterable
                      ? [
                          'Cliquez sur la barre pour filtrer par année',
                          // AC7 — plancher : on annonce le cul-de-sac. Repli mono-série : on se tait.
                          ...(legendClickable
                            ? ['Cliquez sur la légende pour filtrer par groupe']
                            : legendTerminal
                              ? ['Dernier niveau détaillé disponible']
                              : []),
                        ]
                      : undefined}
                  />
                )
              }}
              animate={barresAnimees(data.length, keys.length)}
              motionConfig="gentle"
            />
          )
        }}
      </ResponsiveWrapper>
    </div>
  )
}
