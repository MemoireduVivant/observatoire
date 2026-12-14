// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13b (AC4, AC5) : l'Accueil dit la date de modification de l'observatoire par
 * le formateur unique (`formaterModifieLe`, fuseau `Europe/Paris` fixé), sur les seules clés
 * PUBLIQUES. L'ancien `Intl.DateTimeFormat` local suivait le fuseau du conteneur et taisait l'heure.
 *
 * Story backlog-admin-15 (AC8 à AC10) : la même lecture des lignes donne le « Reste à faire »,
 * calculé sur les valeurs STOCKÉES des clés publiques.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// Le fuseau d'un conteneur de production, posé AVANT tout import (les formateurs le figent).
vi.hoisted(() => {
  process.env.TZ = 'UTC'
})

const query = vi.fn()
/** Les lignes de `admin_config` que rend la base simulée. */
let lignes: { key: string; value: unknown; updated_at: Date | null }[] = []
vi.mock('@/lib/db', () => ({ default: { query: (...a: unknown[]) => query(...a) } }))
vi.mock('@/auth', () => ({ auth: vi.fn(async () => ({ user: { name: 'admin' } })) }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('@/components/admin/AdminHomeClient', () => ({ AdminHomeClient: () => null }))

import AdminPage from '../page'

beforeEach(() => {
  lignes = [
    { key: 'theme', value: {}, updated_at: new Date('2026-10-02T12:05:00Z') },
    // ⛔ Une clé NON publique plus récente : elle ne doit jamais dater l'observatoire.
    { key: 'login_attempts', value: { count: 3 }, updated_at: new Date('2026-10-03T09:00:00Z') },
  ]
  query.mockReset()
  query.mockImplementation(async (sql: string) => (/SELECT key, value, updated_at FROM/.test(sql) ? { rows: lignes } : { rows: [] }))
})

type Props = { derniereModif: string | null; resteAFaire: { phrase: string; href: string }[] }
const rendre = async () => ((await AdminPage()) as { props: Props }).props

describe('Accueil : « Modifié le » au format unique', () => {
  it('rend la date ET l’heure de Paris de la dernière clé publique, sous un conteneur en UTC', async () => {
    expect((await rendre()).derniereModif).toBe('02/10/2026 à 14:05')
  })

  it('autour de minuit UTC, la date est celle de Paris (le lendemain)', async () => {
    lignes = [{ key: 'seo', value: {}, updated_at: new Date('2026-10-02T22:30:00Z') }]
    expect((await rendre()).derniereModif).toBe('03/10/2026 à 00:30')
  })

  it('aucune ligne publique : aucune date', async () => {
    lignes = [{ key: 'admin_auth', value: { hash: 'x' }, updated_at: new Date('2026-10-03T09:00:00Z') }]
    expect((await rendre()).derniereModif).toBeNull()
  })
})

describe('Accueil : « Reste à faire » sur les valeurs stockées (backlog-admin-15)', () => {
  it('instance vierge : les trois items d’identité (le mode double propose tous les territoires)', async () => {
    lignes = []
    expect((await rendre()).resteAFaire.map((i) => i.phrase)).toEqual([
      'Ajouter votre logo',
      'Donner un titre à votre observatoire',
      'Vérifier la source citée dans vos exports',
    ])
  })

  it('les valeurs stockées des clés publiques effacent leurs items', async () => {
    lignes = [
      { key: 'logo', value: { data: 'data:image/png;base64,AAAA' }, updated_at: null },
      { key: 'seo', value: { title: 'Biodiv’HdF', data_provider: 'Source Exemple' }, updated_at: null },
    ]
    expect((await rendre()).resteAFaire).toEqual([])
  })

  it('⛔ une valeur rangée sous une clé non publique ne compte pas', async () => {
    lignes = [
      { key: 'logo', value: { data: 'data:image/png;base64,AAAA' }, updated_at: null },
      // Sous un nom non public, ce titre n'existe pas pour l'Accueil.
      { key: 'admin_auth', value: { title: 'Biodiv’HdF', data_provider: 'Source Exemple' }, updated_at: null },
    ]
    expect((await rendre()).resteAFaire.map((i) => i.phrase)).toEqual([
      'Donner un titre à votre observatoire',
      'Vérifier la source citée dans vos exports',
    ])
  })

  it('base muette : aucune date et aucun item (on ne conseille pas sur une lecture ratée)', async () => {
    query.mockImplementation(async () => {
      throw new Error('ECONNREFUSED')
    })
    const props = await rendre()
    expect(props.derniereModif).toBeNull()
    expect(props.resteAFaire).toBeNull()
  })
})
