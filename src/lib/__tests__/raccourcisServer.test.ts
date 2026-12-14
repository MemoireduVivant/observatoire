// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-12` (AC3) : la base porte-t-elle des espèces exotiques
 * envahissantes ? Le SQL énumère les candidats, `estStatutEee` tranche (définition du visiteur).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const query = vi.fn()
vi.mock('@/lib/db', () => ({ default: { query: (...a: unknown[]) => query(...a) } }))
vi.mock('@/lib/dbSchema', () => ({ vm: (n: string) => `web.${n}` }))
const perimetre = vi.fn(async () => ({ regnes: [] as string[] }))
vi.mock('@/lib/perimetreRegnes', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/perimetreRegnes')>()
  return { ...actual, getPerimetreRegnes: () => perimetre() }
})

import { getRaccourciEeeDisponible } from '@/lib/raccourcisServer'

const PEUPLEE = { rows: [{ '?column?': 1 }] }
const VIDE = { rows: [] }

beforeEach(() => {
  query.mockReset()
  perimetre.mockReset()
  perimetre.mockResolvedValue({ regnes: [] })
})

describe('getRaccourciEeeDisponible', () => {
  it('true : un REGLLUTTE au catalogue', async () => {
    query.mockResolvedValueOnce(PEUPLEE).mockResolvedValueOnce({ rows: [{ cd_type_statut: 'REGLLUTTE', label_statut: 'Article 1' }] })
    expect(await getRaccourciEeeDisponible()).toBe(true)
    const [sql, params] = query.mock.calls[1]
    expect(sql).toContain('web.observatoire_especes_catalogue')
    expect(params[0]).toEqual(['REGLLUTTE', 'REGLII'])
  })

  it('false : seul un REGLII de commerce (la définition du visiteur l’écarte)', async () => {
    query
      .mockResolvedValueOnce(PEUPLEE)
      .mockResolvedValueOnce({ rows: [{ cd_type_statut: 'REGLII', label_statut: "Suspension de l'introduction dans l'Union européenne" }] })
    expect(await getRaccourciEeeDisponible()).toBe(false)
  })

  it('catalogue vide (VM pas rafraîchie) : repli sur observatoire_commune', async () => {
    query
      .mockResolvedValueOnce(VIDE)
      .mockResolvedValueOnce(PEUPLEE)
      .mockResolvedValueOnce({ rows: [{ cd_type_statut: 'REGLII', label_statut: 'Liste des espèces animales exotiques envahissantes' }] })
    expect(await getRaccourciEeeDisponible()).toBe(true)
    expect(query.mock.calls[1][0]).toContain('web.observatoire_commune')
  })

  it('null : sources absentes ou vides (non déterminable, l’écran propose le raccourci)', async () => {
    query
      .mockRejectedValueOnce(Object.assign(new Error('relation absente'), { code: '42P01' }))
      .mockResolvedValueOnce(VIDE)
    expect(await getRaccourciEeeDisponible()).toBeNull()
  })

  it('un délai dépassé ne déclenche pas le repli lourd : null, sans requête de plus', async () => {
    const erreur = Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' })
    query.mockResolvedValueOnce(PEUPLEE).mockRejectedValueOnce(erreur)
    expect(await getRaccourciEeeDisponible()).toBeNull()
    expect(query).toHaveBeenCalledTimes(2)
  })

  it('applique le périmètre de règnes du tenant', async () => {
    perimetre.mockResolvedValue({ regnes: ['Animalia'] })
    query.mockResolvedValueOnce(PEUPLEE).mockResolvedValueOnce(VIDE)
    expect(await getRaccourciEeeDisponible()).toBe(false)
    const [sql, params] = query.mock.calls[1]
    expect(sql).toContain('c.regne = ANY($2::text[])')
    expect(params[1]).toEqual(['Animalia'])
  })
})
