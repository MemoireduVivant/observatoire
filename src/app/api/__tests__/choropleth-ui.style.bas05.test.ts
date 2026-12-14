// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-05-bas-choropleth-style-cle`, AC5 : `/api/choropleth-ui` sert le style
 * RÉSOLU de la carte, par la porte publique et preview comprise, sans nouvelle route.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const porte = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
  enPreview: false,
}))

// La porte unique, pilotée par le test : `config` est ce qu'elle rendrait (base, ou base
// recouverte par une charge `?preview=`), `enPreview` ce que dirait `requetePorteUnPreview`.
vi.mock('@/lib/adminConfigEffective', () => ({
  requetePorteUnPreview: async () => porte.enPreview,
  getAdminConfigForRequest: async () => porte.config,
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { GET } from '../choropleth-ui/route'
import { rampeDeBibliotheque } from '@/lib/choroplethStyle'

const mockQuery = vi.mocked(pool.query)

const LIGNE_TABLE = {
  metric: 'species',
  color_start: '#111111',
  color_end: '#333333',
  ramp: ['#111111', '#222222', '#333333'],
  fill_opacity: 0.75,
  outline_color_light: '#abcdef',
  outline_color_dark: null,
}

beforeEach(() => {
  mockQuery.mockReset()
  porte.config = {}
  porte.enPreview = false
})

describe('/api/choropleth-ui : le style de la carte (AC5)', () => {
  it('clé absente ⇒ le style vient de la table legacy (shim), RÉSOLU', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [LIGNE_TABLE], rowCount: 1 } as never)
    const data = await (await GET()).json()
    expect(data.choropleth_style.species).toEqual({
      color_start: '#111111',
      color_end: '#333333',
      ramp: ['#111111', '#222222', '#333333'],
      fill_opacity: 0.75,
      outline_color_light: '#abcdef',
      outline_color_dark: null,
    })
    // L'analyse sans ligne garde son défaut.
    expect(data.choropleth_style.obs.ramp).toEqual(['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c'])
  })

  it('clé présente ⇒ elle fait foi, rampe dépliée depuis son identifiant, table jamais lue', async () => {
    porte.config = {
      choropleth_style: { obs: { ramp_id: 'magma', fill_opacity: 0.9, outline_color_light: null, outline_color_dark: null } },
    }
    const data = await (await GET()).json()
    expect(data.choropleth_style.obs.ramp).toEqual(rampeDeBibliotheque('magma'))
    expect(data.choropleth_style.obs.fill_opacity).toBe(0.9)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('sous preview : le style de la CHARGE est servi, en `private, no-store` (jamais au cache partagé)', async () => {
    porte.enPreview = true
    porte.config = {
      choropleth_style: { species: { ramp: ['#000000', '#ffffff'], fill_opacity: 1, outline_color_light: null, outline_color_dark: null } },
    }
    const res = await GET()
    expect(res.headers.get('Cache-Control')).toBe('private, no-store, max-age=0, must-revalidate')
    const data = await res.json()
    expect(data.choropleth_style.species.ramp).toEqual(['#000000', '#ffffff'])
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('hors preview : en-têtes de la constante d’administration, pas `no-store`', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
    const res = await GET()
    expect(res.headers.get('Cache-Control')).not.toContain('no-store')
    expect(((await res.json()) as Record<string, unknown>).choropleth_style_illisible).toBeUndefined()
  })

  it('table présente mais ILLISIBLE : défauts servis, drapeau posé, et jamais en cache public', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('permission denied'), { code: '42501' }))
    const res = await GET()
    const corps = (await res.json()) as Record<string, unknown>
    expect(corps.choropleth_style_illisible).toBe(true)
    expect(res.headers.get('Cache-Control')).toContain('no-store')
  })

  it('table ABSENTE (`42P01`) : état normal, aucun drapeau, cache public conservé', async () => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    const res = await GET()
    expect(((await res.json()) as Record<string, unknown>).choropleth_style_illisible).toBeUndefined()
    expect(res.headers.get('Cache-Control')).not.toContain('no-store')
  })
})

describe('/api/choropleth-ui : l’épaisseur des contours (backlog-admin-26, AC5)', () => {
  it('toujours présente : 1 quand rien n’est réglé (clé absente, shim de la table)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [LIGNE_TABLE], rowCount: 1 } as never)
    const data = await (await GET()).json()
    expect(data.outline_width_factor).toBe(1)
  })

  it('le champ racine de la clé est servi, résolu', async () => {
    porte.config = { choropleth_style: { outline_width_factor: 0.5 } }
    const data = await (await GET()).json()
    expect(data.outline_width_factor).toBe(0.5)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('une valeur hors crans écrite en SQL ⇒ 1, jamais 0,75', async () => {
    porte.config = { choropleth_style: { outline_width_factor: 0.75 } }
    expect((await (await GET()).json()).outline_width_factor).toBe(1)
  })

  it('sous preview : la valeur de la CHARGE', async () => {
    porte.enPreview = true
    porte.config = { choropleth_style: { outline_width_factor: 0 } }
    expect((await (await GET()).json()).outline_width_factor).toBe(0)
  })

  it('table illisible : 1, avec le drapeau', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('permission denied'), { code: '42501' }))
    const corps = (await (await GET()).json()) as Record<string, unknown>
    expect(corps.outline_width_factor).toBe(1)
    expect(corps.choropleth_style_illisible).toBe(true)
  })
})
