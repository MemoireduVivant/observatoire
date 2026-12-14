// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `ficheCalendarWindows.ts` (story prep-postepic16-3, P11).
 *
 * Verrouille :
 *  - `ficheCalendarYears` : TOUTES les années peuplées (cap `MAX_CALENDAR_YEARS` supprimé),
 *    distinctes, triées décroissant, `isCurrent:false`.
 *  - `ficheCalendarWindow` : fenêtre PURE de 4 ans + flags `canPrev`/`canNext`, offset clampé
 *    (défensif aux deux extrémités), sans store ni `Date`.
 */
import { describe, it, expect } from 'vitest'
import {
  ficheCalendarYears,
  ficheCalendarWindow,
  FICHE_CALENDAR_WINDOW,
} from '../ficheCalendarWindows'

const day = (iso: string) => ({ date_iso: iso })

describe('ficheCalendarYears — années peuplées (cap supprimé)', () => {
  it('dérive les années DISTINCTES, triées décroissant, isCurrent:false', () => {
    const years = ficheCalendarYears([
      day('2020-03-01'),
      day('2022-07-12'),
      day('2020-11-30'), // doublon d'année 2020
      day('2018-01-05'),
    ])
    expect(years.map((y) => y.year)).toEqual([2022, 2020, 2018])
    expect(years.every((y) => y.isCurrent === false)).toBe(true)
    expect(years[0]).toEqual({ year: 2022, from: '2022-01-01', to: '2022-12-31', isCurrent: false })
  })

  it('ne plafonne PLUS à 8 : retourne toutes les années peuplées (10 ici)', () => {
    const journalier = Array.from({ length: 10 }, (_, i) => day(`${2015 + i}-06-01`))
    const years = ficheCalendarYears(journalier)
    expect(years).toHaveLength(10)
    expect(years[0].year).toBe(2024)
    expect(years[9].year).toBe(2015)
  })

  it('ignore les dates non parsables / vides', () => {
    const years = ficheCalendarYears([day(''), day('xxxx-01-01'), day('2021-05-05')])
    expect(years.map((y) => y.year)).toEqual([2021])
  })

  it('journalier vide → []', () => {
    expect(ficheCalendarYears([])).toEqual([])
  })
})

describe('ficheCalendarWindow — fenêtre paginée pure de 4 ans', () => {
  const years = ficheCalendarYears(
    [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019].map((y) => day(`${y}-06-01`)),
  ) // 8 années, triées décroissant → pagination step-4 propre (2 pages pleines)

  it('FICHE_CALENDAR_WINDOW vaut 4', () => {
    expect(FICHE_CALENDAR_WINDOW).toBe(4)
  })

  it('offset 0 → les 4 années les plus récentes, canNext=false, canPrev=true', () => {
    const { window, canPrev, canNext } = ficheCalendarWindow(years, 0)
    expect(window.map((y) => y.year)).toEqual([2026, 2025, 2024, 2023])
    expect(canNext).toBe(false) // déjà à la fenêtre la plus récente
    expect(canPrev).toBe(true) // il reste 4 années plus anciennes
  })

  it('offset 4 → page suivante pleine, canPrev=false (dernière page), canNext=true', () => {
    const { window, canPrev, canNext } = ficheCalendarWindow(years, 4)
    expect(window.map((y) => y.year)).toEqual([2022, 2021, 2020, 2019])
    expect(canPrev).toBe(false)
    expect(canNext).toBe(true)
  })

  it('clamp HAUT : offset au-delà du max retombe sur la dernière fenêtre valide', () => {
    // max offset = years.length - 4 = 4 → window = years.slice(4, 8)
    const { window, canPrev, canNext } = ficheCalendarWindow(years, 999)
    expect(window.map((y) => y.year)).toEqual([2022, 2021, 2020, 2019])
    expect(canPrev).toBe(false)
    expect(canNext).toBe(true)
  })

  it('clamp BAS : offset négatif retombe sur la fenêtre la plus récente', () => {
    const { window, canPrev, canNext } = ficheCalendarWindow(years, -3)
    expect(window.map((y) => y.year)).toEqual([2026, 2025, 2024, 2023])
    expect(canNext).toBe(false)
    expect(canPrev).toBe(true)
  })

  it('clamp HAUT partiel (6 années, step-4) : offset 4 → clampé à 2, fenêtre chevauchante bornée', () => {
    const six = ficheCalendarYears(
      [2026, 2025, 2024, 2023, 2022, 2021].map((y) => day(`${y}-06-01`)),
    )
    // max offset = 6 - 4 = 2 → un clic « précédentes » (offset 4) clampe sur la dernière fenêtre.
    const { window, canPrev, canNext } = ficheCalendarWindow(six, 4)
    expect(window.map((y) => y.year)).toEqual([2024, 2023, 2022, 2021])
    expect(canPrev).toBe(false)
    expect(canNext).toBe(true)
  })

  it('< 4 années peuplées → window = toutes, canPrev=canNext=false', () => {
    const few = ficheCalendarYears([day('2023-01-01'), day('2022-01-01')])
    const { window, canPrev, canNext } = ficheCalendarWindow(few, 0)
    expect(window.map((y) => y.year)).toEqual([2023, 2022])
    expect(canPrev).toBe(false)
    expect(canNext).toBe(false)
  })

  it('exactement 4 années → window = toutes, aucun bouton actif', () => {
    const four = ficheCalendarYears([2024, 2023, 2022, 2021].map((y) => day(`${y}-01-01`)))
    const { window, canPrev, canNext } = ficheCalendarWindow(four, 0)
    expect(window).toHaveLength(4)
    expect(canPrev).toBe(false)
    expect(canNext).toBe(false)
  })

  it('liste vide → window vide, aucun bouton actif', () => {
    const { window, canPrev, canNext } = ficheCalendarWindow([], 0)
    expect(window).toEqual([])
    expect(canPrev).toBe(false)
    expect(canNext).toBe(false)
  })
})
