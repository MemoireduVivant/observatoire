// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La boîte de cadrage de l'emprise (story `backlog-territoires-3-emprise-instance`, AC7, D3-7).
 * Ce que ces tests gardent : une emprise publiée cadre la carte d'accueil ; tout le reste (pas
 * d'emprise, zonage absent, lecture en échec, valeurs absurdes) rend `null`, et la carte se cadre
 * comme avant la story. La lecture ne lève jamais.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { boiteDeCadrage, lireCadrageEmprise, SQL_CADRAGE_EMPRISE } from '../cadrageEmprise'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

describe('boiteDeCadrage', () => {
  it('rend [[ouest, sud], [est, nord]] pour une étendue valide (valeurs numériques ou textuelles)', () => {
    expect(boiteDeCadrage({ ouest: 1.4, sud: 49.9, est: 4.3, nord: 51.1 })).toEqual([[1.4, 49.9], [4.3, 51.1]])
    expect(boiteDeCadrage({ ouest: '3.1', sud: '45.2', est: '4.0', nord: '46.0' })).toEqual([[3.1, 45.2], [4, 46]])
  })

  it.each([
    ['aucune ligne', undefined],
    ['étendue nulle (aucune zone)', { ouest: null, sud: null, est: null, nord: null }],
    ['valeur non finie', { ouest: 'NaN', sud: 45, est: 4, nord: 46 }],
    ['hors du globe', { ouest: -200, sud: 45, est: 4, nord: 46 }],
    ['ouest ≥ est', { ouest: 4, sud: 45, est: 4, nord: 46 }],
    ['sud ≥ nord', { ouest: 3, sud: 47, est: 4, nord: 46 }],
  ])('%s ⇒ null', (_nom, ligne) => {
    expect(boiteDeCadrage(ligne as never)).toBeNull()
  })
})

describe('lireCadrageEmprise', () => {
  it('lit geom_cadrage de la zone EMPRISE dans le zonage publié, reprojetée en degrés', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ ouest: 3.1, sud: 45.2, est: 4.0, nord: 46.0 }] } as never)
    expect(await lireCadrageEmprise()).toEqual([[3.1, 45.2], [4, 46]])
    const [sql, params] = mockQuery.mock.calls[0] as unknown as [string, unknown[]]
    expect(sql).toBe(SQL_CADRAGE_EMPRISE)
    expect(sql).toContain('diffusion.zonage_zone')
    expect(sql).toContain('ST_Transform(z.geom_cadrage, 4326)')
    expect(params).toEqual(['EMPRISE'])
  })

  it('aucune emprise publiée ⇒ null', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ ouest: null, sud: null, est: null, nord: null }] } as never)
    expect(await lireCadrageEmprise()).toBeNull()
  })

  it('zonage absent (42P01) ⇒ null, sans rien journaliser', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('relation "diffusion.zonage_zone" does not exist'), { code: '42P01' }))
    expect(await lireCadrageEmprise()).toBeNull()
    expect(journal).not.toHaveBeenCalled()
    journal.mockRestore()
  })

  it('toute autre erreur ⇒ null, journalisée, jamais levée', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockQuery.mockRejectedValueOnce(new Error('connexion perdue'))
    await expect(lireCadrageEmprise()).resolves.toBeNull()
    expect(journal).toHaveBeenCalledTimes(1)
    journal.mockRestore()
  })
})
