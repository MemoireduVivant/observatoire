// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page de connexion de l'admin : le message qui explique pourquoi l'on y revient. Un changement
 * de mot de passe et une déconnexion générale ferment la session de leur auteur : sans message,
 * il croirait à une panne.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/auth', () => ({ signIn: vi.fn() }))
vi.mock('next-auth', () => ({ AuthError: class AuthError extends Error {} }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/adminConfig', () => ({
  getAdminConfigCached: vi.fn(async () => ({ seo: { title: 'Observatoire de test' } })),
}))

import LoginPage from '../page'

const APRES_MOT_DE_PASSE = 'Mot de passe modifié. Connectez-vous avec votre nouveau mot de passe.'
const APRES_DECONNEXION = 'Toutes les sessions ont été fermées. Connectez-vous de nouveau.'

const rendre = async (searchParams: Record<string, string>) =>
  render(await LoginPage({ searchParams: Promise.resolve(searchParams) }))

describe('message de retour à la connexion', () => {
  it('après un changement de mot de passe', async () => {
    await rendre({ changed: '1' })
    expect(screen.getByText(APRES_MOT_DE_PASSE)).toBeInTheDocument()
    expect(screen.queryByText(APRES_DECONNEXION)).toBeNull()
  })

  it('après « Déconnecter toutes les sessions »', async () => {
    await rendre({ deconnectes: '1' })
    expect(screen.getByText(APRES_DECONNEXION)).toBeInTheDocument()
    expect(screen.queryByText(APRES_MOT_DE_PASSE)).toBeNull()
  })

  it('arrivée ordinaire : aucun des deux', async () => {
    await rendre({})
    expect(screen.queryByText(APRES_MOT_DE_PASSE)).toBeNull()
    expect(screen.queryByText(APRES_DECONNEXION)).toBeNull()
  })
})
