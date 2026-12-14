// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) de la heatmap mois × groupe taxonomique
 * (story 16-6, T2). Extraite de `HeatmapMoisGroupe` côté territoire — **rendu
 * identique**, découplée du store. Reçoit sa matrice `HeatmapRow[]` **déjà projetée**
 * (`log1p` appliqué côté transfo/conteneur).
 *
 * Conserve `useChartRamp`/`useChartRenderMode`. N'importe AUCUN `useAppStore`/
 * `filterObservations`/`applyFilterEvent`. Le drill multi-niveaux reste au conteneur :
 * la présentation émet seulement `{dim, value}` pour le niveau courant (`drillDim`).
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'une cellule ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME `onSelect` (la descente
 * d'un niveau suit, au conteneur, comme au clic). Souris et clavier : inchangés. Un halo entoure
 * la LIGNE du groupe étiqueté, ce que le bouton filtre.
 */

import { useMemo } from 'react'
import { LegendeNonLocalise, MotifHachures, useIdHachures } from '../hachuresNonLocalise'
import { ResponsiveHeatMap } from '@nivo/heatmap'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import { getContrastTextColor } from '@/utils/colors'
import { isValueInFilter } from '@/utils/filterHelpers'
import { infobulleTaxon, nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import { useChartRamp } from '@/hooks/useChartRamp'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloCadre } from './haloEtiquette'
import type { ChartSelection, ChartSelectionDim } from './types'

/**
 * Série `backlog-noms-fr` (story 4, D4-1) : le nom AFFICHÉ d'une ligne (axe, infobulle, bouton de
 * l'étiquette). Le niveau change au drill (groupe INPN, ordre, famille) : `nomAffichableValeur` le
 * nomme sans connaître le rang, un groupe INPN ressort tel quel. L'`id` de ligne, le voile et la
 * valeur du clic restent latins (D-N2).
 */
const nomLigne = (id: string) => nomAffichableValeur(id).principal

const MOIS_LABELS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
const MOIS_LABEL_TO_NUM: Record<string, number> = Object.fromEntries(
  MOIS_LABELS.map((m, i) => [m, i + 1])
)

export interface HeatmapCell {
  x: string
  /** Valeur log1p — pilote l'échelle de couleur. */
  y: number
  /** Valeur brute — affichée dans labels et tooltip. */
  rawY: number
  /**
   * Story backlog-sensibilite-7 (AC5) : toutes les observations de la cellule, sous les filtres
   * actifs, sont non localisées précisément ⇒ hachurée. Absent : pleine (fiches, feed sans champs).
   */
  nonLocalise?: boolean
}

export interface HeatmapRow {
  id: string
  data: HeatmapCell[]
}

export const HEATMAP_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 20, bottom: 90, left: 140 },
  'export-capture':    { top: 50, right: 20, bottom: 90, left: 140 },
  'export-fullscreen': { top: 30, right: 20, bottom: 90, left: 140 },
}

/** Story backlog-sensibilite-7 (AC5) : hachures des cellules non localisées. */
function makeHachuresLayer(idMotif: string) {
  return function HachuresCellules({ cells }: { cells: any[] }) {
    const cibles = cells.filter((c: any) => (c.data as HeatmapCell).nonLocalise)
    if (cibles.length === 0) return null
    return (
      <g pointerEvents="none" data-hachures-mois="">
        <defs>
          <MotifHachures id={idMotif} />
        </defs>
        {cibles.map((c: any) => (
          <rect key={c.id} x={c.x - c.width / 2} y={c.y - c.height / 2} width={c.width} height={c.height} fill={`url(#${idMotif})`} />
        ))}
      </g>
    )
  }
}

// Custom layer : overlay blanc semi-transparent sur les mois non sélectionnés
function makeMonthDimLayer(selectedMois: number | number[] | null) {
  return function HeatmapMonthDimLayer({ cells }: { cells: any[] }) {
    if (!selectedMois) return null
    const dimmed = cells.filter((cell: any) => {
      const monthNum = MOIS_LABEL_TO_NUM[cell.data.x as string]
      return monthNum !== undefined && !isValueInFilter(selectedMois, monthNum)
    })
    if (dimmed.length === 0) return null
    return (
      <g style={{ pointerEvents: 'none' }}>
        {dimmed.map((cell: any) => (
          <rect
            key={cell.id}
            x={cell.x - cell.width / 2}
            y={cell.y - cell.height / 2}
            width={cell.width}
            height={cell.height}
            fill="white"
            opacity={0.65}
          />
        ))}
      </g>
    )
  }
}

