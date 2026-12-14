// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fenêtres annuelles du calendrier d'observations en fiche (story 16-7 — A.8/placement ;
 * fenêtre paginée 4 ans — story prep-postepic16-3, P11).
 *
 * `CalendarObservationsPresentation` (16-6) attend des `CalendarYearWindow[]` (1
 * `<ResponsiveCalendar>` par année). Le calcul des fenêtres est un concern de PLACEMENT
 * (16-7), pas de l'adaptateur 16-6 qui ne projette que les jours. PUR : dérive les années
 * peuplées du journalier (16-1), triées décroissant.
 *
 * ⚠️ Le plafond `MAX_CALENDAR_YEARS = 8` (16-7) est SUPPRIMÉ (prep-postepic16-3) : il devient
 * inutile dès lors que la PAGINATION borne le viewport. `ficheCalendarYears` retourne désormais
 * TOUTES les années peuplées ; {@link ficheCalendarWindow} en sélectionne 4 (anti-débordement,
 * parité territoire `CalendarObservations.tsx` — fenêtre roulante de 4 ans).
 *
 * Divergence d'ancrage territoire ⇄ fiche : le territoire ancre sur l'année calendaire courante
 * (couplé `Date`) ; la fiche pagine sur la LISTE des années EFFECTIVEMENT PEUPLÉES (un taxon
 * ancien — dernière obs en 1998 — ne doit pas afficher 4 calendriers vides). Seule l'arithmétique
 * de pagination est réutilisée (slice de 4, offset borné, flags), pas l'ancrage calendaire.
 */
import type { CalendarYearWindow } from '@/components/dashboards/presentation/CalendarObservationsPresentation'

/** Taille de la fenêtre roulante (nombre d'années rendues simultanément). Parité territoire. */
export const FICHE_CALENDAR_WINDOW = 4

/**
 * Construit les fenêtres annuelles à partir du journalier (`{ date_iso }`). Années
 * DISTINCTES effectivement peuplées, triées décroissant (offset 0 = la plus récente).
 * `isCurrent:false` (V1 fiche : pas de clip-path d'année en cours — rendu complet, neutre).
 * TOUTES les années sont retournées (cap supprimé) ; le fenêtrage est délégué à
 * {@link ficheCalendarWindow}.
 */
export function ficheCalendarYears(
  journalier: ReadonlyArray<{ date_iso: string }>,
): CalendarYearWindow[] {
  const years = new Set<number>()
  for (const p of journalier) {
    const y = Number(p.date_iso?.slice(0, 4))
    if (Number.isFinite(y) && y > 0) years.add(y)
  }
  return [...years]
    .sort((a, b) => b - a)
    .map((year) => ({ year, from: `${year}-01-01`, to: `${year}-12-31`, isCurrent: false }))
}

/**
 * Sélectionne une fenêtre de {@link FICHE_CALENDAR_WINDOW} années dans la liste `years`
 * (supposée triée décroissant : offset 0 = la plus récente). PUR — pas de store, pas de `Date`.
 *
 *  - `window` = `years.slice(offsetClampé, offsetClampé + 4)` ;
 *  - `canPrev` (← vers les années plus ANCIENNES) = `offset + 4 < years.length` ;
 *  - `canNext` (→ vers les années plus RÉCENTES) = `offset > 0` ;
 *  - l'offset est clampé dans `[0, max(0, years.length - 4)]` (défensif si l'appelant dépasse).
 */
export function ficheCalendarWindow(
  years: CalendarYearWindow[],
  yearOffset: number,
): { window: CalendarYearWindow[]; canPrev: boolean; canNext: boolean } {
  const maxOffset = Math.max(0, years.length - FICHE_CALENDAR_WINDOW)
  const offset = Math.min(Math.max(0, yearOffset), maxOffset)
  return {
    window: years.slice(offset, offset + FICHE_CALENDAR_WINDOW),
    canPrev: offset + FICHE_CALENDAR_WINDOW < years.length,
    canNext: offset > 0,
  }
}
