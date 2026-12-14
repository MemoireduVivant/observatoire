// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-partage-vue-filtree` (T3, T4, T5) : le bouton « Partager cette vue ».
 * AC21 (rendu, accessibilité), AC22 (`navigator.share`), AC23 (copie, toast, annonce), AC24 (lien
 * calculé au clic), AC25 (`track` après succès seulement).
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

const notify = vi.fn()
vi.mock('@/hooks/useNotify', () => ({ useNotify: () => notify }))
const track = vi.fn()
vi.mock('@/lib/analytics/track', () => ({ track: (...args: unknown[]) => track(...args) }))

import PartagerVueBouton, { ANNONCE_LIEN_COPIE } from '../PartagerVueBouton'
import { SHARE_CLICK_TARGETS, SHARE_CLICK_TARGETS_MODALE } from '@/lib/analytics/shareTargets'

const LIEN = 'https://demo.exemple/especes?classe=Aves&zoom=classe:Aves'
const bouton = () => screen.getByRole('button', { name: 'Partager cette vue' })
const statut = () => screen.getByRole('status')
/** Clic, puis vidage des promesses et du minuteur d'annonce. */
async function cliquer() {
  await act(async () => {
    fireEvent.click(bouton())
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100)
  })
}

function sansShare() {
  // jsdom n'a pas `navigator.share` ; certains tests l'ajoutent, on le retire après.
  delete (navigator as { share?: unknown }).share
}
function avecClipboard(writeText: () => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  notify.mockReset()
  track.mockReset()
  sansShare()
})
afterEach(() => {
  vi.useRealTimers()
  sansShare()
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
})