// Custom layer (story 18-10, AC4/D3) : MIROIR EXACT de `makeMonthDimLayer`, mais grise les
// LIGNES (= groupes) non sélectionnées au lieu des colonnes (mois). Quand l'axe `groupe` est
// contraint (drill-down heatmapGroupe), les cellules dont `cell.serieId` (id de ligne =
// `group2_inpn`) n'est pas dans la sélection sont voilées. ADDITIF : le territoire ne passe
// PAS `selectedGroupe` ⇒ couche jamais insérée ⇒ rendu territoire byte-identique (non-régression).
function makeGroupeDimLayer(selectedGroupe: string | string[] | null) {
  return function HeatmapGroupeDimLayer({ cells }: { cells: any[] }) {
    if (!selectedGroupe || (Array.isArray(selectedGroupe) && selectedGroupe.length === 0)) return null
    const dimmed = cells.filter((cell: any) => !isValueInFilter(selectedGroupe, String(cell.serieId)))
    if (dimmed.length === 0) return null
    return (
      <g style={{ pointerEvents: 'none' }}>
        {dimmed.map((cell: any) => (
          <rect
            key={cell.id}
            x={cell.x - cell.width / 2}
            y={cell.y - cell.height / 2}
            width={cell.width}
            height={cell.height}
            fill="white"
            opacity={0.65}
          />
        ))}
      </g>
    )
  }
}

/**
 * Halo de la ligne étiquetée : un cadre autour de l'union des cellules du groupe, ce que le bouton
 * filtre (miroir de `coucheHaloBarres`, qui encadre la colonne entière). `cell.x`/`cell.y` sont
 * au CENTRE de la cellule (cf. les voiles ci-dessus).
 */
function makeHaloLigneLayer(groupe: string | number) {
  return function HaloEtiquette({ cells }: { cells: any[] }) {
    const cibles = cells.filter((cell: any) => String(cell.serieId) === String(groupe))
    if (cibles.length === 0) return null
    const x = Math.min(...cibles.map((c: any) => c.x - c.width / 2))
    const y = Math.min(...cibles.map((c: any) => c.y - c.height / 2))
    const droite = Math.max(...cibles.map((c: any) => c.x + c.width / 2))
    const bas = Math.max(...cibles.map((c: any) => c.y + c.height / 2))
    return <HaloCadre x={x} y={y} width={droite - x} height={bas - y} />
  }
}

