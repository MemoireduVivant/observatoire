// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-4-etat-visiteur` (D4-3) : un toast peut porter UN bouton d'action
 * (« Revenir à ma vue de départ » après l'abandon d'une visite).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'
import Toaster from '../Toaster'

const ETAT_STORE_INITIAL = useAppStore.getState()

beforeEach(() => {
  useAppStore.setState(ETAT_STORE_INITIAL, true)
})

describe('Toaster · bouton d’action', () => {
  it('rend le bouton, l’exécute au clic et ferme le toast', () => {
    const surClic = vi.fn()
    render(<Toaster />)
    act(() =>
      useAppStore.getState().notify({
        type: 'info',
        message: 'Visite quittée, vos filtres sont conservés.',
        action: { libelle: 'Revenir à ma vue de départ', surClic },
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Revenir à ma vue de départ' }))
    expect(surClic).toHaveBeenCalledTimes(1)
    expect(useAppStore.getState().notifications).toHaveLength(0)
  })

  it('sans action, aucun bouton autre que « Fermer »', () => {
    render(<Toaster />)
    act(() => useAppStore.getState().notify({ type: 'info', message: 'Rien à faire.' }))
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Fermer'])
  })
})
