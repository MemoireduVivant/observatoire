// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du diagramme radar « Profil biodiversité »
 * (story 18-51, T1 — portage territoire → fiche taxon). Extraite de `RadarComparaison` côté
 * territoire — **rendu identique** en mono-série, **généralisée mono → multi-série** pour la fiche
 * (N polygones = N familles, légende couleur ↔ famille).
 *
 * ⚠️ DISPLAY-ONLY (Δ#1 de la story) : la présentation n'émet AUCUN event (pas de prop `onSelect`,
 * pas de handler de clic filtrant, pas de grisage P6). Le radar territoire ET fiche est purement
 * lecture-seule ; la comparaison territoire vit dans le TOOLTIP (`comparison`), pas dans un 2ᵉ polygone.
 *
 * ⚠️ NORMALISATION EN AMONT (≠ 18-49 où l'échelle hybride vivait DANS la présentation) : la stratégie
 * de normalisation diffère par CONTEXTE (territoire : `AXIS_REF_MAX` fixe ; fiche : per-axe-max sur les
 * familles affichées) → la présentation reçoit des `data` DÉJÀ normalisées [0-100] + les valeurs BRUTES
 * en parallèle (`rawValuesByKey`) pour le tooltip et les labels.
 *
 * Conserve `useChartRenderMode` + `resolveMargin(RADAR_MARGINS)` (layout PUR, contexte de rendu, pas un
 * store), tooltip `ChartTooltipContent` (miroir comparaison territoire), `RawValuesLayer` SVG (valeurs
 * brutes près des points — mono-série SEULEMENT, illisible en multi-série). N'importe AUCUN `useAppStore`/
 * `applyFilterEvent`/store fiche (A.9, verrou anti-singleton).
 */

import { useMemo } from 'react'
import { formatNumberFull } from '@/utils/formatters'
import { ResponsiveRadar } from '@nivo/radar'
import { animated } from '@react-spring/web'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import { legendeSeries } from '@/lib/charts/legendeSeries'
import { nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'

export const RADAR_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 50, right: 80, bottom: 40, left: 80 },
  'export-capture':    { top: 50, right: 80, bottom: 40, left: 80 },
  'export-fullscreen': { top: 30, right: 80, bottom: 40, left: 80 },
}

/** Valeurs BRUTES par clé d'axe (non normalisées) — pour tooltip + labels SVG. */
export type RadarRawValues = Record<string, number>

/** Ligne Nivo radar : 1 par axe, colonnes-clés = séries (valeurs NORMALISÉES [0-100]). */
export interface RadarPresentationDatum extends Record<string, unknown> {
  axe: string
}

/** Comparaison miroir (territoire-only) — valeurs brutes du territoire comparé (tooltip). */
export interface RadarComparison {
  rawValues: RadarRawValues | null
}

