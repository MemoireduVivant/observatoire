// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

// Capture le callback `authorize` passé au provider Credentials lors de l'init
// du module @/auth. Permet de tester la logique sans instancier NextAuth.
type AuthorizeFn = (credentials: { password?: string } | undefined, request?: Request) => Promise<unknown>
let capturedAuthorize: AuthorizeFn | null = null

vi.mock('next-auth/providers/credentials', () => ({
  default: vi.fn((config: { authorize: AuthorizeFn }) => {
    capturedAuthorize = config.authorize
    return { id: 'credentials', name: 'Credentials' }
  }),
}))

vi.mock('next-auth', () => ({
  default: vi.fn(() => ({
    auth: vi.fn(),
    handlers: {},
    signIn: vi.fn(),
    signOut: vi.fn(),
  })),
}))

vi.mock('@/auth.config', () => ({
  authConfig: { trustHost: true, providers: [], callbacks: {} },
}))

vi.mock('@/lib/adminConfig', () => ({
  getAdminAuthHash: vi.fn(),
  checkAndIncrementAttempt: vi.fn(),
  resetLoginAttempts: vi.fn(),
  MAX_LOGIN_ATTEMPTS: 5,
}))

// On NE mock PAS @/lib/adminAudit : on laisse le vrai helper s'exécuter pour
// vérifier le contrat fail-soft via mock de pool.query (cf. test 3).
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

vi.mock('bcryptjs', () => ({
  default: {
    compare: vi.fn(),
  },
}))

import bcrypt from 'bcryptjs'
import pool from '@/lib/db'
import { getAdminAuthHash, resetLoginAttempts, checkAndIncrementAttempt } from '@/lib/adminConfig'

const OPERATOR_HASH_FIXTURE = '$2b$12$' + 'a'.repeat(53)

beforeEach(async () => {
  vi.mocked(bcrypt.compare).mockReset()
  vi.mocked(pool.query).mockReset()
  vi.mocked(getAdminAuthHash).mockReset()
  vi.mocked(resetLoginAttempts).mockReset()
  vi.mocked(checkAndIncrementAttempt).mockReset()
  vi.mocked(checkAndIncrementAttempt).mockResolvedValue({ blocked: false, count: 1 })
  vi.stubEnv('OPERATOR_PASSWORD_HASH', OPERATOR_HASH_FIXTURE)
  vi.stubEnv('AUTH_SECRET', 'test-secret-for-vitest')

  // Re-import pour capturer authorize (vi.resetModules() garantit fresh load)
  vi.resetModules()
  capturedAuthorize = null
  await import('@/auth')
})

afterEach(() => {
  // Anti-fuite env vars entre tests : vitest n'unstub pas automatiquement sans
  // `unstubEnvs: true` dans vitest.config — explicite ici pour isoler chaque test.
  vi.unstubAllEnvs()
})

