// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-04a` — **AC9, maillon serveur** : la page qui porte le type d'application
 * calcule les deux verrous d'environnement et les passe à l'écran. Depuis la story
 * backlog-admin-14a, c'est `src/app/admin/perimetre/page.tsx` (« Périmètre et accueil »).
 *
 * ⛔ Maillon muet s'il est coupé : les props ont un défaut « pas de verrou », donc retirer leur
 * câblage laisse l'écran parfaitement normal, et l'admin d'une instance figée par `APP_MODE`
 * retrouve des cartes qui acceptent un choix sans effet. On le prouve en rendant la page.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn(async () => ({ rows: [] })) } }))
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

/** Les props de l'écran, enfant de l'`AdminPage` que la page rend. */
async function propsTransmises(): Promise<Record<string, unknown>> {
  const page = (await PerimetrePage()) as { props: { children: { props: Record<string, unknown> } } }
  return page.props.children.props
}

beforeEach(() => {
  invalidateAppModeCache()
  invalidateDefaultWorldCache()
  delete process.env.APP_MODE
  delete process.env.APP_DEFAULT_WORLD
})

describe('AC9 — la page « Périmètre et accueil » passe les verrous d’environnement', () => {
  it('rien de posé ⇒ aucun verrou', async () => {
    const p = await propsTransmises()
    expect(p.modeVerrouille).toBe(false)
    expect(p.mondeImposeParEnv).toBeNull()
  })

  it('`APP_MODE` posé ⇒ `modeVerrouille`', async () => {
    process.env.APP_MODE = 'espece'
    const p = await propsTransmises()
    expect(p.modeVerrouille).toBe(true)
    expect(p.initialMode).toBe('espece')
  })

  it('`APP_DEFAULT_WORLD` posé ⇒ le monde IMPOSÉ, la valeur stockée reste séparée', async () => {
    process.env.APP_DEFAULT_WORLD = 'espece'
    const p = await propsTransmises()
    expect(p.mondeImposeParEnv).toBe('espece')
    // `initialDefaultWorld` reste la valeur STOCKÉE (aucune ligne ici), jamais l'environnement.
    expect(p.initialDefaultWorld).toBeNull()
  })

  it('valeur d’environnement invalide ⇒ aucun verrou (le résolveur l’ignore aussi)', async () => {
    process.env.APP_MODE = 'tout'
    process.env.APP_DEFAULT_WORLD = 'dual'
    const p = await propsTransmises()
    expect(p.modeVerrouille).toBe(false)
    expect(p.mondeImposeParEnv).toBeNull()
  })
})
