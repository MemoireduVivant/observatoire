// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un ruban (une famille) ouvre une
 * étiquette (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME `onSelect`.
 * Souris et clavier : inchangés. Un halo entoure le ruban étiqueté.
 *
 * Présentation PURE (props-in / events-out) du streamgraph « ÉVOLUTION DES 10 FAMILLES les plus
 * observées » (story 18-46, T1 — portage territoire → fiche taxon). Extraite de `AreaBumpFamilles`
 * côté territoire — **rendu identique**, découplée du store. Reçoit ses `AreaBumpFamilleSerie[]`
 * **déjà projetées** (valeurs BRUTES `{ x:année, y:nb_obs }`, top-10, `y` jamais `null`, `0` en
 * remplissage). Jumeau VOLUME du `BumpFamillesPresentation` (rang) — l'épaisseur du ruban = le nombre.
 *
 * Conserve `useChartRamp`/`useStableColors` (couleurs stables par famille — hooks de CONTEXTE
 * couleur, jamais le singleton territoire), `useChartRenderMode` + la mesure de largeur (override
 * marges `left`/`right` compact). N'importe AUCUN `useAppStore`/`applyFilterEvent` (A.9).
 *
 * Le geste de clic émet un `ChartSelection` neutre `{ dim:'famille', value }` ; la traduction en
 * événement de contexte est faite par le CONTENEUR (territoire → `applyFilterEvent` sur
 * `selectedFamille` ; fiche → `chartSelectionToFicheFilterEvent` → axe `taxo`).
 *
 * Gate « min 3 années » (AC9) — porté ICI : la présentation dérive le nombre d'années distinctes
 * des `series` et affiche « Données insuffisantes (minimum 3 années) » sous le seuil, parité stricte
 * avec le filet natif territoire. (`series` vide ⇒ « Aucune donnée ».)
 *
 * Comparaison (territoire-only, divergence D4 — AC1/J) : la prop `comparison` porte la `Map<famille,
 * Map<année, nb_obs>>` du territoire comparé (toutes familles, top-N non appliqué côté appelant — la
 * fiche, sans mode comparaison, ne fournit jamais cette prop). Le tooltip somme sur les années de la
 * série COURANTE (fenêtre temporelle alignée). Le top-10 « toutes familles » de D4 vit dans la prop
 * `series` fournie par l'appelant, pas dans cette présentation.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { ResponsiveAreaBump } from '@nivo/bump'
import NoDataAnimation from '@/components/NoDataAnimation'
import { ANNEES_MIN_BUMP, anneesDistinctes } from '@/lib/charts/construire/famillesParAnnee'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloTrace } from './haloEtiquette'
import { isValueInFilter } from '@/utils/filterHelpers'
import { infobulleTaxon, nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import type { ChartSelection } from './types'

const GRAY_COLOR = '#d1d5db'

/** Série Nivo AreaBump (1 par famille top-10), `y` = NB_OBS par année (`0` aux années sans obs). */
export type AreaBumpFamilleSerie = { id: string; data: { x: number; y: number }[] }

/**
 * Série `backlog-noms-fr` (story 4, D4-1) : le nom AFFICHÉ d'une famille (« Piéridés »), sur les
 * libellés de début et de fin comme dans l'infobulle. L'`id` de série et la valeur du clic restent le
 * `lb_nom` latin (D-N2).
 */
const nomFamille = (famille: string) => nomAffichableTaxon({ rang: 'famille', latin: famille })
const libelleSerie = (serie: { id: string }) => nomFamille(serie.id).principal

/** Comparaison (territoire-only) : `Map<famille, Map<année, nb_obs>>` du territoire comparé (D4). */
export type AreaBumpFamillesComparison = Map<string, Map<number, number>>

/** Les couches par défaut de `@nivo/bump` (AreaBump), auxquelles s'ajoute le halo. */
const COUCHES_AREA_BUMP = ['grid', 'axes', 'labels', 'areas'] as const

/**
 * Halo de la famille étiquetée : le contour de son ruban, tracé par le générateur d'aire de Nivo.
 * Ne prend aucun toucher ; le remplissage du ruban reste lisible dedans.
 */
function makeHaloLayer(famille: string) {
  return function HaloEtiquette({ series, areaGenerator }: {
    series: readonly { id: string; areaPoints: unknown[] }[]
    areaGenerator: (points: never[]) => string | null
  }) {
    const cible = series.find((s) => s.id === famille)
    if (!cible) return null
    return <HaloTrace d={areaGenerator(cible.areaPoints as never[]) ?? ''} />
  }
}

export const AREA_BUMP_FAMILLES_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 140, bottom: 60, left: 140 },
  'export-capture':    { top: 50, right: 140, bottom: 60, left: 140 },
  'export-fullscreen': { top: 30, right: 140, bottom: 60, left: 140 },
}

