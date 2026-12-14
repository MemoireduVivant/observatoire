// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du « bump » CLASSEMENT DES 10 FAMILLES les plus
 * observées par année (story 18-45, T1 — portage territoire → fiche taxon). Extraite de
 * `BumpFamilles` côté territoire — **rendu identique**, découplée du store. Reçoit ses
 * `BumpFamilleSerie[]` **déjà projetées** (rang par année, top-10, filtre ≥ 2 points).
 *
 * Conserve `useChartRamp`/`useStableColors` (couleurs stables par famille — hooks de CONTEXTE
 * couleur, jamais le singleton territoire), `useChartRenderMode` + la mesure de largeur (override
 * marge `left` compact) — layout PUR. N'importe AUCUN `useAppStore`/`applyFilterEvent` (A.9).
 *
 * Le geste de clic émet un `ChartSelection` neutre `{ dim:'famille', value }` ; la traduction en
 * événement de contexte est faite par le CONTENEUR (territoire → `applyFilterEvent` sur
 * `selectedFamille` ; fiche → `chartSelectionToFicheFilterEvent` → axe `taxo`).
 *
 * Gate « min 3 années » (AC9) — porté ICI : la présentation dérive le nombre d'années distinctes
 * des `series` et affiche « Données insuffisantes (minimum 3 années) » sous le seuil, parité
 * stricte avec le filet natif territoire. (`series` vide ⇒ « Aucune donnée ».)
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'une ligne ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME `onSelect`. Les deux
 * infobulles (ligne, au pied ad hoc ; point) ne s'affichent plus au doigt (AC9) : le bandeau lit
 * le dernier rang connu de la famille. Souris et clavier : inchangés. Un halo suit la ligne.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { ResponsiveBump } from '@nivo/bump'
import NoDataAnimation from '@/components/NoDataAnimation'
import { ANNEES_MIN_BUMP, anneesDistinctes } from '@/lib/charts/construire/famillesParAnnee'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { isValueInFilter } from '@/utils/filterHelpers'
import { tooltipPalette } from '@/utils/colors'
import { infobulleTaxon, nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloTrace } from './haloEtiquette'
import type { ChartSelection } from './types'

const GRAY_COLOR = '#d1d5db'
const MAX_FAMILIES = 10
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩']

export type BumpFamilleSerie = { id: string; data: { x: number; y: number | null }[] }

/**
 * Série `backlog-noms-fr` (story 4, D4-1) : le nom AFFICHÉ d'une famille (« Piéridés »). L'`id` de
 * série, la couleur stable et la valeur du clic restent le `lb_nom` latin (D-N2).
 */
const nomFamille = (famille: string) => nomAffichableTaxon({ rang: 'famille', latin: famille })

/** Données de comparaison (territoire-only) : rangs du territoire comparé + familles observées. */
export interface BumpFamillesComparison {
  /** `Map<famille, Map<année, rang>>` côté territoire comparé (top local). */
  ranks: Map<string, Map<number, number>>
  /** Familles observées dans le comparé (toutes années) — distingue « Hors top 10 » de « Non observée ». */
  observedFamilies: Set<string>
}

export const BUMP_FAMILLES_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 20, bottom: 60, left: 70 },
  'export-capture':    { top: 50, right: 20, bottom: 60, left: 70 },
  'export-fullscreen': { top: 30, right: 20, bottom: 60, left: 70 },
}

/** Halo de la famille étiquetée : sa ligne, épaissie (`HaloTrace`). */
function makeHaloLayer(famille: string | number) {
  return function HaloEtiquette({ series, lineGenerator }: { series: readonly { id: string; linePoints: [number, number | null][] }[]; lineGenerator: (p: [number, number | null][]) => string | null }) {
    const cible = series.find((s) => String(s.id) === String(famille))
    const d = cible ? lineGenerator(cible.linePoints) : null
    return d ? <HaloTrace d={d} /> : null
  }
}