export interface HeatmapMoisGroupePresentationProps {
  /** Lignes de la matrice (1 par groupe au niveau de drill courant). */
  rows: HeatmapRow[]
  /** Geste émis au clic cellule (dimension = niveau de drill courant). `noop` par défaut. */
  onSelect?: (sel: ChartSelection) => void
  /** Dimension neutre du niveau de drill courant (`groupe`/`group2`/`ordre`/`famille`). */
  drillDim?: ChartSelectionDim
  /** Libellé du niveau courant (texte d'action du tooltip). */
  drillLevelLabel?: string
  /** Le niveau courant est-il drillable (sinon clic inactif) ? */
  canDrillDown?: boolean
  /** Surlignage mensuel : mois sélectionné(s) — overlay sur les autres mois. */
  selectedMois?: number | number[] | null
  /**
   * Surlignage du GROUPE actif (story 18-10, D3) — groupe(s) sélectionné(s) via le drill-down
   * `heatmapGroupe`. Voile les LIGNES non sélectionnées. ADDITIF : seul le binding fiche le
   * passe ; le territoire l'omet ⇒ rendu inchangé.
   */
  selectedGroupe?: string | string[] | null
  /** Valeurs comparées `Map<'groupe|moisLabel', rawY>` (tooltip miroir). */
  comparisonCellValues?: Map<string, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function HeatmapMoisGroupePresentation({
  rows,
  onSelect,
  drillDim,
  drillLevelLabel,
  canDrillDown = false,
  selectedMois = null,
  selectedGroupe = null,
  comparisonCellValues,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: HeatmapMoisGroupePresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  // story S3 (AC5) — gate l'animation Nivo sur « Réduire les animations » (a11y). Additif byte-identique.
  const prefersReducedMotion = usePrefersReducedMotion()
  const isFilterable = !!onSelect

  const isHighlightingMois = selectedMois !== null && selectedMois !== undefined
  // story 18-10 (D3) : `groupe` contraint ⇒ on voile les lignes non sélectionnées. Un `[]`
  // (inatteignable, garde uniforme) ne déclenche PAS la couche (cohérence `axisHasValue`).
  const isHighlightingGroupe =
    selectedGroupe != null && (!Array.isArray(selectedGroupe) || selectedGroupe.length > 0)

  // Le filtre courant de la dimension émise : le groupe posé au niveau de drill affiché.
  const etiquette = useEtiquetteTactile(selectedGroupe)
  const valeurEtiquetee = etiquette.valeurEtiquetee
  const idHachures = useIdHachures()
  const cellulesNonLocalisees = useMemo(
    () => rows.flatMap((r) => r.data.filter((c) => c.nonLocalise).map((c) => `${nomLigne(r.id)}, ${c.x}`)),
    [rows],
  )

  const layers = useMemo(() => {
    const base: any[] = ['grid', 'axes', 'cells', 'legends', 'annotations']
    if (cellulesNonLocalisees.length > 0) base.splice(base.indexOf('cells') + 1, 0, makeHachuresLayer(idHachures))
    // Insertion APRÈS 'cells' (miroir `makeMonthDimLayer`). Les deux voiles peuvent coexister
    // (mois ET groupe filtrés) : le mois s'insère en premier, le groupe juste après — l'ordre
    // entre les deux voiles est sans effet visuel (overlays blancs cumulatifs, pointer-events none).
    if (isHighlightingMois) {
      base.splice(base.indexOf('cells') + 1, 0, makeMonthDimLayer(selectedMois ?? null))
    }
    if (isHighlightingGroupe) {
      base.splice(base.indexOf('cells') + 1, 0, makeGroupeDimLayer(selectedGroupe ?? null))
    }
    // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
    if (mode === 'dashboard' && valeurEtiquetee !== null) {
      base.push(makeHaloLigneLayer(valeurEtiquetee))
    }
    return base
  }, [isHighlightingMois, selectedMois, isHighlightingGroupe, selectedGroupe, mode, valeurEtiquetee, cellulesNonLocalisees.length, idHachures])

  // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : sans descente, aucune
  // cellule ne filtre, et la main que Nivo pose sur chaque cellule est neutralisée (globals.css).
  const cellulesCliquables = isFilterable && canDrillDown && !!drillDim

  const hasComparison =
    !!comparisonCellValues && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  if (rows.length === 0) {
    return <NoDataAnimation message="Aucune donnée de phénologie disponible" />
  }

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (cell: { serieId: string | number; color: string; data: unknown }): Omit<ChartTooltipContentProps, 'actions'> => {
    const groupe = String(cell.serieId)
    const moisLabel = String((cell.data as HeatmapCell).x)
    const rawY = (cell.data as HeatmapCell).rawY
    const compValue: number | null = hasComparison
      ? (comparisonCellValues!.get(`${groupe}|${moisLabel}`) ?? null)
      : null
    return {
      ...infobulleTaxon(nomAffichableValeur(groupe)),
      color: cell.color,
      value: rawY,
      unit: 'observation(s)',
      context: { key: 'Mois', value: moisLabel },
      currentTerritoireLabel: hasComparison ? currentTerritoireLabel : undefined,
      comparison: hasComparison ? {
        value: compValue,
        territoireLabel: comparisonTerritoireLabel!,
      } : undefined,
    }
  }

  // Enveloppe `h-full` : la racine qui lit le geste au `pointerdown` (comme RedListBar).
  return (
    <div className="h-full relative" {...etiquette.racineProps}>
    <LegendeNonLocalise periodes={cellulesNonLocalisees} className="absolute right-2 bottom-0 z-10 bg-white/80 rounded px-1" />
    <ResponsiveHeatMap
      data={rows}
      layers={layers}
      margin={resolveMargin(HEATMAP_MARGINS, mode)}
      axisTop={null}
      axisBottom={{ tickSize: 5, tickPadding: 5, tickRotation: -35 }}
      axisLeft={{ tickSize: 5, tickPadding: 5, tickRotation: 0, format: (v) => nomLigne(String(v)) }}
      colors={{ type: 'quantize', colors: chartRamp }}
      emptyColor="#f0f0f0"
      borderRadius={2}
      borderWidth={1}
      borderColor={{ from: 'color', modifiers: [['darker', 0.4]] }}
      label={(cell) => String((cell.data as unknown as HeatmapCell).rawY || '')}
      labelTextColor={(cell) => getContrastTextColor(cell.color)}
      animate={!prefersReducedMotion}
      motionConfig="gentle"
      hoverTarget="cell"
      onClick={cellulesCliquables
        ? (cell) => etiquette.surSelection({
            sel: { dim: drillDim!, value: String(cell.serieId) },
            libelle: nomLigne(String(cell.serieId)),
            contenu: contenuDe(cell),
            onSelect: onSelect!,
          })
        : undefined}
      onMouseEnter={(_cell, evenement) => surEntreeDatum(evenement, cellulesCliquables)}
      onMouseLeave={(_cell, evenement) => surSortieDatum(evenement)}
      tooltip={({ cell }) => {
        // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
        if (etiquette.auDoigt(isFilterable)) return null
        return (
          <ChartTooltipContent
            {...contenuDe(cell)}
            actions={canDrillDown && drillLevelLabel ? [`Cliquez pour filtrer par ${drillLevelLabel}`] : undefined}
          />
        )
      }}
    />
    </div>
  )
}