export interface AreaBumpFamillesPresentationProps {
  /** Séries Nivo (1 par famille top-10), `y` = NB_OBS brut par année (`0` jamais `null`). */
  series: AreaBumpFamilleSerie[]
  /** Geste émis au clic d'un ruban — `{ dim:'famille', value }`. `undefined` ⇒ lecture seule. */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : famille(s) sélectionnée(s) — grise les rubans hors-sélection (P6). */
  activeFamille?: string | number | Array<string | number> | null
  /** Comparaison (territoire-only) — tooltip miroir. Absent ⇒ pas de branche comparison. */
  comparison?: AreaBumpFamillesComparison
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function AreaBumpFamillesPresentation({
  series,
  onSelect,
  activeFamille = null,
  comparison,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: AreaBumpFamillesPresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect
  const isHighlighting = activeFamille !== null && activeFamille !== undefined
  const etiquette = useEtiquetteTactile(activeFamille)
  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const familleEtiquetee = mode === 'dashboard' && etiquette.valeurEtiquetee !== null
    ? String(etiquette.valeurEtiquetee)
    : null
  const layers = useMemo(
    () => (familleEtiquetee !== null ? [...COUCHES_AREA_BUMP, makeHaloLayer(familleEtiquetee)] : [...COUCHES_AREA_BUMP]),
    [familleEtiquetee],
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
  const chartMargin = resolveMargin(AREA_BUMP_FAMILLES_MARGINS, mode, {
    right: isCompact ? 100 : 140,
    left: isCompact ? 100 : 140,
  })

  const seriesNames = useMemo(() => series.map((s) => s.id), [series])
  const stableColors = useStableColors(seriesNames, 'famille', chartRamp)

  // Highlight-filter : grisé conditionnel des rubans hors-sélection (P6) — sur l'`id`, jamais sur y.
  const colors = useMemo(() => {
    if (!isHighlighting) return stableColors
    return seriesNames.map((name, i) => {
      if (!isValueInFilter(activeFamille, name)) return GRAY_COLOR
      return stableColors[i] || GRAY_COLOR
    })
  }, [isHighlighting, activeFamille, seriesNames, stableColors])

  // Gate « min 3 années » (AC9) — nombre d'années distinctes portées par les séries.
  const distinctYears = useMemo(() => anneesDistinctes(series), [series])

  const hasComparison = !!comparison && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (famille: string, color: string): Omit<ChartTooltipContentProps, 'actions'> => {
    const localSerie = series.find((s) => s.id === famille)
    const localTotal = localSerie ? localSerie.data.reduce((sum, d) => sum + (d.y ?? 0), 0) : 0
    let compTotal: number | null = null
    if (hasComparison) {
      const ym = comparison!.get(famille)
      if (ym && localSerie) {
        // D4 : sommer uniquement sur les années affichées par la série courante :
        // garantit que les deux totaux portent sur la même fenêtre temporelle.
        compTotal = localSerie.data.reduce((sum, d) => sum + (ym.get(d.x) ?? 0), 0)
      }
    }
    return {
      ...infobulleTaxon(nomFamille(famille)),
      color,
      value: localTotal,
      unit: 'observation(s)',
      currentTerritoireLabel: hasComparison ? currentTerritoireLabel : undefined,
      comparison: hasComparison ? {
        value: compTotal,
        territoireLabel: comparisonTerritoireLabel!,
      } : undefined,
    }
  }

  if (series.length === 0) {
    return <NoDataAnimation message="Aucune donnée disponible" />
  }

  if (distinctYears < ANNEES_MIN_BUMP) {
    return (
      <NoDataAnimation message="Données insuffisantes pour afficher l'évolution (minimum 3 années requises)" />
    )
  }

  // Enveloppe `h-full` : la racine qui lit le geste au `pointerdown`. Le `ref` de mesure reste
  // sur le div intérieur (`racineProps` porte son propre `ref`, il l'écraserait).
  return (
    <div className="h-full" {...etiquette.racineProps}>
    <div ref={containerRef} className="h-full">
      <ResponsiveAreaBump
        data={series}
        colors={colors}
        spacing={16}
        blendMode="multiply"
        startLabel={libelleSerie}
        startLabelTextColor={{ from: 'color', modifiers: [['darker', 1.4]] }}
        endLabel={libelleSerie}
        endLabelTextColor={{ from: 'color', modifiers: [['darker', 1.4]] }}
        axisTop={null}
        axisBottom={{
          tickSize: 5,
          tickPadding: 5,
          tickRotation: -30,
          legend: 'Année',
          legendPosition: 'middle',
          legendOffset: 46,
        }}
        margin={chartMargin}
        layers={layers}
        tooltip={({ serie }) => {
          // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
          if (etiquette.auDoigt(isFilterable)) return null
          return (
            <ChartTooltipContent
              {...contenuDe(String(serie.id), String(serie.color))}
              actions={isFilterable ? ['Cliquez pour filtrer par famille'] : undefined}
            />
          )
        }}
        // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : toute aire filtre.
        onMouseEnter={(_serie, evenement) => surEntreeDatum(evenement, isFilterable)}
        onMouseLeave={(_serie, evenement) => surSortieDatum(evenement)}
        onClick={isFilterable
          ? ({ id, color }) => etiquette.surSelection({
              sel: { dim: 'famille', value: String(id) },
              libelle: nomFamille(String(id)).principal,
              contenu: contenuDe(String(id), String(color)),
              onSelect: onSelect!,
            })
          : undefined}
      />
    </div>
    </div>
  )
}
