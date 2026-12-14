// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'état de processus vu par deux copies d'un même module.
 * Le défaut gardé : sous le compilateur de Next, les routes API et les pages chargent chacune leur
 * copie d'un module ; un cache ou un pool tenu par une variable de module existerait deux fois, et
 * une invalidation faite d'un côté laisserait l'autre servir l'ancienne valeur, sans aucun signe.
 * Une seconde copie s'obtient ici en rechargeant les modules sans vider l'état du processus.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { etatProcessus, viderEtatProcessus } from '../etatProcessus'
import { rechargerLesModulesSeuls } from '@/test/copiesDeModule'

const base = vi.hoisted(() => ({
  pools: [] as unknown[],
  ecouteurs: 0,
  query: vi.fn(),
}))

vi.mock('pg', async (importOriginal) => {
  const reel = await importOriginal<typeof import('pg')>()
  class FakePool {
    totalCount = 0
    idleCount = 0
    waitingCount = 0
    connect(): unknown {
      return Promise.resolve({})
    }
    query(...args: unknown[]): unknown {
      return base.query(...args)
    }
    end = vi.fn()
    constructor() {
      base.pools.push(this)
    }
    on() {
      base.ecouteurs += 1
      return this
    }
  }
  return { ...reel, default: { ...reel, Pool: FakePool }, Pool: FakePool }
})

/** Charge un module deux fois : la seconde copie voit le même état de processus que la première. */
async function deuxCopies<T>(charger: () => Promise<T>): Promise<[T, T]> {
  const premiere = await charger()
  rechargerLesModulesSeuls()
  const seconde = await charger()
  return [premiere, seconde]
}

beforeEach(() => {
  vi.resetModules()
  base.pools.length = 0
  base.ecouteurs = 0
  base.query.mockReset()
})

describe('etatProcessus', () => {
  it('rend le même état à chaque appel sous la même clé, et ne le crée qu’une fois', () => {
    viderEtatProcessus()
    const creer = vi.fn(() => ({ n: 0 }))
    const a = etatProcessus('test.memeCle', creer)
    a.n = 3
    const b = etatProcessus('test.memeCle', creer)
    expect(b).toBe(a)
    expect(b.n).toBe(3)
    expect(creer).toHaveBeenCalledTimes(1)
  })

  it('sépare deux clés, et recrée après une remise à zéro', () => {
    viderEtatProcessus()
    const a = etatProcessus('test.cleA', () => ({ n: 1 }))
    const b = etatProcessus('test.cleB', () => ({ n: 2 }))
    expect(a).not.toBe(b)
    viderEtatProcessus()
    expect(etatProcessus('test.cleA', () => ({ n: 9 })).n).toBe(9)
  })
})

describe('deux copies d’un module dans le même processus', () => {
  it('témoin : le rechargement donne bien une seconde copie du module', async () => {
    const [a, b] = await deuxCopies(() => import('../appMode'))
    expect(b.invalidateAppModeCache).not.toBe(a.invalidateAppModeCache)
  })

  it('un seul pool de connexions, instrumenté une seule fois', async () => {
    const [a, b] = await deuxCopies(() => import('../db'))
    expect(base.pools).toHaveLength(1)
    expect(b.default).toBe(a.default)
    expect(base.ecouteurs).toBe(1)
    a.observerFilePool(4)
    expect(b.poolCumuls().waitingMax).toBe(4)
  })

  it('`app_mode` : l’invalidation faite dans une copie atteint la lecture de l’autre', async () => {
    const [pages, routes] = await deuxCopies(() => import('../appMode'))
    base.query.mockResolvedValue({ rows: [{ value: { mode: 'territoire' } }] })
    expect(await pages.getAppMode()).toBe('territoire')
    base.query.mockResolvedValue({ rows: [{ value: { mode: 'espece' } }] })
    expect(await pages.getAppMode()).toBe('territoire')
    routes.invalidateAppModeCache()
    expect(await pages.getAppMode()).toBe('espece')
  })

  it('barrière d’accès : l’invalidation faite dans une copie atteint la lecture de l’autre', async () => {
    // `setup.ts` remplace ce module pour toute la suite : on charge ici le vrai.
    const [pages, routes] = await deuxCopies(() =>
      vi.importActual<typeof import('../siteAccessEtat')>('../siteAccessEtat'),
    )
    expect(routes.invalidateSiteAccessCache).not.toBe(pages.invalidateSiteAccessCache)
    base.query.mockResolvedValue({ rows: [] })
    expect(await routes.lireEtatSiteAccess()).toEqual({ kind: 'desactivee' })
    base.query.mockResolvedValue({ rows: [{ value: { enabled: true, version: 2 } }] })
    expect(await routes.lireEtatSiteAccess()).toEqual({ kind: 'desactivee' })
    pages.invalidateSiteAccessCache()
    expect(await routes.lireEtatSiteAccess()).toEqual({ kind: 'activee', version: 2 })
  })
})
