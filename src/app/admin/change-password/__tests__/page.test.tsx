// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La connexion envoie toute instance à initialiser sur cette page, opérateur compris : c'est la
 * page, pas le layout, qui renvoie l'opérateur au tableau de bord, car il n'a rien à faire tourner.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'

const etat = vi.hoisted(() => ({
  session: null as unknown,
}))

vi.mock('@/auth', () => ({ auth: vi.fn(async () => etat.session) }))
vi.mock('@/lib/adminConfig', () => ({
  saveAdminSection: vi.fn(),
  getAdminAuthHash: vi.fn(async () => null),
  resetLoginAttempts: vi.fn(),
}))

class RedirectionSentinelle extends Error {
  constructor(public cible: string) {
    super(`REDIRECT:${cible}`)
  }
}
vi.mock('next/navigation', () => ({
  redirect: (cible: string) => {
    throw new RedirectionSentinelle(cible)
  },
}))

const ChangePasswordPage = (await import('../page')).default

/** Rend la page et renvoie la cible de sa redirection, ou `null` si elle s'affiche. */
async function redirectionDeLaPage(): Promise<string | null> {
  try {
    await ChangePasswordPage({ searchParams: Promise.resolve({}) })
    return null
  } catch (err) {
    if (err instanceof RedirectionSentinelle) return err.cible
    throw err
  }
}

beforeEach(() => {
  etat.session = null
})

describe('page de rotation du mot de passe admin', () => {
  it('renvoie l’opérateur au tableau de bord', async () => {
    etat.session = { user: { name: 'Opérateur MDV', isOperator: true } }
    expect(await redirectionDeLaPage()).toBe('/admin')
  })

  it('s’affiche pour l’admin de l’instance', async () => {
    etat.session = { user: { name: 'Admin', isOperator: false } }
    expect(await redirectionDeLaPage()).toBeNull()
  })

  it('renvoie un visiteur sans session au formulaire de connexion', async () => {
    etat.session = null
    expect(await redirectionDeLaPage()).toBe('/admin/login')
  })
})
