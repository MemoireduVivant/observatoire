// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du nuage « RICHESSE vs ABONDANCE » — une famille = un
 * point (X = richesse / nb espèces distinctes, Y = abondance / nb obs via échelle hybride lin/log)
 * (story 18-49, T1 — portage territoire → fiche taxon). Extraite de `ScatterRichesseAbondance`
 * côté territoire — **rendu identique**, découplée du store. Reçoit ses points **déjà projetés**
 * (`ScatterRichessePoint[]`, valeurs BRUTES) ; l'échelle hybride (`yTransform`/`yInverse`/ticks)
 * est une affaire de PRÉSENTATION → portée ICI (le sélecteur pur reste sur valeurs brutes).
 *
 * Conserve `useChartRamp`/`useStableColors` (couleurs stables par famille — hooks de CONTEXTE
 * couleur, jamais le singleton territoire), `useComparisonScale` (échelles partagées en mode
 * comparaison côte-à-côte ; hors provider ⇒ `undefined` ⇒ 'auto', donc inerte en fiche),
 * `useChartRenderMode` + `resolveMargin(SCATTER_MARGINS)` — layout PUR. N'importe AUCUN
 * `useAppStore`/`applyFilterEvent` (A.9, verrou anti-singleton).
 *
 * Le geste de clic émet un `ChartSelection` neutre `{ dim:'famille', value }` ; la traduction en
 * événement de contexte est faite par le CONTENEUR (territoire → `applyFilterEvent` sur
 * `selectedFamille` ; fiche → `chartSelectionToFicheFilterEvent` → axe `taxo`). Grisage P6 via
 * `activeFamille` (les points hors-sélection sont grisés). `isFilterable = !!onSelect` (lecture
 * seule verbatim en mode dégradé volume ⇒ pas d'action tooltip ni de clic).
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un point ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME `onSelect`. Souris et
 * clavier : inchangés. Un halo entoure le point étiqueté.
 */

import { useCallback, useMemo } from 'react'
import { ResponsiveScatterPlot } from '@nivo/scatterplot'
import type { ScatterPlotCustomSvgLayer, ScatterPlotLayerId } from '@nivo/scatterplot'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { infobulleTaxon, nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import { isValueInFilter } from '@/utils/filterHelpers'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { generateCategoricalColors } from '@/utils/colors'
import { useComparisonScale } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMax } from '@/lib/comparisonScaleFallback'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloCercle } from './haloEtiquette'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import type { ChartSelection } from './types'

const GRAY_COLOR = '#d1d5db'

// Échelle hybride : linéaire 0–200, puis logarithmique au-dessus (affaire de PRÉSENTATION ;
// le sélecteur pur `scatterRichesseFromRows` porte les valeurs BRUTES).
const Y_BREAK = 200
const Y_LOG_K = 120 // unités d'affichage par décade log au-dessus de Y_BREAK

const yTransform = (y: number): number => {
  if (y <= Y_BREAK) return y
  return Y_BREAK + Math.log10(y / Y_BREAK) * Y_LOG_K
}

const yInverse = (t: number): number => {
  if (t <= Y_BREAK) return Math.round(t)
  return Math.round(Y_BREAK * Math.pow(10, (t - Y_BREAK) / Y_LOG_K))
}

const Y_TICK_ORIGINALS = [0, 50, 100, 150, 200, 300, 500, 1000]
const Y_TICK_VALUES = Y_TICK_ORIGINALS.map(yTransform)

export const SCATTER_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 30, bottom: 65, left: 80 },
  'export-capture':    { top: 15, right: 30, bottom: 65, left: 80 },
  'export-fullscreen': { top: 30, right: 30, bottom: 65, left: 80 },
}

/** Point déjà PROJETÉ (valeurs brutes) : une famille = un point. X = richesse, Y = abondance. */
export type ScatterRichessePoint = { id: string; richesse: number; nbObs: number; groupe: string }

/** Comparaison (territoire-only) : nb_obs par famille du territoire comparé — tooltip miroir. */
export interface ScatterRichesseComparison {
  /** `Map<famille, nb_obs>` côté territoire comparé (lookup O(1) pour la branche tooltip). */
  valueMap: Map<string, number>
}

