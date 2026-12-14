// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-5-v1-pnr` (répétition AC5) : à qui appartient Échap pendant une visite.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { echapPourLaVisite } from '../echap'
import { CLASSE_RACINE_BULLE } from '../constantes'

const echap = (init: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, ...init })

beforeEach(() => {
  document.body.innerHTML = `
    <div class="${CLASSE_RACINE_BULLE}" tabindex="-1"><button id="passer">Passer</button></div>
    <button id="liste">Tous les groupes</button>`
})

describe('visites · Échap appartient à la visite seulement depuis sa bulle', () => {
  it('focus dans la bulle : la visite le prend', () => {
    document.getElementById('passer')!.focus()
    expect(echapPourLaVisite(echap(), document)).toBe(true)
  })

  it('focus nulle part (body) : la visite le prend', () => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(echapPourLaVisite(echap(), document)).toBe(true)
  })

  it('focus dans la page (une liste ouverte, une feuille) : Échap est à la page, même non annulé', () => {
    document.getElementById('liste')!.focus()
    expect(echapPourLaVisite(echap(), document)).toBe(false)
  })

  it('un Échap déjà pris par la page, ou une saisie IME : jamais pour la visite', () => {
    document.getElementById('passer')!.focus()
    const pris = echap()
    pris.preventDefault()
    expect(echapPourLaVisite(pris, document)).toBe(false)
    expect(echapPourLaVisite(echap({ isComposing: true }), document)).toBe(false)
  })

  it('une autre touche : jamais', () => {
    document.getElementById('passer')!.focus()
    expect(echapPourLaVisite(new KeyboardEvent('keydown', { key: 'Enter' }), document)).toBe(false)
  })
})
