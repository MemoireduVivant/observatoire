// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'action de connexion choisit elle-même la page d'arrivée. Piège : envoyer une instance à
 * initialiser sur `/admin` laisse le layout rediriger pendant une navigation sans rechargement,
 * et la page de rotation s'affiche vide jusqu'au rechargement.
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'

const etat = vi.hoisted(() => ({
  authHash: null as { hash: string; mustChangePassword: boolean } | null,
  echecConnexion: false,
}))

// `next-auth` ne se charge pas sous jsdom : seule sa classe d'erreur sert à la page.
const { AuthError } = vi.hoisted(() => ({ AuthError: class AuthError extends Error {} }))
vi.mock('next-auth', () => ({ AuthError }))

const signIn = vi.hoisted(() => vi.fn())
vi.mock('@/auth', () => ({ signIn }))
vi.mock('@/lib/adminConfig', () => ({
  getAdminConfigCached: vi.fn(async () => ({ seo: { title: 'Observatoire' } })),
  getAdminAuthHash: vi.fn(async () => etat.authHash),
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

const LoginPage = (await import('../page')).default

type Action = (formData: FormData) => Promise<void>

/** Cherche l'action du formulaire dans l'arbre rendu par la page. */
function actionDuFormulaire(noeud: React.ReactNode): Action | null {
  if (!React.isValidElement(noeud)) return null
  const props = noeud.props as { action?: unknown; children?: React.ReactNode }
  if (noeud.type === 'form' && typeof props.action === 'function') return props.action as Action
  for (const enfant of React.Children.toArray(props.children)) {
    const trouvee = actionDuFormulaire(enfant)
    if (trouvee) return trouvee
  }
  return null
}

/** Soumet le formulaire de connexion et rend la cible de la redirection. */
async function seConnecter(callbackUrl = '/admin'): Promise<string> {
  const page = await LoginPage({ searchParams: Promise.resolve({}) })
  const action = actionDuFormulaire(page)
  if (!action) throw new Error('formulaire de connexion introuvable')
  const formData = new FormData()
  formData.set('password', 'secret-de-test')
  formData.set('callbackUrl', callbackUrl)
  try {
    await action(formData)
  } catch (err) {
    if (err instanceof RedirectionSentinelle) return err.cible
    throw err
  }
  throw new Error('aucune redirection après la connexion')
}

beforeEach(() => {
  etat.authHash = null
  etat.echecConnexion = false
  signIn.mockReset()
  signIn.mockImplementation(async () => {
    if (etat.echecConnexion) throw new AuthError('CredentialsSignin')
    return '/admin'
  })
})

describe('action de connexion admin', () => {
  it('envoie la première connexion d’une instance neuve droit sur la page de rotation', async () => {
    etat.authHash = null
    expect(await seConnecter()).toBe('/admin/change-password')
  })

  it('envoie un mot de passe remis à zéro droit sur la page de rotation', async () => {
    etat.authHash = { hash: '$2b$12$x', mustChangePassword: true }
    expect(await seConnecter('/admin/territoires/')).toBe('/admin/change-password')
  })

  it('rend la page demandée quand le mot de passe est déjà choisi', async () => {
    etat.authHash = { hash: '$2b$12$x', mustChangePassword: false }
    expect(await seConnecter('/admin/territoires/')).toBe('/admin/territoires/')
  })

  it('laisse la redirection à l’action, pas à NextAuth', async () => {
    etat.authHash = { hash: '$2b$12$x', mustChangePassword: false }
    await seConnecter()
    expect(signIn).toHaveBeenCalledWith(
      'credentials',
      expect.objectContaining({ password: 'secret-de-test', redirect: false }),
    )
  })

  it('renvoie sur le formulaire avec une erreur quand le mot de passe est faux', async () => {
    etat.echecConnexion = true
    expect(await seConnecter()).toBe('/admin/login?error=1')
  })

  it('garde la page demandée dans le renvoi après un mot de passe faux', async () => {
    etat.echecConnexion = true
    expect(await seConnecter('/admin/territoires/')).toBe(
      '/admin/login?error=1&callbackUrl=%2Fadmin%2Fterritoires%2F',
    )
  })
})
