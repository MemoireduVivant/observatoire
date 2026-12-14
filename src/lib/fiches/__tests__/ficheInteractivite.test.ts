// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { INTERACTIVITE_OPTIN_DEFAULT } from '../ficheInteractivite'

/**
 * Tripwire — l'opt-in interactivité en mode dégradé volume naît DÉSARMÉ.
 *
 * Story 18-42 (Phase 0) avait figé un drapeau build `INTERACTIVITE_FORCEE_OPTIN = false` ;
 * story opt-in #3 l'a transformé en état RUNTIME du store fiche (`interactiviteOptIn`), piloté par
 * le bouton « Activer les filtres ». Ce qui reste verrouillé : le **défaut** doit demeurer `false`
 * (lecture seule stricte par défaut). Naître `true` ré-ouvrirait le bug P0 « chip actif-mais-inerte »
 * sur les fiches volumineuses dès le 1ᵉʳ rendu, sans choix de l'utilisateur → ce test casse exprès.
 */
describe('INTERACTIVITE_OPTIN_DEFAULT (tripwire — opt-in désarmé par défaut)', () => {
  it('reste false : la lecture seule stricte est le défaut, l’opt-in est explicite', () => {
    expect(INTERACTIVITE_OPTIN_DEFAULT).toBe(false)
  })
})
