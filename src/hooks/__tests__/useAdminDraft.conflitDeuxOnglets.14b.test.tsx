// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-14b (AC9b), cas de référence : Cartes et Carte d'accueil ouvertes dans deux
 * onglets, toutes deux sur `layers_config` lu à la même version. La première enregistre ; la
 * seconde, partie d'une version périmée, reçoit le 409 et le message, et n'écrase rien.
 *
 * Le vrai `useAdminConfig` (route par lot, toast, `dernierConflit`) et le vrai brouillon ; seul le
 * serveur est simulé, avec le contrôle de version de `adminConfigEcriture` réduit à l'égalité.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import type { ReactNode } from 'react'

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/carte',
  useRouter: () => ({ push: vi.fn() }),
}))

import { useAdminDraft } from '../useAdminDraft'
import { AdminDraftProvider } from '@/components/admin/AdminDraftProvider'
import { messageConflitVersion } from '@/lib/adminMessagesEcriture'
import { LIBELLE_SECTION } from '@/lib/previewCharge'

/** La base : une ligne `layers_config`, sa valeur et sa version. */
let base: { data: unknown; version: string }
let ecritures: number

const reponse = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

const serveur = vi.fn(async (_url: string, init: { body: string }) => {
  const { changes } = JSON.parse(init.body) as { changes: { key: string; data: unknown; version?: string | null }[] }
  const enConflit = changes.filter((c) => c.version !== undefined && c.version !== base.version).map((c) => c.key)
  if (enConflit.length > 0) return reponse(409, { error: 'conflit_version', cles: enConflit })
  ecritures += 1
  const version = `v${ecritures + 1}`
  base = { data: changes[0].data, version }
  return reponse(200, { updated_at: { layers_config: version }, versions: { layers_config: version } })
})

// Un onglet = un layout admin = un provider de brouillon.
const onglet = () =>
  renderHook(() => useAdminDraft(), {
    wrapper: ({ children }: { children: ReactNode }) => <AdminDraftProvider>{children}</AdminDraftProvider>,
  })

beforeEach(() => {
  base = { data: { enabled: ['communes'] }, version: 'v1' }
  ecritures = 0
  serveur.mockClear()
  vi.stubGlobal('fetch', serveur)
})
afterEach(() => vi.unstubAllGlobals())

describe('Cartes puis Carte d’accueil, deux onglets sur layers_config', () => {
  it('la seconde reçoit le 409 nommé, rien n’est écrasé, son brouillon reste', async () => {
    const cartes = onglet()
    const accueil = onglet()
    act(() => {
      cartes.result.current.charger('layers_config', base.data, base.version)
      accueil.result.current.charger('layers_config', base.data, base.version)
    })
    act(() => cartes.result.current.modifier('layers_config', () => ({ enabled: ['communes', 'mailles'] })))
    act(() => accueil.result.current.modifier('layers_config', () => ({ enabled: [] })))

    let issue: string | undefined
    await act(async () => { issue = await cartes.result.current.enregistrer() })
    expect(issue).toBe('enregistre')
    expect(base).toEqual({ data: { enabled: ['communes', 'mailles'] }, version: 'v2' })

    await act(async () => { issue = await accueil.result.current.enregistrer() })
    expect(issue).toBe('echec')
    // Rien d'écrasé : la base garde l'écriture de Cartes.
    expect(base).toEqual({ data: { enabled: ['communes', 'mailles'] }, version: 'v2' })
    expect(ecritures).toBe(1)
    // L'écran le dit, nommément, et le brouillon de la seconde page est intact.
    const message = messageConflitVersion([LIBELLE_SECTION.layers_config])
    expect(accueil.result.current.conflit).toBe(message)
    expect(accueil.result.current.toast.message).toBe(message)
    expect(accueil.result.current.valeur('layers_config')).toEqual({ enabled: [] })
    expect(accueil.result.current.nbModifications).toBeGreaterThan(0)
    // Aucun second envoi sans geste : deux requêtes en tout, une par Enregistrer.
    expect(serveur).toHaveBeenCalledTimes(2)
  })
})
