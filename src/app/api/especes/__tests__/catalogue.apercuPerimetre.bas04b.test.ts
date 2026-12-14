// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-04b` — AC6 : **le catalogue obéit au périmètre prévisualisé.**
 *
 * Preuve de route, de bout en bout côté serveur : le VRAI header `x-preview-config`, la VRAIE porte
 * (`requetePorteUnPreview`, `getPerimetrePrevisualise`), le VRAI résolveur (`getPerimetreRegnes`) et
 * la VRAIE route. Seuls `pool`, `headers()` et les deux lecteurs voisins (`region_ref`,
 * `statuts_config`, hors sujet ici) sont doublés.
 *
 * La base du tenant expose Animalia ; le lien du prospect demande Plantae. La suite E2E du bac à
 * sable tourne sans base (le catalogue y est simulé dans le navigateur) : ce test est la seule
 * preuve que le filtrage serveur suit le lien (AC14).
 */
import { vi, describe, it, expect, beforeEach, afterAll } from 'vitest'

// L'en-tête d'aperçu n'est lu que sur une instance de démonstration : ces requêtes en sont.
vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
afterAll(() => vi.unstubAllEnvs())

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: vi.fn() }))
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn(async () => []) }))
vi.mock('@/lib/statutsConfigServer', () => ({ getListeLrPreferee: vi.fn(async () => null) }))

const enTetePreview = { valeur: null as string | null }
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => {
    const h = new Headers()
    if (enTetePreview.valeur) h.set('x-preview-config', enTetePreview.valeur)
    return h
  }),
}))

import pool from '@/lib/db'
import { invalidatePerimetreRegnesCache } from '@/lib/perimetreRegnes'
import { GET } from '../catalogue/route'
import { corpsCatalogue } from '@/test/catalogueReponse'

const mockQuery = vi.mocked(pool.query)

function charge(objet: unknown): string {
  return Buffer.from(encodeURIComponent(JSON.stringify(objet))).toString('base64')
}

const ligne = (cd_ref: number, regne: string) => ({
  cd_ref,
  nom_valide: `Taxon ${cd_ref}`,
  nom_vern: null,
  group1_inpn: null,
  group2_inpn: null,
  regne,
  phylum: `P${cd_ref}`,
  classe: `C${cd_ref}`,
  ordre: `O${cd_ref}`,
  famille: `F${cd_ref}`,
  cd_ref_regne: 100 + cd_ref,
  cd_ref_phylum: 200 + cd_ref,
  cd_ref_classe: 300 + cd_ref,
  cd_ref_ordre: 400 + cd_ref,
  cd_ref_famille: 500 + cd_ref,
  nb_obs: 10,
  nb_communes: 1,
  lr_statuts: null,
})

beforeEach(() => {
  enTetePreview.valeur = null
  invalidatePerimetreRegnesCache()
  mockQuery.mockReset()
  mockQuery.mockImplementation((async (sql: string) => {
    // Base du tenant : périmètre restreint à la faune.
    if (sql.includes('admin_config')) return { rows: [{ value: { regnes: ['Animalia'] } }] }
    return { rows: [ligne(1, 'Animalia'), ligne(2, 'Plantae'), ligne(3, 'Fungi')] }
  }) as never)
})

describe('backlog-admin-04b / AC6 — le catalogue sert le périmètre du lien', () => {
  it('sans preview : le périmètre de la base (Animalia seul)', async () => {
    const res = await GET()
    expect((await corpsCatalogue(res)).map((e) => e.regne)).toEqual(['Animalia'])
    expect(res.headers.get('Cache-Control')).toMatch(/s-maxage/)
  })

  it('preview `{ regnes: ["Plantae"] }` : les seules lignées Plantae, en réponse privée', async () => {
    enTetePreview.valeur = charge({ perimetre_regnes: { regnes: ['Plantae'] } })
    const res = await GET()
    expect((await corpsCatalogue(res)).map((e) => e.regne)).toEqual(['Plantae'])
    expect(res.headers.get('Cache-Control')).toBe('private, no-store, max-age=0, must-revalidate')
  })

  it('preview `{ regnes: [] }` : la base entière, la restriction du tenant cède au lien', async () => {
    enTetePreview.valeur = charge({ perimetre_regnes: { regnes: [] } })
    const res = await GET()
    expect((await corpsCatalogue(res)).map((e) => e.regne).sort()).toEqual(['Animalia', 'Fungi', 'Plantae'])
  })

  it('un lien qui ne porte pas le périmètre : la base décide, mais la réponse reste privée', async () => {
    enTetePreview.valeur = charge({ kpi_placement: { fiche: 'flux', territoire: 'flux' } })
    const res = await GET()
    expect((await corpsCatalogue(res)).map((e) => e.regne)).toEqual(['Animalia'])
    expect(res.headers.get('Cache-Control')).toMatch(/^private, no-store/)
  })

  it('après une requête prévisualisée, le visiteur suivant retrouve la base (aucune fuite de cache)', async () => {
    enTetePreview.valeur = charge({ perimetre_regnes: { regnes: ['Plantae'] } })
    await GET()
    enTetePreview.valeur = null
    expect((await corpsCatalogue(await GET())).map((e) => e.regne)).toEqual(['Animalia'])
  })
})
