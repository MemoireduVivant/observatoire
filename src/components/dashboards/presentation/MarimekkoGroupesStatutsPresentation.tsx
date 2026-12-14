// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du Marimekko « Groupes × Statuts » (story
 * `backlog-vue-tableau-7`, D7-3). Extraite de `MarimekkoGroupesStatuts` côté territoire, **rendu
 * identique**, découplée du store : ses props existent, la Vue tableau les projette (famille
 * `marimekko`). Conserve `useChartRenderMode`. N'importe AUCUN store / `filterObservations` /
 * `applyFilterEvent`.
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'une cellule ouvre une étiquette au
 * lieu de filtrer ; son bouton rejoue le MÊME `onSelect`. Souris et clavier : inchangés.
 */

import React, { useCallback, useMemo } from 'react'
import { ResponsiveMarimekko } from '@nivo/marimekko'
import type { BarDatum, CustomLayerProps, Layer, TooltipProps } from '@nivo/marimekko'
import { isValueInFilter } from '@/utils/filterHelpers'
import { LR_COLORS } from '@/utils/colors'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { infobulleTaxon, nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import type { ActionEtiquette } from '@/lib/responsive/etiquetteTactile'
import { categoriesMarimekko, type MarimekkoEntry } from '@/lib/charts/construire/marimekko'
import { HaloCadre } from './haloEtiquette'

const GRAY_COLOR = '#d1d5db'

/**
 * Série `backlog-noms-fr` (story 4, D-N1) : le nom AFFICHÉ d'une colonne. Le niveau change au drill
 * (groupe INPN, ordre, famille) : `nomAffichableValeur` le nomme sans connaître le rang, un groupe
 * INPN ressort tel quel. L'`id` de colonne et la valeur du clic restent latins (D-N2).
 */
const nomColonne = (id: string) => infobulleTaxon(nomAffichableValeur(id))

export const MARIMEKKO_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 20, bottom: 80, left: 60 },
  'export-capture':    { top: 50, right: 20, bottom: 80, left: 60 },
  'export-fullscreen': { top: 30, right: 20, bottom: 80, left: 60 },
}

