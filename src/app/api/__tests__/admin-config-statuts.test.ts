// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — clé `statuts_config` côté route admin (story `backlog-statuts-s6`, T3).
 *
 * Couvre :
 *  - AC4 : la clé est ÉCRIVABLE (`ALLOWED_API_KEYS`, échec bruyant en 400) **ET** servie en
 *    LECTURE (`PUBLIC_CONFIG_KEYS`, échec MUET). ⚠️ Deux assertions SÉPARÉES — ne jamais
 *    tester l'égalité des deux listes, elles divergent légitimement dans les deux sens.
 *  - AC5 : le schéma ne valide AUCUNE appartenance — une liste et une famille que ce dépôt
 *    n'a jamais vues passent. Il valide la FORME, et elle seule.
 *  - AC2 : instance vierge ⇒ le défaut (`{}`) est servi sans aucune ligne DB.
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
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'

const mockQuery = vi.mocked(pool.query)

function postReq(key: string, data: unknown): Request {
  return new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key, data }),
  })
}

beforeEach(() => {
  mockQuery.mockReset()
})

describe('AC4 — whitelists (écriture ET lecture)', () => {
  it('statuts_config est ÉCRIVABLE via l’API (ALLOWED_API_KEYS)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('statuts_config', { carte: { pilule: false } }))
    expect(res.status).toBe(200) // pas de 400 « Clé invalide »
  })

  it('statuts_config EST servi en LECTURE (∈ PUBLIC_CONFIG_KEYS) — l’oubli serait MUET', async () => {
    const { getAdminConfig } = await import('@/lib/adminConfig')
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          key: 'statuts_config',
          value: { carte: { liste_preferee: 'LRR|INSEER32' }, fiche: { familles_masquees: ['ZNIEFF'] } },
        },
      ],
      rowCount: 1,
    } as never)
    const config = await getAdminConfig()
    expect(config.statuts_config).toEqual({
      carte: { liste_preferee: 'LRR|INSEER32' },
      fiche: { familles_masquees: ['ZNIEFF'] },
    })
  })

  it('AC2 — instance vierge : le défaut `{}` est servi, aucune ligne DB requise', async () => {
    const { getAdminConfig } = await import('@/lib/adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
    const config = await getAdminConfig()
    expect(config.statuts_config).toEqual({})
  })
})

describe('AC5 — le schéma valide la FORME, jamais l’appartenance', () => {
  it('accepte une Liste rouge et une famille que ce dépôt n’a JAMAIS vues', () => {
    // ⚠️ Une énumération serait une seconde vérité : elle rejetterait en 400 le masquage
    // d'une liste que l'admin voit dans ses propres données (base belge, AuRA, Couesnon).
    expect(
      ADMIN_SCHEMAS.statuts_config.safeParse({
        carte: { liste_preferee: 'LRW|WALLONIE' },
        fiche: { listes_masquees: ['LRW|WALLONIE'], familles_masquees: ['Protection wallonne'] },
      }).success
    ).toBe(true)
  })

  it('refuse une clé de FILTRE (3 segments) là où une clé de LISTE est attendue', () => {
    // Sinon `'LRN|TERFXFR|VU'` masquerait « toutes les LRN vulnérables » au lieu d'une liste.
    expect(
      ADMIN_SCHEMAS.statuts_config.safeParse({ carte: { liste_preferee: 'LRN|TERFXFR|VU' } }).success
    ).toBe(false)
    expect(
      ADMIN_SCHEMAS.statuts_config.safeParse({ fiche: { listes_masquees: ['VU'] } }).success
    ).toBe(false)
  })

  it('est `.strict()` — une clé inconnue est REFUSÉE, pas ignorée', () => {
    expect(ADMIN_SCHEMAS.statuts_config.safeParse({ carte: { pilule: true, wat: 1 } }).success).toBe(false)
    expect(ADMIN_SCHEMAS.statuts_config.safeParse({ autre: {} }).success).toBe(false)
  })

  it('accepte `liste_preferee: null` (l’admin retire sa préférence)', () => {
    expect(ADMIN_SCHEMAS.statuts_config.safeParse({ carte: { liste_preferee: null } }).success).toBe(true)
  })

  it('AC8 — l’état incohérent (préférée ET masquée) est ACCEPTÉ à l’écriture', () => {
    // La normalisation est à la LECTURE (`gateListePreferee`) : la valeur stockée est une
    // intention, la résolue un effet. Doctrine `app_mode` / `default_world`.
    expect(
      ADMIN_SCHEMAS.statuts_config.safeParse({
        carte: { liste_preferee: 'LRR|INSEER32' },
        fiche: { listes_masquees: ['LRR|INSEER32'] },
      }).success
    ).toBe(true)
  })

  const invalides: unknown[] = [
    { carte: { pilule: 'oui' } },
    { fiche: { familles_masquees: 'ZNIEFF' } },
    { fiche: { familles_masquees: [''] } },
    { carte: { liste_preferee: '|EUROPE' } }, // sans type, la clé désigne toutes les listes d'une emprise
  ]
  for (const data of invalides) {
    it(`rejette ${JSON.stringify(data)} sans écrire`, async () => {
      const res = await POST(postReq('statuts_config', data))
      expect([400, 422]).toContain(res.status)
      expect(mockQuery).not.toHaveBeenCalled()
    })
  }
})

