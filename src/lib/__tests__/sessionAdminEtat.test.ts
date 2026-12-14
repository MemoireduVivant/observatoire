// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * État courant des identifiants de l'admin : la version des sessions vient de la ligne
 * `admin_auth` (absente ou sans version : 0), l'empreinte opérateur de la variable
 * d'environnement. Une lecture qui lève rend `illisible`, jamais une version par défaut.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/adminConfig', () => ({ getAdminAuthHash: vi.fn() }))

import { getAdminAuthHash } from '@/lib/adminConfig'
import { empreinteHacheOperateur, lireEtatSessionsAdmin } from '../sessionAdminEtat'

const HACHE_A = '$2b$12$' + 'a'.repeat(53)
const HACHE_B = '$2b$12$' + 'b'.repeat(53)

beforeEach(() => {
  vi.mocked(getAdminAuthHash).mockReset()
  vi.stubEnv('OPERATOR_PASSWORD_HASH', '')
})
afterEach(() => vi.unstubAllEnvs())

describe('empreinteHacheOperateur', () => {
  it('rend null sans haché configuré', () => {
    expect(empreinteHacheOperateur(undefined)).toBeNull()
    expect(empreinteHacheOperateur('')).toBeNull()
  })

  it('rend une empreinte courte, stable, qui ne contient pas le haché', () => {
    const e = empreinteHacheOperateur(HACHE_A)
    expect(e).toMatch(/^[0-9a-f]{16}$/)
    expect(empreinteHacheOperateur(HACHE_A)).toBe(e)
    expect(HACHE_A).not.toContain(e as string)
  })

  it('change quand le haché change', () => {
    expect(empreinteHacheOperateur(HACHE_A)).not.toBe(empreinteHacheOperateur(HACHE_B))
  })
})

describe('lireEtatSessionsAdmin', () => {
  it('aucune ligne admin_auth : version 0, pas illisible (première connexion d’une instance neuve)', async () => {
    vi.mocked(getAdminAuthHash).mockResolvedValue(null)
    expect(await lireEtatSessionsAdmin()).toEqual({ kind: 'lu', versionSessions: 0, empreinteOperateur: null, rotationExigee: true })
  })

  it('rend la version portée par la ligne', async () => {
    vi.mocked(getAdminAuthHash).mockResolvedValue({ hash: HACHE_A, mustChangePassword: false, versionSessions: 7 })
    expect(await lireEtatSessionsAdmin()).toEqual({ kind: 'lu', versionSessions: 7, empreinteOperateur: null, rotationExigee: false })
  })

  it('mot de passe temporaire posé par l’opérateur : rotation exigée', async () => {
    vi.mocked(getAdminAuthHash).mockResolvedValue({ hash: HACHE_A, mustChangePassword: true, versionSessions: 5 })
    expect(await lireEtatSessionsAdmin()).toMatchObject({ kind: 'lu', versionSessions: 5, rotationExigee: true })
  })

  it('rend l’empreinte du haché opérateur configuré', async () => {
    vi.stubEnv('OPERATOR_PASSWORD_HASH', HACHE_A)
    vi.mocked(getAdminAuthHash).mockResolvedValue(null)
    expect(await lireEtatSessionsAdmin()).toEqual({
      kind: 'lu',
      versionSessions: 0,
      empreinteOperateur: empreinteHacheOperateur(HACHE_A),
      rotationExigee: true,
    })
  })

  it('lecture qui lève : illisible', async () => {
    vi.mocked(getAdminAuthHash).mockRejectedValue(new Error('timeout exceeded when trying to connect'))
    expect(await lireEtatSessionsAdmin()).toEqual({ kind: 'illisible' })
  })
})
