// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Rappels de session de la configuration NextAuth : le jeton porte la marque de l'identifiant qui
 * l'a émis (version des sessions ou empreinte opérateur) et l'heure de connexion, la session les
 * rend ; durée de 12 heures.
 */
import { describe, it, expect } from 'vitest'
import { authConfig } from '@/auth.config'

type Jwt = (a: { token: Record<string, unknown>; user?: Record<string, unknown> }) => Record<string, unknown>
type Sess = (a: { session: { user?: Record<string, unknown> }; token: Record<string, unknown> }) => {
  user?: Record<string, unknown>
}
const jwt = authConfig.callbacks?.jwt as unknown as Jwt
const session = authConfig.callbacks?.session as unknown as Sess

describe('durée de session', () => {
  it('vaut 12 heures', () => {
    expect(authConfig.session?.maxAge).toBe(12 * 60 * 60)
  })
})

describe('rappel jwt', () => {
  it('porte la version des sessions à la connexion de l’admin', () => {
    const token = jwt({ token: {}, user: { id: 'admin', mustChangePassword: false, versionSessions: 3 } })
    expect(token.versionSessions).toBe(3)
    expect(token.empreinteOperateur).toBeNull()
    expect(token.isOperator).toBe(false)
  })

  it('porte l’empreinte à la connexion de l’opérateur', () => {
    const token = jwt({ token: {}, user: { id: 'operator', isOperator: true, empreinteOperateur: 'abc' } })
    expect(token.empreinteOperateur).toBe('abc')
    expect(token.isOperator).toBe(true)
    expect(token.versionSessions).toBeUndefined()
  })

  it('pose l’heure de connexion, en secondes, à la connexion seulement', () => {
    const avant = Math.floor(Date.now() / 1000)
    const token = jwt({ token: {}, user: { id: 'admin', versionSessions: 0 } })
    expect(token.connecteA).toBeGreaterThanOrEqual(avant)
    expect(token.connecteA).toBeLessThanOrEqual(Math.floor(Date.now() / 1000))
  })

  it('ne touche pas à la marque d’un jeton déjà émis (appel sans user), heure de connexion comprise', () => {
    const token = jwt({ token: { versionSessions: 2, empreinteOperateur: null, connecteA: 1_800_000_000 } })
    expect(token.versionSessions).toBe(2)
    expect(token.connecteA).toBe(1_800_000_000)
  })

  it('laisse sans version un jeton émis avant ce contrôle', () => {
    expect(jwt({ token: { mustChangePassword: false } }).versionSessions).toBeUndefined()
  })
})

describe('rappel session', () => {
  it('rend la marque du jeton sur session.user', () => {
    const s = session({ session: { user: { name: 'Admin' } }, token: { versionSessions: 5, empreinteOperateur: null, connecteA: 1_800_000_000 } })
    expect(s.user?.versionSessions).toBe(5)
    expect(s.user?.connecteA).toBe(1_800_000_000)
    expect(s.user?.empreinteOperateur).toBeNull()
  })

  it('rend l’empreinte opérateur', () => {
    const s = session({ session: { user: {} }, token: { isOperator: true, empreinteOperateur: 'abc' } })
    expect(s.user?.empreinteOperateur).toBe('abc')
    expect(s.user?.isOperator).toBe(true)
  })

  it('ne fabrique pas de user', () => {
    expect(session({ session: {}, token: { versionSessions: 1 } }).user).toBeUndefined()
  })
})
