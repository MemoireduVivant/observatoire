// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T4 / AC-R9 cas 6 et 7) — la profondeur de la Couronne survit-elle vraiment à
 * l'écriture ?
 *
 * ⭐ **Ce fichier existe à cause d'un bug qui n'aurait fait AUCUN bruit.** `representationsConfigSchema`
 * est un `z.object()`, donc en mode **strip** ; `saveAdminSection` écrit `JSON.stringify(parsed.data)`,
 * la SORTIE du parse. Tant que `radial` n'était pas déclaré au schéma : l'admin choisissait une
 * profondeur, le POST rendait **200**, le toast était **vert**, `updated_at` **avançait**, la ligne
 * partait en base **sans la propriété**, et la couronne rendait le défaut **pour toujours**.
 *
 * ⚠️ **D'où la forme des assertions : on assert la VALEUR ÉCRITE (l'argument de `pool.query`), jamais
 * le code de retour.** Un test qui se contente de `expect(res.status).toBe(200)` serait **vert** sur
 * exactement le bug qu'on cherche à empêcher — c'est la définition de l'ancre-test tautologique
 * (`docs/invariants/README.md`, couche adverse).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('@/auth', () => ({ auth: vi.fn(async () => ({ user: { name: 'admin' } })) }))
vi.mock('@/lib/csrf', () => ({ requireCsrfHeader: vi.fn(() => null) }))
vi.mock('@/lib/betaFeatures', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  invalidateBetaFeaturesCache: vi.fn(),
}))
vi.mock('@/lib/appMode', () => ({
  invalidateAppModeCache: vi.fn(),
  invalidateDefaultWorldCache: vi.fn(),
}))

import pool from '@/lib/db'
import { POST } from '../admin/config/route'
import { getRadialDepth } from '@/lib/especes/radialTreeDepth'

const mockQuery = vi.mocked(pool.query)

function postReq(key: string, data: unknown): Request {
  return new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key, data }),
  })
}

/** La valeur JSONB réellement passée à `pool.query` (2ᵉ paramètre positionnel de l'INSERT). */
function valeurEcrite(): unknown {
  const params = mockQuery.mock.calls[0][1] as unknown[]
  return JSON.parse(params[1] as string)
}

beforeEach(() => {
  mockQuery.mockReset()
})

describe('AC-R9 (7) — anti-D5 : la profondeur est réellement PERSISTÉE, pas seulement acceptée', () => {
  it.each(['classe', 'ordre', 'famille'] as const)(
    'un POST portant `radial.default_depth = %s` la retrouve dans la valeur ÉCRITE',
    async (depth) => {
      mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
      const res = await POST(
        postReq('representations_config', {
          available: ['tree', 'table', 'radial'],
          default: 'tree',
          radial: { default_depth: depth },
        })
      )
      expect(res.status).toBe(200)
      // ⭐ L'assertion qui mord : la propriété a traversé le `strip` de Zod.
      expect(valeurEcrite()).toMatchObject({ radial: { default_depth: depth } })
    }
  )

  it('⭐ boucle complète écriture → lecture : ce qui est écrit est ce que le résolveur relit', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    await POST(
      postReq('representations_config', {
        available: ['tree', 'radial'],
        default: 'radial',
        radial: { default_depth: 'ordre' },
      })
    )
    expect(getRadialDepth(valeurEcrite())).toBe('ordre')
  })

  it('la composition n’est PAS abîmée au passage (available ordonné + default conservés)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    await POST(
      postReq('representations_config', {
        available: ['table', 'radial', 'tree'],
        default: 'radial',
        radial: { default_depth: 'classe' },
      })
    )
    expect(valeurEcrite()).toEqual({
      available: ['table', 'radial', 'tree'],
      default: 'radial',
      radial: { default_depth: 'classe' },
    })
  })

  it('payload SANS bloc `radial` ⇒ écriture acceptée, propriété absente (zéro ligne DB requise)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('representations_config', { available: ['tree'], default: 'tree' }))
    expect(res.status).toBe(200)
    expect(valeurEcrite()).not.toHaveProperty('radial')
    // …et la lecture retombe sur le défaut, sans throw.
    expect(getRadialDepth(valeurEcrite())).toBe('famille')
  })
})

describe('AC-R9 (7bis) — une profondeur invalide est refusée BRUYAMMENT, pas rabotée en silence', () => {
  /**
   * ⚠️ Divergence VOULUE avec la lecture : `getRadialDepth` est fail-open (repli `famille`), le
   * schéma d'ÉCRITURE est fail-loud (400). Ce n'est pas une incohérence — c'est la doctrine du
   * projet : *l'oubli côté écriture doit faire du bruit (400), l'oubli côté lecture ne doit jamais
   * casser une page publique.* Une écriture silencieusement rabotée redeviendrait le bug D5, juste
   * décalé d'un cran.
   */
  it.each([7, 'genre', 'espece', null, {}, 'Famille'])(
    'default_depth = %j ⇒ 4xx, AUCUNE écriture',
    async (v) => {
      const res = await POST(
        postReq('representations_config', {
          available: ['tree'],
          default: 'tree',
          radial: { default_depth: v },
        })
      )
      expect([400, 422]).toContain(res.status)
      expect(mockQuery).not.toHaveBeenCalled()
    }
  )
})

describe('AC-R9 (6) — whitelists : deux assertions SÉPARÉES, jamais une égalité de listes', () => {
  it('`representations_config` est ÉCRIVABLE via l’API (∈ ALLOWED_API_KEYS)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('representations_config', { available: ['tree'], default: 'tree' }))
    expect(res.status).toBe(200) // pas de 400 « Clé invalide »
  })

  it('`representations_config` EST servi en lecture publique (∈ PUBLIC_CONFIG_KEYS)', async () => {
    // Preuve directe : `getAdminConfig()` remonte la ligne, bloc `radial` COMPRIS. L'oublier ici
    // serait un échec MUET — le menu ET la profondeur tenant resteraient au défaut pour toujours.
    const { getAdminConfig } = await import('@/lib/adminConfig')
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          key: 'representations_config',
          value: { available: ['tree', 'radial'], default: 'radial', radial: { default_depth: 'ordre' } },
        },
      ],
      rowCount: 1,
    } as never)
    const config = await getAdminConfig()
    expect(getRadialDepth(config.representations_config)).toBe('ordre')
  })
})
