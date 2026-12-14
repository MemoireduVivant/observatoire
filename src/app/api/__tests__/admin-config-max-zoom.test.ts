// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-15 — **AC-4 / AC-5 / AC-9 : le plafond de zoom survit-il vraiment à l'écriture, et
 * revient-il vraiment à la lecture ?**
 *
 * ⭐ **Deux échecs de nature OPPOSÉE, deux assertions séparées** (D3) :
 *  - `ALLOWED_API_KEYS` (écriture) échoue **bruyamment** — 400 « Clé invalide » ;
 *  - `PUBLIC_CONFIG_KEYS` (lecture) échoue **en SILENCE** — le POST rend 200, le toast est vert,
 *    `updated_at` avance, et le résolveur rend le défaut **pour toujours**.
 *
 * ⛔ **Ne jamais tester l'égalité des deux listes** : elles divergent légitimement dans les deux
 * sens (`app_mode`/`default_world` sont server-only ; `site_access`/`region_ref` ne sont pas écrits
 * par cette route).
 *
 * ⚠️ **On assert la VALEUR ÉCRITE (l'argument de `pool.query`), jamais le seul code de retour** —
 * même raison qu'en 26-11 : `representationsConfigSchema` est en mode **strip**, et
 * `saveAdminSection` écrit la SORTIE du parse. Un test qui se contente de `expect(status).toBe(200)`
 * serait vert sur exactement le bug qu'on cherche à empêcher (ancre-test tautologique,
 * `docs/invariants/README.md`).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// ⚠️ A7 — `importOriginal` plutôt qu'un mock nu : ce fichier exerce `/api/health`, qui lit
// désormais `poolCumuls()` (les deux cumuls de saturation du pool, D2). Un mock qui ne rend que
// `default` fait échouer le cas à l'appel de la route, et recopier un faux `poolCumuls` ici
// masquerait le jour où la route cesserait de les publier.
vi.mock('@/lib/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/db')>()),
  default: { query: vi.fn() },
}))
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
import {
  DEFAULT_MAX_ZOOM_BY_REPR,
  MAX_ZOOM_CEILING,
  MAX_ZOOM_FLOOR,
  ZOOMABLE_REPRESENTATION_IDS,
  getMaxZoom,
} from '@/lib/especes/zoomLimits'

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

describe('AC-4 — écriture : le `max_zoom` traverse le `strip` de Zod', () => {
  it.each([...ZOOMABLE_REPRESENTATION_IDS])(
    '⭐ un POST portant `%s.max_zoom` le retrouve dans la valeur ÉCRITE',
    async (repr) => {
      mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
      const res = await POST(
        postReq('representations_config', {
          available: ['tree', 'table'],
          default: 'tree',
          [repr]: { max_zoom: 12 },
        })
      )
      expect(res.status).toBe(200) // pas de 400 « Clé invalide » ⇒ ∈ ALLOWED_API_KEYS
      expect(valeurEcrite()).toMatchObject({ [repr]: { max_zoom: 12 } })
    }
  )

  it('⭐ les CINQ valeurs d’un même POST survivent ensemble (D2 : le risque est N-aire)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const blocs = Object.fromEntries(
      ZOOMABLE_REPRESENTATION_IDS.map((r, i) => [r, { max_zoom: 4 + i * 2 }])
    )
    await POST(postReq('representations_config', { available: ['tree'], default: 'tree', ...blocs }))
    const ecrit = valeurEcrite()
    ZOOMABLE_REPRESENTATION_IDS.forEach((r, i) => {
      expect(getMaxZoom(ecrit, r), r).toBe(4 + i * 2)
    })
  })

  it('AC-11 — `radial.default_depth` (26-11) et `radial.max_zoom` (26-15) cohabitent dans le MÊME bloc', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    await POST(
      postReq('representations_config', {
        available: ['tree', 'radial'],
        default: 'radial',
        radial: { default_depth: 'ordre', max_zoom: 16 },
      })
    )
    const ecrit = valeurEcrite()
    expect(getRadialDepth(ecrit)).toBe('ordre')
    expect(getMaxZoom(ecrit, 'radial')).toBe(16)
  })

  it('AC-7 — payload SANS aucun `max_zoom` ⇒ accepté, propriété absente, lecture au défaut', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('representations_config', { available: ['tree'], default: 'tree' }))
    expect(res.status).toBe(200)
    expect(valeurEcrite()).toEqual({ available: ['tree'], default: 'tree' })
    for (const r of ZOOMABLE_REPRESENTATION_IDS) {
      expect(getMaxZoom(valeurEcrite(), r), r).toBe(DEFAULT_MAX_ZOOM_BY_REPR[r])
    }
  })
})

