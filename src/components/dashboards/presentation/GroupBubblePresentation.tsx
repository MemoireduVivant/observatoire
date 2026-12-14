// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du circle-packing des GROUPES TAXONOMIQUES
 * (story 18-47, T1 — portage territoire → fiche taxon). Extraite de `GroupBubble` côté
 * territoire — **rendu identique**, découplée du store. Reçoit ses bulles `GroupBubbleDatum[]`
 * **déjà projetées** (`{ id, value }` triées desc par le conteneur).
 *
 * Conserve `useChartRamp`/`useStableColors` (couleurs stables par valeur du niveau courant — hooks
 * de CONTEXTE couleur, jamais le singleton territoire) + `useChartRenderMode` (marges). N'importe
 * AUCUN `useAppStore`/`useChartInteractions`/`filterObservations`/`applyFilterEvent` (A.9).
 *
 * Le geste de clic émet un `ChartSelection` neutre `{ dim: selectDim, value }` ; la traduction en
 * événement de contexte est faite par le CONTENEUR (territoire → `handleChartClick`/`applyFilterEvent` ;
 * fiche → `heavyChartSelectionToFicheFilterEvent` → axe `groupe`). Le drill multi-niveaux reste au
 * conteneur TERRITOIRE (auto-drill `group1→group2→ordre→famille`) : la présentation rend les bulles
 * PLATES du niveau courant. En fiche, le niveau est mono (`group2`, Décision E — pas de drill-stack).
 *
 * Grisage P6 (`activeGroupe`) : grise les bulles dont l'`id` n'est pas dans la sélection (miroir
 * territoire qui exclut la valeur sélectionnée des données et ne s'en sert que pour le grisage).
 * ADDITIF : à `activeGroupe` nul/absent ⇒ couleurs normales (rendu territoire byte-identique sans filtre).
 *
 * Story backlog-smartphone-10 (pilote) : AU DOIGT, le premier toucher d'une bulle ouvre une
 * étiquette (`useEtiquetteTactile`, bandeau en bas d'écran) au lieu de filtrer ; son bouton rejoue
 * le MÊME `onSelect`. Souris et clavier : inchangés. Un halo entoure la bulle étiquetée.
 */

import { useMemo } from 'react'
import { ResponsiveCirclePacking } from '@nivo/circle-packing'
import type { CirclePackingCustomLayerProps, CirclePackingLayer } from '@nivo/circle-packing'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { getContrastTextColor } from '@/utils/colors'
import { isValueInFilter } from '@/utils/filterHelpers'
import { infobulleTaxon, nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import type { ColonneAncetre } from '@/lib/charts/projeterTable'
import type { ChartSelection, ChartSelectionDim } from './types'

const GRAY_COLOR = '#d1d5db'

/** Bulle plate : un nœud `group2_inpn` (ou niveau de drill courant) dimensionné au nb d'observations. */
/**
 * Bulle du niveau courant. `nbEspeces` et `ancetres` ne sont pas dessinés : la Vue tableau les lit
 * (story `backlog-vue-tableau-4`, D4-2 ; colonnes ancêtres et annexe « Nb d'espèces »).
 */
export type GroupBubbleDatum = { id: string; value: number; nbEspeces?: number; ancetres?: ColonneAncetre[] }

export const GROUP_BUBBLE_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 5, right: 5, bottom: 5, left: 5 },
  'export-capture':    { top: 30, right: 5, bottom: 5, left: 5 },
  'export-fullscreen': { top: 20, right: 5, bottom: 5, left: 5 },
}

/**
 * Halo de la bulle étiquetée (D8) : un anneau blanc puis un anneau sombre, AUTOUR du cercle.
 * Il ne recolore ni ne grise rien (AN2) et ne prend aucun toucher.
 */
function makeHaloLayer(valeur: string | number) {
  return function HaloEtiquette({ nodes }: CirclePackingCustomLayerProps<BubbleRoot | GroupBubbleDatum>) {
    const cible = nodes.find((n) => n.depth > 0 && String(n.id) === String(valeur))
    if (!cible) return null
    return (
      <g pointerEvents="none" data-halo-etiquette="">
        <circle cx={cible.x} cy={cible.y} r={cible.radius + 4} fill="none" stroke="white" strokeWidth={5} />
        <circle cx={cible.x} cy={cible.y} r={cible.radius + 5} fill="none" stroke="#1f2937" strokeWidth={2.5} />
      </g>
    )
  }
}

/**
 * Série `backlog-noms-fr` (story 4, D4-1) : le nom AFFICHÉ d'une bulle. Le niveau change au drill
 * (groupe INPN, ordre, famille) : `nomAffichableValeur` le nomme sans connaître le rang, un groupe
 * INPN ressort tel quel. L'`id`, la couleur stable et la valeur du clic restent latins (D-N2).
 */
const nomBulle = (id: string) => nomAffichableValeur(id)

interface BubbleRoot {
  id: string
  value: number
  children: GroupBubbleDatum[]
}

export interface GroupBubblePresentationProps {
  /** Bulles du niveau courant (`{ id, value }`), DÉJÀ triées desc. `[]` ⇒ « Aucune donnée ». */
  bubbles: GroupBubbleDatum[]
  /** Clé de STABILITÉ des couleurs (champ du niveau courant : `group2`/`groupe`/`ordre`/`famille`). */
  colorKey: string
  /** Libellé du niveau (texte d'action du tooltip : « Cliquez pour filtrer par {levelLabel} »). */
  levelLabel: string
  /** Dimension neutre émise au clic (`group2` en fiche ; niveau de drill courant en territoire). */
  selectDim: ChartSelectionDim
  /** Geste émis au clic d'une bulle. `undefined` ⇒ lecture seule (pas d'action tooltip). */
  onSelect?: (sel: ChartSelection) => void
  /** Survol (territoire : highlight cross-charts). `undefined` ⇒ pas de hover émis. */
  onHover?: (sel: ChartSelection | null) => void
  /** Surlignage P6 : groupe(s) actif(s) — grise les bulles hors-sélection. */
  activeGroupe?: string | string[] | null
  /** Valeurs comparées `Map<id, nb_obs>` (tooltip miroir, territoire-only). */
  comparisonValueMap?: Map<string, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function GroupBubblePresentation({
  bubbles,
  colorKey,
  levelLabel,
  selectDim,
  onSelect,
  onHover,
  activeGroupe = null,
  comparisonValueMap,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: GroupBubblePresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  // story S3 (AC5) — gate l'animation Nivo sur la préférence OS « Réduire les animations » (a11y,
  // `docs/accessibility.md`). ADDITIF : sans préférence réduite, rendu byte-identique au territoire.
  const prefersReducedMotion = usePrefersReducedMotion()
  const isFilterable = !!onSelect
  const isHighlighting =
    activeGroupe != null && (!Array.isArray(activeGroupe) || activeGroupe.length > 0)
  const etiquette = useEtiquetteTactile(activeGroupe)
  const valeurEtiquetee = etiquette.valeurEtiquetee
  // D8, halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const layers = useMemo<CirclePackingLayer<BubbleRoot | GroupBubbleDatum>[]>(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      ? ['circles', 'labels', makeHaloLayer(valeurEtiquetee)]
      : ['circles', 'labels'],
    [mode, valeurEtiquetee],
  )

  const childNames = useMemo(() => bubbles.map((b) => b.id), [bubbles])
  const stableColors = useStableColors(childNames, colorKey, chartRamp)

  const hasComparison =
    !!comparisonValueMap && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  if (bubbles.length === 0) {
    return <NoDataAnimation message="Aucune donnée disponible" />
  }

  const root: BubbleRoot = { id: 'root', value: 0, children: bubbles }

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (id: string, value: number, color: string): Omit<ChartTooltipContentProps, 'actions'> => ({
    ...infobulleTaxon(nomBulle(id)),
    color,
    value,
    unit: 'observation(s)',
    isFiltered: isHighlighting && isValueInFilter(activeGroupe, id),
    currentTerritoireLabel: hasComparison ? currentTerritoireLabel : undefined,
    comparison: hasComparison ? {
      value: (comparisonValueMap!.get(id) ?? null) as number | null,
      territoireLabel: comparisonTerritoireLabel!,
    } : undefined,
  })

  return (
    <div className="h-full" {...etiquette.racineProps}>
      <ResponsiveCirclePacking
        data={root}
        margin={resolveMargin(GROUP_BUBBLE_MARGINS, mode)}
        id="id"
        value="value"
        colors={(node) => {
          if (node.depth === 0) {
            return chartRamp[chartRamp.length - 1] + '40'
          }
          const nodeIndex = bubbles.findIndex((b) => b.id === node.id)
          const base = stableColors[nodeIndex] || stableColors[0]
          // Grisage P6 : bulle hors-sélection voilée (purement visuel — le redrive auto-exclut `groupe`).
          if (isHighlighting && !isValueInFilter(activeGroupe, String(node.id))) return GRAY_COLOR
          return base
        }}
        padding={1}
        enableLabels={true}
        label={(node) => nomBulle(String(node.id)).principal}
        labelsSkipRadius={15}
        labelsFilter={(label) => label.node.id !== 'root'}
        labelTextColor={(node) => getContrastTextColor(node.color)}
        borderWidth={2}
        borderColor={{ from: 'color', modifiers: [['darker', 0.6]] }}
        animate={!prefersReducedMotion}
        motionConfig="gentle"
        layers={layers}
        tooltip={({ id, value, color }) => {
          // D6, au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
          // (Fragment vide plutôt que `null` : le type de tooltip du circle-packing exige un élément.)
          if (etiquette.auDoigt(isFilterable)) return <></>
          if (id === 'root') return <div></div>
          return (
            <ChartTooltipContent
              {...contenuDe(String(id), value, color)}
              actions={isFilterable ? [`Cliquez pour filtrer par ${levelLabel}`] : undefined}
            />
          )
        }}
        onClick={isFilterable
          ? (node) => {
              if (node.id === 'root') return
              const value = String(node.id)
              etiquette.surSelection({
                sel: { dim: selectDim, value },
                libelle: nomBulle(value).principal,
                contenu: contenuDe(value, node.value, node.color),
                onSelect: onSelect!,
              })
            }
          : undefined}
        onMouseEnter={(node, evenement) => {
          // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : la racine ne filtre pas.
          surEntreeDatum(evenement, isFilterable && node.id !== 'root')
          if (node.id !== 'root') onHover?.({ dim: selectDim, value: String(node.id) })
        }}
        onMouseLeave={(_node, evenement) => {
          surSortieDatum(evenement)
          onHover?.(null)
        }}
      />
    </div>
  )
}
