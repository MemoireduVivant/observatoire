// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La section courante publiée par l'unique observateur (story backlog-bandeau-3, D3-12) : le menu de
 * la page la lit sans monter un second `IntersectionObserver` (D11 de 28-3.2).
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, act, cleanup } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import { useCurrentSection, useSectionCouranteObservee, sauterVersSection, cibleDuSaut } from '../useCurrentSection'

function Observateur() {
  useCurrentSection('r')
  return null
}
function Lecteur() {
  return <p data-testid="lu">{useSectionCouranteObservee() ?? 'aucune'}</p>
}

let io: ReturnType<typeof mockIntersectionObserver> | null = null
beforeEach(() => {
  document.body.innerHTML = ''
  io = mockIntersectionObserver()
})
afterEach(() => {
  cleanup()
  io?.restaurer()
  io = null
})

function ancre(section: string): HTMLElement {
  const el = document.createElement('div')
  el.setAttribute('data-section', section)
  document.body.appendChild(el)
  return el
}

describe('useSectionCouranteObservee', () => {
  it('suit la section courante de l’observateur, sans en construire un second', () => {
    const a = ancre('sec-a')
    ancre('sec-b')
    render(
      <>
        <Observateur />
        <Lecteur />
      </>,
    )
    expect(io!.instances).toHaveLength(1)
    expect(screen.getByTestId('lu').textContent).toBe('aucune')
    act(() => io!.emettre([{ cible: a, visible: true }]))
    expect(screen.getByTestId('lu').textContent).toBe('sec-a')
    // Un saut déclenché par un autre contrôle met aussi le lecteur à jour.
    act(() => sauterVersSection('sec-b'))
    expect(screen.getByTestId('lu').textContent).toBe('sec-b')
    expect(io!.instances).toHaveLength(1)
  })

  it('sans observateur monté : `null` ; l’observateur démonté retire sa valeur', () => {
    const a = ancre('sec-a')
    const { rerender } = render(
      <>
        <Observateur />
        <Lecteur />
      </>,
    )
    act(() => io!.emettre([{ cible: a, visible: true }]))
    expect(screen.getByTestId('lu').textContent).toBe('sec-a')
    rerender(<Lecteur />)
    expect(screen.getByTestId('lu').textContent).toBe('aucune')
  })
})

describe('cibleDuSaut', () => {
  it('l’en-tête de la section d’abord, sinon sa première ancre, sinon null', () => {
    const premiere = ancre('sec-a')
    ancre('sec-a')
    expect(cibleDuSaut('sec-a')).toBe(premiere)
    const enTete = document.createElement('div')
    enTete.setAttribute('data-section-entete', 'sec-a')
    document.body.appendChild(enTete)
    expect(cibleDuSaut('sec-a')).toBe(enTete)
    expect(cibleDuSaut('inconnue')).toBeNull()
  })
})
