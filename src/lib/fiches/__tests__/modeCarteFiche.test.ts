// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-carte-fiche-sans-grille-maille` (D5, AC13) : `modeCarteFiche`, seul juge du mode
 * de la carte de fiche espèce.
 */
import { describe, it, expect } from 'vitest'
import { CARTE_FICHE_DEFAUT, modeCarteFiche } from '../carteFicheDefaut'

describe('modeCarteFiche', () => {
  it('grille servie, sans demande : le défaut du module, à l’identique d’avant la story', () => {
    expect(modeCarteFiche(undefined, true)).toBe(CARTE_FICHE_DEFAUT)
  })

  it.each(['points', 'mailles'] as const)('grille servie : la demande de l’URL (%s) est honorée', (demande) => {
    expect(modeCarteFiche(demande, true)).toBe(demande)
  })

  it.each([undefined, 'points', 'mailles'] as const)(
    'grille absente : observations détaillées, quelle que soit la demande (%s)',
    (demande) => {
      expect(modeCarteFiche(demande, false)).toBe('points')
    },
  )
})
