// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du camembert des GROUPES TAXONOMIQUES
 * (story 18-55, T1 — portage territoire → fiche taxon). Extraite de `PieGroupes` côté
 * territoire — **rendu identique**, découplée du store. JUMEAU de `GroupBubblePresentation`
 * (18-47) : MÊME agrégat `group2_inpn`, MÊME geste neutre `{ dim:'group2', value }`, MÊME
 * grisage P6. Le DELTA est la FORME (camembert vs circle-packing) + le **bucketing
 * « Autres < 2 % »** propre au camembert (concern de PRÉSENTATION, pas du sélecteur).
 *
 * Reçoit ses secteurs `{ id, value, label? }[]` **bruts** (group2, triés desc par le
 * conteneur — `computeStats`/auto-drill côté territoire, `groupesBubbleFromRows` côté fiche)
 * et fusionne en interne les minoritaires (< 2 %) dans un secteur composite « Autres » (gris
 * fixe, NON cliquable). Conserve `useChartRamp`/`useStableColors` (couleurs stables — hooks de
 * CONTEXTE couleur, jamais le singleton territoire) + `useChartRenderMode` (marges). N'importe
 * AUCUN `useAppStore`/`useChartInteractions`/`filterObservations`/`applyFilterEvent` (A.9).
 *
 * Le geste de clic émet un `ChartSelection` neutre `{ dim:selectDim, value }` ; la traduction
 * en événement de contexte est faite par le CONTENEUR (territoire → `applyFilterEvent` via
 * `taxonomicLevel.filterKey` ; fiche → `heavyChartSelectionToFicheFilterEvent` → axe `groupe`).
 * Le drill multi-niveaux reste au conteneur TERRITOIRE (auto-drill `group1→…→famille`) : la
 * présentation rend les secteurs PLATS du niveau courant. En fiche, le niveau est mono
 * (`group2`, Décision B — pas de drill-stack).
 *
 * Grisage P6 (`activeGroupe`) : grise les secteurs dont l'`id` n'est pas dans la sélection
 * (purement visuel — le redrive auto-exclut `groupe`). ADDITIF : `activeGroupe` nul/absent ⇒
 * couleurs normales (rendu territoire byte-identique sans filtre).
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un secteur ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME `onSelect`. L'infobulle
 * ad hoc ne s'affiche plus au doigt (AC9) : le bandeau, qui rend `ChartTooltipContent`, la
 * remplace. Souris et clavier : inchangés. Un halo entoure le secteur étiqueté.
 */

import { useMemo, useCallback } from 'react'
import { ResponsivePie } from '@nivo/pie'
import type { ComputedDatum, PieCustomLayerProps, PieLayer, PieTooltipProps } from '@nivo/pie'
import { formatNumberFull } from '@/utils/formatters'
import { tooltipPalette } from '@/utils/colors'
import { isValueInFilter } from '@/utils/filterHelpers'
import { nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import NoDataAnimation from '@/components/NoDataAnimation'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloTrace } from './haloEtiquette'
import { regrouperAutres, SEUIL_AUTRES } from '@/lib/charts/regroupementAutres'
import type { ColonneAncetre } from '@/lib/charts/projeterTable'
import type { ChartSelection, ChartSelectionDim } from './types'

/** Secteur du camembert : un `group2_inpn` (ou niveau de drill courant) dimensionné au nb d'observations. */
export type PieGroupesDatum = { id: string; label: string; value: number }

/**
 * Secteur d'entrée (label optionnel — défaut = id, parité avec `GroupBubbleDatum`). `ancetres`
 * n'est pas dessiné : la Vue tableau le lit (story `backlog-vue-tableau-4`, colonnes ancêtres).
 */
export type PieGroupesInput = { id: string; value: number; label?: string; ancetres?: ColonneAncetre[] }

/** Seuil de 2 % en dessous duquel un groupe est fusionné dans 'Autres' (`regroupementAutres.ts`). */
export const AUTRES_THRESHOLD = SEUIL_AUTRES

/** Couleur fixe du secteur composite « Autres » (régression-zéro territoire). */
const AUTRES_COLOR = '#aaaaaa'

/** Couleur de grisage P6 (secteur hors-sélection voilé — distinct du composite « Autres »). */
const GRAY_COLOR = '#d1d5db'