export interface MarimekkoGroupesStatutsPresentationProps {
  /** Une colonne par valeur du niveau affiché, la plus large à gauche ; `null` : aucune donnée. */
  data: MarimekkoEntry[] | null
  /** Mot de la phrase d'action des infobulles (« Cliquez pour filtrer par {motAction} et statut LR »). */
  motAction: string
  /** Le filtre posé sur le niveau affiché (surlignage, et bouton de l'étiquette). */
  activeGroupe?: string | string[] | null
  activeLR?: string | string[] | null
  /** Geste neutre : filtrer sur la colonne ET la catégorie. */
  onSelect: (groupe: string, statut: string) => void
  /** Miroir de comparaison : `'<valeur>|<catégorie>'` → nombre d'espèces du territoire comparé. */
  comparisonCellValues?: Map<string, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function MarimekkoGroupesStatutsPresentation({
  data,
  motAction,
  activeGroupe,
  activeLR,
  onSelect,
  comparisonCellValues,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: MarimekkoGroupesStatutsPresentationProps) {
  const { mode } = useChartRenderMode()
  const hasComparison = !!comparisonCellValues && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  // Story backlog-smartphone-11 : ses deux filtres courants, aplatis : si l'un change, l'étiquette se ferme.
  const courants = useMemo(
    () => [activeGroupe, activeLR]
      .flatMap((v) => (v == null ? [] : Array.isArray(v) ? v : [v])) as Array<string | number>,
    [activeGroupe, activeLR],
  )
  const etiquette = useEtiquetteTactile(courants)
  const { auDoigt, surGeste, valeurEtiquetee } = etiquette

  const MarimekkoCellTooltip = useCallback(({ bar }: TooltipProps<MarimekkoEntry>) => {
    // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
    if (auDoigt()) return <></>
    const rawCount = bar.datum.data[bar.id as keyof MarimekkoEntry] as number
    const total = bar.datum.value
    const compCount: number | null = hasComparison
      ? (comparisonCellValues!.get(`${String(bar.datum.id)}|${String(bar.id)}`) ?? null)
      : null
    const colonne = nomColonne(String(bar.datum.id))
    return (
      <ChartTooltipContent
        color={bar.color}
        label={`${colonne.label} : ${bar.id}`}
        {...(colonne.surtitre ? { surtitre: colonne.surtitre } : {})}
        value={rawCount}
        unit="espèce(s)"
        context={{ key: 'Total groupe', value: `${total} (${Math.round(100 * rawCount / Math.max(total, 1))}%)` }}
        actions={[`Cliquez pour filtrer par ${motAction} et statut LR`]}
        currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
        comparison={hasComparison ? {
          value: compCount,
          territoireLabel: comparisonTerritoireLabel!,
        } : undefined}
      />
    )
  }, [motAction, hasComparison, comparisonCellValues, currentTerritoireLabel, comparisonTerritoireLabel, auDoigt])

  const handleClick = useCallback((bar: BarDatum<MarimekkoEntry>) => {
    const groupe = String(bar.datum.id)
    const statut = String(bar.id)
    // D3 : le bouton rejoue CE geste, à l'identique (`docs/store-reference.md`).
    const gestes = () => onSelect(groupe, statut)
    // D8 : un seul bouton pour les deux dimensions. Une valeur déjà filtrée serait RETIRÉE par la
    // bascule : aucun bouton alors (P3-3), l'entonnoir de la stat reste le lieu du retrait.
    const dejaFiltre = isValueInFilter(activeGroupe ?? null, groupe)
      || isValueInFilter(activeLR ?? null, statut)
    const colonne = nomColonne(groupe)
    const action: ActionEtiquette | null = dejaFiltre ? null : { label: `Filtrer sur ${colonne.label} et ${statut}`, run: gestes }
    const rawCount = bar.datum.data[bar.id as keyof MarimekkoEntry] as number
    surGeste({
      valeur: `${groupe}|${statut}`,
      contenu: {
        color: bar.color,
        label: `${colonne.label} : ${statut}`,
        ...(colonne.surtitre ? { surtitre: colonne.surtitre } : {}),
        value: rawCount,
        unit: 'espèce(s)',
        context: { key: 'Total groupe', value: `${bar.datum.value} (${Math.round(100 * rawCount / Math.max(bar.datum.value, 1))}%)` },
      },
      action,
      direct: gestes,
    })
  }, [onSelect, activeGroupe, activeLR, surGeste])

  // Halo de la cellule étiquetée (au doigt), au tableau de bord seulement.
  const layers = useMemo<Layer<MarimekkoEntry>[]>(() => {
    if (mode !== 'dashboard' || valeurEtiquetee === null) return ['grid', 'axes', 'bars', 'legends']
    const HaloEtiquette = ({ bars }: CustomLayerProps<MarimekkoEntry>) => {
      const cible = bars.find((b) => `${String(b.datum.id)}|${String(b.id)}` === String(valeurEtiquetee))
      return cible ? <HaloCadre x={cible.x} y={cible.y} width={cible.width} height={cible.height} /> : null
    }
    return ['grid', 'axes', 'bars', HaloEtiquette, 'legends']
  }, [mode, valeurEtiquetee])

  const categories = useMemo(() => categoriesMarimekko(data ?? []), [data])
  // Dimensions Marimekko : format attendu par @nivo/marimekko
  const dimensions = useMemo(() => categories.map(cat => ({ id: cat, value: cat })), [categories])

  if (!data) {
    return <NoDataAnimation message="Aucune donnée disponible" portee="territoire" />
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-0.5 px-2 pt-1 pb-1 text-xs">
        {categories.map(cat => (
          <span key={cat} className="flex items-center gap-1">
            <span style={{ display: 'inline-block', width: 10, height: 10, backgroundColor: LR_COLORS[cat], borderRadius: 2 }} />
            <span className="text-gray-600">{cat}</span>
          </span>
        ))}
      </div>
      <div className="flex-1 min-h-0" {...etiquette.racineProps}>
      <ResponsiveMarimekko<MarimekkoEntry>
        data={data}
        dimensions={dimensions}
        id="id"
        value="thickness"
        layout="vertical"
        offset="expand"
        margin={resolveMargin(MARIMEKKO_MARGINS, mode)}
        colors={(datum) => {
          const baseColor = LR_COLORS[datum.id] ?? '#e5e5e5'
          if (activeLR && !isValueInFilter(activeLR, datum.id)) return GRAY_COLOR
          return baseColor
        }}
        borderWidth={1}
        borderColor={{ from: 'color', modifiers: [['darker', 0.3]] }}
        axisTop={null}
        axisRight={null}
        axisBottom={{
          tickSize: 5,
          tickPadding: 10,
          legend: 'Groupe taxonomique',
          legendPosition: 'middle',
          legendOffset: 60,
        }}
        axisLeft={{
          tickSize: 5,
          tickPadding: 5,
          format: (v: number) => `${Math.round(v * 100)}%`,
          legend: 'Proportion par statut UICN',
          legendPosition: 'middle',
          legendOffset: -50,
        }}
        tooltip={MarimekkoCellTooltip}
        onClick={handleClick}
        // Le clic est sans condition : toute cellule filtre, le curseur le dit (backlog-cliquables-4).
        onMouseEnter={(_bar, evenement) => surEntreeDatum(evenement, true)}
        onMouseLeave={(_bar, evenement) => surSortieDatum(evenement)}
        layers={layers}
        isInteractive
      />
      </div>
    </div>
  )
}
