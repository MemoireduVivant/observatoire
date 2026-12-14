// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests route — /api/taxons/[rang]/[cd_ref]/stats : honneur de la borne année
 * `annee_min` AU SERVING (story 18-38, AC2 ; O-B retenu : KPI inclus quand filtré).
 *
 * Mock `pool.query` (`vi.mock('@/lib/db')`) + `getTaxonLbNom`
 * (`vi.mock('@/lib/especeServerData')`). Les builders SQL (`taxonStatsQueries`) et
 * `perimetreSupra`/`resolveLieuVm` tournent POUR DE VRAI → les assertions portent sur
 * le SQL réellement émis. Vérifie :
 *   - `?annee_min=2000` ⇒ prédicat `an_obs >= $N` (positionnel, jamais concaténé) sur
 *     les agrégations (annuel + pheno + anMois) ET sur le KPI (live, O-B) — la VM
 *     Plan C `observatoire_taxon_rangs` n'est PAS interrogée (KPI total réservé à l'URL nue).
 *   - URL nue ⇒ AUCUN prédicat de borne + KPI VM-first (`observatoire_taxon_rangs`)
 *     interrogé (non-régression identité 17-7 / AC-7.11).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// BAS-1 (correctif de revue adverse du 2026-09-03) — cette route consulte désormais
// `requetePorteUnPreview()` pour refuser d'écrire dans un cache PARTAGÉ quand la requête porte
// un preview. Le prédicat appelle `headers()`, qui lève hors contexte de requête : sous Vitest
// il n'y en a aucun, et c'est DÉLIBÉRÉ côté production (le `DynamicServerError` doit remonter,
// cf. `adminConfigEffective.ts`). On le rebranche donc sur « pas de preview » — le régime
// nominal, celui de 100 % des tenants —, sans rien changer au chemin exercé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
}))


// story opt-in #3 — en chemin FILTRÉ, les agrégations passent par `queryWithTimeout` (garde-fou
// statement_timeout). Le mock le fait DÉLÉGUER au même `query` que `pool.query` → `mockQuery`
// capture toutes les requêtes (filtrées ou non) et les assertions SQL restent valables.
// ⚠️ A7 — `importOriginal` plutôt qu'un mock nu : la route lit désormais `POOL_MAX` (budget de
// clients du pool). Un mock qui ne rend que `default` fait échouer le fichier ENTIER à l'import,
// et recopier la constante ici en ferait une seconde vérité qui ne suivrait pas `max`.
vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  const queryWithTimeout = vi.fn((sql: unknown, params: unknown) => query(sql, params))
  return { ...reel, default: { query }, queryWithTimeout }
})
vi.mock('@/lib/especeServerData', () => ({ getTaxonLbNom: vi.fn() }))

import pool, { queryWithTimeout } from '@/lib/db'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { GET } from '../taxons/[rang]/[cd_ref]/stats/route'

const mockQuery = vi.mocked(pool.query)
const mockTimeout = vi.mocked(queryWithTimeout)
const mockLbNom = vi.mocked(getTaxonLbNom)

// Lignes KPI valides (forme commune VM rangs / live) — les valeurs n'importent pas, on
// inspecte le SQL ; il faut juste un objet bien formé pour ne pas court-circuiter le code.
const KPI_ROW = { nb_obs: 100000, nb_especes: 50, nb_zones: 12, an_min: 1990, an_max: 2024 }

beforeEach(() => {
  mockQuery.mockReset()
  mockTimeout.mockClear()
  mockLbNom.mockReset()
  mockLbNom.mockResolvedValue('Columbidae')
  // Toute requête retourne une forme exploitable ; on route par contenu SQL.
  mockQuery.mockImplementation((sql: unknown) => {
    const s = String(sql)
    if (s.includes('observatoire_taxon_rangs') || s.includes('an_min')) {
      return Promise.resolve({ rows: [KPI_ROW] }) as never
    }
    return Promise.resolve({ rows: [] }) as never
  })
})

