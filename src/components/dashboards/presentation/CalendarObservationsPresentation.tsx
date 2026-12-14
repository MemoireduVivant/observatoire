// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du calendrier d'observations journalières
 * (story 16-6, T2). Extraite de `CalendarObservations` côté territoire — **rendu
 * identique**, découplée du store. Reçoit ses jours `{day,value}` **déjà chargés** : le
 * chargement réseau (`loadTerritoireCalendar`) reste au conteneur territoire ; côté
 * fiche, l'adaptateur projette le grain journalier 16-1.
 *
 * Conserve `useChartRamp`/`useChartRenderMode`. N'importe AUCUN `useAppStore`/
 * `loadTerritoireCalendar`/`applyFilterEvent`.
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un jour ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME clic (bascule de
 * `data-selected` puis `onSelect`). Souris et clavier : inchangés. Un halo entoure la case
 * étiquetée : `@nivo/calendar` n'accepte aucune couche, il est dessiné dans un `<svg>` superposé,
 * aux coordonnées que Nivo donne au jour (`x`, `y`, `size`, dans le repère de ses marges).
 */

import React, { useCallback, useMemo, useState } from 'react'
import { ResponsiveCalendar } from '@nivo/calendar'
import type { CalendarDay } from '@/types'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { CONTEXTE_JOUR_NON_LOCALISE } from '@/lib/sensibilite/textesDiffusion'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { useComparisonScale, useIsComparisonMode } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMax } from '@/lib/comparisonScaleFallback'
import { resolveMargin } from '@/lib/chartMargins'
import { MOIS_COURTS } from '@/lib/moisLibelles'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { useDimensionEstMultiple } from '@/contexts/MultipliciteFiltreContext'
import { HaloCadre } from './haloEtiquette'
import { isValueInFilter } from '@/utils/filterHelpers'
import type { ChartSelection } from './types'

export const CALENDAR_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 20, bottom: 10, left: 40 },
  'export-capture':    { top: 50, right: 20, bottom: 10, left: 40 },
  'export-fullscreen': { top: 30, right: 20, bottom: 10, left: 40 },
}

export interface CalendarYearWindow {
  year: number
  from: string
  to: string
  isCurrent: boolean
}

export interface CalendarObservationsPresentationProps {
  /** Fenêtres annuelles à rendre (1 `<ResponsiveCalendar>` par entrée). */
  years: CalendarYearWindow[]
  /** Jours `{day:'YYYY-MM-DD', value}` déjà filtrés sur la fenêtre affichée. */
  data: CalendarDay[]
  /** Metric courante — pilote l'unité du tooltip. */
  metric: 'obs' | 'especes'
  /** Geste émis au clic jour (`date`). `noop` par défaut. */
  onSelect?: (sel: ChartSelection) => void
  /** Un filtre date est-il actif (CSS highlight) ? */
  isHighlighting?: boolean
  /**
   * Les dates filtrées (story backlog-smartphone-11) : au doigt, le bouton de l'étiquette se calcule
   * contre elles (« Ajouter », ou aucun bouton sur un jour déjà filtré). Absentes : repli sur
   * l'attribut `data-selected` que pose le clic, aveugle à un filtre venu d'un lien partagé.
   */
  selectedDates?: string | string[] | null
  /** clip-path CSS de l'année en cours (masque les mois non écoulés). */
  currentYearClip?: string
  /** Valeurs comparées `Map<'YYYY-MM-DD', value>` (tooltip miroir). */
  comparisonDayValues?: Map<string, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  /** Enregistre le conteneur DOM de chaque année (cleanup `data-selected` au conteneur). */
  setYearRef?: (year: number, el: HTMLDivElement | null) => void
}