describe('AC21 : rendu', () => {
  it.each(['large', 'etroit'] as const)('%s : nom accessible, icône cachée, région live montée AVANT le clic', (variant) => {
    render(<PartagerVueBouton lireLien={() => LIEN} variant={variant} />)
    expect(bouton()).toHaveAttribute('type', 'button')
    expect(bouton().querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    // Région permanente, vide au repos : une région insérée avec son contenu n'est pas annoncée.
    expect(statut()).toHaveAttribute('aria-live', 'polite')
    expect(statut()).toHaveTextContent('')
    // Cible tactile : le vocabulaire du dépôt (zone étendue, sans grossir la barre).
    expect(bouton().className).toContain("after:h-11")
    expect(bouton().className).toContain("after:w-11")
  })

  it('large porte le libellé visible « Partager » (contenu dans le nom accessible), étroit une icône seule', () => {
    const { unmount } = render(<PartagerVueBouton lireLien={() => LIEN} variant="large" />)
    expect(bouton()).toHaveTextContent('Partager')
    unmount()
    render(<PartagerVueBouton lireLien={() => LIEN} variant="etroit" />)
    expect(bouton()).toHaveTextContent('')
  })
})

describe('AC22 : feuille de partage native', () => {
  it('appelée avec le titre du document et le lien ; succès ⇒ `track`, aucune copie', async () => {
    const share = vi.fn(() => Promise.resolve())
    Object.assign(navigator, { share })
    const writeText = vi.fn(() => Promise.resolve())
    avecClipboard(writeText)
    document.title = 'Observatoire'
    render(<PartagerVueBouton lireLien={() => LIEN} variant="etroit" />)
    await cliquer()
    expect(share).toHaveBeenCalledWith({ title: 'Observatoire', url: LIEN })
    expect(writeText).not.toHaveBeenCalled()
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith('share_click', { target: 'vue_especes' })
  })

  it('annulation ⇒ ni toast, ni `track`, ni copie', async () => {
    Object.assign(navigator, { share: vi.fn(() => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' }))) })
    const writeText = vi.fn(() => Promise.resolve())
    avecClipboard(writeText)
    render(<PartagerVueBouton lireLien={() => LIEN} variant="etroit" />)
    await cliquer()
    expect(notify).not.toHaveBeenCalled()
    expect(track).not.toHaveBeenCalled()
    expect(writeText).not.toHaveBeenCalled()
  })

  it('feuille indisponible (autre erreur) ⇒ repli sur la copie', async () => {
    Object.assign(navigator, { share: vi.fn(() => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' }))) })
    const writeText = vi.fn(() => Promise.resolve())
    avecClipboard(writeText)
    render(<PartagerVueBouton lireLien={() => LIEN} variant="etroit" />)
    await cliquer()
    expect(writeText).toHaveBeenCalledWith(LIEN)
    expect(track).toHaveBeenCalledTimes(1)
  })
})

describe('AC23 : copie dans le presse-papiers', () => {
  it('succès ⇒ toast, annonce dans la région permanente, `track`', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    avecClipboard(writeText)
    render(<PartagerVueBouton lireLien={() => LIEN} variant="large" />)
    const region = statut()
    await cliquer()
    expect(writeText).toHaveBeenCalledWith(LIEN)
    expect(notify).toHaveBeenCalledWith({ type: 'success', message: 'Lien copié dans le presse-papiers' })
    // La MÊME région (montée avant le clic) porte l'annonce.
    expect(statut()).toBe(region)
    expect(region).toHaveTextContent(ANNONCE_LIEN_COPIE)
    expect(track).toHaveBeenCalledWith('share_click', { target: 'vue_especes' })
  })

  it('deux copies de suite : la région est vidée puis remplie (un texte inchangé n’est pas relu)', async () => {
    avecClipboard(vi.fn(() => Promise.resolve()))
    render(<PartagerVueBouton lireLien={() => LIEN} variant="large" />)
    await cliquer()
    await act(async () => {
      fireEvent.click(bouton())
    })
    expect(statut()).toHaveTextContent('')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(statut()).toHaveTextContent(ANNONCE_LIEN_COPIE)
  })

  it('échec asynchrone ⇒ toast d’erreur, pas de `track`, pas d’annonce', async () => {
    avecClipboard(vi.fn(() => Promise.reject(new Error('refus'))))
    render(<PartagerVueBouton lireLien={() => LIEN} variant="large" />)
    await cliquer()
    expect(notify).toHaveBeenCalledWith({ type: 'error', message: 'Impossible de copier dans le presse-papiers' })
    expect(track).not.toHaveBeenCalled()
    expect(statut()).toHaveTextContent('')
  })

  it('levée SYNCHRONE hors contexte sécurisé (`navigator.clipboard` absent) ⇒ toast d’erreur, pas de `track`', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    render(<PartagerVueBouton lireLien={() => LIEN} variant="large" />)
    await cliquer()
    expect(notify).toHaveBeenCalledWith({ type: 'error', message: 'Impossible de copier dans le presse-papiers' })
    expect(track).not.toHaveBeenCalled()
  })
})

describe('AC24 : le lien est calculé AU CLIC', () => {
  it('`lireLien` n’est pas appelé au rendu, et l’est à chaque clic', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    avecClipboard(writeText)
    let n = 0
    const lireLien = vi.fn(() => `${LIEN}&n=${++n}`)
    render(<PartagerVueBouton lireLien={lireLien} variant="large" />)
    expect(lireLien).not.toHaveBeenCalled()
    await cliquer()
    await cliquer()
    expect(writeText.mock.calls.map((c) => (c as unknown[])[0])).toEqual([`${LIEN}&n=1`, `${LIEN}&n=2`])
  })
})

describe('AC25 : cible analytics', () => {
  it('`vue_especes` est dans la liste fermée, et c’est la SEULE cible hors modale', () => {
    expect(SHARE_CLICK_TARGETS).toContain('vue_especes')
    const horsModale = SHARE_CLICK_TARGETS.filter((t) => !(SHARE_CLICK_TARGETS_MODALE as readonly string[]).includes(t))
    expect(horsModale).toEqual(['vue_especes'])
  })
})