export interface RadarComparaisonPresentationProps {
  /** 1 ligne par axe, colonnes = séries, valeurs DÉJÀ normalisées [0-100]. */
  data: RadarPresentationDatum[]
  /** Identifiants des séries (1 = territoire mono-polygone ; N = familles du taxon). */
  keys: string[]
  /** Libellés d'axes (clé d'axe → libellé, `\n` = saut de ligne sur le radar). */
  axisLabels: Record<string, string>
  /** Couleurs par série (1 territoire ; palette stable par famille en fiche). */
  colors: string[]
  /** Valeurs BRUTES par série (`seriesKey` → `{axe: brut}`) — tooltip + labels SVG. */
  rawValuesByKey: Record<string, RadarRawValues>
  /** Affiche les valeurs brutes près des points (mono-série territoire) ; off en multi-série (illisible). */
  showRawValueLabels?: boolean
  /** Affiche la légende couleur ↔ série (fiche multi-famille). */
  enableLegend?: boolean
  /** Comparaison miroir (territoire-only) — branche tooltip ; absent ⇒ pas de comparaison. */
  comparison?: RadarComparison
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function RadarComparaisonPresentation({
  data,
  keys,
  axisLabels,
  colors,
  rawValuesByKey,
  showRawValueLabels = false,
  enableLegend = false,
  comparison,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: RadarComparaisonPresentationProps) {
  const { mode } = useChartRenderMode()

  // Layer SVG : valeurs brutes (non normalisées) près de chaque point — mono-série SEULEMENT.
  // Déclaré avant tout early-return (Rules of Hooks). En multi-série (`!showRawValueLabels`) ⇒ null.
  const rawValuesLayer = useMemo(() => {
    if (!showRawValueLabels || keys.length === 0) return null
    const primaryKey = keys[0]
    const captured = rawValuesByKey[primaryKey]
    if (!captured) return null
    return function RawValuesLayer({ centerX, centerY, radiusScale, angleStep, data: layerData }: any) {
      return (
        <>
          {layerData.map((point: any, i: number) => {
            const angle = i * angleStep - Math.PI / 2
            const normalizedVal = (point[primaryKey] as number) ?? 0
            const r = radiusScale(normalizedVal)
            const unit = point.axe === 'taux_menacees' ? '%' : ''
            const rawVal = captured[point.axe]
            if (rawVal == null) return null
            const labelR = r + 20
            return (
              <text
                key={point.axe}
                x={centerX + Math.cos(angle) * labelR}
                y={centerY + Math.sin(angle) * labelR}
                textAnchor="middle"
                dominantBaseline="central"
                style={{ fontSize: 9, fill: '#374151', fontWeight: 700 }}
              >
                {formatNumberFull(rawVal)}{unit}
              </text>
            )
          })}
        </>
      )
    }
  }, [showRawValueLabels, keys, rawValuesByKey])

  if (keys.length === 0 || data.length === 0) {
    return <NoDataAnimation message="Aucune donnée disponible" />
  }

  // backlog-mobile-3 (D1, D4) — une seule famille : la légende ne distingue rien, elle part. AUCUNE
  // réserve de marge : les 80 px de chaque côté portent les libellés d'axes, les rétrécir les
  // trancherait (contre-exemple de la règle 1bis, `src/lib/fiches/registry.ts`).
  const legende = legendeSeries({
    nbSeries: enableLegend ? keys.length : 0,
    geste: false,
    legende: {
      anchor: 'top-left' as const,
      direction: 'column' as const,
      translateX: -60,
      translateY: -40,
      itemWidth: 110,
      itemHeight: 18,
      itemTextColor: '#4a5568',
      symbolSize: 11,
      symbolShape: 'circle' as const,
      // Série `backlog-noms-fr` (story 4, D4-1) : la légende nomme la série en français (« Piéridés » ;
      // fiche : séries = familles). Nivo fusionne ces entrées par `id` avec les siennes (couleur) ;
      // la clé de série reste le `lb_nom` latin (D-N2). Un code de territoire ressort tel quel.
      data: keys.map((k) => ({ id: k, label: nomAffichableValeur(k).principal })),
    },
  })

  return (
    <div className="h-full">
      <ResponsiveRadar
        data={data as unknown as readonly Record<string, unknown>[]}
        keys={keys}
        indexBy="axe"
        maxValue={100}
        margin={resolveMargin(RADAR_MARGINS, mode)}
        curve="linearClosed"
        borderWidth={2}
        borderColor={{ from: 'color' }}
        gridLevels={5}
        gridShape="circular"
        gridLabelOffset={36}
        enableDots={true}
        dotSize={6}
        dotColor={{ theme: 'background' }}
        dotBorderWidth={2}
        dotBorderColor={{ from: 'color' }}
        enableDotLabel={false}
        layers={['grid', 'layers', 'slices', 'dots', ...(rawValuesLayer ? [rawValuesLayer] : []), 'legends'] as any[]}
        colors={colors}
        fillOpacity={0.25}
        blendMode="multiply"
        animate={true}
        motionConfig="wobbly"
        legends={legende.legends}
        sliceTooltip={({ index, data: sliceData }) => {
          // index = valeur de la clé indexBy ("axe"), ex: "nb_esp".
          const axeKey = String(index)
          const unit = axeKey === 'taux_menacees' ? '%' : ''
          const label = axisLabels[axeKey]?.replace('\n', ' ') ?? axeKey

          // Mono-série (territoire) — tooltip `ChartTooltipContent` AVEC branche comparaison miroir.
          // Couvre aussi une fiche mono-famille (1 polygone) : valeur de la seule famille.
          if (keys.length === 1) {
            const primaryKey = keys[0]
            const raw = rawValuesByKey[primaryKey]?.[axeKey] ?? 0
            const baseColor = sliceData[0]?.color ?? colors[0]
            const hasComparison = !!comparison && !!comparisonTerritoireLabel && !!currentTerritoireLabel
            return (
              <ChartTooltipContent
                color={baseColor}
                label={label}
                value={raw}
                unit={unit}
                currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
                comparison={
                  hasComparison
                    ? {
                        value: comparison!.rawValues ? (comparison!.rawValues[axeKey] ?? null) : null,
                        territoireLabel: comparisonTerritoireLabel!,
                      }
                    : undefined
                }
              />
            )
          }

          // Multi-série (fiche) — liste des familles avec leur valeur BRUTE sur cet axe.
          return (
            <div className="bg-white/90 backdrop-blur-md rounded-lg p-3 text-sm shadow-xl min-w-[200px]">
              <div className="font-semibold mb-2 text-gray-700">{label}</div>
              <div className="space-y-1">
                {sliceData.map((s: { id: string | number; color: string }) => {
                  const raw = rawValuesByKey[String(s.id)]?.[axeKey]
                  return (
                    <div key={String(s.id)} className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 inline-block rounded-full shrink-0"
                        style={{ backgroundColor: s.color }}
                      />
                      <span className="truncate">{nomAffichableValeur(String(s.id)).principal}</span>
                      <span className="ml-auto font-medium">
                        {raw != null ? `${formatNumberFull(raw)}${unit}` : '—'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        }}
        gridLabel={({ id, anchor, animated: anim }) => {
          const label = axisLabels[id as string] ?? String(id)
          const lines = label.split('\n')
          return (
            <animated.g transform={(anim as { transform: string }).transform}>
              {lines.map((line, i) => (
                <text
                  key={i}
                  textAnchor={anchor}
                  dominantBaseline="central"
                  y={i * 14 - ((lines.length - 1) * 14) / 2}
                  style={{ fontSize: 11, fill: '#4a5568', fontWeight: 500 }}
                >
                  {line}
                </text>
              ))}
            </animated.g>
          )
        }}
      />
    </div>
  )
}