describe('auth.authorize — login opérateur (audit log story backlog-audit-login-operateur-v010)', () => {
  it('appelle logAdminAudit avec actor=operator + action=login lors d\'un login opérateur réussi', async () => {
    // bcrypt.compare(password, OPERATOR_PASSWORD_HASH) → true
    vi.mocked(bcrypt.compare).mockResolvedValueOnce(true as never)
    vi.mocked(resetLoginAttempts).mockResolvedValue(undefined as never)
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [], rowCount: 1 } as never)

    expect(capturedAuthorize).not.toBeNull()
    const user = await capturedAuthorize!({ password: 'op-correct-password' })

    // bcrypt.compare appelé avec le bon hash opérateur (pas de confusion avec admin)
    expect(vi.mocked(bcrypt.compare)).toHaveBeenCalledWith('op-correct-password', OPERATOR_HASH_FIXTURE)

    // Story backlog-revue-demo (AC3, B5-C-05) : le chemin opérateur passe APRÈS le limiteur.
    expect(vi.mocked(checkAndIncrementAttempt)).toHaveBeenCalledOnce()

    // Audit log inséré : INSERT INTO ${schema}.admin_audit_log avec actor='operator', action='login'
    expect(vi.mocked(pool.query)).toHaveBeenCalledTimes(1)
    const [sql, params] = vi.mocked(pool.query).mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('admin_audit_log')
    expect(sql).toContain('INSERT INTO')
    // Robuste à un éventuel réordonnancement des colonnes du helper logAdminAudit
    expect(params).toEqual(expect.arrayContaining(['operator', 'login']))

    // L'utilisateur opérateur est bien retourné
    expect(user).toEqual({
      id: 'operator',
      name: 'Opérateur MDV',
      mustChangePassword: false,
      isOperator: true,
      empreinteOperateur: expect.stringMatching(/^[0-9a-f]{16}$/),
    })
  })

  it('n\'appelle pas logAdminAudit si le password opérateur est incorrect', async () => {
    // bcrypt.compare opérateur → false ; admin path exit-early (pas de hash stocké, pas d'INITIAL_PASSWORD)
    vi.mocked(bcrypt.compare).mockResolvedValue(false as never)
    vi.mocked(getAdminAuthHash).mockResolvedValue(null)
    vi.stubEnv('ADMIN_INITIAL_PASSWORD', '')

    const user = await capturedAuthorize!({ password: 'wrong-password' })

    expect(user).toBeNull()
    // Aucun INSERT dans admin_audit_log : pas de log sur échec (anti-brute-force hors scope v0.1.0)
    expect(vi.mocked(pool.query)).not.toHaveBeenCalled()
  })

  it('le login opérateur réussit même si pool.query (logAdminAudit) rejette — fail-soft helper', async () => {
    // Helper logAdminAudit a un try/catch interne (cf. src/lib/adminAudit.ts L31-39).
    // On simule une DB indisponible : pool.query rejette → helper swallow l'erreur.
    vi.mocked(bcrypt.compare).mockResolvedValueOnce(true as never)
    vi.mocked(resetLoginAttempts).mockResolvedValue(undefined as never)
    vi.mocked(pool.query).mockRejectedValueOnce(
      new Error('relation "admin_audit_log" does not exist')
    )
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const user = await capturedAuthorize!({ password: 'op-correct-password' })

    // Le login DOIT réussir malgré l'échec d'audit log (compliance ne doit pas casser l'auth)
    expect(user).toEqual({
      id: 'operator',
      name: 'Opérateur MDV',
      mustChangePassword: false,
      isOperator: true,
      empreinteOperateur: expect.stringMatching(/^[0-9a-f]{16}$/),
    })
    // L'erreur est bien remontée via console.error par le helper
    expect(errorSpy).toHaveBeenCalled()
    errorSpy.mockRestore()
  })
})

