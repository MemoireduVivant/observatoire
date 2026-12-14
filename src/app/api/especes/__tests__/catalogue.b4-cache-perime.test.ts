// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Test — revue adversariale de B4 (2026-09-20, deux couches indépendantes) : garde de
 * migration de forme au déploiement.
 *
 * Une entrée `unstable_cache` posée AVANT le déploiement de B4 (`revalidate` 24 h) sert
 * encore le TABLEAU PLAT d'avant la story. Sans garde, `filtrerCatalogueParRegne` fait
 * `payload.e.filter(...)` sur `undefined` (un tableau n'a pas de `.e`) → 500 pour TOUT
 * visiteur sur un tenant à périmètre restreint (il en existe en service) pendant toute la fenêtre
 * de staleness. Voir la garde `Array.isArray(catalogue)` de `route.ts`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

// ⛔ Simule une entrée de cache PÉRIMÉE (forme tableau, pré-B4) : `unstable_cache` ne rappelle
// PAS la fonction enveloppée, il rend directement l'ancienne valeur — exactement ce qu'un
// visiteur reçoit dans la fenêtre entre un déploiement et la revalidation à 24 h.
const mockRevalidateTag = vi.fn()
const VALEUR_PERIMEE = [{ cd_ref: 999, regne: 'Animalia', nom_valide: 'Ancienne forme' }]
vi.mock('next/cache', () => ({
  unstable_cache: () => async () => VALEUR_PERIMEE,
  revalidateTag: (...args: unknown[]) => mockRevalidateTag(...args),
}))
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn(async () => []) }))
vi.mock('@/lib/statutsConfigServer', () => ({ getListeLrPreferee: vi.fn(async () => null) }))
vi.mock('@/lib/perimetreRegnes', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/perimetreRegnes')>()
  return { ...reel, getPerimetreRegnes: vi.fn(async () => ({ regnes: ['Animalia'] })) }
})

import pool from '@/lib/db'
import { GET } from '../catalogue/route'
import { corpsCatalogue } from '@/test/catalogueReponse'
import { CATALOGUE_CACHE_TAG } from '@/lib/cacheTags'

const mockQuery = vi.mocked(pool.query)

const LIGNE_FRAICHE = {
  cd_ref: 42,
  cd_ref_sp: 42,
  nom_valide: 'Espèce fraîche',
  nom_vern: null,
  group1_inpn: 'G1',
  group2_inpn: 'G2',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Carnivora',
  famille: 'Mustelidae',
  cd_ref_regne: 1,
  cd_ref_phylum: 2,
  cd_ref_classe: 3,
  cd_ref_ordre: 4,
  cd_ref_famille: 5,
  nb_obs: 10,
  nb_communes: 3,
  lr_statuts: null,
}

beforeEach(() => {
  mockQuery.mockReset()
  mockRevalidateTag.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('B4 — revue adversariale : garde sur cache périmé (forme tableau, pré-B4)', () => {
  it('périmètre RESTREINT + cache périmé (tableau) → relecture fraîche, PAS un 500', async () => {
    mockQuery.mockResolvedValue({ rows: [LIGNE_FRAICHE] } as never)

    const res = await GET()

    // ⛔ Sans la garde : `filtrerCatalogueParRegne(VALEUR_PERIMEE, …)` lève sur
    // `undefined.filter`, capté par le `try/catch` du `GET` → 500 générique.
    expect(res.status).toBe(200)
    const body = await corpsCatalogue(res)
    expect(body).toHaveLength(1)
    expect(body[0].cd_ref).toBe(42)

    // La lecture fraîche a bien eu lieu (le tableau périmé n'a jamais été servi tel quel).
    expect(mockQuery).toHaveBeenCalled()
    // Et le tag est purgé pour que la requête SUIVANTE retrouve la forme compacte sans
    // attendre les 24 h de `revalidate`.
    expect(mockRevalidateTag).toHaveBeenCalledWith(CATALOGUE_CACHE_TAG, { expire: 0 })
  })
})
