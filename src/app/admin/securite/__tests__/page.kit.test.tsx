// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13c : « Sécurité › Sécurité » passe au kit, et SEULEMENT au kit (exception
 * S3-D1 : ses écritures sont des Server Actions, une par carte, avec leur bouton).
 *
 * AC6 : `AdminPage` (h1, `max-w-5xl`, plus `max-w-lg`). AC5 : une date par carte, celle de la clé
 * qu'elle écrit, au format du formateur unique (`getAdminAuthUpdatedAt`, `getSiteAccessUpdatedAt`).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'

vi.mock('@/auth', () => ({ auth: vi.fn(async () => ({ user: { name: 'admin' } })) }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/admin/securite',
}))
vi.mock('@/lib/adminConfig', () => ({
  getAdminAuthUpdatedAt: vi.fn(async () => '02/10/2026 à 14:05'),
  getSiteAccessUpdatedAt: vi.fn(async () => '15/01/2026 à 13:05'),
  getSiteAccessConfig: vi.fn(async () => ({ enabled: false, hash: '', version: 0 })),
}))
vi.mock('../actions', () => ({
  changePassword: vi.fn(),
  saveSiteAccess: vi.fn(),
  seDeconnecter: vi.fn(),
  deconnecterToutesLesSessions: vi.fn(),
}))
vi.mock('@/lib/data/admin', () => ({ resetAdminConfig: vi.fn() }))
vi.mock('@/lib/barriereSourceServeur', () => ({ lireBarriereSource: vi.fn(async () => 'rompue') }))
vi.mock('@/lib/sensibilite/resumeCoucheServeur', () => ({ lireResumeCouche: vi.fn(async () => ({ etat: 'absente' })) }))

import SecuritePage from '../page'

const carte = (titre: string) => screen.getByRole('heading', { name: titre }).closest('.modern-card') as HTMLElement

describe('Sécurité : le kit, sans barre (S3-D1)', () => {
  it('un seul h1, `max-w-5xl` et plus `max-w-lg`', async () => {
    const { container } = render(await SecuritePage({ searchParams: Promise.resolve({}) }))
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Sécurité')
    expect(container.querySelector('.max-w-5xl')).not.toBeNull()
    expect(container.querySelector('.max-w-lg')).toBeNull()
  })

  it('AC5 : chaque carte porte la date de SA clé, au format « JJ/MM/AAAA à HH:MM »', async () => {
    render(await SecuritePage({ searchParams: Promise.resolve({}) }))
    expect(within(carte('Accès à l’application')).getByText('Modifié le 15/01/2026 à 13:05')).toBeDefined()
    expect(within(carte('Mot de passe administrateur')).getByText('Modifié le 02/10/2026 à 14:05')).toBeDefined()
    expect(screen.getAllByText(/Modifié le/)).toHaveLength(2)
  })

  it('les Server Actions gardent leur bouton par carte ; aucune barre d’enregistrement', async () => {
    render(await SecuritePage({ searchParams: Promise.resolve({}) }))
    expect(within(carte('Accès à l’application')).getByRole('button', { name: 'Enregistrer' })).toBeDefined()
    expect(within(carte('Mot de passe administrateur')).getByRole('button', { name: 'Enregistrer' })).toBeDefined()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('story 6a (AC6) : la barrière de la source, en lecture seule, sans bouton ni date', async () => {
    render(await SecuritePage({ searchParams: Promise.resolve({}) }))
    const c = carte('Accès de l’observatoire aux observations brutes')
    expect(c.querySelector('[data-etat-barriere="rompue"]')).not.toBeNull()
    expect(within(c).getByText(/Observations brutes lisibles par l’observatoire/)).toBeDefined()
    expect(within(c).queryByRole('button')).toBeNull()
    expect(c.querySelector('form, input')).toBeNull()
  })

  it('story 8 (AC3) : la carte des déclarations suit celle de la barrière, en lecture seule, sans date « Modifié le »', async () => {
    const { container } = render(await SecuritePage({ searchParams: Promise.resolve({}) }))
    const c = carte('Diffusion de chaque source de données')
    expect(c.querySelector('[data-etat-declarations="absente"]')).not.toBeNull()
    expect(within(c).queryByRole('button')).toBeNull()
    const titres = [...container.querySelectorAll('h2, h3')].map((h) => h.textContent)
    expect(titres.indexOf('Diffusion de chaque source de données')).toBe(titres.indexOf('Accès de l’observatoire aux observations brutes') + 1)
  })
})

describe('Sécurité : mot de passe actuel et sessions', () => {
  it('l’admin doit redonner son mot de passe actuel pour en changer', async () => {
    render(await SecuritePage({ searchParams: Promise.resolve({}) }))
    const champ = within(carte('Mot de passe administrateur')).getByLabelText('Mot de passe actuel')
    expect(champ).toBeRequired()
    expect(champ).toHaveAttribute('name', 'current_password')
  })

  it('l’opérateur en est dispensé : le champ n’est pas rendu', async () => {
    const { auth } = await import('@/auth')
    vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValueOnce({ user: { name: 'op', isOperator: true } })
    render(await SecuritePage({ searchParams: Promise.resolve({}) }))
    expect(within(carte('Mot de passe administrateur')).queryByLabelText('Mot de passe actuel')).toBeNull()
  })

  it('la carte des sessions porte les deux actions, chacune avec son bouton', async () => {
    render(await SecuritePage({ searchParams: Promise.resolve({}) }))
    const sessions = within(carte('Sessions de l’administration'))
    expect(sessions.getByRole('button', { name: 'Se déconnecter' })).toBeInTheDocument()
    expect(sessions.getByRole('button', { name: 'Déconnecter toutes les sessions' })).toBeInTheDocument()
  })

  it('une révocation en échec s’affiche dans la carte des sessions, pas dans celle du mot de passe', async () => {
    render(await SecuritePage({ searchParams: Promise.resolve({ error: 'revocation' }) }))
    expect(within(carte('Sessions de l’administration')).getByText(/n’ont pas pu être fermées/)).toBeInTheDocument()
    expect(within(carte('Mot de passe administrateur')).queryByText(/n’ont pas pu être fermées/)).toBeNull()
  })

  it('une erreur du mot de passe admin ne s’affiche pas dans la carte de l’accès au site', async () => {
    render(await SecuritePage({ searchParams: Promise.resolve({ error: 'current' }) }))
    expect(within(carte('Mot de passe administrateur')).getByText('Le mot de passe actuel est incorrect')).toBeInTheDocument()
    expect(within(carte('Accès à l’application')).queryByText('Le mot de passe actuel est incorrect')).toBeNull()
  })

  it('après une activation de la barrière : la carte demande de vider les caches placés devant l’instance', async () => {
    render(await SecuritePage({ searchParams: Promise.resolve({ success: 'site_activee' }) }))
    const acces = carte('Accès à l’application')
    expect(within(acces).getByText('Configuration enregistrée')).toBeInTheDocument()
    expect(within(acces).getByText(/Cloudflare, Netlify/)).toHaveTextContent(/videz-le maintenant/)
  })

  it('après un enregistrement ordinaire de la barrière : aucun message sur les caches', async () => {
    render(await SecuritePage({ searchParams: Promise.resolve({ success: 'site' }) }))
    const acces = carte('Accès à l’application')
    expect(within(acces).getByText('Configuration enregistrée')).toBeInTheDocument()
    expect(within(acces).queryByText(/Cloudflare, Netlify/)).toBeNull()
  })
})
