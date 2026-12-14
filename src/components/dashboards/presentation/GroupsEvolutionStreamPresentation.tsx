// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du STREAM EMPILÉ « Évolution des groupes »
 * (story 18-53, T1 — portage territoire → fiche taxon). Extraite de `GroupsEvolutionStream`
 * côté territoire — **rendu identique**, découplée du store. Reçoit ses `{ data, keys, years }`
 * **déjà projetés** au format `ResponsiveStream` (agrégat `nb_obs` par `(année × group2_inpn)`).
 *
 * FUSION 18-45 (axe X = année, surlignage `YearHighlightLayer`, comparaison) × 18-47 (axe
 * `groupe`, grisage P6 `activeGroupe`, clic légende). Conserve `useChartRamp`/`useStableColors`
 * (couleurs stables par groupe — hooks de CONTEXTE couleur, jamais le singleton territoire) +
 * `useChartRenderMode` (marges). N'importe AUCUN `useAppStore`/`useChartInteractions`/
 * `filterObservations`/`applyFilterEvent` (A.9).
 *
 * DEUX gestes neutres `ChartSelection` (la traduction en événement de contexte est faite par le
 * CONTENEUR) :
 *  - clic LÉGENDE (série/groupe) → `onSelectGroupe({ dim:'group2', value })` — territoire :
 *    `handleChartClick` ; fiche : `heavyChartSelectionToFicheFilterEvent` → axe `groupe`.
 *  - clic GRAPHIQUE (zone de tracé) → `onSelectYear({ dim:'annee', value })` — territoire :
 *    `applyFilterEvent('selectedAnnee')` ; fiche : `chartSelectionToFicheFilterEvent` → `anneeSelect`.
 *
 * Surlignage : `highlightedYears` rend la bande verticale (`YearHighlightLayer`) — overlay PUR,
 * jamais une donnée filtrée (le conteneur strip déjà l'année du redrive en fiche, neutralise
 * `selectedAnnee` en territoire). Grisage P6 (`activeGroupe`) : grise les séries dont l'`id`
 * n'est pas dans la sélection (miroir territoire qui n'utilise la valeur que pour le grisage).
 * ADDITIF : `activeGroupe` nul/absent ⇒ couleurs normales (rendu territoire byte-identique).
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher de la zone de tracé (année) OU d'une
 * entrée de légende (groupe, D4 « 2 temps ») ouvre une étiquette (`useEtiquetteTactile`) au lieu
 * de filtrer ; son bouton rejoue le MÊME geste. Les infobulles ne s'affichent plus au doigt.
 * Souris et clavier : inchangés. Un halo encadre l'année étiquetée.
 */

import { useCallback, useMemo, useRef } from 'react'
import { ResponsiveStream } from '@nivo/stream'
import { formatNumberFull } from '@/utils/formatters'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { isValueInFilter } from '@/utils/filterHelpers'
import { infobulleTaxon, nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import { tooltipPalette } from '@/utils/colors'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import { legendeSeries } from '@/lib/charts/legendeSeries'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { actionDeGeste } from '@/lib/responsive/etiquetteTactile'
import { useDimensionEstMultiple } from '@/contexts/MultipliciteFiltreContext'
import { HaloCadre } from './haloEtiquette'
import type { ChartSelection } from './types'

/**
 * Série `backlog-noms-fr` (story 4, D4-1) : le nom AFFICHÉ d'une série (légende, infobulles). Le
 * niveau change au drill (groupe INPN, ordre, famille) : `nomAffichableValeur` le nomme sans connaître
 * le rang, un groupe INPN ressort tel quel. La clé de série, la couleur stable et la valeur du clic
 * restent latines (D-N2).
 */
const nomSerie = (cle: string) => nomAffichableValeur(cle)

const GRAY_COLOR = '#d1d5db'

/** Ligne du stream : une année (`year: string`) + une colonne `nb_obs` par groupe. */
export interface StreamDatum {
  [key: string]: number | string
}

export const STREAM_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 180, bottom: 60, left: 60 },
  'export-capture':    { top: 15, right: 180, bottom: 60, left: 60 },
  'export-fullscreen': { top: 30, right: 180, bottom: 60, left: 60 },
}

