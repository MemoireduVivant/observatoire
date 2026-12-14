// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du waffle des statuts de conservation
 * (liste rouge), story 16-5, T2. Extraite de `WaffleStatutsConservation` côté
 * territoire — **rendu identique**, découplée du store. Préserve le mode comparaison
 * (tooltip via `comparisonValues` + labels) verrouillé par le test existant.
 *
 * Couleurs : palette LR (`couleurCategorieLR`), la même que « Statuts listes rouges », jamais la
 * rampe générique (bug 2026-10-02). Conserve `useChartRenderMode`. N'importe AUCUN store
 * / `filterObservations` / `applyFilterEvent`.
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'une cellule, ou d'une entrée de la
 * légende (D4), ouvre une étiquette (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue
 * le MÊME `onSelect`. Souris et clavier : inchangés. Une catégorie occupe plusieurs cellules : le
 * halo suit le contour de TOUTES ses cellules (les polygones que Nivo calcule pour ses zones de
 * survol), pas une seule.
 */

import { useMemo } from 'react'
import { ResponsiveWaffle } from '@nivo/waffle'
import type { CustomLayerProps, WaffleSvgLayer } from '@nivo/waffle'
import { isValueInFilter } from '@/utils/filterHelpers'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { couleurCategorieLR } from '@/utils/lrMapping'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloTrace } from './haloEtiquette'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import type { ChartActiveSelection, ChartSelection } from './types'

// Story `backlog-a11y-quinn-trous-v010` (AC3) : gray-400 (#9ca3af) pour WCAG AA sur le
// tooltip cellule grisée.
const GRAY_COLOR = '#9ca3af'

export interface WaffleStatutItem {
  id: string
  label: string
  value: number
}

export const WAFFLE_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 10, bottom: 10, left: 10 },
  'export-capture':    { top: 30, right: 10, bottom: 10, left: 10 },
  'export-fullscreen': { top: 20, right: 10, bottom: 10, left: 10 },
}

type DatumGaufre = WaffleStatutItem & { color: string }

/** Polygones Nivo (`[x, y][]`) en un seul tracé SVG : un sous-chemin fermé par bloc de cellules. */
function cheminPolygones(polygones: readonly (readonly (readonly [number, number])[])[]): string {
  return polygones
    .filter((p) => p.length > 0)
    .map((p) => `M${p.map(([x, y]) => `${x},${y}`).join('L')}Z`)
    .join('')
}

/** Halo de la catégorie étiquetée : le contour de ses cellules, qu'elles fassent un bloc ou deux. */
function coucheHaloCategorie(valeur: string | number) {
  return function HaloEtiquette({ computedData }: CustomLayerProps<DatumGaufre>) {
    const cible = computedData.find((d) => String(d.id) === String(valeur))
    const d = cible ? cheminPolygones(cible.polygons) : ''
    return d ? <HaloTrace d={d} /> : null
  }
}

export interface WaffleStatutsConservationPresentationProps {
  /** Items finaux (catégorie LR × nb espèces), triés. */
  data: WaffleStatutItem[]
  /** Total d'espèces (échelle du waffle 10×10). */
  total: number
  /** Geste émis au clic cellule/légende (`redListCategory`). `noop` par défaut. */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : catégorie(s) LR sélectionnée(s). */
  activeSelection?: ChartActiveSelection
  /** Valeurs du territoire comparé par catégorie LR, pour le tooltip. */
  comparisonValues?: Map<string, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function WaffleStatutsConservationPresentation({
  data,
  total,
  onSelect,
  activeSelection,
  comparisonValues,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: WaffleStatutsConservationPresentationProps) {
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect

  const activeValue = activeSelection?.value ?? null
  const isHighlighting = activeValue !== null
  const etiquette = useEtiquetteTactile(activeValue)
  const valeurEtiquetee = etiquette.valeurEtiquetee

  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const layers = useMemo<WaffleSvgLayer<DatumGaufre>[]>(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      ? ['cells', 'areas', coucheHaloCategorie(valeurEtiquetee), 'legends']
      : ['cells', 'areas', 'legends'],
    [mode, valeurEtiquetee],
  )

  const coloredWaffleData = useMemo(() =>
    data.map(d => ({
      ...d,
      color: isHighlighting && !isValueInFilter(activeValue, d.id)
        ? GRAY_COLOR
        : couleurCategorieLR(d.id),
    })),
    [data, isHighlighting, activeValue]
  )

  const hasComparison = !!comparisonValues && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  if (!data.length || total === 0) {
    return <NoDataAnimation message="Aucun statut liste rouge disponible" portee="territoire" />
  }

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (lrLabel: string, value: number, color: string): Omit<ChartTooltipContentProps, 'actions'> => {
    const compValue: number | null = hasComparison
      ? (comparisonValues!.get(lrLabel) ?? null)
      : null
    return {
      color,
      label: lrLabel,
      value,
      unit: 'espèce(s)',
      squareDot: true,
      isFiltered: isValueInFilter(activeValue, lrLabel),
      currentTerritoireLabel: hasComparison ? currentTerritoireLabel : undefined,
      comparison: hasComparison ? {
        value: compValue,
        territoireLabel: comparisonTerritoireLabel!,
      } : undefined,
    }
  }

  return (
    <div className="flex flex-col items-center w-full h-full gap-3" {...etiquette.racineProps}>
      <div className="w-full flex-1 min-h-0">
        <ResponsiveWaffle
          data={coloredWaffleData}
          total={total}
          rows={10}
          columns={10}
          padding={2}
          valueFormat=".0f"
          colors={(d) => (d as unknown as { color: string }).color}
          borderRadius={2}
          fillDirection="top"
          margin={resolveMargin(WAFFLE_MARGINS, mode)}
          layers={layers}
          tooltip={({ data: cell }) => {
            // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
            if (etiquette.auDoigt(isFilterable)) return null
            return (
              <ChartTooltipContent
                {...contenuDe(cell.id as string, cell.value, (cell as unknown as { color: string }).color)}
                actions={isFilterable ? ['Cliquez pour filtrer par statut'] : []}
              />
            )
          }}
          // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : toute cellule filtre.
          onMouseEnter={(_datum, evenement) => surEntreeDatum(evenement, isFilterable)}
          onMouseLeave={(_datum, evenement) => surSortieDatum(evenement)}
          onClick={isFilterable
            ? (datum) => etiquette.surSelection({
                sel: { dim: 'redListCategory', value: datum.id as string },
                contenu: contenuDe(datum.id as string, datum.value, (datum as unknown as { color: string }).color),
                onSelect: onSelect!,
              })
            : undefined}
        />
      </div>
      {/* Légende personnalisée en grille sous le waffle */}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-2 pb-1">
        {coloredWaffleData.map((item) => (
          isFilterable ? (
            <button
              key={item.id}
              className="flex items-center gap-1.5 text-xs text-gray-600 hover:text-gray-900 cursor-pointer"
              // D4 : l'entrée de légende passe aussi en deux temps au doigt, même bouton.
              onClick={() => etiquette.surSelection({
                sel: { dim: 'redListCategory', value: item.id },
                contenu: contenuDe(item.id, item.value, item.color),
                onSelect: onSelect!,
              })}
            >
              <span className="inline-block w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
              <span>{item.label}</span>
            </button>
          ) : (
            <span
              key={item.id}
              className="flex items-center gap-1.5 text-xs text-gray-600"
            >
              <span className="inline-block w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
              <span>{item.label}</span>
            </span>
          )
        ))}
      </div>
    </div>
  )
}
