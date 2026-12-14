// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires des features beta (story 14-4).
 *
 * Mock `pool.query` via `vi.mock('@/lib/db')` (pattern repo, copié d'`appMode.test.ts`).
 *
 * NB cache React : `cache()` est pass-through hors contexte de rendu (vitest), donc
 * c'est le cache module-level TTL qui est exercé ici — exactement ce qu'on veut tester.
 *
 * NB `NODE_ENV` : vaut `'test'` sous vitest ⇒ l'override env est **actif** par défaut
 * dans ces tests (il n'est inerte qu'en `'production'`, D8). Les cas prod utilisent
 * `vi.stubEnv('NODE_ENV', 'production')`.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
// Schéma sentinelle : prouve que le SQL passe par `vm()` (un `web.admin_config`
// hardcodé passerait inaperçu avec le DB_SCHEMA réel, qui vaut `web` par défaut).
vi.mock('@/lib/dbSchema', () => ({ vm: (name: string) => `tenant_sentinelle.${name}` }))

import pool from '@/lib/db'
import {
  resolveBetaFeatures,
  invalidateBetaFeaturesCache,
  DEFAULT_BETA_FEATURES,
  BETA_FLAGS,
} from '../betaFeatures'

const mockQuery = vi.mocked(pool.query)

/** Forme un résultat pg : `undefined` ⇒ 0 ligne (clé absente). */
function rows(value: unknown) {
  return { rows: value === undefined ? [] : [{ value }], rowCount: value === undefined ? 0 : 1 } as never
}

const ALL_OFF = { pdf: false, fiche_synthese: false, presentation: false }

beforeEach(() => {
  mockQuery.mockReset()
  invalidateBetaFeaturesCache()
  delete process.env.BETA_PDF
  delete process.env.BETA_FICHE_SYNTHESE
  delete process.env.BETA_PRESENTATION
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

// ─── Contrat de forme ────────────────────────────────────────────────────────

describe('DEFAULT_BETA_FEATURES', () => {
  it('est OFF partout — une beta n\'est jamais servie sans geste explicite (D7/AC1)', () => {
    expect(DEFAULT_BETA_FEATURES).toEqual(ALL_OFF)
  })

  it('couvre exactement les flags de BETA_FLAGS (pas de flag orphelin)', () => {
    expect(Object.keys(DEFAULT_BETA_FEATURES).sort()).toEqual([...BETA_FLAGS].sort())
  })
})

// ─── AC1 / cascade nominale ──────────────────────────────────────────────────

describe('resolveBetaFeatures — cascade', () => {
  it('instance vierge (clé absente) ⇒ tous les flags OFF (AC1)', async () => {
    mockQuery.mockResolvedValue(rows(undefined))
    await expect(resolveBetaFeatures()).resolves.toEqual(ALL_OFF)
  })

  it('lit la clé beta_features via vm() en paramètre positionnel', async () => {
    mockQuery.mockResolvedValue(rows(undefined))
    await resolveBetaFeatures()
    const [sql, params] = mockQuery.mock.calls[0]
    // Le schéma vient de `vm()` (mocké en sentinelle) — jamais d'un `web.` hardcodé.
    expect(sql).toContain('tenant_sentinelle.admin_config')
    expect(sql).toContain('$1')
    expect(params).toEqual(['beta_features'])
  })

  it('seul un `true` explicite en DB active un flag', async () => {
    mockQuery.mockResolvedValue(rows({ pdf: true, fiche_synthese: false, presentation: true }))
    await expect(resolveBetaFeatures()).resolves.toEqual({
      pdf: true,
      fiche_synthese: false,
      presentation: true,
    })
  })
})

// ─── AC3 — fail-open = ne throw jamais ; repli OFF (D7) ──────────────────────

// ANCRE-TEST @invariant:INV-001 · @inv-mutation
// Mutation de contrôle : remplacer le repli du `catch` de `fetchBetaFeaturesFromDb`
// par un objet ON (`{ pdf: true, … }`) ⇒ ce describe rougit.
describe('resolveBetaFeatures — fail-open ⇒ OFF, jamais un throw (AC3/D7)', () => {
  it('DB down (pool rejette) ⇒ OFF partout', async () => {
    mockQuery.mockRejectedValue(new Error('ECONNREFUSED'))
    await expect(resolveBetaFeatures()).resolves.toEqual(ALL_OFF)
  })

  it('42P01 (table admin absente, instance non bootstrappée) ⇒ OFF partout', async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    await expect(resolveBetaFeatures()).resolves.toEqual(ALL_OFF)
  })

  it('value null ⇒ OFF partout', async () => {
    mockQuery.mockResolvedValue(rows(null))
    await expect(resolveBetaFeatures()).resolves.toEqual(ALL_OFF)
  })

  it('value non-objet (string) ⇒ OFF partout', async () => {
    mockQuery.mockResolvedValue(rows('nope'))
    await expect(resolveBetaFeatures()).resolves.toEqual(ALL_OFF)
  })

  it('flags non-booléens ("true", 1, {}) ⇒ ignorés, pas coercés en truthy', async () => {
    mockQuery.mockResolvedValue(rows({ pdf: 'true', fiche_synthese: 1, presentation: {} }))
    await expect(resolveBetaFeatures()).resolves.toEqual(ALL_OFF)
  })

  it('clé absente ⇒ OFF partout', async () => {
    mockQuery.mockResolvedValue(rows(undefined))
    await expect(resolveBetaFeatures()).resolves.toEqual(ALL_OFF)
  })
})

// ─── AC4 — deep-merge : un 4ᵉ flag n'exige aucun re-seed ─────────────────────

describe('resolveBetaFeatures — deep-merge des défauts (AC4)', () => {
  it('DB antérieure {"pdf": true} ⇒ les flags absents valent false, jamais undefined', async () => {
    mockQuery.mockResolvedValue(rows({ pdf: true }))
    const resolved = await resolveBetaFeatures()
    expect(resolved).toEqual({ pdf: true, fiche_synthese: false, presentation: false })
    for (const flag of BETA_FLAGS) expect(typeof resolved[flag]).toBe('boolean')
  })

  it('objet vide {} ⇒ OFF partout (aucun flag undefined)', async () => {
    mockQuery.mockResolvedValue(rows({}))
    await expect(resolveBetaFeatures()).resolves.toEqual(ALL_OFF)
  })

  it('clé inconnue en DB ⇒ ignorée (pas de fuite dans le résolu)', async () => {
    mockQuery.mockResolvedValue(rows({ pdf: true, futur_flag: true }))
    await expect(resolveBetaFeatures()).resolves.toEqual({
      pdf: true,
      fiche_synthese: false,
      presentation: false,
    })
  })
})

// ─── AC10 — override env, par flag, inerte en prod (D8) ──────────────────────

describe('resolveBetaFeatures — override env (AC10/D8)', () => {
  it('hors prod : BETA_PDF=1 gagne sur une DB disant {pdf:false}', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    process.env.BETA_PDF = '1'
    mockQuery.mockResolvedValue(rows({ pdf: false }))
    const resolved = await resolveBetaFeatures()
    expect(resolved.pdf).toBe(true)
  })

  it('en production : BETA_PDF=1 est ignoré, DB muette ⇒ pdf reste false', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    process.env.BETA_PDF = '1'
    mockQuery.mockResolvedValue(rows(undefined))
    const resolved = await resolveBetaFeatures()
    expect(resolved.pdf).toBe(false)
  })

  it('BETA_PDF="oui" ⇒ ignoré (pas de coercition truthy)', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    process.env.BETA_PDF = 'oui'
    mockQuery.mockResolvedValue(rows({ pdf: false }))
    await expect(resolveBetaFeatures()).resolves.toEqual(ALL_OFF)
  })

  it('override par flag : BETA_PDF ne dit rien de presentation', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    process.env.BETA_PDF = 'true'
    mockQuery.mockResolvedValue(rows({ presentation: true }))
    await expect(resolveBetaFeatures()).resolves.toEqual({
      pdf: true,
      fiche_synthese: false,
      presentation: true, // vient de la DB, pas de l'env
    })
  })

  it('BETA_PDF=0 éteint un flag que la DB allume (override dans les deux sens)', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    process.env.BETA_PDF = '0'
    mockQuery.mockResolvedValue(rows({ pdf: true }))
    const resolved = await resolveBetaFeatures()
    expect(resolved.pdf).toBe(false)
  })

  it('nom de var dérivé du flag : BETA_FICHE_SYNTHESE pilote fiche_synthese', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    process.env.BETA_FICHE_SYNTHESE = 'true'
    mockQuery.mockResolvedValue(rows(undefined))
    const resolved = await resolveBetaFeatures()
    expect(resolved.fiche_synthese).toBe(true)
  })
})