describe('écriture valide — UNE ligne ciblant statuts_config', () => {
  it('200 + UPSERT sur la clé statuts_config avec la valeur postée', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const data = {
      carte: { pilule: true, liste_preferee: 'LRN|TERFXFR' },
      fiche: { listes_masquees: [], familles_masquees: ['ZNIEFF'] },
    }
    const res = await POST(postReq('statuts_config', data))
    expect(res.status).toBe(200)
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(params[0]).toBe('statuts_config')
    expect(JSON.parse(params[1] as string)).toEqual(data)
  })
})

/**
 * Story `backlog-patrimoniale-definition-instance` (AC3) — la moitié `patrimoniale`.
 * ⚠️ Ici, et ici seulement dans la clé, le schéma valide une APPARTENANCE : les catégories UICN
 * sont un ensemble fixe (les clés de `LR_SEVERITY_RANK`), connu à la compilation.
 */
describe('moitié `patrimoniale` — schéma d’écriture (AC3)', () => {
  it('accepte un sous-ensemble des catégories et un booléen', () => {
    for (const data of [
      { patrimoniale: { categories_lr: ['CR', 'EN', 'VU', 'NT', 'RE', 'EX', 'EW', 'CR*'], protection: true } },
      { patrimoniale: { categories_lr: [] } },
      { patrimoniale: { protection: false } },
      { patrimoniale: { categories_lr: ['DD', 'LC', 'NA', 'NE'] } },
    ]) {
      expect(ADMIN_SCHEMAS.statuts_config.safeParse(data).success).toBe(true)
    }
  })

  const invalides: unknown[] = [
    { patrimoniale: { categories_lr: ['XX'] } }, // hors énumération
    { patrimoniale: { categories_lr: ['VU', 'VU'] } }, // doublon
    { patrimoniale: { categories_lr: 'VU' } },
    { patrimoniale: { protection: 'oui' } },
    { patrimoniale: { protection: true, autre: 1 } }, // `.strict()`
  ]
  for (const data of invalides) {
    it(`rejette ${JSON.stringify(data)} en 422, sans écrire`, async () => {
      const res = await POST(postReq('statuts_config', data))
      expect(res.status).toBe(422)
      expect(mockQuery).not.toHaveBeenCalled()
    })
  }

  it('re-post de la sortie de l’assainisseur : 200', async () => {
    const { sanitizeStoredStatuts } = await import('@/lib/statutsConfig')
    const brut = {
      carte: { pilule: false, liste_preferee: 'LRR|INSEER32', inconnu: 1 },
      fiche: { listes_masquees: ['LRN'], familles_masquees: ['ZNIEFF'] },
      patrimoniale: { categories_lr: [' vu ', 'VU', 'XX', 'cr*'], protection: false, autre: 'x' },
    }
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('statuts_config', sanitizeStoredStatuts(brut)))
    expect(res.status).toBe(200)
  })
})
