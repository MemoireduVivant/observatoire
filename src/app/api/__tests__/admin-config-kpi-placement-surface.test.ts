// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-kpi-placement-3-admin-et-territoire` — T2, écriture PATH-SCOPÉE du placement
 * (AC5), sous-action logique `kpi_placement_surface`.
 *
 * ⚠️ **Ce fichier existe pour fermer le PIÈGE N°1 légué par la story 1**, écrit noir sur blanc
 * dans l'en-tête de `src/lib/kpiPlacement.ts` : `saveAdminSection` fait `SET value = $2::jsonb`,
 * donc un **remplacement intégral** de la clé. Or les deux champs relèvent de DEUX écrans
 * distincts (`/admin/statistiques` monde Espèces → `fiche` ; monde Territoires → `territoire`).
 * Le panneau Espèces qui poste `{fiche:'entete'}` par `saveAdminSection` **efface `territoire`**,
 * avec un toast vert et un `updated_at` qui avance. Rien ne casse, rien ne rougit : le tenant
 * découvre des semaines plus tard que son réglage territoire « n'a jamais marché ».
 *
 * Le remède est celui de `saveFicheFeatureFlags` / `saveEspecesFeatureFlags` : `jsonb_set`
 * path-scopé sur la feuille de la SEULE surface écrite. L'absence de l'autre surface est alors
 * préservée **par construction**, ce qui est strictement plus fort que la préservation par
 * `sanitizeStoredKpiPlacement` — laquelle reste le passage obligé du payload (AC5, décision 7).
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

const mockQuery = vi.mocked(pool.query)

function postReq(key: string, data: unknown): Request {
  return new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key, data }),
  })
}

/** Le SQL réellement émis (mock `pool.query`), espaces normalisés. */
function sqlEmis(): string {
  return String(mockQuery.mock.calls[0][0]).replace(/\s+/g, ' ')
}

beforeEach(() => {
  mockQuery.mockReset()
})

describe('kpi_placement_surface — écriture path-scopée (AC5)', () => {
  it('écrit UNE feuille et n’en remplace jamais la valeur entière', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('kpi_placement_surface', { territoire: 'entete' }))
    expect(res.status).toBe(200)

    const sql = sqlEmis()
    expect(sql).toContain("jsonb_set")
    expect(sql).toContain("'{territoire}'")
    // ⛔ Le marqueur du piège n°1 : un `SET value = $N::jsonb` NU (remplacement intégral).
    expect(sql).not.toMatch(/SET value = \$\d+::jsonb/)
    // La surface NON écrite ne doit apparaître nulle part dans l'ordre SQL.
    expect(sql).not.toContain("'{fiche}'")
  })

  it('la clé de table reste `kpi_placement` (aucune clé neuve, aucune whitelist touchée)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    await POST(postReq('kpi_placement_surface', { fiche: 'entete' }))
    const sql = sqlEmis()
    expect(sql).toContain("INSERT INTO")
    expect(sql).toContain("'kpi_placement'")
    // ⛔ Aucune clé de table NEUVE : `kpi_placement_surface` est une clé LOGIQUE d'API. Une
    // clé de table inédite serait absente des deux whitelists et de `ADMIN_SCHEMAS` — écrite
    // en base, jamais relue, et invisible à `getAdminConfig()`.
    expect(sql).not.toContain("'kpi_placement_surface'")
    expect(sql).toContain("'{fiche}'")
  })

  /**
   * ⚠️ Le payload passe par `sanitizeStoredKpiPlacement` (AC5 / décision 7) : une valeur hors
   * enum est ÉCARTÉE, jamais clampée. Il ne reste alors plus rien à écrire ⇒ on REFUSE
   * bruyamment (422) plutôt que d'émettre un `jsonb_set` vide qui aurait fait avancer
   * `updated_at` sans rien changer.
   */
  it('valeur hors enum ⇒ 422 BRUYANT, aucune écriture', async () => {
    const res = await POST(postReq('kpi_placement_surface', { territoire: 'nimporte_quoi' }))
    expect(res.status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('clé inconnue dans le payload ⇒ écartée, aucune écriture', async () => {
    const res = await POST(postReq('kpi_placement_surface', { accueil: 'entete' }))
    expect(res.status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('payload vide ⇒ 422, jamais un UPSERT à blanc', async () => {
    const res = await POST(postReq('kpi_placement_surface', {}))
    expect(res.status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  /**
   * Les deux surfaces dans le même appel sont légales (un futur écran unique pourrait les
   * écrire ensemble) et produisent DEUX feuilles, jamais un remplacement.
   */
  it('les deux surfaces ⇒ deux feuilles, toujours pas de remplacement', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    await POST(postReq('kpi_placement_surface', { fiche: 'entete', territoire: 'flux' }))
    const sql = sqlEmis()
    expect(sql).toContain("'{fiche}'")
    expect(sql).toContain("'{territoire}'")
    expect(sql).not.toMatch(/SET value = \$\d+::jsonb/)
  })

  /**
   * ⛔ **LE cas trouvé en revue adverse (2026-09-03) : le payload MIXTE.** Ne refuser que
   * « il ne reste RIEN » laissait passer `{fiche:'entete', territoire:'zzz'}` — la surface lisible
   * était écrite, l'autre silencieusement ignorée, et la route répondait **200 avec `updated_at`**.
   * C'est une écriture partielle qui se présente comme un succès complet : exactement la panne que
   * l'AC7 et le helper `notify` existent pour interdire, rejouée un étage plus bas, là où aucun
   * message d'écran ne peut la rattraper. Ce qu'on n'a pas su lire ne produit AUCUNE écriture.
   */
  it('payload MIXTE (une surface lisible, une illisible) ⇒ 422, RIEN n’est écrit', async () => {
    const res = await POST(postReq('kpi_placement_surface', { fiche: 'entete', territoire: 'zzz' }))
    expect(res.status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  /**
   * ⛔ **Cul-de-sac IRRÉCUPÉRABLE depuis l'UI, fermé en revue adverse (2026-09-03).** `COALESCE`
   * ne couvre que le NULL SQL : sur une ligne `kpi_placement` dont le `value` est un SCALAIRE, un
   * tableau ou `'null'::jsonb` (posé par `psql`, un seed ou un import), `jsonb_set` lève « cannot
   * set path in scalar » ⇒ 500 « Erreur de sauvegarde » **indéfiniment**, sans cause lisible et
   * sans porte de sortie — le writer étant path-scopé, il ne peut plus jamais réécrire la clé
   * entière. Repartir de `'{}'` sur une valeur inexploitable est le seul repli réparable, et il
   * n'écrase jamais un objet valide.
   */
  it('une `value` non-objet en base ne bloque pas le tenant à vie', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    await POST(postReq('kpi_placement_surface', { territoire: 'entete' }))
    const sql = sqlEmis()
    expect(sql).toContain("jsonb_typeof")
    expect(sql).toContain("ELSE '{}'::jsonb END")
    // ⛔ Le `COALESCE` seul est le motif qui laissait le cul-de-sac ouvert : il ne doit pas revenir.
    expect(sql).not.toMatch(/COALESCE\([^)]*\.value,\s*'\{\}'::jsonb\)/)
  })
})
