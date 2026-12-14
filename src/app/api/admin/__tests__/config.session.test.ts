// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Deuxième porte de l'admin, la route : avec la garde réelle, une session révoquée, sans `user`,
 * ou que la base ne permet pas de valider reçoit 401 avant toute lecture ou écriture de données.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.unmock('@/lib/sessionAdmin')
vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/sessionAdminEtat', () => ({ lireEtatSessionsAdmin: vi.fn() }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: () => unknown) => fn,
}))

import { GET, POST } from '../config/route'
import { auth } from '@/auth'
import { lireEtatSessionsAdmin } from '@/lib/sessionAdminEtat'
import pool from '@/lib/db'

const authSimule = auth as unknown as ReturnType<typeof vi.fn>
const etat = vi.mocked(lireEtatSessionsAdmin)
const requetes = vi.mocked(pool.query)

const lecture = () => new Request('http://localhost/api/admin/config')
const ecriture = () =>
  new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key: 'cle_inconnue', data: {} }),
  })

beforeEach(() => {
  authSimule.mockReset()
  etat.mockReset()
  requetes.mockReset()
  delete process.env.SANDBOX_ADMIN_ENABLED
})

describe('route /api/admin/config avec la garde réelle', () => {
  it.each([
    ['jeton émis avant un changement de mot de passe', { user: { name: 'Admin', versionSessions: 2, connecteA: Math.floor(Date.now() / 1000) } }, { kind: 'lu', versionSessions: 3, empreinteOperateur: null }],
    ['jeton sans version', { user: { name: 'Admin', connecteA: Math.floor(Date.now() / 1000) } }, { kind: 'lu', versionSessions: 0, empreinteOperateur: null }],
    ['jeton opérateur après un changement du haché', { user: { isOperator: true, empreinteOperateur: 'abc', connecteA: Math.floor(Date.now() / 1000) } }, { kind: 'lu', versionSessions: 0, empreinteOperateur: 'def' }],
    ['base illisible', { user: { name: 'Admin', versionSessions: 0, connecteA: Math.floor(Date.now() / 1000) } }, { kind: 'illisible' }],
  ] as const)('%s : 401 en lecture et en écriture, aucune requête de données', async (_nom, session, etatLu) => {
    authSimule.mockResolvedValue(session)
    etat.mockResolvedValue(etatLu as never)
    expect((await GET(lecture())).status).toBe(401)
    expect((await POST(ecriture())).status).toBe(401)
    expect(requetes).not.toHaveBeenCalled()
  })

  it('objet de session sans user : 401, sans lire l’état', async () => {
    authSimule.mockResolvedValue({ expires: '2099-01-01' })
    expect((await GET(lecture())).status).toBe(401)
    expect((await POST(ecriture())).status).toBe(401)
    expect(etat).not.toHaveBeenCalled()
    expect(requetes).not.toHaveBeenCalled()
  })

  it('session qui vaut encore : la porte de session est franchie', async () => {
    authSimule.mockResolvedValue({ user: { name: 'Admin', versionSessions: 3, connecteA: Math.floor(Date.now() / 1000) } })
    etat.mockResolvedValue({ kind: 'lu', versionSessions: 3, empreinteOperateur: null })
    const res = await POST(ecriture())
    expect(res.status).not.toBe(401)
    expect(res.status).not.toBe(403)
  })
})
