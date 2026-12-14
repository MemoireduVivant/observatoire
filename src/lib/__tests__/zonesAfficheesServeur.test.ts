// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecteur serveur de `zones_affichees` (story `backlog-zones-vides-1-reglage`, AC2) : un seul
 * lecteur, cache de module vidé à l'écriture, repli au statu quo, `observees` sur le schéma `mdv`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import {
  ZONES_AFFICHEES_KEY,
  getZonesAffichees,
  getZonesAfficheesStored,
  invalidateZonesAfficheesCache,
} from '../zonesAfficheesServeur'

const mockQuery = vi.mocked(pool.query)

function base(valeur: unknown | Error) {
  mockQuery.mockImplementation((async () => {
    if (valeur instanceof Error) throw valeur
    return { rows: valeur === null ? [] : [{ value: valeur }] }
  }) as never)
}

beforeEach(() => {
  mockQuery.mockReset()
  invalidateZonesAfficheesCache()
})

describe('getZonesAffichees', () => {
  it('lit la clé dans admin_config, en paramètre positionnel', async () => {
    base({ mode: 'referentiel' })
    expect(await getZonesAffichees()).toEqual({ mode: 'referentiel' })
    const [sql, params] = mockQuery.mock.calls[0] as unknown as [string, unknown[]]
    expect(sql).toBe('SELECT value FROM web.admin_config WHERE key = $1')
    expect(params).toEqual([ZONES_AFFICHEES_KEY])
    expect(ZONES_AFFICHEES_KEY).toBe('zones_affichees')
  })

  it('aucune ligne : statu quo `observees`', async () => {
    base(null)
    expect(await getZonesAffichees()).toEqual({ mode: 'observees' })
  })

  it('valeur illisible : statu quo `observees`', async () => {
    base({ mode: 'departements', departements: ['80'] })
    expect(await getZonesAffichees()).toEqual({ mode: 'observees' })
  })

  it('base indisponible : statu quo, sans lever', async () => {
    base(Object.assign(new Error('relation absente'), { code: '42P01' }))
    expect(await getZonesAffichees()).toEqual({ mode: 'observees' })
  })

  it('cache de module : une seule requête tant qu’aucune écriture ne l’invalide', async () => {
    base({ mode: 'referentiel' })
    await getZonesAffichees()
    await getZonesAffichees()
    expect(mockQuery).toHaveBeenCalledTimes(1)

    base({ mode: 'observees' })
    invalidateZonesAfficheesCache()
    expect(await getZonesAffichees()).toEqual({ mode: 'observees' })
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('une erreur de base n’est pas mise en cache : la lecture suivante réessaie', async () => {
    base(new Error('timeout'))
    expect(await getZonesAffichees()).toEqual({ mode: 'observees' })
    base({ mode: 'referentiel' })
    expect(await getZonesAffichees()).toEqual({ mode: 'referentiel' })
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })
})

describe('getZonesAfficheesStored (l’écran admin)', () => {
  it('rend la valeur brute, `null` si la clé n’a jamais été écrite', async () => {
    base({ mode: 'departements', departements: ['80'] })
    expect(await getZonesAfficheesStored()).toEqual({ mode: 'departements', departements: ['80'] })
    invalidateZonesAfficheesCache()
    base(null)
    expect(await getZonesAfficheesStored()).toBeNull()
  })

  it('lit toujours la base, sans passer par le cache du lecteur public', async () => {
    base({ mode: 'observees' })
    await getZonesAffichees()
    base({ mode: 'referentiel' })
    expect(await getZonesAfficheesStored()).toEqual({ mode: 'referentiel' })
  })

  it('lève si la base est indisponible : jamais « clé absente » par défaut', async () => {
    base(new Error('timeout'))
    await expect(getZonesAfficheesStored()).rejects.toThrow('timeout')
  })
})

describe('schéma `mdv`', () => {
  it('rend `observees` sans lire la base, même avec une valeur posée', async () => {
    vi.resetModules()
    vi.doMock('@/lib/dbSchema', async (importOriginal) => ({
      ...(await importOriginal<Record<string, unknown>>()),
      DB_SCHEMA: 'mdv',
    }))
    const { getZonesAffichees: lireMdv } = await import('../zonesAfficheesServeur')
    const { default: poolMdv } = await import('@/lib/db')
    const q = vi.mocked(poolMdv.query)
    q.mockReset()
    q.mockResolvedValue({ rows: [{ value: { mode: 'referentiel' } }] } as never)
    expect(await lireMdv()).toEqual({ mode: 'observees' })
    expect(q).not.toHaveBeenCalled()
    vi.doUnmock('@/lib/dbSchema')
  })
})
