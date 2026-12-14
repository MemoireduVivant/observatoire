// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-zones-vides-2-communes` (AC5) : le marqueur posé sur la zone sélectionnée de
 * l'accueil. Une zone observée a son bouton « i » vers la fiche ; une zone sans observation, une
 * étiquette « 0 observation » qui n'est ni un bouton ni un lien.
 */
import { describe, it, expect, vi } from 'vitest'
import { creerElementMarqueur, zoneSansObservation } from '../marqueurZone'

describe('zoneSansObservation', () => {
  it('lit la propriété sans_obs que posent les routes de contours en mode referentiel', () => {
    expect(zoneSansObservation({ properties: { insee: '62879', sans_obs: true } })).toBe(true)
    expect(zoneSansObservation({ properties: { insee: '80001' } })).toBe(false)
    expect(zoneSansObservation({ properties: { sans_obs: 'true' } })).toBe(false)
    expect(zoneSansObservation(null)).toBe(false)
  })
})

describe('creerElementMarqueur', () => {
  it('zone observée : le bouton « i », qui ouvre la fiche', () => {
    const ouvrir = vi.fn()
    const el = creerElementMarqueur({ properties: { insee: '80001' } }, ouvrir)
    expect(el.tagName).toBe('BUTTON')
    expect(el.textContent).toBe('i')
    expect(el.title).toBe('Ouvrir la fiche')
    el.click()
    expect(ouvrir).toHaveBeenCalledTimes(1)
  })

  it('zone sans observation : « 0 observation », ni bouton ni lien, et le clic n’ouvre rien', () => {
    const ouvrir = vi.fn()
    const el = creerElementMarqueur({ properties: { insee: '62879', sans_obs: true } }, ouvrir)
    expect(el.tagName).toBe('DIV')
    expect(el.textContent).toBe('0 observation')
    expect(el.getAttribute('role')).toBeNull()
    expect(el.querySelector('button, a')).toBeNull()
    expect(el.tabIndex).toBe(-1)
    el.click()
    expect(ouvrir).not.toHaveBeenCalled()
    expect(el.style.cursor).toBe('default')
  })

  it('l’étiquette n’arrête pas le clic : la carte sous elle reste cliquable (désélection comprise)', () => {
    const el = creerElementMarqueur({ properties: { sans_obs: true } }, vi.fn())
    expect(el.style.pointerEvents).toBe('none')
  })
})
