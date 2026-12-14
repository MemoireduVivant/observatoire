// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Wrapper de PLACEMENT du calendrier d'observations en fiche (story prep-postepic16-3, P11) —
 * partagé espèce ET taxon (le `case 'calendarObs'` était identique mot pour mot dans les deux
 * bindings ; un wrapper unique évite la divergence).
 *
 * Détient l'état LOCAL `yearOffset` (`useState`, PAS de store fiche ni territoire — conforme P11
 * « state local de la présentation calendrier ») et rend une barre de navigation préc/suiv au
 * style territoire (`CalendarObservations.tsx`) AU-DESSUS de la présentation pure
 * `CalendarObservationsPresentation`. La fenêtre roulante de 4 ans (anti-débordement : 8 années
 * empilées dans un cadre fixe débordaient sans scroll) est calculée par le helper PUR
 * {@link ficheCalendarWindow}.
 *
 * ⚠️ Ne RÉIMPLÉMENTE PAS la sélection : `onSelect` est transmis TEL QUEL à la présentation
 * (le clic-date `{dim:'date'}` → `{axis:'temporal'}` passe par la chaîne inchangée — AC6).
 * N'importe NI store NI `Date` (parité fiche : pagination sur la liste d'années PEUPLÉES, pas
 * sur l'année calendaire courante comme le territoire). `'use client'` (interactif).
 */

import { useEffect, useMemo, useState } from 'react'
import NoDataAnimation from '@/components/NoDataAnimation'
import CalendarObservationsPresentation from '@/components/dashboards/presentation/CalendarObservationsPresentation'
import type { ChartSelection } from '@/components/dashboards/presentation/types'
import {
  ficheCalendarYears,
  ficheCalendarWindow,
  FICHE_CALENDAR_WINDOW,
} from '@/lib/fiches/ficheCalendarWindows'
import { ficheJournalierToCalendarProps } from '@/lib/fiches/ficheHeavyChartAdapters'

export interface FicheCalendarObservationsProps {
  /** Journalier (16-1) — `{ date_iso, nb_obs }`. Alimente jours (adaptateur) + années (fenêtre). */
  journalier: ReadonlyArray<{ date_iso: string; nb_obs: number }>
  /** Geste émis au clic jour — transmis TEL QUEL à la présentation (axe temporal en aval). */
  onSelect?: (sel: ChartSelection) => void
  /** Un filtre temporel est-il actif (CSS highlight) ? */
  isHighlighting?: boolean
}

export default function FicheCalendarObservations({
  journalier,
  onSelect,
  isHighlighting = false,
}: FicheCalendarObservationsProps) {
  const [yearOffset, setYearOffset] = useState(0)

  const years = useMemo(() => ficheCalendarYears(journalier), [journalier])
  const calendarProps = useMemo(() => ficheJournalierToCalendarProps(journalier), [journalier])

  // Réinitialise la pagination quand la fiche change (journalier d'identité différente) — miroir
  // de CalendarObservations.tsx (`setYearOffset(0)` sur changement de zone), ici via `journalier`.
  useEffect(() => {
    setYearOffset(0)
  }, [journalier])

  const { window, canPrev, canNext } = useMemo(
    () => ficheCalendarWindow(years, yearOffset),
    [years, yearOffset],
  )

  const rangeLabel =
    window.length === 0
      ? ''
      : window.length === 1
        ? String(window[0].year)
        : `${window[0].year} — ${window[window.length - 1].year}`

  // story 18-59 (AC8) — ÉTAT-VIDE HONNÊTE. Le calendrier est désormais réactif aux filtres : un filtre
  // sans jour (ex. tout-ou-rien espèce non-matché, mois/années sans observation) le vide. On affiche un
  // MOT (`NoDataAnimation`, parité territoire `CalendarObservations`) plutôt qu'une grille nue + une
  // barre de navigation vide qui ressemblerait à une erreur (décision F).
  if (journalier.length === 0) {
    return (
      <div className="h-full flex flex-col">
        <NoDataAnimation message="Aucune observation pour ce filtre" />
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-2">
        {/* « ← Années précédentes » = vers le PASSÉ = augmenter l'offset (parité territoire). */}
        <button
          type="button"
          onClick={() => setYearOffset((o) => o + FICHE_CALENDAR_WINDOW)}
          disabled={!canPrev}
          className="text-xs px-2 py-1 rounded-md bg-white/60 hover:bg-white/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1"
        >
          ← Années précédentes
        </button>
        <span className="text-xs text-gray-500">{rangeLabel}</span>
        {/* « Années suivantes → » = vers le PRÉSENT = diminuer l'offset (borné à 0). */}
        <button
          type="button"
          onClick={() => setYearOffset((o) => Math.max(0, o - FICHE_CALENDAR_WINDOW))}
          disabled={!canNext}
          className="text-xs px-2 py-1 rounded-md bg-white/60 hover:bg-white/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1"
        >
          Années suivantes →
        </button>
      </div>
      <CalendarObservationsPresentation
        years={window}
        {...calendarProps}
        metric="obs"
        isHighlighting={isHighlighting}
        onSelect={onSelect}
      />
    </div>
  )
}
