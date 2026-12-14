// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) des observations annuelles empilées par
 * groupe taxonomique (story 16-5, T1). Extraite de `ObservationsAnnuellesBar` côté
 * territoire — **rendu identique**, mais découplée du store : les données finales
 * (`data` + `keys`), le surlignage (`activeSelection`), l'événement de clic (`onSelect`)
 * et le miroir de comparaison (`mirrorLayer` + handlers) arrivent en props.
 *
 * N'importe AUCUN de `useAppStore`/`useFicheStore`/`filterObservations`/
 * `getTaxonomicDrillLevel`/`applyFilterEvent`. Conserve les hooks visuels autorisés
 * (`useChartRamp`/`useStableColors`/`useComparisonScale`/`useChartRenderMode`).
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

export interface ObservationsAnnuellesBarDatum {
  year: string
  [key: string]: number | string
}

export const OBS_ANNUELLES_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 180, bottom: 40, left: 80 },
  'export-capture':    { top: 15, right: 180, bottom: 40, left: 80 },
  'export-fullscreen': { top: 30, right: 180, bottom: 40, left: 80 },
}

export interface ObservationsAnnuellesBarPresentationProps {
  /** Données finales prêtes à projeter : une ligne par année, une clé par groupe. */
  data: ObservationsAnnuellesBarDatum[]
  /** Clés empilées (groupes taxonomiques triés). */
  keys: string[]
  /** Champ de couleur stable (niveau taxo courant côté territoire ; défaut 'groupe'). */
  colorField?: string
  /** Geste émis au clic barre (`annee`) ou légende (`legendDim`). `noop` par défaut. */
  onSelect?: (sel: ChartSelection) => void
  /** Dimension émise au clic légende (drilldown taxo). Absente → légende non filtrante. */
  legendDim?: ChartSelectionDim
  /**
   * Story `backlog-drill-annuelles-fiche-parite` (AC6/AC7) — la ventilation est au DERNIER niveau
   * disponible : plus rien à descendre. La légende cesse d'être cliquable (pas de curseur main, pas
   * de clic mort) et le tooltip cesse de promettre le geste.
   *
   * ⚠️ DISTINCT de « `legendDim` absente » : celle-ci vaut aussi pour le repli MONO-SÉRIE (mode
   * dégradé), qui n'est pas un plancher — on n'y écrit donc pas « dernier niveau ». Deux causes,
   * deux messages ; c'est pourquoi cette prop existe au lieu d'être déduite de `legendDim`.
   */
  legendTerminal?: boolean
  /** Surlignage : année(s) sélectionnée(s). */
  activeSelection?: ChartActiveSelection
  /** Max d'échelle Y partagé (mode comparaison). Défaut : auto via useComparisonScale. */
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

export default function ObservationsAnnuellesBarPresentation({
  data,
  keys,
  colorField = 'groupe',
  onSelect,
  legendDim,
  legendTerminal = false,
  activeSelection,
  scaleKey = 'ObservationsAnnuellesBar',
  mirrorLayer,
  onBarMouseEnter,
  onBarMouseLeave,
}: ObservationsAnnuellesBarPresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect
  /** Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : l'année de la barre. */
  const anneeCliquable = (d: ObservationsAnnuellesBarDatum): number | null => (isFilterable ? parseInt(d.year) || null : null)
  // AC6 — au dernier niveau, la légende n'est plus un geste : ni handler (donc ni curseur main), ni
  // promesse dans le tooltip. Le clic BARRE (année) reste actif : il est orthogonal à la descente.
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
    return Math.max(...data.map(d => keys.reduce((sum, k) => sum + ((d[k] as number) || 0), 0)))
  }, [data, keys])

  const sharedMax = useComparisonScale(scaleKey, stackedMax)
  const scaleMax = resolveScaleMax(sharedMax, stackedMax)
  const annees = useMemo(() => data.map(d => d.year), [data])

  // backlog-mobile-3 (D1) — mono-série inerte (fiche espèce) : ni légende, ni sa réserve de marge.
  const legende = legendeSeries({
    nbSeries: keys.length,
    geste: legendClickable,
    reserve: { cote: 'right', avec: OBS_ANNUELLES_MARGINS[mode].right, sans: 20 },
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
            // D4 : la légende aussi montre d'abord au doigt. Son filtre courant n'arrive pas ici, et
            // n'a pas à arriver : la légende DESCEND d'un niveau, une valeur filtrée la quitte (le
            // graphique ventile alors le niveau suivant). Aucune entrée n'est donc « déjà filtrée ».
            const nom = nomSerie(groupe)
            etiquette.surGeste({
              valeur: groupe,
              contenu: {
                ...infobulleTaxon(nom),
                color: legendData.color ?? GRAY_COLOR,
                value: data.reduce((somme, d) => somme + ((d[groupe] as number) || 0), 0),
                unit: 'observations',
              },
              action: actionDeGeste({
                valeur: groupe,
                libelle: nom.principal,
                courant: null,
                multiple: estMultiple(legendDim!),
                rejouer: () => onSelect!(sel),
              }),
              direct: () => onSelect!(sel),
            })
          }
        : undefined,
      effects: [
        {
          on: 'hover' as const,
          style: {
            itemOpacity: 1
          }
        }
      ]
    },
  })

  const stableColors = useStableColors(keys, colorField, chartRamp)

  const colors = useMemo(() => {
    if (!isHighlighting) return stableColors
    return (bar: { indexValue: string | number; id: string | number }) => {
      const yearMatch = isValueInFilter(activeValue, parseInt(bar.indexValue as string))
      if (yearMatch) {
        const groupIndex = keys.indexOf(bar.id as string)
        return stableColors[groupIndex] || GRAY_COLOR
      }
      return GRAY_COLOR
    }
  }, [isHighlighting, activeValue, stableColors, keys])

  if (data.length === 0) {
    return <NoDataAnimation message="Aucune donnée d'observations annuelles disponible" />
  }

  const margin = resolveMargin(OBS_ANNUELLES_MARGINS, mode, legende.marge)

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (groupe: string, value: number, color: string, year: string): Omit<ChartTooltipContentProps, 'actions'> => ({
    ...infobulleTaxon(nomSerie(groupe)),
    color,
    value,
    unit: 'observations',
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
                surEntreeDatum(evenement, anneeCliquable(datum.data as ObservationsAnnuellesBarDatum) !== null)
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
              borderColor={{
                from: 'color',
                modifiers: [['darker', 1.6]]
              }}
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
                legendOffset: 50
              }}
              axisLeft={{
                tickSize: 5,
                tickPadding: 5,
                tickRotation: 0,
                tickValues: ticksY,
                format: (v: number) => formatNumberFull(v),
                legend: 'Nombre d\'observations',
                legendPosition: 'middle',
                legendOffset: -60
              }}
              labelSkipWidth={12}
              labelSkipHeight={12}
              labelTextColor={(bar) => getContrastTextColor(bar.color)}
              legends={legende.legends}
              legendLabel={(d) => nomSerie(String(d.id)).principal}
              onClick={isFilterable
                ? (barData) => {
                    const annee = (barData.data as ObservationsAnnuellesBarDatum).year
                    const year = anneeCliquable(barData.data as ObservationsAnnuellesBarDatum)
                    if (year === null) return
                    etiquette.surSelection({
                      sel: { dim: 'annee', value: year },
                      contenu: contenuDe(barData.id as string, barData.value as number, barData.color, annee),
                      onSelect: onSelect!,
                    })
                  }
                : undefined}
              tooltip={({ id, value, color, data: barDatum }) => {
                // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
                if (etiquette.auDoigt(isFilterable)) return null
                const year = (barDatum as ObservationsAnnuellesBarDatum).year
                return (
                  <ChartTooltipContent
                    {...contenuDe(id as string, value, color, year)}
                    actions={isFilterable
                      ? [
                          'Cliquez sur la barre pour filtrer par année',
                          // AC7 — au plancher on ANNONCE le cul-de-sac ; hors ventilation (repli mono-série)
                          // on ne dit RIEN plutôt que de promettre une légende qui n'existe pas.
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