export default function CalendarObservationsPresentation({
  years,
  data,
  metric,
  onSelect,
  isHighlighting = false,
  selectedDates,
  currentYearClip,
  comparisonDayValues,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
  setYearRef,
}: CalendarObservationsPresentationProps) {
  const { mode } = useChartRenderMode()
  const chartRamp = useChartRamp()
  const isFilterable = !!onSelect

  // L'étiquette se ferme quand le filtre change : les dates filtrées si le conteneur les donne,
  // sinon leur seule existence (`isHighlighting`).
  const etiquette = useEtiquetteTactile(selectedDates !== undefined ? selectedDates : (isHighlighting ? 'date' : null))
  const estMultiple = useDimensionEstMultiple()
  // La case touchée, pour le halo : sa place dans la grille de Nivo, lue au clic.
  const [caseTouchee, setCaseTouchee] = useState<{ year: number; day: string; x: number; y: number; size: number } | null>(null)

  const calendarColors = useMemo(() => {
    const baseColor = chartRamp[0] ?? '#2d5016'
    const hex = baseColor.replace(/^#/, '')
    const r = parseInt(hex.substring(0, 2), 16)
    const g = parseInt(hex.substring(2, 4), 16)
    const b = parseInt(hex.substring(4, 6), 16)
    if (isNaN(r) || isNaN(g) || isNaN(b)) {
      return ['#dfe4dc', '#c1ccb8', '#a2b493', '#809a6e', '#2d5016']
    }
    const blend = (a: number) => {
      const mix = (c: number) => Math.round(a * c + (1 - a) * 255).toString(16).padStart(2, '0')
      return `#${mix(r)}${mix(g)}${mix(b)}`
    }
    return [blend(0.15), blend(0.35), blend(0.55), blend(0.75), baseColor]
  }, [chartRamp])

  const hasComparison =
    !!comparisonDayValues && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  // Story backlog-sensibilite-7 (AC5) : jours dont toutes les observations sont non localisées.
  const joursNonLocalises = useMemo(
    () => new Set(data.filter((d) => d.non_localise === true).map((d) => d.day)),
    [data],
  )

  // Échelle partagée en mode comparaison (story 28-4.2, D2/D3), patron `BumpStatutsLR` :
  // la CONTRIBUTION est conditionnée, jamais la décision de repli — celle-ci reste
  // entièrement dans `resolveScaleMax`, seul endroit du dépôt où elle est tranchée.
  //
  // ⚠️ La condition n'est pas du confort, elle protège TROIS surfaces hors périmètre.
  // Ce composant rend une `<ResponsiveCalendar>` PAR ANNÉE, chacune sur ses propres jours
  // et jusqu'ici en `maxValue="auto"` : l'échelle de couleur est donc, hors comparaison,
  // par ANNÉE et non par colonne. Un branchement inconditionnel ferait rendre `localMax`
  // au repli et basculerait toutes les années sur une échelle commune — changement de
  // rendu visible sur la fiche espèce, la fiche taxon et la fiche territoire, qu'aucun
  // test n'attraperait. Avec `localMax = 0` hors comparaison, `resolveScaleMax` rend
  // `'auto'` : rendu byte-identique à avant (AC-NEG-2).
  //
  // ⚠️ La clé porte la MÉTRIQUE. Les deux colonnes montent deux instances de
  // `CalendarObservations`, dont l'état `metric` est LOCAL : le visiteur peut mettre la
  // gauche en « Observations » et la droite en « Espèces distinctes ». Une clé unique
  // graduerait alors des observations sur un maximum d'espèces distinctes — une échelle
  // partagée FAUSSE, plus trompeuse que deux échelles indépendantes puisqu'elle porte la
  // promesse que la comparaison est valide. Sous des métriques différentes, chaque colonne
  // est seule sous sa clé et se gradue sur elle-même, c'est-à-dire le comportement d'avant.
  //
  // ⚠️ Le max est pris sur les jours RÉELLEMENT PEINTS, avec le prédicat exact du rendu
  // (`d.day >= from && d.day <= to`, une fenêtre de `years`), et surtout PAS sur `data`
  // entier. Relevé en revue adverse (couche cas-limites) : `data` arrive du conteneur
  // filtré sur un INTERVALLE CONTINU `[premières fenêtres … dernière]`
  // (`CalendarObservations.tsx`, `dataInRange`), alors que `years` peut être NON CONTIGU —
  // la sélection d'années est multiple (`selectedAnnee` ∋ 2015 et 2025 ⇒ deux fenêtres,
  // et neuf années intermédiaires encore présentes dans `data`). Sur `data` entier, le max
  // publié viendrait alors d'un pic d'une année que personne n'affiche : les quatre
  // calendriers se peindraient pâles, sans qu'aucune case à l'écran n'explique le
  // dénominateur. Le rendu re-filtre déjà par année (`yearData`) ; ce calcul suit la même
  // règle, sinon l'échelle et le dessin ne parlent pas de la même donnée.
  const enComparaison = useIsComparisonMode()
  const localMax = useMemo(() => {
    if (!enComparaison) return 0
    let m = 0
    for (const d of data) {
      if (!years.some((y) => d.day >= y.from && d.day <= y.to)) continue
      const v = Number(d.value)
      if (Number.isFinite(v) && v > m) m = v
    }
    return m
  }, [enComparaison, data, years])
  const sharedMax = useComparisonScale(`CalendarObservations_${metric}`, localMax)
  const maxValue = resolveScaleMax(sharedMax, localMax)

  /**
   * Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. `null` sur une
   * date illisible (l'infobulle ne rend alors rien, comme avant).
   */
  const contenuDe = useCallback(
    (day: string, value: unknown, color: string): Omit<ChartTooltipContentProps, 'actions'> | null => {
      const date = new Date(day + 'T00:00:00')
      if (isNaN(date.getTime())) return null
      const formatted = date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
      const unit = metric === 'obs' ? 'observations' : 'espèces distinctes'
      const numericValue = Number(value)
      const safeValue = Number.isFinite(numericValue) ? numericValue : 0
      const comparisonValue: number | null = comparisonDayValues?.get(day) ?? null
      return {
        color,
        label: formatted,
        value: safeValue,
        unit,
        currentTerritoireLabel: hasComparison ? currentTerritoireLabel : undefined,
        comparison: hasComparison ? {
          value: comparisonValue,
          territoireLabel: comparisonTerritoireLabel!,
        } : undefined,
        ...(joursNonLocalises.has(day)
          ? { context: { key: CONTEXTE_JOUR_NON_LOCALISE.cle, value: CONTEXTE_JOUR_NON_LOCALISE.valeur } }
          : {}),
      }
    },
    [metric, comparisonDayValues, hasComparison, currentTerritoireLabel, comparisonTerritoireLabel, joursNonLocalises],
  )

  const auDoigt = etiquette.auDoigt
  const CustomTooltip = useMemo(
    () =>
      function CalendarTooltip({ day, value, color }: { day: string; value: string; color: string }) {
        // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
        if (auDoigt(isFilterable)) return null
        const contenu = contenuDe(day, value, color)
        if (!contenu) return null
        return (
          <ChartTooltipContent
            {...contenu}
            actions={isFilterable ? ['Cliquez pour filtrer par date'] : undefined}
          />
        )
      },
    [contenuDe, isFilterable, auDoigt],
  )

  if (years.length === 0) {
    return <div className="h-full flex items-center justify-center text-sm text-gray-400">Aucune donnée disponible</div>
  }

  const margin = resolveMargin(CALENDAR_MARGINS, mode)
  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const halo = mode === 'dashboard' && caseTouchee !== null && etiquette.valeurEtiquetee === caseTouchee.day
    ? caseTouchee
    : null

  return (
    <div className="flex flex-col gap-2" {...etiquette.racineProps}>
      {years.map(({ year, from: yFrom, to: yTo, isCurrent }) => {
        const yearData = data.filter((d) => d.day >= yFrom && d.day <= yTo)
        return (
          <div
            key={year}
            ref={(el) => setYearRef?.(year, el)}
            className={`relative hover:z-10${isCurrent && currentYearClip ? ' calendar-clip-current' : ''}${isHighlighting ? ' calendar-highlighting' : ''}`}
            style={{
              height: 160,
              ...(isCurrent && currentYearClip ? { '--calendar-clip': currentYearClip } as React.CSSProperties : {}),
            }}
          >
            <ResponsiveCalendar
              data={yearData}
              from={yFrom}
              to={yTo}
              emptyColor="#f3f4f6"
              colors={calendarColors}
              margin={margin}
              monthBorderColor="#e5e7eb"
              monthBorderWidth={2}
              dayBorderWidth={1}
              dayBorderColor="#ffffff"
              direction="horizontal"
              // backlog-mobile-3 (D10) — sans elle, Nivo écrit les mois en anglais (`timeFormat('%b')`).
              // Le 2ᵉ argument est `date.getMonth()`, donc 0 à 11.
              monthLegend={(_annee: number, mois: number) => MOIS_COURTS[mois]}
              tooltip={CustomTooltip}
              minValue={0}
              maxValue={maxValue}
              // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : un jour daté.
              onMouseEnter={(day, evenement) => surEntreeDatum(evenement, isFilterable && !!day.day)}
              onMouseLeave={(_day, evenement) => surSortieDatum(evenement)}
              onClick={isFilterable
                ? (day: any, event: React.MouseEvent<SVGRectElement>) => {
                    if (day.day) {
                      const rect = event.currentTarget as SVGRectElement
                      // Le clic souris, déplacé tel quel : le bouton de l'étiquette le rejoue.
                      const direct = () => {
                        if (rect.hasAttribute('data-selected')) {
                          rect.removeAttribute('data-selected')
                        } else {
                          rect.setAttribute('data-selected', 'true')
                        }
                        onSelect!({ dim: 'date', value: day.day })
                      }
                      const contenu = contenuDe(day.day, day.value, day.color)
                      const libelle = contenu?.label ?? day.day
                      // Le filtre de CE jour : la liste des dates quand le conteneur la donne, sinon
                      // l'attribut `data-selected` que ce clic pose et que le conteneur nettoie.
                      // Déjà filtré ⇒ aucun bouton (le clic le retirerait, P3-3).
                      const dejaFiltre = selectedDates !== undefined
                        ? isValueInFilter(selectedDates, day.day)
                        : isHighlighting && rect.hasAttribute('data-selected')
                      const autreDatePosee = selectedDates !== undefined
                        ? !dejaFiltre && selectedDates !== null && selectedDates.length > 0
                        : isHighlighting
                      setCaseTouchee({ year, day: day.day, x: day.x, y: day.y, size: day.size })
                      etiquette.surGeste({
                        valeur: day.day,
                        // Date illisible (jamais vue de Nivo) : le jour brut, sans valeur.
                        contenu: contenu ?? { color: day.color, label: day.day, value: 0, unit: '' },
                        action: dejaFiltre
                          ? null
                          : {
                              label: autreDatePosee && estMultiple('date')
                                ? `Ajouter ${libelle} au filtre`
                                : `Filtrer sur ${libelle}`,
                              run: direct,
                            },
                        direct,
                      })
                    }
                  }
                : undefined}
            />
            {halo?.year === year && (
              <svg className="pointer-events-none absolute inset-0 overflow-visible" width="100%" height="100%" aria-hidden="true">
                <g transform={`translate(${margin.left},${margin.top})`}>
                  <HaloCadre x={halo.x} y={halo.y} width={halo.size} height={halo.size} />
                </g>
              </svg>
            )}
          </div>
        )
      })}
    </div>
  )
}
