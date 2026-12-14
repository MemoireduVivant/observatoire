// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Test — FiltresIndisponiblesPill : message CANONIQUE partagé (story 18-38, AC3).
 *
 * Verrouille la SOURCE UNIQUE : `title`/`aria-label` viennent des constantes
 * `ficheDegradeMessages` (pas de littéral inline), le seuil 60 000 est mentionné,
 * et le défaut a11y est le message canonique (plus de variante « de la liste »).
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import FiltresIndisponiblesPill from '../FiltresIndisponiblesPill'
import {
  FILTRES_INDISPONIBLES_LABEL,
  FILTRES_INDISPONIBLES_TITLE,
  FILTRES_INDISPONIBLES_ARIA,
} from '@/lib/fiches/ficheDegradeMessages'

describe('FiltresIndisponiblesPill — message canonique (AC3)', () => {
  it('title + aria-label proviennent des constantes canoniques (pas de littéral inline)', () => {
    render(<FiltresIndisponiblesPill />)
    const pill = screen.getByTestId('grain-skipped')
    expect(pill.getAttribute('title')).toBe(FILTRES_INDISPONIBLES_TITLE)
    expect(pill.getAttribute('aria-label')).toBe(FILTRES_INDISPONIBLES_ARIA)
    expect(pill).toHaveTextContent(FILTRES_INDISPONIBLES_LABEL)
  })

  it('le seuil 60 000 est mentionné (POURQUOI, pas seulement QUE) dans title ET aria-label', () => {
    render(<FiltresIndisponiblesPill />)
    const pill = screen.getByTestId('grain-skipped')
    expect(pill.getAttribute('title')).toMatch(/60\s?000/)
    expect(pill.getAttribute('aria-label')).toMatch(/60\s?000/)
  })

  it('testId configurable ; aria-label par défaut = canonique (pas de surcharge par surface)', () => {
    render(<FiltresIndisponiblesPill testId="especes-grain-skipped" />)
    const pill = screen.getByTestId('especes-grain-skipped')
    expect(pill.getAttribute('aria-label')).toBe(FILTRES_INDISPONIBLES_ARIA)
  })
})
