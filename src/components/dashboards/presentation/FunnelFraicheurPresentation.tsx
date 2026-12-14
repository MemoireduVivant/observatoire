// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) de l'entonnoir de fraîcheur des
 * connaissances (story 16-8, T2). Extraite de `FunnelFraicheur` côté territoire —
 * **rendu identique**, découplée du store.
 *
 * Deux consommateurs (A.9) :
 *  - territoire : conteneur `FunnelFraicheur` (cohortes d'**espèces distinctes**,
 *    `metricType='especes'`, cross-filtre via `onSelect`→`applyYearRangeEvent`) ;
 *  - fiche taxon : binding `FicheTaxonCrossFilterBinding` (cohortes d'**observations**
 *    `metricType='observations'`, **display-only** → `onSelect` non fourni).
 *
 * Le **paramètre `metricType`** (A.7) ne pilote QUE le libellé/sémantique d'affichage
 * (unité tooltip, suffixe layer mobile) — JAMAIS le calcul : les 4 cohortes sont
 * fournies déjà calculées en props (`data: FunnelData`) par le conteneur/adaptateur.
 *
 * N'importe AUCUN store / `filterObservations` / hook fiche. La traduction du geste
 * `onSelect: ChartSelection` (dim `freshnessPeriod`) → événement de contexte est faite
 * par le conteneur (territoire) ; la fiche taxon est display-only.
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'une tranche ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME `onSelect`. D6 : la
 * tranche « Historique » RETIRE le filtre temporel, et P3-3 interdit un bouton qui retire ; son
 * étiquette s'ouvre donc comme sur une valeur déjà filtrée (« Déjà filtré », « Voir les filtres »
 * quand la stat a un entonnoir). Une période déjà active aussi : son clic la retire (bascule).
 * Souris et clavier : inchangés. Un halo suit le contour de la tranche étiquetée.
 */

import React, { useMemo, useCallback } from 'react'
import { ResponsiveFunnel, type FunnelCustomLayerProps } from '@nivo/funnel'
import { formatNumberFull } from '@/utils/formatters'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import NoDataAnimation from '@/components/NoDataAnimation'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useIsMobile } from '@/hooks/useIsMobile'
import { getContrastTextColor } from '@/utils/colors'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { actionDeGeste } from '@/lib/responsive/etiquetteTactile'
import { HaloTrace } from './haloEtiquette'
import type { ChartActiveSelection, ChartSelection } from './types'
// FunnelData = forme de données PURE (4 cohortes), pas un type d'événement territoire.
import type { FunnelData } from '@/types'

const GRAY_COLOR = '#d1d5db'
const PERIOD_KEYS = ['hist', '10a', '5a', 'ya'] as const
type PeriodKey = (typeof PERIOD_KEYS)[number]

export type FunnelMetricType = 'especes' | 'observations'

export const FUNNEL_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 20, bottom: 20, left: 20 },
  'export-capture':    { top: 50, right: 20, bottom: 20, left: 20 },
  'export-fullscreen': { top: 30, right: 20, bottom: 20, left: 20 },
}

function getPeriodLabel(id: string): string {
  if (id.startsWith('hist-')) return 'Historique'
  if (id.startsWith('10a-')) return '10 dernières années'
  if (id.startsWith('5a-')) return '5 dernières années'
  if (id.startsWith('ya-')) return 'Cette année'
  return ''
}

function getClickHint(id: string): string {
  if (id.startsWith('hist-')) return 'Cliquez pour réinitialiser le filtre temporel'
  if (id.startsWith('10a-')) return 'Cliquez pour filtrer sur les 10 dernières années'
  if (id.startsWith('5a-')) return 'Cliquez pour filtrer sur les 5 dernières années'
  if (id.startsWith('ya-')) return 'Cliquez pour filtrer sur cette année'
  return ''
}

function getStepKey(id: string): PeriodKey | null {
  if (id.startsWith('hist-')) return 'hist'
  if (id.startsWith('10a-')) return '10a'
  if (id.startsWith('5a-')) return '5a'
  if (id.startsWith('ya-')) return 'ya'
  return null
}

/** Libellés métrique-dépendants (A.7) — affichage seul, jamais le calcul. */
function metricCopy(metricType: FunnelMetricType): { unit: string; mobileSuffix: string } {
  return metricType === 'observations'
    ? { unit: 'observations', mobileSuffix: 'obs.' }
    : { unit: 'espèces', mobileSuffix: 'esp.' }
}

export interface FunnelFraicheurPresentationProps {
  /** Les 4 cohortes déjà calculées (espèces distinctes OU observations selon le conteneur). */
  data: FunnelData
  /** Pilote l'unité d'affichage (A.7) ; défaut `'especes'` = comportement territoire. */
  metricType?: FunnelMetricType
  /** Comptages du territoire comparé par étape (`hist`/`10a`/`5a`/`ya`). Mode comparaison. */
  comparisonStepValues?: Map<string, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  /** Geste émis au clic (période). Absent → funnel **display-only** (affordance off). */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : période active (`hist`/`10a`/`5a`/`ya`) ; grise les tranches hors-sélection. */
  activeSelection?: ChartActiveSelection
}