export const PIE_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 30, right: 110, bottom: 110, left: 110 },
  'export-capture':    { top: 50, right: 110, bottom: 110, left: 110 },
  'export-fullscreen': { top: 30, right: 110, bottom: 110, left: 110 },
}

/** Halo du secteur étiqueté : le contour de son arc (`HaloTrace`). */
function makeHaloLayer(valeur: string | number) {
  return function HaloEtiquette({ dataWithArc, arcGenerator, centerX, centerY }: PieCustomLayerProps<PieGroupesDatum>) {
    const cible = dataWithArc.find((d) => String(d.id) === String(valeur))
    const d = cible ? arcGenerator(cible.arc) : null
    return d ? <HaloTrace d={d} transform={`translate(${centerX},${centerY})`} /> : null
  }
}

export interface PieGroupesPresentationProps {
  /** Secteurs bruts du niveau courant (`{ id, value }`), DÉJÀ triés desc. `[]` ⇒ « Aucune donnée ». */
  data: PieGroupesInput[]
  /** Clé de STABILITÉ des couleurs (champ du niveau courant : `group2`/`groupe`/`ordre`/`famille`). */
  colorKey: string
  /** Libellé du niveau (texte d'action du tooltip : « Cliquez pour filtrer par {levelLabel} »). */
  levelLabel: string
  /** Dimension neutre émise au clic (`group2` en fiche ; niveau de drill courant en territoire). */
  selectDim: ChartSelectionDim
  /** Geste émis au clic d'un secteur ≠ « Autres ». `undefined` ⇒ lecture seule (pas d'action tooltip). */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage P6 : groupe(s) actif(s) — grise les secteurs hors-sélection. */
  activeGroupe?: string | string[] | null
}

