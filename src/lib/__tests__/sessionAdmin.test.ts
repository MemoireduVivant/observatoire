// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La garde de session de l'admin : elle rend la session seulement si elle vaut encore contre
 * l'état lu en base, sinon `null`. C'est le module réel qui est testé ici ; le reste de la suite
 * en voit une version simplifiée posée par `src/test/setup.ts`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.unmock('@/lib/sessionAdmin')
vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/sessionAdminEtat', () => ({ lireEtatSessionsAdmin: vi.fn() }))

import { auth } from '@/auth'
import { lireEtatSessionsAdmin } from '@/lib/sessionAdminEtat'
import { sessionAdmin } from '../sessionAdmin'

const authSimule = auth as unknown as ReturnType<typeof vi.fn>
const etat = vi.mocked(lireEtatSessionsAdmin)
const lu = (versionSessions: number, empreinteOperateur: string | null = null) =>
  ({ kind: 'lu', versionSessions, empreinteOperateur }) as const

beforeEach(() => {
  authSimule.mockReset()
  etat.mockReset()
})

describe('sessionAdmin', () => {
  it('rend null sans session, sans lire la base', async () => {
    authSimule.mockResolvedValue(null)
    expect(await sessionAdmin()).toBeNull()
    expect(etat).not.toHaveBeenCalled()
  })

  it('rend null pour un objet de session sans user, sans lire la base', async () => {
    authSimule.mockResolvedValue({ expires: '2099-01-01' })
    expect(await sessionAdmin()).toBeNull()
    expect(etat).not.toHaveBeenCalled()
  })

  it('rend la session admin dont la version est celle de la base', async () => {
    const session = { user: { name: 'Admin', versionSessions: 2, connecteA: Math.floor(Date.now() / 1000) } }
    authSimule.mockResolvedValue(session)
    etat.mockResolvedValue(lu(2))
    expect(await sessionAdmin()).toBe(session)
  })

  it('refuse un jeton émis avant un changement de mot de passe', async () => {
    authSimule.mockResolvedValue({ user: { name: 'Admin', versionSessions: 2, connecteA: Math.floor(Date.now() / 1000) } })
    etat.mockResolvedValue(lu(3))
    expect(await sessionAdmin()).toBeNull()
  })

  it('refuse un jeton sans version', async () => {
    authSimule.mockResolvedValue({ user: { name: 'Admin' } })
    etat.mockResolvedValue(lu(0))
    expect(await sessionAdmin()).toBeNull()
  })

  it('rend la session opérateur dont l’empreinte est celle du haché courant', async () => {
    const session = { user: { isOperator: true, empreinteOperateur: 'abc', connecteA: Math.floor(Date.now() / 1000) } }
    authSimule.mockResolvedValue(session)
    etat.mockResolvedValue(lu(0, 'abc'))
    expect(await sessionAdmin()).toBe(session)
  })

  it('refuse la session opérateur après un changement du haché', async () => {
    authSimule.mockResolvedValue({ user: { isOperator: true, empreinteOperateur: 'abc', connecteA: Math.floor(Date.now() / 1000) } })
    etat.mockResolvedValue(lu(0, 'def'))
    expect(await sessionAdmin()).toBeNull()
  })

  it('base illisible : refus', async () => {
    authSimule.mockResolvedValue({ user: { name: 'Admin', versionSessions: 0, connecteA: Math.floor(Date.now() / 1000) } })
    etat.mockResolvedValue({ kind: 'illisible' })
    expect(await sessionAdmin()).toBeNull()
  })
})