// ─── Cache TTL + invalidation ────────────────────────────────────────────────

describe('resolveBetaFeatures — cache module-level TTL + invalidation', () => {
  it('deux appels rapprochés ⇒ une seule requête DB', async () => {
    mockQuery.mockResolvedValue(rows({ pdf: true }))
    await resolveBetaFeatures()
    await resolveBetaFeatures()
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('invalidateBetaFeaturesCache() force une relecture DB', async () => {
    mockQuery.mockResolvedValue(rows({ pdf: true }))
    await resolveBetaFeatures()
    invalidateBetaFeaturesCache()
    await resolveBetaFeatures()
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('le cache expire après le TTL (30 s)', async () => {
    vi.useFakeTimers()
    mockQuery.mockResolvedValue(rows({ pdf: true }))
    await resolveBetaFeatures()
    vi.advanceTimersByTime(31_000)
    await resolveBetaFeatures()
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('l\'override env n\'est pas fossilisé par le cache (appliqué à chaque appel)', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    mockQuery.mockResolvedValue(rows({ pdf: false }))
    await expect(resolveBetaFeatures()).resolves.toEqual(ALL_OFF)

    // Même cache DB, override posé après coup ⇒ le flag doit basculer.
    process.env.BETA_PDF = '1'
    const resolved = await resolveBetaFeatures()
    expect(resolved.pdf).toBe(true)
    expect(mockQuery).toHaveBeenCalledTimes(1) // la DB n'a pas été relue
  })
})