export interface GroupsEvolutionStreamPresentationProps {
  /** Lignes Nivo (`{ year, [group]:nb_obs }`), DÉJÀ projetées + triées par année. `[]` ⇒ « Aucune donnée ». */
  data: StreamDatum[]
  /** Groupes (séries empilées), DÉJÀ triés. `[]` ⇒ « Aucune donnée ». */
  keys: string[]
  /** Années distinctes (axe X), triées asc — alignées sur l'index des lignes `data`. */
  years: number[]
  /** Clé de STABILITÉ des couleurs (champ du niveau : `group2` en fiche ; `taxoField` en territoire). */
  colorKey: string
  /** Années surlignées (overlay `YearHighlightLayer`). `undefined`/`[]` ⇒ aucun surlignage. */
  highlightedYears?: number[]
  /** Geste émis au clic LÉGENDE — `{ dim:'group2', value }`. `undefined` ⇒ légende non cliquable. */
  onSelectGroupe?: (sel: ChartSelection) => void
  /** Geste émis au clic GRAPHIQUE (zone de tracé) — `{ dim:'annee', value }`. `undefined` ⇒ pas de clic année. */
  onSelectYear?: (sel: ChartSelection) => void
  /** Surlignage P6 : groupe(s) actif(s) — grise les séries hors-sélection. */
  activeGroupe?: string | string[] | null
  /**
   * Prédicat « série filtrée » pour le badge tooltip, DÉCOUPLÉ du grisage `activeGroupe`.
   * TERRITOIRE le fournit (`isFiltered('stream', taxoField, k)`) → badge « filtré » préservé SANS
   * voiler de série (régression-zéro, jamais de grisage territoire). FICHE l'omet ⇒ repli sur
   * `activeGroupe` (la série grisée EST la série filtrée).
   */
  isSeriesFiltered?: (serieKey: string) => boolean
  /** Valeurs comparées `Map<group2, Map<année, nb_obs>>` (tooltip miroir, territoire-only). */
  comparisonSeriesValues?: Map<string, Map<number, number>>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function GroupsEvolutionStreamPresentation({
  data,
  keys,
  years,
  colorKey,
  highlightedYears,
  onSelectGroupe,
  onSelectYear,
  activeGroupe = null,
  isSeriesFiltered,
  comparisonSeriesValues,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: GroupsEvolutionStreamPresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  // story S3 (AC5) — gate l'animation Nivo sur « Réduire les animations » (a11y). Additif byte-identique.
  const prefersReducedMotion = usePrefersReducedMotion()
  const containerRef = useRef<HTMLDivElement>(null)

  const isLegendFilterable = !!onSelectGroupe
  const isYearFilterable = !!onSelectYear
  const isHighlighting =
    activeGroupe != null && (!Array.isArray(activeGroupe) || activeGroupe.length > 0)
  const highlightedSet = useMemo(
    () => new Set<number>(highlightedYears ?? []),
    [highlightedYears],
  )

  // Le filtre courant de l'année : `highlightedYears` (le surlignage EST le filtre d'année).
  const etiquette = useEtiquetteTactile(highlightedYears ?? null)
  const { auDoigt, surGeste, surSelection, valeurEtiquetee } = etiquette
  const estMultiple = useDimensionEstMultiple()

  const stableColors = useStableColors(keys, colorKey, chartRamp)
  // Grisage P6 : série hors-sélection voilée (purement visuel — le redrive auto-exclut `groupe`).
  const colors = useMemo(() => {
    if (!isHighlighting) return stableColors
    return keys.map((name, idx) => {
      if (!isValueInFilter(activeGroupe, name)) return GRAY_COLOR
      return stableColors[idx] || GRAY_COLOR
    })
  }, [isHighlighting, activeGroupe, keys, stableColors])

  const handleLegendClick = useCallback((legendData: { id: string | number; color?: string }) => {
    if (!isLegendFilterable) return
    const groupe = String(legendData.id)
    const sel: ChartSelection = { dim: 'group2', value: groupe }
    const filtre = isSeriesFiltered ? isSeriesFiltered(groupe) : (isHighlighting && isValueInFilter(activeGroupe, groupe))
    // D4 : la légende aussi montre d'abord au doigt. Sur un groupe déjà filtré, aucun bouton qui
    // bascule (le clic souris le retirerait).
    const nom = nomSerie(groupe)
    surGeste({
      valeur: groupe,
      contenu: {
        ...infobulleTaxon(nom),
        color: legendData.color ?? GRAY_COLOR,
        value: data.reduce((somme, d) => somme + ((d[groupe] as number) || 0), 0),
        unit: 'observation(s)',
        isFiltered: filtre,
      },
      action: filtre
        ? null
        : actionDeGeste({
            valeur: groupe,
            libelle: nom.principal,
            courant: activeGroupe,
            multiple: estMultiple('group2'),
            rejouer: () => onSelectGroupe!(sel),
          }),
      direct: () => onSelectGroupe!(sel),
    })
  }, [isLegendFilterable, onSelectGroupe, isSeriesFiltered, isHighlighting, activeGroupe, data, estMultiple, surGeste])

  // backlog-mobile-3 (D1) — mono-série sans geste de légende : ni légende, ni sa réserve de marge.
  const legende = legendeSeries({
    nbSeries: keys.length,
    geste: isLegendFilterable,
    reserve: { cote: 'right', avec: STREAM_MARGINS[mode].right, sans: 20 },
    legende: {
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
      onClick: isLegendFilterable ? handleLegendClick : undefined,
      effects: [{ on: 'hover' as const, style: { itemOpacity: 1 } }],
    },
  })
  const margin = resolveMargin(STREAM_MARGINS, mode, legende.marge)

  // ⚠️ D5 : l'abscisse du clic se convertit avec la marge RÉSOLUE, jamais `STREAM_MARGINS[mode]`.
  // La légende retirée rend 160 px au tracé : lire la table brute ferait tomber le clic sur la
  // mauvaise année (ou hors tracé), sans erreur.
  const handleYearClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isYearFilterable || !containerRef.current || years.length === 0) return
    const rect = containerRef.current.getBoundingClientRect()
    const mouseX = e.clientX - rect.left - margin.left
    const chartWidth = rect.width - margin.left - margin.right
    if (chartWidth <= 0 || mouseX < 0 || mouseX > chartWidth) return
    const idx = Math.round((mouseX / chartWidth) * (years.length - 1))
    const year = years[Math.max(0, Math.min(idx, years.length - 1))]
    const ligne = data[years.indexOf(year)]
    surSelection({
      sel: { dim: 'annee', value: year },
      contenu: {
        color: chartRamp[chartRamp.length - 1] ?? GRAY_COLOR,
        label: String(year),
        value: ligne ? keys.reduce((somme, k) => somme + ((ligne[k] as number) || 0), 0) : 0,
        unit: 'observation(s)',
        isFiltered: highlightedSet.has(year),
      },
      onSelect: onSelectYear!,
    })
  }, [isYearFilterable, years, onSelectYear, margin.left, margin.right, data, keys, chartRamp, highlightedSet, surSelection])

  const StackTooltip = useCallback(({ slice }: { slice: { index: number; stack: any[] } }) => {
    // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
    if (auDoigt(isYearFilterable)) return null
    const year = years[slice.index]
    const total = slice.stack.reduce((sum: number, s: any) => sum + s.value, 0)
    const sorted = [...slice.stack].sort((a: any, b: any) => b.value - a.value).filter((s: any) => s.value > 0)
    const firstColor = sorted[0]?.color ?? chartRamp[0]
    const p = tooltipPalette(firstColor)
    return (
      <div
        className="bg-white/90 backdrop-blur-md rounded-lg p-4 text-sm shadow-xl min-w-[240px]"
        style={{ border: `1px solid ${p.border}` }}
      >
        <div className="font-semibold mb-2" style={{ color: p.title }}>{year}</div>
        <div className="space-y-1">
          {sorted.map((s) => (
            <div key={String(s.layerId)} className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: s.color, border: `1px solid ${p.border}` }}
                />
                <span style={{ color: p.value }}>{s.layerLabel || s.layerId}</span>
              </div>
              <span className="font-medium" style={{ color: p.title }}>
                {formatNumberFull(s.value)}
              </span>
            </div>
          ))}
        </div>
        {sorted.length > 1 && (
          <div
            className="mt-2 pt-2 flex justify-between text-xs font-medium"
            style={{ borderTop: `1px solid ${p.divider}`, color: p.hint }}
          >
            <span>Total</span>
            <span>{formatNumberFull(total)}</span>
          </div>
        )}
        {(isLegendFilterable || isYearFilterable) && (
          <div className="text-xs pt-2 mt-2" style={{ borderTop: `1px solid ${p.divider}`, color: p.hint }}>
            {[
              isLegendFilterable ? 'Cliquez sur la légende pour explorer' : null,
              isYearFilterable ? 'Cliquez sur le graphique pour filtrer par année' : null,
            ].filter(Boolean).join(' • ')}
          </div>
        )}
      </div>
    )
  }, [years, chartRamp, isLegendFilterable, isYearFilterable, auDoigt])

  // Custom layer : bande verticale sur les années surlignées (overlay PUR, jamais filtrant).
  const YearHighlightLayer = useCallback(({ xScale, yScale }: any) => {
    if (highlightedSet.size === 0 || !xScale || !yScale) return null
    const yRange = (yScale as any).range() as number[]
    const chartHeight = Math.max(...yRange)
    return (
      <g>
        {Array.from(highlightedSet).map(year => {
          const idx = years.indexOf(year)
          if (idx === -1) return null
          const x = (xScale as any)(idx) as number
          return (
            <rect
              key={year}
              x={x - 20}
              y={0}
              width={40}
              height={chartHeight}
              fill="rgba(255, 255, 255, 0.22)"
              stroke="rgba(255, 255, 255, 0.65)"
              strokeWidth={1.5}
              style={{ pointerEvents: 'none' }}
            />
          )
        })}
      </g>
    )
  }, [highlightedSet, years])

  // Halo de l'année étiquetée (au doigt) : un cadre sur la bande de l'année, au tableau de bord.
  const anneeEtiquetee = mode === 'dashboard' && typeof valeurEtiquetee === 'number' ? valeurEtiquetee : null
  const HaloLayer = useCallback(({ xScale, yScale }: any) => {
    const idx = anneeEtiquetee === null ? -1 : years.indexOf(anneeEtiquetee)
    if (idx === -1 || !xScale || !yScale) return null
    const hauteur = Math.max(...((yScale as any).range() as number[]))
    return <HaloCadre x={(xScale as any)(idx) - 20} y={0} width={40} height={hauteur} />
  }, [anneeEtiquetee, years])

  if (data.length === 0 || keys.length === 0) {
    return <NoDataAnimation message="Aucune donnée d'évolution disponible" />
  }

  const hasComparison =
    !!comparisonSeriesValues && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  return (
    <div className="h-full flex flex-col" {...etiquette.racineProps}>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- pointage continu sur le tracé (l'année sous le pointeur), comme le clic des autres graphiques Nivo ; au clavier, les mêmes chiffres se lisent dans la vue Tableau du graphique */}
      <div
        ref={containerRef}
        className={`flex-1 ${isYearFilterable ? 'cursor-crosshair' : ''}`}
        onClick={isYearFilterable ? handleYearClick : undefined}
      >
        <ResponsiveStream
          data={data}
          keys={keys}
          // Le libellé d'une série (légende, `layerLabel` de l'infobulle empilée) : son nom français.
          label={(layer) => nomSerie(String(layer.id)).principal}
          margin={margin}
          axisTop={null}
          axisRight={null}
          axisBottom={{
            tickSize: 5,
            tickPadding: 5,
            tickRotation: -45,
            format: (i: number) => years[i] ?? i,
          }}
          axisLeft={{
            tickSize: 5,
            tickPadding: 5,
            tickRotation: 0,
            format: (v: number) => Number.isInteger(v) ? String(v) : '',
            legend: 'Nombre d\'observations',
            legendOffset: -45,
            legendPosition: 'middle',
          }}
          offsetType="none"
          colors={colors}
          fillOpacity={0.85}
          borderColor={{ theme: 'background' }}
          borderWidth={1}
          animate={!prefersReducedMotion}
          motionConfig="gentle"
          enableGridX={true}
          enableGridY={true}
          layers={['grid', 'axes', 'layers', YearHighlightLayer, HaloLayer, 'slices', 'dots', 'legends']}
          legends={legende.legends}
          tooltip={({ layer }) => {
            if (auDoigt(isYearFilterable)) return null
            const serieKey = layer.id as string
            let comparisonSum: number | null = null
            if (hasComparison) {
              const ym = comparisonSeriesValues!.get(serieKey)
              comparisonSum = ym ? Array.from(ym.values()).reduce((s, v) => s + v, 0) : null
            }
            return (
              <ChartTooltipContent
                {...infobulleTaxon(nomSerie(serieKey))}
                color={layer.color}
                value={layer.data.reduce((sum, d) => sum + d.value, 0)}
                unit="observation(s)"
                isFiltered={isSeriesFiltered ? isSeriesFiltered(serieKey) : (isHighlighting && isValueInFilter(activeGroupe, serieKey))}
                actions={[
                  isLegendFilterable ? 'Cliquez sur la légende pour explorer' : null,
                  isYearFilterable ? 'Cliquez sur le graphique pour mettre en valeur une année' : null,
                ].filter((a): a is string => a !== null)}
                currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
                comparison={hasComparison ? {
                  value: comparisonSum,
                  territoireLabel: comparisonTerritoireLabel!,
                } : undefined}
              />
            )
          }}
          stackTooltip={StackTooltip}
        />
      </div>
    </div>
  )
}