describe('AC-9 — hors bornes : 400 BRUYANT, jamais un clamp silencieux', () => {
  /**
   * ⚠️ Divergence VOULUE avec la lecture : `getMaxZoom` est fail-open (repli sur le défaut), le
   * schéma d'ÉCRITURE est fail-loud (400). Doctrine du projet : *l'oubli côté écriture doit faire
   * du bruit, l'oubli côté lecture ne doit jamais casser une page publique.* Un admin qui saisit
   * 50 doit l'APPRENDRE, pas découvrir qu'on a mis 40 à sa place.
   */
  // ⚠️ **Pas de `NaN` dans cette liste, et ce n'est pas un oubli** (code review 2026-08-01) :
  // `JSON.stringify({ max_zoom: NaN })` produit `{"max_zoom":null}`, donc le cas serait
  // byte-identique au `null` ci-dessous — un doublon déguisé en couverture. Le `NaN` ne peut
  // atteindre le résolveur que par la LECTURE (valeur JSONB illisible), où il est testé
  // explicitement : `maxZoomConfig2615.test.ts`.
  it.each([
    MAX_ZOOM_FLOOR - 0.1,
    0,
    -8,
    MAX_ZOOM_CEILING + 0.1,
    400,
    '8',
    null,
    true,
    {},
  ])('treemap.max_zoom = %j ⇒ 4xx, AUCUNE écriture', async (v) => {
    const res = await POST(
      postReq('representations_config', {
        available: ['tree'],
        default: 'tree',
        treemap: { max_zoom: v },
      })
    )
    expect([400, 422]).toContain(res.status)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('les bornes elles-mêmes sont ACCEPTÉES (la garde borne, elle n’exclut pas)', async () => {
    for (const v of [MAX_ZOOM_FLOOR, MAX_ZOOM_CEILING]) {
      mockQuery.mockReset()
      mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
      const res = await POST(
        postReq('representations_config', {
          available: ['tree'],
          default: 'tree',
          treemap: { max_zoom: v },
        })
      )
      expect(res.status, String(v)).toBe(200)
      expect(getMaxZoom(valeurEcrite(), 'treemap')).toBe(v)
    }
  })
})

describe('AC-8 — `representations_config` est une clé de table admin, PAS une VM (INV-005)', () => {
  /**
   * ⛔ **CODE REVIEW 2026-08-01 — la version d'origine ne pouvait pas rougir.** Elle assertait
   * `expect(TERRITOIRE_ORDER).not.toContain('representations_config')` (deux fois, la seconde
   * assertion étant la première réécrite). `TERRITOIRE_ORDER` est la liste des **types de
   * territoire** (`com`, `epci`, `mailles`…) : aucune évolution de 26-15 ne peut y insérer un nom de
   * clé `admin_config`. Constater une absence structurellement impossible n'est pas une garde —
   * c'est le cas d'école de l'« ancre-test tautologique » (`docs/invariants/README.md`).
   *
   * ⇒ On asserte à la place la MÉCANIQUE qui rend cette absence vraie, et elle, elle est
   * mutable : `getExpectedVms` **whiteliste** le CSV d'env contre `TERRITOIRE_ORDER`, puis retombe
   * sur la liste complète si le filtre a tout mangé. Retirer ce filtre (le réflexe « pourquoi
   * filtrer, la conf est de nous ») ferait passer les 7 VMs en `'skipped'` sur une conf qui ne
   * nomme que des non-VMs — un health-check qui ne vérifie plus rien et répond 200.
   */
  it('⭐ une clé de table admin posée dans `HEALTH_EXPECTED_VMS` est ÉCARTÉE, pas honorée', async () => {
    vi.doMock('@/lib/gpkgBuilder', () => ({ probeNativeSqlite: vi.fn(async () => 'ok' as const) }))
    const precedent = process.env.HEALTH_EXPECTED_VMS
    process.env.HEALTH_EXPECTED_VMS = 'representations_config'
    try {
      const { GET } = await import('../health/route')
      mockQuery.mockResolvedValue({ rows: [{ ok: 1 }], rowCount: 1 } as never)
      const body = (await (await GET()).json()) as { vms: Record<string, string> }
      // La clé n'a pas pris la place d'une VM…
      expect(Object.keys(body.vms)).not.toContain('representations_config')
      // …et surtout elle n'a pas EXCLU les vraies : si le filtre sautait, `expected` vaudrait
      // `{representations_config}` et les 7 territoires seraient tous `'skipped'`.
      expect(Object.values(body.vms)).not.toContain('skipped')
    } finally {
      if (precedent === undefined) delete process.env.HEALTH_EXPECTED_VMS
      else process.env.HEALTH_EXPECTED_VMS = precedent
      vi.doUnmock('@/lib/gpkgBuilder')
    }
  })

  it('la clé n’est pas un type de territoire (borne du parcours de `/api/health`)', async () => {
    const { TERRITOIRE_ORDER } = await import('@/lib/territoireConfig')
    expect(TERRITOIRE_ORDER).not.toContain('representations_config')
  })
})

describe('AC-5 — lecture : `representations_config` EST servi en lecture publique', () => {
  it('⭐ la valeur écrite est RELUE par `getAdminConfig` et parvient au résolveur (échec MUET sinon)', async () => {
    // Preuve directe : `getAdminConfig()` remonte la ligne, blocs de plafond COMPRIS. L'oublier
    // dans `PUBLIC_CONFIG_KEYS` ne casserait RIEN de visible — le POST réussirait, `updated_at`
    // avancerait, et le plafond resterait au défaut pour toujours, sur toutes les surfaces.
    const { getAdminConfig } = await import('@/lib/adminConfig')
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          key: 'representations_config',
          value: {
            available: ['tree', 'radial'],
            default: 'radial',
            radial: { default_depth: 'ordre', max_zoom: 16 },
            treemap: { max_zoom: 4 },
          },
        },
      ],
      rowCount: 1,
    } as never)
    const config = await getAdminConfig()
    expect(getMaxZoom(config.representations_config, 'radial')).toBe(16)
    expect(getMaxZoom(config.representations_config, 'treemap')).toBe(4)
    // AC-11 — la profondeur de 26-11 est toujours là, dans le même bloc.
    expect(getRadialDepth(config.representations_config)).toBe('ordre')
    // …et une repr non réglée garde son défaut : la lecture n'invente rien.
    expect(getMaxZoom(config.representations_config, 'tree')).toBe(DEFAULT_MAX_ZOOM_BY_REPR.tree)
  })
})
