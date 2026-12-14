// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-carte-fiche-sans-grille-maille` (AC1-AC4) : le signal « la base sert la grille
 * de mailles des fiches », lu en base, jamais réglé.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

let geomSimplified = true
vi.mock('@/lib/dbSchema', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/dbSchema')>()
  return {
    ...reel,
    get USE_GEOM_SIMPLIFIED() {
      return geomSimplified
    },
  }
})
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import {
  grilleMailleServiePresente,
  viderCacheGrilleMailles,
  SQL_GRILLE_MAILLE_SERVIE,
} from '../grilleMaillesServeur'
import { vm } from '@/lib/dbSchema'

const mockQuery = vi.mocked(pool.query)

function repond(presente: boolean) {
  mockQuery.mockResolvedValueOnce({ rows: [{ presente }] } as never)
}

function echoue(code?: string) {
  mockQuery.mockRejectedValueOnce(Object.assign(new Error('pg'), code ? { code } : {}))
}

beforeEach(() => {
  geomSimplified = true
  viderCacheGrilleMailles()
  mockQuery.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('grilleMailleServiePresente', () => {
  it('AC1 : USE_GEOM_SIMPLIFIED faux ⇒ false, sans aucune requête', async () => {
    geomSimplified = false
    await expect(grilleMailleServiePresente()).resolves.toBe(false)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('AC2 : rend ce que dit la base', async () => {
    repond(true)
    await expect(grilleMailleServiePresente()).resolves.toBe(true)
    viderCacheGrilleMailles()
    repond(false)
    await expect(grilleMailleServiePresente()).resolves.toBe(false)
  })

  it.each(['42P01', '42703'])('AC2 : relation ou colonne absente (%s) ⇒ false', async (code) => {
    echoue(code)
    await expect(grilleMailleServiePresente()).resolves.toBe(false)
  })

  it('AC2 : toute autre erreur ⇒ true (statu quo), signalée par console.error', async () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    echoue('57P01')
    await expect(grilleMailleServiePresente()).resolves.toBe(true)
    echoue()
    await expect(grilleMailleServiePresente()).resolves.toBe(true)
    expect(erreur).toHaveBeenCalledTimes(2)
    // Le repli sur panne n'est pas mis en cache : chaque appel relit.
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('AC3 : le SQL passe par vm() et sqlGrilleMailleServie, sans schéma ni grille en dur', () => {
    expect(SQL_GRILLE_MAILLE_SERVIE).toContain(vm('observatoire_mailles'))
    expect(SQL_GRILLE_MAILLE_SERVIE).toContain(vm('geom_simplified'))
    expect(SQL_GRILLE_MAILLE_SERVIE).toContain("g.area_type_code = 'M10'")
    // Le SOURCE ne code ni le schéma ni la grille : `vm()` et `sqlGrilleMailleServie` les résolvent.
    const source = readFileSync(join(__dirname, '..', 'grilleMaillesServeur.ts'), 'utf8')
    expect(source).not.toMatch(/\bweb\./)
    expect(source).not.toContain("'M10'")
  })

  it('AC4 : deux appels dans la fenêtre de cache, une requête ; après expiration, une de plus', async () => {
    vi.useFakeTimers()
    repond(true)
    repond(false)
    await expect(grilleMailleServiePresente()).resolves.toBe(true)
    vi.advanceTimersByTime(4 * 60_000)
    await expect(grilleMailleServiePresente()).resolves.toBe(true)
    expect(mockQuery).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2 * 60_000)
    await expect(grilleMailleServiePresente()).resolves.toBe(false)
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('AC4 : le false d’une relation absente est mis en cache comme une réponse', async () => {
    echoue('42P01')
    await grilleMailleServiePresente()
    await grilleMailleServiePresente()
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})