function call(rang: string, cdRef: string, qs = '') {
  const url = `http://localhost/api/taxons/${rang}/${cdRef}/stats${qs}`
  return GET(new Request(url), { params: Promise.resolve({ rang, cd_ref: cdRef }) })
}

/** Toutes les paires [sql, params] émises sur le pool. */
function emittedCalls() {
  return mockQuery.mock.calls.map(([sql, params]) => ({ sql: String(sql), params: params as unknown[] }))
}

describe('GET /api/taxons/[rang]/[cd_ref]/stats — borne année AU SERVING (AC2)', () => {
  it('?annee_min=2000 ⇒ prédicat an_obs >= $N (positionnel) sur les agrégations + KPI live, VM rangs NON interrogée', async () => {
    const res = await call('famille', '186076', '?annee_min=2000')
    expect(res.status).toBe(200)

    const calls = emittedCalls()
    // Au moins une agrégation borne sur an_obs (positionnel, jamais concaténé).
    const bounded = calls.filter((c) => c.sql.includes('an_obs >= $'))
    expect(bounded.length).toBeGreaterThanOrEqual(3) // KPI(live) + annuel + pheno + anMois

    // La borne 2000 est passée en paramètre POSITIONNEL (présente dans les params), jamais
    // interpolée dans la chaîne SQL.
    for (const c of bounded) {
      expect(c.params).toContain(2000)
      expect(c.sql).not.toContain('2000')
    }

    // O-B : le KPI passe LIVE quand filtré → la VM Plan C n'est PAS interrogée (KPI total
    // réservé à l'URL nue, identité 17-7 préservée).
    expect(calls.every((c) => !c.sql.includes('observatoire_taxon_rangs'))).toBe(true)
    // Le KPI live lui-même borne sur an_obs (O-B : page cohérente).
    expect(calls.some((c) => c.sql.includes('an_min') && c.sql.includes('an_obs >= $'))).toBe(true)
  })

  it('URL nue ⇒ AUCUN prédicat de borne + KPI VM-first (observatoire_taxon_rangs) interrogé (AC-7.11)', async () => {
    const res = await call('famille', '186076')
    expect(res.status).toBe(200)

    const calls = emittedCalls()
    // Aucune borne année (byte-identité du chemin stateless).
    expect(calls.every((c) => !c.sql.includes('an_obs >= $'))).toBe(true)
    expect(calls.every((c) => !c.sql.includes('an_obs <= $'))).toBe(true)
    // KPI VM-first : la VM Plan C est bien interrogée.
    expect(calls.some((c) => c.sql.includes('observatoire_taxon_rangs'))).toBe(true)
  })

  it('story opt-in #3 (AC6) — re-fetch FILTRÉ ⇒ agrégations via queryWithTimeout ; URL nue ⇒ jamais', async () => {
    await call('famille', '186076', '?annee_min=2000')
    // Garde-fou statement_timeout appliqué aux agrégations filtrées (≥ KPI + annuel + pheno + anMois).
    expect(mockTimeout.mock.calls.length).toBeGreaterThanOrEqual(3)

    mockTimeout.mockClear()
    await call('famille', '186076')
    // URL nue (cube de montage) ⇒ aucun garde-fou (chemin byte-identique sur pool.query).
    expect(mockTimeout).not.toHaveBeenCalled()
  })

  it('?annee_min=2000&annee_max=2010 ⇒ les DEUX bornes positionnelles présentes', async () => {
    await call('classe', '186', '?annee_min=2000&annee_max=2010')
    const calls = emittedCalls()
    const lower = calls.filter((c) => c.sql.includes('an_obs >= $'))
    const upper = calls.filter((c) => c.sql.includes('an_obs <= $'))
    expect(lower.length).toBeGreaterThanOrEqual(3)
    expect(upper.length).toBeGreaterThanOrEqual(3)
    expect(lower.some((c) => (c.params as unknown[]).includes(2000))).toBe(true)
    expect(upper.some((c) => (c.params as unknown[]).includes(2010))).toBe(true)
  })
})