describe('auth.authorize — limiteur par source (story backlog-revue-demo, AC3)', () => {
  const BON = 'bon-mot-de-passe-admin'
  const HASH_ADMIN = '$2b$12$' + 'b'.repeat(53)

  /** Compteur par source émulé : la sémantique du SQL est vérifiée sur Postgres réel (Completion Notes). */
  function brancherCompteur() {
    const comptes = new Map<string, number>()
    vi.mocked(checkAndIncrementAttempt).mockImplementation(async (source: string) => {
      const n = comptes.get(source) ?? 0
      if (n >= 3) return { blocked: true, count: n }
      comptes.set(source, n + 1)
      return { blocked: false, count: n + 1 }
    })
    vi.mocked(resetLoginAttempts).mockImplementation(async (source?: string) => {
      if (source === undefined) comptes.clear()
      else comptes.delete(source)
    })
    return comptes
  }

  const depuis = (ip: string) =>
    new Request('http://localhost/api/auth/callback/credentials', { method: 'POST', headers: { 'x-real-ip': ip } })

  beforeEach(() => {
    vi.stubEnv('COOLIFY_RESOURCE_UUID', 'test')
    vi.stubEnv('OPERATOR_PASSWORD_HASH', '')
    vi.mocked(getAdminAuthHash).mockResolvedValue({ hash: HASH_ADMIN, mustChangePassword: false } as never)
    vi.mocked(bcrypt.compare).mockImplementation((async (mdp: string) => mdp === BON) as never)
  })

  it('trois essais faux d’une source n’empêchent pas une autre source de se connecter', async () => {
    brancherCompteur()
    for (let i = 0; i < 4; i++) expect(await capturedAuthorize!({ password: `faux-${i}` }, depuis('203.0.113.7'))).toBeNull()
    expect(await capturedAuthorize!({ password: BON }, depuis('203.0.113.7'))).toBeNull()
    expect(await capturedAuthorize!({ password: BON }, depuis('198.51.100.5'))).toMatchObject({ id: 'admin' })
  })

  it('la source est celle du proxy de confiance : un X-Nf-Client-Connection-Ip forgé ne change pas de compteur', async () => {
    const comptes = brancherCompteur()
    for (let i = 0; i < 4; i++) {
      const req = new Request('http://localhost/', {
        method: 'POST',
        headers: { 'x-real-ip': '203.0.113.7', 'x-nf-client-connection-ip': `10.0.0.${i}`, 'x-forwarded-for': `10.1.0.${i}` },
      })
      await capturedAuthorize!({ password: 'faux' }, req)
    }
    expect(comptes.size).toBe(1)
    expect(await capturedAuthorize!({ password: BON }, depuis('203.0.113.7'))).toBeNull()
  })

  it('le compteur ne voit jamais l’adresse en clair', async () => {
    await capturedAuthorize!({ password: 'faux' }, depuis('203.0.113.7'))
    const [source] = vi.mocked(checkAndIncrementAttempt).mock.calls[0]
    expect(source).toMatch(/^[0-9a-f]{24}$/)
  })

  it('une connexion réussie remet à zéro le compteur de SA source seulement', async () => {
    await capturedAuthorize!({ password: BON }, depuis('203.0.113.7'))
    const [source] = vi.mocked(checkAndIncrementAttempt).mock.calls[0]
    expect(vi.mocked(resetLoginAttempts)).toHaveBeenCalledWith(source)
  })

  it('le mot de passe opérateur ne passe plus avant le limiteur (B5-C-05) : source verrouillée, opérateur refusé', async () => {
    vi.stubEnv('OPERATOR_PASSWORD_HASH', OPERATOR_HASH_FIXTURE)
    vi.mocked(bcrypt.compare).mockImplementation((async (mdp: string, hash: string) =>
      hash === OPERATOR_HASH_FIXTURE ? mdp === 'mdp-operateur' : mdp === BON) as never)
    brancherCompteur()
    for (let i = 0; i < 4; i++) await capturedAuthorize!({ password: `faux-${i}` }, depuis('203.0.113.7'))
    expect(await capturedAuthorize!({ password: 'mdp-operateur' }, depuis('203.0.113.7'))).toBeNull()
    expect(await capturedAuthorize!({ password: 'mdp-operateur' }, depuis('198.51.100.5'))).toMatchObject({ id: 'operator' })
  })

  it('compteur refusé (base indisponible, fail-closed) : ni admin ni opérateur', async () => {
    vi.stubEnv('OPERATOR_PASSWORD_HASH', OPERATOR_HASH_FIXTURE)
    vi.mocked(checkAndIncrementAttempt).mockResolvedValue({ blocked: true, count: 3 })
    expect(await capturedAuthorize!({ password: BON }, depuis('203.0.113.7'))).toBeNull()
    expect(vi.mocked(bcrypt.compare)).not.toHaveBeenCalled()
  })
})

describe('marque de session posée à la connexion', () => {
  it('admin : porte la version des sessions lue en base', async () => {
    vi.stubEnv('OPERATOR_PASSWORD_HASH', '')
    vi.mocked(getAdminAuthHash).mockResolvedValue({ hash: 'h', mustChangePassword: false, versionSessions: 4 })
    vi.mocked(bcrypt.compare).mockResolvedValue(true as never)
    const user = (await capturedAuthorize!({ password: 'bon' })) as Record<string, unknown>
    expect(user.versionSessions).toBe(4)
    expect(user.empreinteOperateur).toBeUndefined()
  })

  it('première connexion par le mot de passe initial : version 0', async () => {
    vi.stubEnv('OPERATOR_PASSWORD_HASH', '')
    vi.stubEnv('ADMIN_INITIAL_PASSWORD', 'initial-de-test')
    vi.mocked(getAdminAuthHash).mockResolvedValue(null)
    const user = (await capturedAuthorize!({ password: 'initial-de-test' })) as Record<string, unknown>
    expect(user.versionSessions).toBe(0)
    expect(user.mustChangePassword).toBe(true)
  })

  it('opérateur : porte l’empreinte du haché, pas de version', async () => {
    vi.mocked(getAdminAuthHash).mockResolvedValue(null)
    vi.mocked(bcrypt.compare).mockResolvedValue(true as never)
    const user = (await capturedAuthorize!({ password: 'operateur' })) as Record<string, unknown>
    expect(user.isOperator).toBe(true)
    expect(user.empreinteOperateur).toMatch(/^[0-9a-f]{16}$/)
    expect(user.versionSessions).toBeUndefined()
  })
})
