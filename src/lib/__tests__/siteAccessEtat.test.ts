// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC3 de backlog-acces-instance-privee-1 : coût en base de la barrière, et D4 (dernier état
 * connu, on ferme dans le doute).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Le setup global remplace `lireEtatSiteAccess` par « désactivée » : ici on veut le vrai module.
vi.mock('@/lib/siteAccessEtat', async (importOriginal) => importOriginal())
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import {
  _reinitialiserSiteAccessEtat,
  interpreterSiteAccess,
  invalidateSiteAccessCache,
  lireEtatSiteAccess,
  SITE_ACCESS_TTL_ECHEC_MS,
  SITE_ACCESS_TTL_MS,
} from '@/lib/siteAccessEtat'

const query = vi.mocked(pool.query) as unknown as ReturnType<typeof vi.fn>

function ligne(value: unknown) {
  return { rows: [{ value }] }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-06T12:00:00Z'))
  query.mockReset()
  _reinitialiserSiteAccessEtat()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('interpreterSiteAccess', () => {
  it.each([
    [{ enabled: false, hash: 'x', version: 4 }, { kind: 'desactivee' }],
    [{}, { kind: 'desactivee' }],
    [{ enabled: true, hash: 'x', version: 4 }, { kind: 'activee', version: 4 }],
    [{ enabled: true, hash: 'x' }, { kind: 'activee', version: 0 }],
    [{ enabled: 'true', version: 4 }, { kind: 'illisible' }],
    [{ enabled: true, version: '4' }, { kind: 'illisible' }],
    [{ enabled: true, version: -1 }, { kind: 'illisible' }],
    [null, { kind: 'illisible' }],
    ['texte', { kind: 'illisible' }],
    [[1], { kind: 'illisible' }],
  ])('%j → %j', (valeur, attendu) => {
    expect(interpreterSiteAccess(valeur)).toEqual(attendu)
  })
})

describe('AC3 — au plus une lecture par TTL et par processus', () => {
  it('cent requêtes simultanées puis séquentielles dans le TTL : une seule lecture', async () => {
    query.mockResolvedValue(ligne({ enabled: true, version: 2 }))
    const etats = await Promise.all(Array.from({ length: 100 }, () => lireEtatSiteAccess()))
    for (let i = 0; i < 50; i++) etats.push(await lireEtatSiteAccess())
    expect(query).toHaveBeenCalledTimes(1)
    expect(new Set(etats.map((e) => JSON.stringify(e)))).toEqual(new Set([JSON.stringify({ kind: 'activee', version: 2 })]))
    // La requête lit la seule clé `site_access`, paramétrée.
    expect(query.mock.calls[0][1]).toEqual(['site_access'])
  })

  it('le TTL écoulé déclenche une seule nouvelle lecture', async () => {
    query.mockResolvedValue(ligne({ enabled: false }))
    await lireEtatSiteAccess()
    vi.advanceTimersByTime(SITE_ACCESS_TTL_MS - 1)
    await lireEtatSiteAccess()
    expect(query).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2)
    await Promise.all([lireEtatSiteAccess(), lireEtatSiteAccess()])
    expect(query).toHaveBeenCalledTimes(2)
  })

  it("l'écriture admin invalide le cache du processus", async () => {
    query.mockResolvedValueOnce(ligne({ enabled: false }))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'desactivee' })
    query.mockResolvedValueOnce(ligne({ enabled: true, version: 1 }))
    invalidateSiteAccessCache()
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 1 })
    expect(query).toHaveBeenCalledTimes(2)
  })

  it("une lecture partie AVANT l'invalidation n'écrit pas le cache d'après", async () => {
    let resoudre!: (v: unknown) => void
    query.mockImplementationOnce(() => new Promise((r) => (resoudre = r)))
    const enCours = lireEtatSiteAccess()
    invalidateSiteAccessCache()
    query.mockResolvedValueOnce(ligne({ enabled: true, version: 5 }))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 5 })
    resoudre(ligne({ enabled: false }))
    await enCours
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 5 })
  })
})

describe('D4 — dans le doute, on ferme', () => {
  it('aucune ligne ou table absente : désactivée', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'desactivee' })
    invalidateSiteAccessCache()
    query.mockRejectedValueOnce(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'desactivee' })
  })

  it('micro-coupure : le dernier état connu (activée) tient, et on retente vite', async () => {
    query.mockResolvedValueOnce(ligne({ enabled: true, version: 3 }))
    await lireEtatSiteAccess()
    vi.advanceTimersByTime(SITE_ACCESS_TTL_MS + 1)
    query.mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 3 })
    vi.advanceTimersByTime(SITE_ACCESS_TTL_ECHEC_MS + 1)
    query.mockResolvedValueOnce(ligne({ enabled: true, version: 4 }))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 4 })
  })

  it('après une écriture admin, une lecture en échec ne rend jamais l’état d’avant : inconnu', async () => {
    // L'état d'avant est su périmé : le servir retarderait une activation (barrière ouverte) ou
    // une révocation (cookies d'une ancienne version acceptés) aussi longtemps que la base échoue.
    const coupure = Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })
    query.mockResolvedValueOnce({ rows: [] })
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'desactivee' })
    invalidateSiteAccessCache()
    query.mockRejectedValue(coupure)
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'inconnu' })
    vi.advanceTimersByTime(SITE_ACCESS_TTL_ECHEC_MS + 1)
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'inconnu' })
  })

  it('même règle pour une version révoquée : la version d’avant ne revient pas', async () => {
    query.mockResolvedValueOnce(ligne({ enabled: true, version: 3 }))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 3 })
    invalidateSiteAccessCache()
    query.mockRejectedValue(new Error('connexion perdue'))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'inconnu' })
    query.mockReset()
    query.mockResolvedValueOnce(ligne({ enabled: true, version: 4 }))
    vi.advanceTimersByTime(SITE_ACCESS_TTL_ECHEC_MS + 1)
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 4 })
  })

  it('l’état que l’appelant vient d’écrire devient le dernier état connu : une coupure juste après ne rouvre rien', async () => {
    query.mockResolvedValueOnce(ligne({ enabled: true, version: 3 }))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 3 })
    invalidateSiteAccessCache({ kind: 'activee', version: 4 })
    query.mockRejectedValue(new Error('connexion perdue'))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 4 })
  })

  it('une activation écrite tient pendant une coupure : jamais « désactivée » ni « inconnu »', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'desactivee' })
    invalidateSiteAccessCache({ kind: 'activee', version: 1 })
    query.mockRejectedValue(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 1 })
  })

  it('base jamais lue : inconnu, jamais désactivée', async () => {
    query.mockRejectedValueOnce(Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' }))
    expect(await lireEtatSiteAccess()).toEqual({ kind: 'inconnu' })
  })
})
