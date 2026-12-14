// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — DangerZone (story 12-6, AC1).
 *
 * Vérifie la relocalisation FIDÈLE de la « Zone dangereuse » depuis /admin/editorial :
 *   - présence du bloc (titre rouge, bordure rouge, bouton de réinitialisation)
 *   - confirmation en deux temps par boutons : le 1ᵉʳ clic révèle le panneau, le
 *     writer `resetAdminConfig` n'est PAS appelé tant que « Confirmer » n'a pas été
 *     cliqué (non-régression du garde-fou existant)
 *   - « Annuler » referme le panneau sans appeler le writer
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const resetAdminConfig = vi.fn(async () => {})
vi.mock('@/lib/data/admin', () => ({
  resetAdminConfig: () => resetAdminConfig(),
}))

import { DangerZone } from '../DangerZone'

beforeEach(() => {
  resetAdminConfig.mockClear()
  // window.location.reload() n'est pas implémenté dans jsdom — on le neutralise.
  Object.defineProperty(window, 'location', {
    value: { ...window.location, reload: vi.fn() },
    writable: true,
    configurable: true,
  })
})

describe('DangerZone — bloc relocalisé (AC1)', () => {
  it('rend le bloc avec sa quarantaine visuelle (titre rouge + bordure rouge)', () => {
    const { container } = render(<DangerZone />)
    expect(screen.getByText('Zone dangereuse')).toBeDefined()
    // bordure rouge conservée sur la section
    const section = container.querySelector('section')
    expect(section?.className).toMatch(/border-red-100/)
    // bouton d'entrée présent
    expect(screen.getByText('Réinitialiser la configuration')).toBeDefined()
  })

  it('confirmation en deux temps : le writer n’est PAS appelé au premier clic', () => {
    render(<DangerZone />)
    fireEvent.click(screen.getByText('Réinitialiser la configuration'))
    // le panneau de confirmation apparaît
    expect(screen.getByText('Confirmer la réinitialisation')).toBeDefined()
    // mais aucun appel writer tant que non confirmé
    expect(resetAdminConfig).not.toHaveBeenCalled()
  })

  it('le writer est appelé seulement après « Confirmer »', async () => {
    render(<DangerZone />)
    fireEvent.click(screen.getByText('Réinitialiser la configuration'))
    fireEvent.click(screen.getByText('Confirmer la réinitialisation'))
    await waitFor(() => expect(resetAdminConfig).toHaveBeenCalledOnce())
  })

  it('« Annuler » referme le panneau sans appeler le writer', () => {
    render(<DangerZone />)
    fireEvent.click(screen.getByText('Réinitialiser la configuration'))
    fireEvent.click(screen.getByText('Annuler'))
    expect(screen.queryByText('Confirmer la réinitialisation')).toBeNull()
    expect(resetAdminConfig).not.toHaveBeenCalled()
  })
})
