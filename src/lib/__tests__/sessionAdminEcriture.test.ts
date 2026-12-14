// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Écritures de `admin_auth` : chaque changement de mot de passe et chaque révocation augmente le
 * numéro de version des sessions. La ligne est lue sous verrou et écrite dans la même
 * transaction ; une version courante illisible fait échouer l'écriture : on ne devine jamais la
 * version, une version qui recule revaliderait des sessions révoquées.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const base = vi.hoisted(() => ({
  requetes: [] as string[],
  release: vi.fn(),
  connexionImpossible: false,
}))

vi.mock('@/lib/adminConfig', () => ({ getAdminAuthHash: vi.fn(), saveAdminSection: vi.fn() }))
vi.mock('@/lib/db', () => ({
  default: {
    connect: vi.fn(async () => {
      if (base.connexionImpossible) throw new Error('connexion refusée')
      return { query: vi.fn(async (sql: string) => { base.requetes.push(sql); return { rows: [] } }), release: base.release }
    }),
  },
}))

import { getAdminAuthHash, saveAdminSection } from '@/lib/adminConfig'
import { ecrireMotDePasseAdmin, revoquerSessionsAdmin } from '../sessionAdminEcriture'

const lire = vi.mocked(getAdminAuthHash)
const ecrire = vi.mocked(saveAdminSection)
const HACHE_A = '$2b$12$' + 'a'.repeat(53)
const HACHE_B = '$2b$12$' + 'b'.repeat(53)
const OK = { success: true as const, updated_at: new Date('2026-12-08T09:00:00Z') }
const CLIENT = expect.objectContaining({ query: expect.any(Function) })

beforeEach(() => {
  lire.mockReset()
  ecrire.mockReset()
  ecrire.mockResolvedValue(OK)
  base.requetes = []
  base.release.mockClear()
  base.connexionImpossible = false
})

describe('ecrireMotDePasseAdmin', () => {
  it('première écriture, aucune ligne : version 1', async () => {
    lire.mockResolvedValue(null)
    const r = await ecrireMotDePasseAdmin({ hash: HACHE_A, mustChangePassword: false })
    expect(r.success).toBe(true)
    expect(ecrire).toHaveBeenCalledWith('admin_auth', { hash: HACHE_A, mustChangePassword: false, versionSessions: 1 }, CLIENT)
  })

  it('augmente la version courante de 1 et pose le nouveau haché', async () => {
    lire.mockResolvedValue({ hash: HACHE_A, mustChangePassword: false, versionSessions: 4 })
    await ecrireMotDePasseAdmin({ hash: HACHE_B, mustChangePassword: true })
    expect(ecrire).toHaveBeenCalledWith('admin_auth', { hash: HACHE_B, mustChangePassword: true, versionSessions: 5 }, CLIENT)
  })

  it('lit la ligne sous verrou et écrit dans la même transaction, puis valide', async () => {
    lire.mockResolvedValue({ hash: HACHE_A, mustChangePassword: false, versionSessions: 4 })
    await ecrireMotDePasseAdmin({ hash: HACHE_B, mustChangePassword: false })
    expect(lire).toHaveBeenCalledWith(CLIENT, { verrou: true })
    expect(lire.mock.calls[0][0]).toBe(ecrire.mock.calls[0][2])
    expect(base.requetes).toEqual(['BEGIN', 'COMMIT'])
    expect(base.release).toHaveBeenCalledTimes(1)
  })

  it('version courante illisible : aucune écriture, transaction annulée, échec rendu', async () => {
    lire.mockRejectedValue(new Error('connexion perdue'))
    const r = await ecrireMotDePasseAdmin({ hash: HACHE_B, mustChangePassword: false })
    expect(r).toMatchObject({ success: false, code: 'lecture' })
    expect(ecrire).not.toHaveBeenCalled()
    expect(base.requetes).toEqual(['BEGIN', 'ROLLBACK'])
    expect(base.release).toHaveBeenCalledTimes(1)
  })

  it('base injoignable : échec rendu, rien n’est lu ni écrit', async () => {
    base.connexionImpossible = true
    expect(await ecrireMotDePasseAdmin({ hash: HACHE_B, mustChangePassword: false })).toMatchObject({ success: false, code: 'lecture' })
    expect(lire).not.toHaveBeenCalled()
    expect(ecrire).not.toHaveBeenCalled()
  })

  it('rend tel quel un refus de l’écriture, et annule la transaction', async () => {
    lire.mockResolvedValue(null)
    ecrire.mockResolvedValue({ success: false, error: 'refus' } as never)
    expect(await ecrireMotDePasseAdmin({ hash: HACHE_A, mustChangePassword: false })).toEqual({ success: false, error: 'refus' })
    expect(base.requetes).toEqual(['BEGIN', 'ROLLBACK'])
  })

  it('écriture qui lève : transaction annulée, client rendu, l’erreur remonte', async () => {
    lire.mockResolvedValue(null)
    ecrire.mockRejectedValue(new Error('base perdue'))
    await expect(ecrireMotDePasseAdmin({ hash: HACHE_A, mustChangePassword: false })).rejects.toThrow('base perdue')
    expect(base.requetes).toEqual(['BEGIN', 'ROLLBACK'])
    expect(base.release).toHaveBeenCalledTimes(1)
  })
})

describe('revoquerSessionsAdmin', () => {
  it('augmente la version sans toucher au haché ni au drapeau de rotation lus sous verrou', async () => {
    lire.mockResolvedValue({ hash: HACHE_A, mustChangePassword: true, versionSessions: 2 })
    const r = await revoquerSessionsAdmin()
    expect(r.success).toBe(true)
    expect(lire).toHaveBeenCalledWith(CLIENT, { verrou: true })
    expect(ecrire).toHaveBeenCalledWith('admin_auth', { hash: HACHE_A, mustChangePassword: true, versionSessions: 3 }, CLIENT)
    expect(base.requetes).toEqual(['BEGIN', 'COMMIT'])
  })

  it('aucun mot de passe enregistré : rien à révoquer, code propre, aucune écriture', async () => {
    lire.mockResolvedValue(null)
    expect(await revoquerSessionsAdmin()).toMatchObject({ success: false, code: 'aucun-mot-de-passe' })
    expect(ecrire).not.toHaveBeenCalled()
    expect(base.requetes).toEqual(['BEGIN', 'ROLLBACK'])
  })

  it('version courante illisible : aucune écriture', async () => {
    lire.mockRejectedValue(new Error('délai dépassé'))
    expect(await revoquerSessionsAdmin()).toMatchObject({ success: false, code: 'lecture' })
    expect(ecrire).not.toHaveBeenCalled()
  })
})
