// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du treemap PLAT des statuts réglementaires
 * (story 16-5, T2). Extraite de `StatusTreemap` côté territoire — **rendu identique**,
 * découplée du store.
 *
 * ⚠️ Treemap **plat** (proportion de statuts), distinct du `treemapTaxo` hiérarchique
 * (16-6). Conserve `useChartRamp`/`useStableColors`/`useChartRenderMode`. N'importe AUCUN
 * store / `filterObservations` / `applyFilterEvent`.
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un rectangle de statut ouvre une
 * étiquette (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME `onSelect`.
 * Souris et clavier : inchangés. Un halo entoure le rectangle étiqueté.
 */

import { useMemo } from 'react'
import { ResponsiveTreeMap } from '@nivo/treemap'
import type { CustomLayerProps, CustomSvgLayer, LayerId } from '@nivo/treemap'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { isValueInFilter } from '@/utils/filterHelpers'
import { getContrastTextColor } from '@/utils/colors'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloCadre } from './haloEtiquette'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import type { ChartActiveSelection, ChartSelection } from './types'

const GRAY_COLOR = '#d1d5db'

export interface StatusTreemapNode {
  id: string
  value: number
  children?: StatusTreemapNode[]
}

/** Couche `@nivo/treemap` : cadre autour du rectangle du statut étiqueté. */
function coucheHaloStatut(valeur: string | number): CustomSvgLayer<StatusTreemapNode> {
  return function HaloEtiquette({ nodes }: CustomLayerProps<StatusTreemapNode>) {
    const cible = nodes.find((n) => String(n.id) === String(valeur))
    if (!cible) return null
    return <HaloCadre x={cible.x} y={cible.y} width={cible.width} height={cible.height} />
  }
}

export const STATUS_TREEMAP_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 10, bottom: 10, left: 10 },
  'export-capture':    { top: 10, right: 10, bottom: 10, left: 10 },
  'export-fullscreen': { top: 20, right: 10, bottom: 10, left: 10 },
}

export interface StatusTreemapPresentationProps {
  /** Arbre plat : racine `Statuts Réglementaires` + 1 enfant par statut. */
  data: StatusTreemapNode | null
  /** Geste émis au clic statut (`statutReglementaire`). `noop` par défaut. */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : statut(s) réglementaire(s) sélectionné(s). */
  activeSelection?: ChartActiveSelection
  /** Handlers hover croisé (construits par le conteneur). */
  onNodeMouseEnter?: (value: string) => void
  onNodeMouseLeave?: () => void
}

/** Les nœuds racine regroupent, ils ne filtrent pas : le prédicat du clic et du curseur. */
const estStatut = (id: string | number) => id !== 'root' && id !== 'Statuts réglementaires'

export default function StatusTreemapPresentation({
  data,
  onSelect,
  activeSelection,
  onNodeMouseEnter,
  onNodeMouseLeave,
}: StatusTreemapPresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect

  const activeValue = activeSelection?.value ?? null
  const etiquette = useEtiquetteTactile(activeValue)
  const valeurEtiquetee = etiquette.valeurEtiquetee
  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const layers = useMemo<(LayerId | CustomSvgLayer<StatusTreemapNode>)[]>(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      ? ['nodes', coucheHaloStatut(valeurEtiquetee)]
      : ['nodes'],
    [mode, valeurEtiquetee],
  )

  const statutNames = useMemo(() => data?.children?.map(c => c.id) || [], [data])
  const stableColors = useStableColors(statutNames, 'statut', chartRamp)
  const isHighlighting = activeValue !== null

  const statutColors = useMemo(() => {
    if (!isHighlighting) return stableColors
    return (node: any) => {
      if (!isValueInFilter(activeValue, node.id)) return GRAY_COLOR
      const idx = statutNames.indexOf(node.id)
      return stableColors[idx] || GRAY_COLOR
    }
  }, [isHighlighting, activeValue, stableColors, statutNames])

  if (!data || !data.children || data.children.length === 0) {
    return <NoDataAnimation message="Aucune donnée de statut réglementaire disponible" />
  }

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (statut: string, value: number, color: string): Omit<ChartTooltipContentProps, 'actions'> => ({
    color,
    label: statut,
    value,
    unit: 'espèces',
    isFiltered: isValueInFilter(activeValue, statut),
  })

  return (
    <div className="h-full" {...etiquette.racineProps}>
    <ResponsiveTreeMap
      data={data}
      identity="id"
      value="value"
      margin={resolveMargin(STATUS_TREEMAP_MARGINS, mode)}
      labelSkipSize={12}
      labelTextColor={(node) => getContrastTextColor(node.color)}
      parentLabelPosition="left"
      parentLabelSize={0}
      parentLabelTextColor="transparent"
      borderColor={{
        from: 'color',
        modifiers: [
          ['darker', 0.1]
        ]
      }}
      colors={statutColors}
      animate={true}
      motionConfig="gentle"
      layers={layers}
      tooltip={({ node }) => {
        // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
        if (etiquette.auDoigt(isFilterable)) return null
        if (node.id === 'root' || node.id === 'Statuts réglementaires') return <div></div>

        return (
          <ChartTooltipContent
            {...contenuDe(node.id as string, node.value, node.color)}
            actions={isFilterable ? ['Cliquez pour filtrer par statut'] : undefined}
          />
        )
      }}
      onClick={isFilterable
        ? (node) => {
            if (!estStatut(node.id)) return
            const statut = node.id as string
            etiquette.surSelection({
              sel: { dim: 'statutReglementaire', value: statut },
              contenu: contenuDe(statut, node.value, node.color),
              onSelect: onSelect!,
            })
          }
        : undefined}
      onMouseEnter={(node, evenement) => {
        // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4).
        surEntreeDatum(evenement, isFilterable && estStatut(node.id))
        if (estStatut(node.id)) onNodeMouseEnter?.(node.id as string)
      }}
      onMouseLeave={(_node, evenement) => {
        surSortieDatum(evenement)
        onNodeMouseLeave?.()
      }}
    />
    </div>
  )
}
