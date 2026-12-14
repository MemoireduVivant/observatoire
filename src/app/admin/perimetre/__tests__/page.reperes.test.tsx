// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13b (AC3, AC5) : « Périmètre et accueil » lit ses valeurs côté SERVEUR
 * (server-only, D7), donc aussi leurs jetons de version (portés par chaque entrée du lot) et leurs
 * dates (« Modifié le », une par carte, par le formateur unique).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const query = vi.fn()
vi.mock('@/lib/db', () => ({ default: { query: (...a: unknown[]) => query(...a) } }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnesStored: vi.fn(async () => null),
  getRegnesPresents: vi.fn(async () => []),
}))
vi.mock('@/components/admin/PerimetreAccueilClient', () => ({ PerimetreAccueilClient: () => null }))

import PerimetrePage from '../page'
import { invalidateAppModeCache, invalidateDefaultWorldCache } from '@/lib/appMode'

async function propsTransmises(): Promise<Record<string, unknown>> {
  const page = (await PerimetrePage()) as { props: { children: { props: Record<string, unknown> } } }
  return page.props.children.props
}

/** Les lignes que rend la lecture des repères ; toute autre requête rend « aucune ligne ». */
function base(reperes: { key: string; updated_at: Date; version: string }[] | 'panne') {
  query.mockImplementation(async (sql: string) => {
    if (!/updated_at::text AS version/.test(sql)) return { rows: [] }
    if (reperes === 'panne') throw new Error('ECONNREFUSED')
    return { rows: reperes }
  })
}

beforeEach(() => {
  query.mockReset()
  invalidateAppModeCache()
  invalidateDefaultWorldCache()
  delete process.env.APP_MODE
  delete process.env.APP_DEFAULT_WORLD
})

describe('backlog-admin-13b : la page passe versions et dates à l’écran', () => {
  it('une version par clé ; la carte « Type d’application » prend la PLUS RÉCENTE de ses deux clés', async () => {
    base([
      { key: 'app_mode', updated_at: new Date('2026-10-01T08:00:00Z'), version: 'v-mode' },
      { key: 'default_world', updated_at: new Date('2026-10-02T12:05:00Z'), version: 'v-monde' },
    ])
    const p = await propsTransmises()
    expect(p.versions).toEqual({ app_mode: 'v-mode', default_world: 'v-monde', perimetre_regnes: null })
    // 12:05 UTC en été = 14:05 à Paris (formateur unique, fuseau fixé).
    expect(p.modifieLe).toEqual({ typeApplication: '02/10/2026 à 14:05', regnes: null })
  })

  it('base injoignable : versions inconnues (rien à contrôler), aucune date', async () => {
    base('panne')
    const p = await propsTransmises()
    expect(p.versions).toEqual({ app_mode: undefined, default_world: undefined, perimetre_regnes: undefined })
    expect(p.modifieLe).toEqual({ typeApplication: null, regnes: null })
  })
})
