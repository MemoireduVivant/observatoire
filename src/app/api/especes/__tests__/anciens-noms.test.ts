// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — /api/especes/anciens-noms (GET), story `backlog-recherche-anciens-noms`.
 *
 * AC5 : moins de 3 caractères ⇒ aucune requête ; `%`, `_` et `\` échappés dans le paramètre ;
 * `42P01` ⇒ 200 `{ resultats: [] }` ; requête restreinte au catalogue du tenant (`vm()`),
 * synonymes seuls (`cd_nom <> cd_ref`), `LIMIT 20`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { GET } from '../anciens-noms/route'
import { echapperMotifIlike, motifsAnciensNoms } from '@/lib/especes/anciensNomsCore'

const mockQuery = vi.mocked(pool.query)

const makeReq = (q?: string) => {
  const url = new URL('http://localhost/api/especes/anciens-noms')
  if (q !== undefined) url.searchParams.set('q', q)
  return new Request(url.toString())
}

/** Dernier appel SQL réel (vitest ré-invoque le mock sans argument pendant ses hooks). */
const dernierAppel = () => {
  const appels = mockQuery.mock.calls.filter((c) => typeof c[0] === 'string')
  return appels[appels.length - 1] as unknown as [string, unknown[]]
}

beforeEach(() => {
  mockQuery.mockReset()
  mockQuery.mockImplementation(() => Promise.resolve({ rows: [] } as never))
})

describe('GET /api/especes/anciens-noms', () => {
  it.each([undefined, '', 'la', '  la  '])('q = %j (moins de 3 caractères après trim) ⇒ aucune requête', async (q) => {
    const res = await GET(makeReq(q))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ resultats: [] })
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('q de plus de 80 caractères ⇒ aucune requête', async () => {
    const res = await GET(makeReq('a'.repeat(81)))
    expect(await res.json()).toEqual({ resultats: [] })
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('requête restreinte au catalogue du tenant, synonymes seuls, LIMIT 20', async () => {
    await GET(makeReq('Lacerta'))
    const [sql, params] = dernierAppel()
    expect(sql).toContain(vm('observatoire_especes_catalogue'))
    expect(sql).toMatch(/cd_nom\s*<>\s*t\.cd_ref/)
    expect(sql).toContain('LIMIT 20')
    expect(sql).toContain('ILIKE $1')
    // L'ancien nom est cherché en DÉBUT DE MOT, jamais en sous-chaîne (« Rana » ≠ « centrana »).
    expect(sql).toMatch(/t\.lb_nom ILIKE \$2 OR t\.lb_nom ILIKE \$3/)
    expect(sql).not.toMatch(/t\.lb_nom ILIKE \$1/)
    // Forme LATERAL (mesure PNR du 2026-09-24) : le parcours part du catalogue, jamais de TaxRef.
    expect(sql).toContain('CROSS JOIN LATERAL')
    // La limite compte des ESPÈCES : une ligne par cd_ref, et les espèces déjà trouvées par
    // leur nom actuel sont écartées avant elle (revue du 2026-09-24).
    expect(sql).toContain('MIN(t.lb_nom)')
    expect(sql).toMatch(/NOT \(COALESCE\(nom_valide, ''\) ILIKE \$1 OR COALESCE\(nom_vern, ''\) ILIKE \$1\)/)
    expect(params).toEqual(['%Lacerta%', 'Lacerta%', '% Lacerta%'])
  })

  // Story `backlog-sensibilite-5a` (AC4) — STATU QUO FIGÉ. L'autocomplétion ne propose qu'une espèce
  // du catalogue : une espèce entièrement `non_diffuse` n'est pas au catalogue (VMs lues sur la
  // couche, story 4), donc n'y apparaît par aucun ancien nom. Le `cd_ref` rendu vient du catalogue,
  // TaxRef ne fait que nommer, corrélé à ce `cd_ref`.
  it('ne peut rendre qu’un cd_ref du catalogue (aucune autre source d’espèce)', async () => {
    await GET(makeReq('Lacerta'))
    const [sql] = dernierAppel()
    expect(sql).toMatch(/SELECT c\.cd_ref, s\.ancien_nom/)
    expect(sql).toMatch(/SELECT DISTINCT cd_ref FROM [a-z_]+\.observatoire_especes_catalogue\s/)
    expect(sql).toMatch(/WHERE t\.cd_ref = c\.cd_ref/)
    expect(sql).not.toMatch(/gn_synthese|diffusion\./)
  })

  it('q est trimé avant d’être entouré de %', async () => {
    await GET(makeReq('  Rana escul  '))
    expect(dernierAppel()[1]).toEqual(['%Rana escul%', 'Rana escul%', '% Rana escul%'])
  })

  it('`%`, `_` et `\\` sont échappés : jamais un joker', async () => {
    await GET(makeReq('a_b%c\\d'))
    expect(dernierAppel()[1]).toEqual(['%a\\_b\\%c\\\\d%', 'a\\_b\\%c\\\\d%', '% a\\_b\\%c\\\\d%'])
  })

  it('rend les lignes typées en nombre', async () => {
    mockQuery.mockImplementation(() =>
      Promise.resolve({
        rows: [
          { cd_ref: '77756', ancien_nom: 'Lacerta muralis' },
          { cd_ref: 79273, ancien_nom: 'Rana esculenta' },
        ],
      } as never),
    )
    const res = await GET(makeReq('Lacerta'))
    expect(await res.json()).toEqual({
      resultats: [
        { cd_ref: 77756, ancien_nom: 'Lacerta muralis' },
        { cd_ref: 79273, ancien_nom: 'Rana esculenta' },
      ],
    })
  })

  it('pose le cache des suggestions', async () => {
    const res = await GET(makeReq('Lacerta'))
    expect(res.headers.get('netlify-vary')).toContain('q')
    expect(res.headers.get('cache-control')).toBeTruthy()
  })

  it.each(['42P01', '42703'])('%s (catalogue absent) ⇒ 200 { resultats: [] }, jamais un 500', async (code) => {
    mockQuery.mockImplementation((sql: unknown) =>
      typeof sql === 'string' ? Promise.reject(Object.assign(new Error('x'), { code })) : Promise.resolve({ rows: [] } as never),
    )
    const res = await GET(makeReq('Lacerta'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ resultats: [] })
  })

  it('autre erreur ⇒ 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockImplementation((sql: unknown) =>
      typeof sql === 'string' ? Promise.reject(new Error('boom')) : Promise.resolve({ rows: [] } as never),
    )
    const res = await GET(makeReq('Lacerta'))
    expect(res.status).toBe(500)
  })
})

describe('motifsAnciensNoms', () => {
  it('sous-chaîne pour l’exclusion, début de nom ou de mot pour l’ancien nom', () => {
    expect(motifsAnciensNoms('esculenta')).toEqual(['%esculenta%', 'esculenta%', '% esculenta%'])
  })
})

describe('echapperMotifIlike', () => {
  it('échappe l’antislash AVANT les jokers', () => {
    expect(echapperMotifIlike('\\%')).toBe('\\\\\\%')
    expect(echapperMotifIlike('Rana')).toBe('Rana')
  })
})