export default function PieGroupesPresentation({
  data,
  colorKey,
  levelLabel,
  selectDim,
  onSelect,
  activeGroupe = null,
}: PieGroupesPresentationProps) {
  const { mode } = useChartRenderMode()
  const chartRamp = useChartRamp()
  // story S3 (AC5) — gate l'animation Nivo sur « Réduire les animations » (a11y). Additif byte-identique.
  const prefersReducedMotion = usePrefersReducedMotion()
  const isFilterable = !!onSelect
  const isHighlighting =
    activeGroupe != null && (!Array.isArray(activeGroupe) || activeGroupe.length > 0)
  const etiquette = useEtiquetteTactile(activeGroupe)
  const { auDoigt, surSelection, valeurEtiquetee } = etiquette
  const layers = useMemo<PieLayer<PieGroupesDatum>[]>(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      ? ['arcLinkLabels', 'arcs', 'arcLabels', 'legends', makeHaloLayer(valeurEtiquetee)]
      : ['arcLinkLabels', 'arcs', 'arcLabels', 'legends'],
    [mode, valeurEtiquetee],
  )

  // Bucketing « Autres < 2 % » : le pliage de `regroupementAutres.ts`, le même que celui de la Vue
  // tableau (story backlog-vue-tableau-4, D4-3). Données déjà triées desc par le conteneur → l'ordre
  // est préservé, « Autres » poussé en dernier (parité PieGroupes territoire).
  const sectors = useMemo<PieGroupesDatum[]>(
    // Série `backlog-noms-fr` (story 4, D4-1) : le libellé posé d'un secteur est son nom français
    // (`nomAffichableValeur` : le niveau change au drill, un groupe INPN ressort tel quel) ; l'`id`
    // reste la valeur latine du clic (D-N2).
    () => regrouperAutres(data, AUTRES_THRESHOLD).map((d) => ({ id: d.id, label: d.label ?? nomAffichableValeur(d.id).principal, value: d.value })),
    [data],
  )

  // 'Autres' exclu de la stabilité couleur — gris fixe appliqué directement.
  const groupNames = useMemo(() => sectors.filter((d) => d.id !== 'Autres').map((d) => d.id), [sectors])
  const stableColors = useStableColors(groupNames, colorKey, chartRamp)

  const colorFn = useCallback(
    (datum: Omit<ComputedDatum<PieGroupesDatum>, 'color' | 'fill' | 'arc'>) => {
      const id = String(datum.id)
      if (id === 'Autres') return AUTRES_COLOR
      // Grisage P6 : secteur hors-sélection voilé (purement visuel — le redrive auto-exclut `groupe`).
      if (isHighlighting && !isValueInFilter(activeGroupe, id)) return GRAY_COLOR
      const idx = groupNames.indexOf(id)
      return stableColors[idx] ?? chartRamp[0] ?? '#2d5016'
    },
    [groupNames, stableColors, chartRamp, isHighlighting, activeGroupe],
  )

  const PieTooltip = useCallback(
    ({ datum }: PieTooltipProps<PieGroupesDatum>) => {
      // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1, AC9).
      if (auDoigt(isFilterable)) return <></>
      const p = tooltipPalette(datum.color)
      // Latin en surtitre quand le libellé est français (D-N11) ; romain : un rang supra (D-N10).
      const latin = nomAffichableValeur(String(datum.id)).secondaire
      return (
        <div className="bg-white/90 backdrop-blur-md rounded-lg p-4 text-sm shadow-xl min-w-[240px]" style={{ border: `1px solid ${p.border}` }}>
          {latin && String(datum.label) !== latin && (
            <div data-testid="chart-tooltip-surtitre" className="text-xs mb-0.5" style={{ color: p.value, opacity: 0.75 }}>
              {latin}
            </div>
          )}
          <div className="font-semibold flex items-center gap-2 mb-2" style={{ color: p.title }}>
            <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: datum.color, border: `1px solid ${p.border}` }} />
            <span>{String(datum.label)}</span>
          </div>
          <div style={{ color: p.value }} className="mb-2">
            <span className="font-bold">{formatNumberFull(datum.value)}</span> observations
          </div>
          {isFilterable && String(datum.id) !== 'Autres' && (
            <div className="text-xs pt-2" style={{ color: p.hint, borderTop: `1px solid ${p.divider}` }}>
              Cliquez pour filtrer par {levelLabel}
            </div>
          )}
        </div>
      )
    },
    // `auDoigt` est stable (lit une ref) : il n'invalide pas l'infobulle.
    [isFilterable, levelLabel, auDoigt],
  )

  // 'Autres' = composite de plusieurs groupes → INERTE (non cliquable). Le prédicat du clic, que le
  // curseur lit aussi (backlog-cliquables-4).
  const partCliquable = (datum: ComputedDatum<PieGroupesDatum>) => isFilterable && String(datum.id) !== 'Autres'

  const handleClick = useCallback(
    (datum: ComputedDatum<PieGroupesDatum>) => {
      const id = String(datum.id)
      if (id === 'Autres' || !onSelect) return
      const latin = nomAffichableValeur(id).secondaire
      surSelection({
        sel: { dim: selectDim, value: id },
        libelle: String(datum.label),
        contenu: {
          color: datum.color,
          label: String(datum.label),
          ...(latin && String(datum.label) !== latin ? { surtitre: { texte: latin, italique: false } } : {}),
          value: datum.value,
          unit: 'observations',
          isFiltered: isHighlighting && isValueInFilter(activeGroupe, id),
        },
        onSelect,
      })
    },
    [onSelect, selectDim, isHighlighting, activeGroupe, surSelection],
  )

  return (
    <div className="h-full flex flex-col" {...etiquette.racineProps}>
      {sectors.length === 0 ? (
        <NoDataAnimation message="Aucune donnée disponible" />
      ) : (
        <div className="flex-1 min-h-0">
          <ResponsivePie
            data={sectors}
            margin={resolveMargin(PIE_MARGINS, mode)}
            innerRadius={0.5}
            padAngle={0.7}
            cornerRadius={3}
            activeOuterRadiusOffset={8}
            colors={colorFn}
            borderWidth={1}
            borderColor={{ from: 'color', modifiers: [['darker', 0.2]] }}
            enableArcLinkLabels={true}
            arcLinkLabel="label"
            arcLinkLabelsSkipAngle={12}
            arcLinkLabelsDiagonalLength={12}
            arcLinkLabelsStraightLength={18}
            arcLinkLabelsTextColor="#555555"
            arcLinkLabelsThickness={2}
            arcLinkLabelsColor={{ from: 'color' }}
            enableArcLabels={false}
            tooltip={PieTooltip}
            layers={layers}
            onClick={isFilterable ? handleClick : undefined}
            onMouseEnter={(datum, evenement) => surEntreeDatum(evenement, partCliquable(datum))}
            onMouseLeave={(_datum, evenement) => surSortieDatum(evenement)}
            isInteractive
            animate={!prefersReducedMotion}
          />
        </div>
      )}
    </div>
  )
}