export interface BumpFamillesPresentationProps {
  /** Séries Nivo (1 par famille top-10), `y` = RANG par année (1 = max nb_obs), `null` si aucune obs. */
  series: BumpFamilleSerie[]
  /** Geste émis au clic (série ou légende-chip) — `{ dim:'famille', value }`. `undefined` ⇒ lecture seule. */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : famille(s) sélectionnée(s) — grise les séries hors-sélection. */
  activeFamille?: string | number | Array<string | number> | null
  /** Comparaison (territoire-only) — tooltip miroir. Absent ⇒ pas de branche comparison. */
  comparison?: BumpFamillesComparison
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function BumpFamillesPresentation({
  series,
  onSelect,
  activeFamille = null,
  comparison,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: BumpFamillesPresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect
  const isHighlighting = activeFamille !== null && activeFamille !== undefined
  const etiquette = useEtiquetteTactile(activeFamille)
  const valeurEtiquetee = etiquette.valeurEtiquetee
  const layers = useMemo(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      // Les couches par défaut de `@nivo/bump` (maillage compris), plus le halo.
      ? ['grid', 'axes', 'labels', 'lines', makeHaloLayer(valeurEtiquetee), 'points', 'mesh']
      : ['grid', 'axes', 'labels', 'lines', 'points', 'mesh'],
    [mode, valeurEtiquetee],
  )

  const containerRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const isCompact = containerWidth > 0 && containerWidth < 800
  const chartMargin = resolveMargin(BUMP_FAMILLES_MARGINS, mode, { left: isCompact ? 50 : 70 })

  const seriesNames = useMemo(() => series.map((s) => s.id), [series])
  const stableColors = useStableColors(seriesNames, 'famille', chartRamp)

  // Highlight-filter : grisé conditionnel des séries hors-sélection (P6).
  const colors = useMemo(() => {
    if (!isHighlighting) return stableColors
    return seriesNames.map((name, idx) => {
      if (!isValueInFilter(activeFamille, name)) return GRAY_COLOR
      return stableColors[idx] || GRAY_COLOR
    })
  }, [isHighlighting, activeFamille, seriesNames, stableColors])

  const sortedByAvgRank = useMemo(() => {
    return series
      .map((s) => {
        const nonNullPoints = s.data.filter((d) => d.y !== null)
        const avgRank =
          nonNullPoints.length > 0
            ? nonNullPoints.reduce((sum, d) => sum + (d.y ?? 0), 0) / nonNullPoints.length
            : 999
        return { id: s.id, avgRank }
      })
      .sort((a, b) => a.avgRank - b.avgRank)
  }, [series])

  // Gate « min 3 années » (AC9) — nombre d'années distinctes portées par les séries.
  const distinctYears = useMemo(() => anneesDistinctes(series), [series])

  const hasComparison = !!comparison && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  if (series.length === 0) {
    return <NoDataAnimation message="Aucune donnée disponible" />
  }

  if (distinctYears < ANNEES_MIN_BUMP) {
    return (
      <NoDataAnimation message="Données insuffisantes pour afficher l'évolution (minimum 3 années requises)" />
    )
  }

  return (
    <div ref={containerRef} className="h-full flex flex-col">
      {/* La racine de l'étiquette est le graphique seul : la racine porte déjà le `ref` de mesure. */}
      <div className="flex-1 min-h-0" {...etiquette.racineProps}>
        <ResponsiveBump
          data={series}
          colors={colors}
          lineWidth={2}
          activeLineWidth={4}
          inactiveLineWidth={1}
          inactiveOpacity={0.15}
          pointSize={8}
          activePointSize={12}
          inactivePointSize={0}
          pointBorderWidth={2}
          activePointBorderWidth={2}
          pointColor={{ theme: 'background' }}
          pointBorderColor={{ from: 'serie.color' }}
          axisTop={null}
          axisBottom={{
            tickSize: 5,
            tickPadding: 5,
            tickRotation: -30,
            legend: 'Année',
            legendPosition: 'middle',
            legendOffset: 46,
          }}
          axisLeft={{
            tickSize: 5,
            tickPadding: 5,
            tickRotation: 0,
            format: (v: number) => (Number.isInteger(v) ? String(v) : ''),
            legend: 'Rang',
            legendPosition: 'middle',
            legendOffset: -50,
          }}
          axisRight={null}
          endLabel={false}
          margin={chartMargin}
          layers={layers as never}
          lineTooltip={({ serie }: any) => {
            // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1, AC9).
            if (etiquette.auDoigt(isFilterable)) return null
            const color = String(serie.color)
            const p = tooltipPalette(color)
            // Français en titre, latin en surtitre (romain : un rang supra, D-N10), comme `ChartTooltipContent`.
            const nom = infobulleTaxon(nomFamille(String(serie.id)))
            return (
              <div className="bg-white/90 backdrop-blur-md rounded-lg p-4 text-sm shadow-xl min-w-[240px]" style={{ border: `1px solid ${p.border}` }}>
                {nom.surtitre && (
                  <div data-testid="chart-tooltip-surtitre" className="text-xs mb-0.5" style={{ color: p.value, opacity: 0.75 }}>
                    {nom.surtitre.texte}
                  </div>
                )}
                <div className="font-semibold flex items-center gap-2 mb-2" style={{ color: p.title }}>
                  <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: color, border: `1px solid ${p.border}` }} />
                  <span>{nom.label}</span>
                </div>
                {isFilterable && (
                  <div className="text-xs pt-2" style={{ color: p.hint, borderTop: `1px solid ${p.divider}` }}>Cliquez pour filtrer par famille</div>
                )}
              </div>
            )
          }}
          pointTooltip={({ point }) => {
            if (etiquette.auDoigt(isFilterable)) return null
            const famille = String(point.serie.id)
            const year = point.data.x as number
            const rank = point.data.y as number | null
            const compRank: number | null = hasComparison
              ? (comparison!.ranks.get(famille)?.get(year) ?? null)
              : null
            // Distinguer "famille hors top-10 mais observée" de "jamais observée" — sémantique
            // critique pour un naturaliste comparant deux territoires (cf. story D3).
            const noValueLabel = hasComparison && compRank === null && comparison!.observedFamilies.has(famille)
              ? `Hors top ${MAX_FAMILIES}`
              : undefined
            return (
              <ChartTooltipContent
                {...infobulleTaxon(nomFamille(famille))}
                color={String(point.serie.color)}
                value={rank ?? 0}
                unit="(rang)"
                context={{ key: 'Année', value: String(year) }}
                actions={isFilterable ? ['Cliquez pour filtrer par famille'] : undefined}
                currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
                comparison={hasComparison ? {
                  value: compRank,
                  territoireLabel: comparisonTerritoireLabel!,
                  noValueLabel,
                } : undefined}
              />
            )
          }}
          // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : toute ligne filtre.
          onMouseEnter={(_serie, evenement) => surEntreeDatum(evenement, isFilterable)}
          onMouseLeave={(_serie, evenement) => surSortieDatum(evenement)}
          onClick={isFilterable
            ? (serie) => {
                const famille = String(serie.id)
                // Le bandeau lit le dernier rang connu : une ligne n'a pas de valeur à elle seule.
                const dernier = [...(series.find((s) => s.id === famille)?.data ?? [])].reverse().find((d) => d.y !== null)
                const nom = nomFamille(famille)
                etiquette.surSelection({
                  sel: { dim: 'famille', value: famille },
                  libelle: nom.principal,
                  contenu: {
                    ...infobulleTaxon(nom),
                    color: String(serie.color),
                    value: dernier?.y ?? 0,
                    unit: '(rang)',
                    isFiltered: isHighlighting && isValueInFilter(activeFamille, famille),
                    context: dernier ? { key: 'Année', value: String(dernier.x) } : undefined,
                  },
                  onSelect: onSelect!,
                })
              }
            : undefined}
        />
      </div>
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 px-2 pb-1 text-xs leading-tight">
        {sortedByAvgRank.slice(0, 10).map((s, i) => {
          const idx = seriesNames.indexOf(s.id)
          const color = (colors as string[])[idx] || '#888'
          return (
            <span key={s.id} style={{ color }}>
              {CIRCLED[i] ?? `${i + 1}.`} {nomFamille(s.id).principal}
            </span>
          )
        })}
      </div>
    </div>
  )
}
