// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-05-bas-choropleth-style-cle`, AC4 : le shim de lecture de la table
 * legacy `choropleth_config`, ses trois branches, et l'absence de toute écriture.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { lireStyleStocke } from '../choroplethStyleServer'
import { resolveChoroplethStyle } from '../choroplethStyle'

const mockQuery = vi.mocked(pool.query)

const LIGNE_OBS = {
  metric: 'obs',
  color_start: '#111111',
  color_end: '#333333',
  ramp: ['#111111', '#222222', '#333333'],
  fill_opacity: 0.7,
  outline_color_light: null,
  outline_color_dark: '#ffffff',
}

beforeEach(() => {
  mockQuery.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('lireStyleStocke : la cascade clé > table > défaut', () => {
  it('clé PRÉSENTE ⇒ elle fait foi, et la table n’est même pas lue', async () => {
    const cle = { obs: { ramp_id: 'viridis', fill_opacity: 1, outline_color_light: null, outline_color_dark: null } }
    expect(await lireStyleStocke(cle)).toEqual({ stocke: cle, illisible: false })
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('clé présente mais VIDE (`{}`) fait foi aussi : la table n’est pas lue', async () => {
    expect(await lireStyleStocke({})).toEqual({ stocke: {}, illisible: false })
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('clé ABSENTE, table présente ⇒ la table traduite dans la forme de la clé', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [LIGNE_OBS], rowCount: 1 } as never)
    expect(await lireStyleStocke(undefined)).toEqual({
      stocke: {
        obs: { ramp: ['#111111', '#222222', '#333333'], fill_opacity: 0.7, outline_color_light: null, outline_color_dark: '#ffffff' },
      },
      illisible: false,
    })
    // Une seule requête, une LECTURE, sur la table résolue par `vm()` : jamais d'écriture.
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const sql = String(mockQuery.mock.calls[0][0])
    expect(sql).toMatch(/^\s*SELECT\b/)
    expect(sql).toContain('web.choropleth_config')
    expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP)\b/i)
  })

  it('clé ABSENTE, table ABSENTE (`42P01`) ⇒ rien, donc les défauts, sans journal', async () => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    const { stocke, illisible } = await lireStyleStocke(undefined)
    expect(stocke).toBeUndefined()
    // Table absente = instance sans style : l'état normal, pas une panne.
    expect(illisible).toBe(false)
    expect(resolveChoroplethStyle(stocke)).toEqual(resolveChoroplethStyle({}))
    expect(console.error).not.toHaveBeenCalled()
  })

  it('table NON MIGRÉE (`42703`) ⇒ défauts aussi, journalisé et dit ILLISIBLE : jamais un throw', async () => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('column "ramp" does not exist'), { code: '42703' }))
    expect(await lireStyleStocke(undefined)).toEqual({ stocke: undefined, illisible: true })
    expect(console.error).toHaveBeenCalledTimes(1)
  })
})