export default function FunnelFraicheurPresentation({
  data,
  metricType = 'especes',
  comparisonStepValues,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
  onSelect,
  activeSelection,
}: FunnelFraicheurPresentationProps) {
  const { mode } = useChartRenderMode()
  // Story 28-1.4 (D6) — le gabarit vient du hook commun, jamais d'un `matchMedia` local.
  // ⚠️ Le littéral qui vivait ici était `(max-width: 768px)`, cinquième seuil du dépôt et
  // le seul qui vécût DANS un graphique : un quatrième gabarit clandestin, que rien ne
  // testait. La sémantique voulue est « écran étroit » ⇒ `petit` (< 640px), la valeur
  // qu'a déjà `useIsMobile` partout ailleurs. Le repli de rendu bascule donc désormais
  // entre 640 et 768 : c'est la correction, pas une régression.
  const isMobile = useIsMobile()
  const chartRamp = useChartRamp()
  const isFilterable = !!onSelect
  const copy = metricCopy(metricType)

  const activePeriod = (activeSelection?.value ?? null) as string | null
  const etiquette = useEtiquetteTactile(activePeriod)
  const { auDoigt, surGeste, valeurEtiquetee } = etiquette

  const handlePartClick = useCallback((part: { data: { id: string; value: number }; color: string }) => {
    if (!onSelect) return
    const id = String(part.data.id)
    const step = getStepKey(id)
    if (!step) return
    const sel: ChartSelection = { dim: 'freshnessPeriod', value: step }
    const libelle = getPeriodLabel(id)
    surGeste({
      valeur: step,
      contenu: { color: part.color, label: libelle, value: part.data.value, unit: copy.unit, isFiltered: activePeriod === step },
      // D6 : « Historique » retire le filtre ; une période active aussi (bascule). Aucun bouton alors.
      action: step === 'hist'
        ? null
        : actionDeGeste({ valeur: step, libelle, courant: activePeriod, multiple: false, rejouer: () => onSelect(sel) }),
      // « Historique » n'est pas un filtre posé : le bandeau lit, il ne dit pas « Déjà filtré ».
      lecture: step === 'hist',
      direct: () => onSelect(sel),
    })
  }, [onSelect, activePeriod, copy.unit, surGeste])

  const nivoData = useMemo(() => {
    return [
      { id: `hist-${data.total_historique}`, value: data.total_historique, label: `Historique (${formatNumberFull(data.total_historique)})` },
      { id: `10a-${data.depuis_10_ans}`, value: data.depuis_10_ans, label: `10 dernières années (${formatNumberFull(data.depuis_10_ans)})` },
      { id: `5a-${data.depuis_5_ans}`, value: data.depuis_5_ans, label: `5 dernières années (${formatNumberFull(data.depuis_5_ans)})` },
      { id: `ya-${data.cette_annee}`, value: data.cette_annee, label: `Cette année (${formatNumberFull(data.cette_annee)})` },
    ]
  }, [data])

  const funnelBaseColors = useMemo(() => {
    const base = chartRamp[0] ?? '#2d5016'
    return [base, `${base}CC`, `${base}88`, `${base}44`]
  }, [chartRamp])

  // Highlight-filter : grisé des tranches non sélectionnées
  const funnelColors = useMemo(() => {
    if (!activePeriod) return funnelBaseColors
    return PERIOD_KEYS.map((key, i) =>
      key === activePeriod ? funnelBaseColors[i] : GRAY_COLOR
    )
  }, [funnelBaseColors, activePeriod])

  const hasComparison = !!comparisonStepValues && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const tooltipRenderer = useCallback(
    ({ part }: { part: { data: { id: string; value: number; label: string }; color: string } }) => {
      // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
      if (auDoigt(isFilterable)) return null
      const value = part.data.value
      const id = part.data.id
      const periodLabel = getPeriodLabel(id)
      const stepKey = getStepKey(id)

      let retention: string | null = null
      if (id.startsWith('10a-')) {
        const pct = data.total_historique > 0
          ? Math.round((data.depuis_10_ans / data.total_historique) * 100)
          : 0
        retention = `${pct} % de rétention`
      } else if (id.startsWith('5a-')) {
        const pct = data.depuis_10_ans > 0
          ? Math.round((data.depuis_5_ans / data.depuis_10_ans) * 100)
          : 0
        retention = `${pct} % de rétention`
      } else if (id.startsWith('ya-')) {
        const pct = data.depuis_5_ans > 0
          ? Math.round((data.cette_annee / data.depuis_5_ans) * 100)
          : 0
        retention = `${pct} % de rétention`
      }

      // En mode comparaison, préfixer la rétention avec le label courant : sinon le naturaliste
      // peut lire "65 % de rétention" comme s'appliquant au compte miroir affiché juste à côté.
      if (retention && hasComparison && currentTerritoireLabel) {
        retention = `${retention} ← ${currentTerritoireLabel}`
      }

      const compValue: number | null = (hasComparison && stepKey)
        ? (comparisonStepValues!.get(stepKey) ?? null)
        : null
      const actions: string[] = []
      if (retention) actions.push(retention)
      if (isFilterable) {
        const hint = getClickHint(id)
        if (hint) actions.push(hint)
      }

      return (
        <ChartTooltipContent
          color={part.color}
          label={periodLabel || part.data.label}
          value={value}
          unit={copy.unit}
          actions={actions.length > 0 ? actions : undefined}
          currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
          comparison={hasComparison ? {
            value: compValue,
            territoireLabel: comparisonTerritoireLabel!,
          } : undefined}
        />
      )
    },
    [data, hasComparison, comparisonStepValues, currentTerritoireLabel, comparisonTerritoireLabel, copy.unit, isFilterable, auDoigt]
  )

  // Halo de la tranche étiquetée (au doigt) : le contour de son polygone, au tableau de bord.
  const haloLayer = useCallback(
    ({ parts }: FunnelCustomLayerProps<{ id: string; value: number; label: string }>) => {
      if (mode !== 'dashboard' || valeurEtiquetee === null) return null
      const cible = parts.find((p) => getStepKey(String(p.data.id)) === valeurEtiquetee)
      if (!cible || cible.points.length === 0) return null
      const d = `M${cible.points.map((pt) => `${pt.x},${pt.y}`).join('L')}Z`
      return <HaloTrace d={d} />
    },
    [mode, valeurEtiquetee],
  )

  // Layer mobile : affiche valeur + rétention directement sur chaque segment (pas de hover sur mobile)
  const mobileLabelsLayer = useCallback(
    ({ parts }: FunnelCustomLayerProps<{ id: string; value: number; label: string }>) => {
      return (
        <g>
          {parts.map((part) => {
            const id = String(part.data.id)
            let retentionPct = '100 %'
            if (id.startsWith('10a-') && data.total_historique > 0) {
              retentionPct = `${Math.round((data.depuis_10_ans / data.total_historique) * 100)} %`
            } else if (id.startsWith('5a-') && data.depuis_10_ans > 0) {
              retentionPct = `${Math.round((data.depuis_5_ans / data.depuis_10_ans) * 100)} %`
            } else if (id.startsWith('ya-') && data.depuis_5_ans > 0) {
              retentionPct = `${Math.round((data.cette_annee / data.depuis_5_ans) * 100)} %`
            }
            return (
              <text
                key={id}
                x={part.x}
                y={part.y}
                textAnchor="middle"
                dominantBaseline="central"
                fill={part.labelColor}
                fontSize={11}
                style={{ pointerEvents: 'none' }}
              >
                {`${formatNumberFull(part.data.value)} ${copy.mobileSuffix} · ${retentionPct}`}
              </text>
            )
          })}
        </g>
      )
    },
    [data, copy.mobileSuffix]
  )

  if (data.total_historique === 0) {
    return <NoDataAnimation message="Aucune donnée de fraîcheur disponible" />
  }

  return (
    <div className="h-full flex flex-col" {...etiquette.racineProps}>
      {/* Pas de main sur tout le conteneur, marges comprises (backlog-cliquables-4, D4-2) : le
          curseur suit la part survolée. */}
      <div className="flex-1">
        <ResponsiveFunnel
          data={nivoData}
          margin={resolveMargin(FUNNEL_MARGINS, mode)}
          shapeBlending={0.66}
          spacing={4}
          colors={funnelColors}
          borderWidth={1}
          borderOpacity={0.5}
          enableBeforeSeparators={false}
          enableAfterSeparators={false}
          isInteractive={true}
          onClick={isFilterable ? handlePartClick : undefined}
          onMouseEnter={(part, evenement) => surEntreeDatum(evenement, isFilterable && !!getStepKey(String(part.data.id)))}
          onMouseLeave={(_part, evenement) => surSortieDatum(evenement)}
          layers={isMobile
            ? ['separators', 'parts', mobileLabelsLayer, haloLayer, 'annotations']
            // Hors mobile, les couches par défaut de `@nivo/funnel` (étiquettes comprises), plus le halo.
            : ['separators', 'parts', haloLayer, 'labels', 'annotations']}
          tooltip={tooltipRenderer}
          labelColor={(part) => getContrastTextColor(part.color)}
        />
      </div>
    </div>
  )
}