export interface ScatterRichesseAbondancePresentationProps {
  /** Points déjà projetés (1 par famille), valeurs brutes — l'échelle hybride est appliquée ici. */
  points: ScatterRichessePoint[]
  /** Geste émis au clic point — `{ dim:'famille', value }`. `undefined` ⇒ lecture seule (verbatim). */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage P6 : famille(s) sélectionnée(s) — grise les points hors-sélection. */
  activeFamille?: string | number | Array<string | number> | null
  /** Comparaison (territoire-only) — tooltip miroir. Absent ⇒ pas de branche comparison. */
  comparison?: ScatterRichesseComparison
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

// Une série = une famille (un seul point), groupe en métadonnée pour le tooltip.
type ScatterPoint = { x: number; y: number; originalY: number; groupe: string }
type ScatterSerie = { id: string; data: ScatterPoint[] }

/** Halo du point étiqueté : un anneau autour du nœud de la famille (`serieId`). */
function coucheHaloPoint(valeur: string | number): ScatterPlotCustomSvgLayer<ScatterPoint> {
  return function HaloEtiquette({ nodes }) {
    const cible = nodes.find((n) => String(n.serieId) === String(valeur))
    if (!cible) return null
    return <HaloCercle cx={cible.x} cy={cible.y} r={cible.size / 2} />
  }
}

export default function ScatterRichesseAbondancePresentation({
  points,
  onSelect,
  activeFamille = null,
  comparison,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: ScatterRichesseAbondancePresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect
  const isHighlighting = activeFamille !== null && activeFamille !== undefined
  const etiquette = useEtiquetteTactile(activeFamille)
  const { auDoigt, valeurEtiquetee } = etiquette

  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const layers = useMemo<(ScatterPlotLayerId | ScatterPlotCustomSvgLayer<ScatterPoint>)[]>(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      ? ['grid', 'axes', 'nodes', coucheHaloPoint(valeurEtiquetee), 'markers', 'mesh', 'legends', 'annotations']
      : ['grid', 'axes', 'nodes', 'markers', 'mesh', 'legends', 'annotations'],
    [mode, valeurEtiquetee],
  )

  // Projection brute → série Nivo (1 point/famille), échelle hybride appliquée ICI.
  const data = useMemo<ScatterSerie[]>(
    () =>
      points.map((p) => ({
        id: p.id,
        data: [{ x: p.richesse, y: yTransform(p.nbObs), originalY: p.nbObs, groupe: p.groupe }],
      })),
    [points],
  )

  const localXMax = useMemo(() => {
    if (!data.length) return 0
    return Math.max(...data.flatMap((s) => s.data.map((d) => d.x)))
  }, [data])

  const localYMax = useMemo(() => {
    if (!data.length) return 0
    return Math.max(...data.flatMap((s) => s.data.map((d) => d.y)))
  }, [data])

  const sharedXMax = useComparisonScale('ScatterRichesse_X', localXMax)
  const sharedYMax = useComparisonScale('ScatterRichesse_Y', localYMax)

  const familyNames = useMemo(() => data.map((d) => d.id), [data])
  const stableColors = useStableColors(familyNames, 'famille_categorical', chartRamp, generateCategoricalColors)

  // Highlight-filter : grisé conditionnel des points hors-sélection (P6).
  const colorArray = useMemo(() => {
    if (!isHighlighting) return stableColors
    return familyNames.map((name, idx) => {
      if (!isValueInFilter(activeFamille, name)) return GRAY_COLOR
      return stableColors[idx] || GRAY_COLOR
    })
  }, [isHighlighting, activeFamille, familyNames, stableColors])

  const hasComparison = !!comparison && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = useCallback(
    (node: { data: unknown; color: string; serieId: string | number }): Omit<ChartTooltipContentProps, 'actions'> => {
      // Le clic la calcule aussi, souris comprise : un nœud sans `data` ne doit pas casser le filtre.
      const d = (node.data ?? {}) as ScatterPoint
      const cmp = hasComparison
        ? { value: comparison!.valueMap.get(String(node.serieId)) ?? null, territoireLabel: comparisonTerritoireLabel! }
        : undefined
      // Série `backlog-noms-fr` (story 4, D-N1) : la famille en français, latin en surtitre ; le
      // `serieId` (clic, halo, comparaison) reste le `lb_nom` latin (D-N2).
      return {
        ...infobulleTaxon(nomAffichableTaxon({ rang: 'famille', latin: String(node.serieId) })),
        color: node.color,
        value: d.originalY,
        unit: 'observations',
        context: { key: 'Groupe', value: `${d.groupe} · ${d.x} espèces` },
        currentTerritoireLabel: hasComparison ? currentTerritoireLabel : undefined,
        comparison: cmp,
      }
    },
    [hasComparison, comparison, comparisonTerritoireLabel, currentTerritoireLabel],
  )

  // P11 : tooltip stabilisé via useCallback (référence stable entre renders).
  const tooltip = useCallback(
    ({ node }: { node: { data: unknown; color: string; serieId: string | number } }) => {
      // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
      if (auDoigt(isFilterable)) return null
      return (
        <ChartTooltipContent
          {...contenuDe(node)}
          actions={isFilterable ? ['Cliquez pour filtrer par famille'] : undefined}
        />
      )
    },
    [auDoigt, contenuDe, isFilterable],
  )

  if (data.length === 0) {
    return <NoDataAnimation message="Aucune donnée disponible" />
  }

  return (
    <div className="h-full" {...etiquette.racineProps}>
      <ResponsiveScatterPlot
        data={data as any}
        xScale={{ type: 'linear', min: 0, max: resolveScaleMax(sharedXMax, localXMax) }}
        yScale={{ type: 'linear', min: 0, max: resolveScaleMax(sharedYMax, localYMax) }}
        margin={resolveMargin(SCATTER_MARGINS, mode)}
        colors={colorArray}
        blendMode="normal"
        nodeSize={9}
        axisBottom={{
          tickSize: 5,
          tickPadding: 5,
          tickRotation: 0,
          legend: 'Richesse (nb espèces)',
          legendPosition: 'middle',
          legendOffset: 44,
        }}
        axisLeft={{
          tickSize: 5,
          tickPadding: 5,
          tickRotation: 0,
          tickValues: Y_TICK_VALUES,
          format: (v) => String(yInverse(Number(v))),
          legend: 'Abondance (nb obs)',
          legendPosition: 'middle',
          legendOffset: -64,
        }}
        layers={layers}
        tooltip={tooltip}
        // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : tout point filtre. Sous
        // le mesh, passer d'un point à l'autre n'émet que `onMouseMove` (curseurGraphique.ts).
        onMouseEnter={(_node, evenement) => surEntreeDatum(evenement, isFilterable)}
        onMouseMove={(_node, evenement) => surEntreeDatum(evenement, isFilterable)}
        onMouseLeave={(_node, evenement) => surSortieDatum(evenement)}
        onClick={
          isFilterable
            ? (node) => etiquette.surSelection({
                sel: { dim: 'famille', value: String(node.serieId) },
                libelle: nomAffichableTaxon({ rang: 'famille', latin: String(node.serieId) }).principal,
                contenu: contenuDe(node),
                onSelect: onSelect!,
              })
            : undefined
        }
      />
    </div>
  )
}
