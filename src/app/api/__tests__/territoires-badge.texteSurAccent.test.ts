// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-29-texte-sur-accent`, AC5 : la pastille « Filtré » de l'image du badge lit
 * `--color-on-accent`, comme les pastilles du site. Elle était `#ffffff` en dur.
 *
 * Rupture assumée : en automatique sur un accent clair (biodivhdf, `#cd853f`), la pastille passe
 * au foncé, comme le site ; le blanc forcé par l'admin la ramène au blanc.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import type React from 'react'

const theme = vi.hoisted(() => ({ courant: {} as Record<string, unknown> }))

vi.mock('@/lib/adminConfigEffective', async () => {
  const { DEFAULT_ADMIN_CONFIG } = await vi.importActual<typeof import('@/lib/adminConfig')>('@/lib/adminConfig')
  return {
    getAdminConfigForRequestFrais: async () => ({
      ...DEFAULT_ADMIN_CONFIG,
      theme: { ...DEFAULT_ADMIN_CONFIG.theme, ...theme.courant },
    }),
    requetePorteUnPreview: async () => false,
  }
})

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  return { ...reel, default: { query: vi.fn() } }
})
vi.mock('satori', () => ({ default: vi.fn().mockResolvedValue('<svg></svg>') }))
// `function`, pas une fléchée : la route fait `new Resvg(…)` (vitest 4 refuse une fléchée appelée avec `new`).
vi.mock('@resvg/resvg-js', () => ({
  Resvg: vi.fn().mockImplementation(function () {
    return { render: vi.fn().mockReturnValue({ asPng: vi.fn().mockReturnValue(Buffer.alloc(8)) }) }
  }),
}))
vi.mock('fs', () => ({
  default: { readFileSync: vi.fn().mockReturnValue(Buffer.alloc(0)) },
  readFileSync: vi.fn().mockReturnValue(Buffer.alloc(0)),
}))
vi.mock('path', () => ({
  default: { join: vi.fn((...a: string[]) => a.join('/')) },
  join: vi.fn((...a: string[]) => a.join('/')),
}))

import pool from '@/lib/db'
import satori from 'satori'
import { GET } from '../territoires/badge/route'

const mockQuery = vi.mocked(pool.query)
const mockSatori = vi.mocked(satori)

beforeEach(() => {
  theme.courant = {}
  mockQuery.mockReset()
  mockSatori.mockClear()
  mockQuery.mockResolvedValue({ rows: [{ nom_zone: 'Abbeville', total_obs: 1200, nb_especes: 340 }] } as never)
})

type Noeud = { props?: { style?: Record<string, unknown>; children?: unknown } }

/** Le style de l'élément dont le texte est `texte`, dans l'arbre passé à satori. */
function styleDe(arbre: unknown, texte: string): Record<string, unknown> | undefined {
  if (!arbre || typeof arbre !== 'object') return undefined
  if (Array.isArray(arbre)) {
    for (const n of arbre) {
      const s = styleDe(n, texte)
      if (s) return s
    }
    return undefined
  }
  const { props } = arbre as Noeud
  if (props?.children === texte) return props.style
  return styleDe(props?.children, texte)
}

async function pastille(): Promise<Record<string, unknown> | undefined> {
  const res = await GET(new Request('http://localhost/api/territoires/badge?type=com&code=80021&filters=Oiseaux'))
  expect(res.status).toBe(200)
  return styleDe(mockSatori.mock.calls[0][0] as React.ReactNode, 'Filtré')
}

describe('Story 29 / AC5 : la pastille « Filtré » lit le texte sur l’accent', () => {
  it('thème par défaut (#a76528) : blanc, comme avant la story', async () => {
    expect(await pastille()).toMatchObject({ color: '#ffffff', backgroundColor: '#a76528' })
  })

  it('biodivhdf (#cd853f) sans le champ : foncé, comme le site (rupture assumée)', async () => {
    theme.courant = { accent_color: '#cd853f' }
    expect(await pastille()).toMatchObject({ color: '#1a1a1a', backgroundColor: '#cd853f' })
  })

  it('biodivhdf (#cd853f) avec le blanc forcé : blanc', async () => {
    theme.courant = { accent_color: '#cd853f', on_accent_text: 'white' }
    expect(await pastille()).toMatchObject({ color: '#ffffff', backgroundColor: '#cd853f' })
  })
})
