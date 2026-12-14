// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (D1-7, D1-13, D1-17, AC7, AC11) : l'amorce du RootLayout.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'
import { CLE_PROGRESSION, MESSAGE_VUE_SANS_VISITE } from '@/lib/visites/constantes'

const chargement = vi.hoisted(() => ({ nb: 0, montages: 0 }))
// Le chemin servi par l'App Router : une navigation est un `rerender` après l'avoir changé.
const nav = vi.hoisted(() => ({ chemin: '/territoires/' as string | null }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.chemin }))
vi.mock('@/components/visites/VisiteOrchestrateur', async () => {
  const { useEffect } = await import('react')
  chargement.nb++
  return {
    default: function Orchestrateur({ progression }: { progression: { parcours: string; etape: number } }) {
      useEffect(() => {
        chargement.montages++
      }, [])
      return (
        <div data-testid="orchestrateur">
          {progression.parcours}:{progression.etape}
        </div>
      )
    },
  }
})

import VisiteAmorce from '../VisiteAmorce'

function poserUrl(search: string) {
  window.history.replaceState(null, '', `/territoires/${search}`)
}

beforeEach(() => {
  chargement.nb = 0
  chargement.montages = 0
  nav.chemin = '/territoires/'
  document.cookie = 'obs_visite=; Max-Age=0; Path=/'
  window.sessionStorage.clear()
  useAppStore.setState({ notifications: [] })
  poserUrl('')
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('visites · amorce (AC7, AC11)', () => {
  it('sans cookie ni progression : ne rend rien et ne charge pas l’orchestrateur', async () => {
    const { container } = render(<VisiteAmorce instance="__test__" />)
    await new Promise((r) => setTimeout(r, 0))
    expect(container.innerHTML).toBe('')
    expect(screen.queryByTestId('orchestrateur')).toBeNull()
    expect(useAppStore.getState().notifications).toHaveLength(0)
  })

  it('cookie de lancement : démarre le parcours à l’étape 0, et consomme le cookie', async () => {
    document.cookie = 'obs_visite=moteur; Path=/'
    render(<VisiteAmorce instance="__test__" />)
    expect(await screen.findByTestId('orchestrateur')).toHaveTextContent('moteur:0')
    expect(document.cookie).not.toContain('obs_visite=moteur')
  })

  it('progression de l’onglet : reprend à l’étape enregistrée', async () => {
    window.sessionStorage.setItem(CLE_PROGRESSION, JSON.stringify({ parcours: 'moteur', etape: 2, demarreeLe: 'x' }))
    render(<VisiteAmorce instance="__test__" />)
    expect(await screen.findByTestId('orchestrateur')).toHaveTextContent('moteur:2')
  })

  it('progression illisible : rien, sans lever', async () => {
    window.sessionStorage.setItem(CLE_PROGRESSION, '{pas du json')
    const { container } = render(<VisiteAmorce instance="__test__" />)
    await new Promise((r) => setTimeout(r, 0))
    expect(container.innerHTML).toBe('')
  })

  it.each([['?lock=1'], ['?view=present'], ['?preview=abc']])(
    'AC11 · sous %s : la visite ne démarre pas, et le toast le dit',
    async (search) => {
      poserUrl(search)
      document.cookie = 'obs_visite=moteur; Path=/'
      render(<VisiteAmorce instance="__test__" />)
      await waitFor(() =>
        expect(useAppStore.getState().notifications.map((n) => n.message)).toEqual([MESSAGE_VUE_SANS_VISITE]),
      )
      expect(screen.queryByTestId('orchestrateur')).toBeNull()
      expect(document.cookie).not.toContain('obs_visite=moteur')
    },
  )

  it('sous ?lock=1 sans visite demandée : aucun toast', async () => {
    poserUrl('?lock=1')
    render(<VisiteAmorce instance="__test__" />)
    await new Promise((r) => setTimeout(r, 0))
    expect(useAppStore.getState().notifications).toHaveLength(0)
  })
})

describe('visites · la barrière d’accès (retours du 2026-11-02)', () => {
  it('lancée derrière la barrière : rien sur `/acces`, le cookie reste ; la visite démarre après le mot de passe', async () => {
    nav.chemin = '/acces'
    document.cookie = 'obs_visite=moteur; Path=/'
    const { rerender } = render(<VisiteAmorce instance="__test__" />)
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByTestId('orchestrateur')).toBeNull()
    expect(chargement.nb).toBe(0)
    expect(document.cookie).toContain('obs_visite=moteur')

    nav.chemin = '/'
    rerender(<VisiteAmorce instance="__test__" />)
    expect(await screen.findByTestId('orchestrateur')).toHaveTextContent('moteur:0')
    expect(document.cookie).not.toContain('obs_visite=moteur')
  })

  it('visite en cours renvoyée vers `/acces` : suspendue, puis reprise à l’étape enregistrée', async () => {
    window.sessionStorage.setItem(CLE_PROGRESSION, JSON.stringify({ parcours: 'moteur', etape: 2, demarreeLe: 'x' }))
    const { rerender } = render(<VisiteAmorce instance="__test__" />)
    expect(await screen.findByTestId('orchestrateur')).toHaveTextContent('moteur:2')

    nav.chemin = '/acces'
    rerender(<VisiteAmorce instance="__test__" />)
    await waitFor(() => expect(screen.queryByTestId('orchestrateur')).toBeNull())
    // L'orchestrateur a avancé pendant ce temps : la reprise lit la progression de l'onglet.
    window.sessionStorage.setItem(CLE_PROGRESSION, JSON.stringify({ parcours: 'moteur', etape: 5, demarreeLe: 'x' }))

    nav.chemin = '/territoires/'
    rerender(<VisiteAmorce instance="__test__" />)
    expect(await screen.findByTestId('orchestrateur')).toHaveTextContent('moteur:5')
  })

  it('une visite en cours ne redémarre pas à chaque navigation hors `/acces`', async () => {
    document.cookie = 'obs_visite=moteur; Path=/'
    const { rerender } = render(<VisiteAmorce instance="__test__" />)
    expect(await screen.findByTestId('orchestrateur')).toHaveTextContent('moteur:0')
    window.sessionStorage.setItem(CLE_PROGRESSION, JSON.stringify({ parcours: 'moteur', etape: 3, demarreeLe: 'x' }))
    nav.chemin = '/territoire/com/63001'
    rerender(<VisiteAmorce instance="__test__" />)
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.getByTestId('orchestrateur')).toHaveTextContent('moteur:0')
    expect(chargement.montages).toBe(1)
  })
})
