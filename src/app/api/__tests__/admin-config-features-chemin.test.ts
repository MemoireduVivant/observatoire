// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-02-bas-features-chemin` : clés logiques `features_annee_debut` et
 * `features_territoire`, interceptées AVANT la whitelist et écrites par `jsonb_set` path-scopé.
 *
 * ⛔ Cas AC6 : enregistrer l'Accueil avec un état `features` PÉRIMÉ (l'écran n'a pas vu le réglage
 * Espèces posé depuis) ne doit modifier ni `fiche` ni `show_apropos_especes` en base. Le SQL émis
 * le prouve : une seule feuille, aucun remplacement de `value`.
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

import { revalidateTag } from 'next/cache'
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
  // Sans ce reset, l'appel du premier test suffisait aux suivants : assertion vacante.
  vi.mocked(revalidateTag).mockClear()
})

describe('features_annee_debut : écriture path-scopée de l’année seule', () => {
  it('AC1/AC6 · une seule feuille `default_year_start`, aucun remplacement de `value`', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    // `data` ne porte que le fragment : la `valeurComplete` de l'écran ne franchit jamais le réseau.
    const res = await POST(postReq('features_annee_debut', { default_year_start: 1995 }))
    expect(res.status).toBe(200)
    const sql = sqlEmis()
    expect(sql).toContain("'{default_year_start}'")
    expect(sql).toContain("'features'")
    expect(sql).not.toContain('fiche')
    expect(sql).not.toContain('show_apropos_especes')
    expect(sql).not.toMatch(/SET value = \$\d+::jsonb/)
  })

  it('invalide le cache taggé `admin-config` (seule fraîcheur depuis la story 03)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    await POST(postReq('features_annee_debut', { default_year_start: null }))
    expect(vi.mocked(revalidateTag)).toHaveBeenCalledWith('admin-config', { expire: 0 })
  })

  it('année hors bornes ⇒ 422, aucune écriture', async () => {
    const res = await POST(postReq('features_annee_debut', { default_year_start: 1800 }))
    expect(res.status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('fragment vide ou clé hors schéma ⇒ 422, aucune écriture', async () => {
    expect((await POST(postReq('features_annee_debut', {}))).status).toBe(422)
    expect((await POST(postReq('features_annee_debut', { fiche: {} }))).status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('features_territoire : écriture path-scopée des actions territoire', () => {
  it('AC2/AC6 · feuilles de l’onglet seulement, ni `fiche` ni l’année ni « À propos »', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(postReq('features_territoire', { share: true, show_header_kpis: false }))
    expect(res.status).toBe(200)
    const sql = sqlEmis()
    expect(sql).toContain("'{share}'")
    expect(sql).toContain("'{show_header_kpis}'")
    expect(sql).not.toContain('fiche')
    expect(sql).not.toContain('default_year_start')
    expect(sql).not.toContain('show_apropos_especes')
    expect(sql).not.toMatch(/SET value = \$\d+::jsonb/)
    expect(vi.mocked(revalidateTag)).toHaveBeenCalledWith('admin-config', { expire: 0 })
  })

  it('fragment portant `fiche` ou `show_apropos_especes` ⇒ 422, aucune écriture', async () => {
    expect((await POST(postReq('features_territoire', { share: true, fiche: { chart_info: false } }))).status).toBe(422)
    expect((await POST(postReq('features_territoire', { show_apropos_especes: false }))).status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('fragment vide ⇒ 422', async () => {
    expect((await POST(postReq('features_territoire', {}))).status).toBe(422)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('AC4 · la clé réelle `features` reste dans la whitelist (Q-02 tranchée)', () => {
  it('POST `features` entier reste accepté par la route (aucune régression d’API)', async () => {
    mockQuery.mockResolvedValue({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
    const res = await POST(
      postReq('features', { share: true, download: true, comparison: true })
    )
    expect(res.status).toBe(200)
  })
})
