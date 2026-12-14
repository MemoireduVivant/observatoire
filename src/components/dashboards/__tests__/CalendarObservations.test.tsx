// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import CalendarObservations from '../CalendarObservations'
import type { CalendarDay } from '../../../types'
import type { TerritoireCalendarPayload } from '@/utils/csvLoader'
import { createMockStoreState } from '@/test/mockStore'

// Mock ResizeObserver (requis par Nivo ResponsiveCalendar)
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

// Story A5 — le loader rend désormais `{ days, degrade? }` : le tableau nu ne pouvait pas
// distinguer « aucune observation » d'un territoire trop volumineux.
const mockLoadCalendar = vi.fn<(...args: unknown[]) => Promise<TerritoireCalendarPayload>>()

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn((selector: (s: Record<string, unknown>) => unknown) =>
    selector(createMockStoreState({ activeTerritoireType: 'com' }))
  ),
}))

vi.mock('../../../utils/csvLoader', () => ({
  loadTerritoireCalendar: (...args: unknown[]) => mockLoadCalendar(...args),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513'],
}))

// Mock @nivo/calendar pour eviter les problemes de rendu SVG dans jsdom
vi.mock('@nivo/calendar', () => ({
  ResponsiveCalendar: ({ data }: { data: CalendarDay[] }) => (
    <div data-testid="responsive-calendar" data-count={data.length}>
      Calendar Mock
    </div>
  ),
}))

// Mock NoDataAnimation : l'état vide se lit par son seul message
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message, portee }: { message: string; portee?: string }) => (
    <div data-testid="no-data" data-portee={portee ?? ''}>{message}</div>
  ),
}))

const sampleData: CalendarDay[] = [
  { day: '2024-03-15', value: 42 },
  { day: '2024-06-20', value: 18 },
  { day: '2024-09-01', value: 7 },
]

describe('CalendarObservations', () => {
  beforeEach(() => {
    mockLoadCalendar.mockReset()
  })

  it('affiche le skeleton de chargement initialement', () => {
    mockLoadCalendar.mockReturnValue(new Promise(() => {})) // never resolves
    render(<CalendarObservations codeZone="80001" />)
    expect(screen.getByText('Chargement du calendrier...')).toBeDefined()
  })

  it('story backlog-chargement-orbes (AC9) : le chargement du site à la place du squelette, texte et hauteur gardés', () => {
    mockLoadCalendar.mockReturnValue(new Promise(() => {}))
    const { container } = render(<CalendarObservations codeZone="80001" />)
    const texte = screen.getByText('Chargement du calendrier...')
    const colonne = texte.parentElement as HTMLElement
    // La roue de `<Spinner taille={64}>` (hors provider : la roue, statu quo), décorative.
    const roue = colonne.firstElementChild as HTMLElement
    expect(roue.className).toContain('h-16 w-16')
    expect(roue.getAttribute('aria-hidden')).toBe('true')
    // La hauteur de l'ancien squelette est réservée ; le squelette pulsé a disparu.
    expect(colonne.className).toContain('min-h-28')
    expect(container.querySelector('.animate-pulse')).toBeNull()
  })

  it('affiche le calendrier quand les donnees sont chargees', async () => {
    mockLoadCalendar.mockResolvedValue({ days: sampleData })
    render(<CalendarObservations codeZone="80001" />)

    await waitFor(() => {
      expect(screen.getAllByTestId('responsive-calendar').length).toBeGreaterThan(0)
    })
    // Les 3 entrées sample sont toutes en 2024 — le total sur tous les calendriers doit être 3
    const calendars = screen.getAllByTestId('responsive-calendar')
    const totalCount = calendars.reduce((sum, el) => sum + Number(el.getAttribute('data-count') || 0), 0)
    expect(totalCount).toBe(3)
  })

  // ── Story A5 — territoire trop volumineux (AC12) ──────────────────────────────────
  //
  // ⛔ Le piège que ces trois tests gardent : `degrade` arrive TOUJOURS avec `days: []`.
  // Si le test du vide passait en premier, le visiteur lirait « Aucune donnée journalière
  // disponible pour ce territoire » sur une zone qui en porte 509 447 — et il aurait toutes
  // les raisons de le croire. L'ordre des deux branches est le correctif ; ces tests sont
  // ce qui le tient.

  it('affiche l\'encart « trop d\'observations » au lieu du calendrier (AC12)', async () => {
    mockLoadCalendar.mockResolvedValue({
      days: [],
      degrade: { raison: 'volume', nbObs: 509447, seuil: 300000 },
    })
    render(<CalendarObservations codeZone="FR8000057" />)

    await waitFor(() => {
      expect(screen.getByTestId('territoire-volumineux-notice')).toBeDefined()
    })
    // Le chiffre réel est DIT : sans lui, « trop volumineux » est une opinion.
    expect(screen.getByTestId('territoire-volumineux-notice').textContent).toContain('509')
  })

  it('⛔ n\'affiche PAS « Aucune donnée » quand le territoire est seulement trop gros', async () => {
    mockLoadCalendar.mockResolvedValue({
      days: [],
      degrade: { raison: 'volume', nbObs: 509447, seuil: 300000 },
    })
    render(<CalendarObservations codeZone="FR8000057" />)

    await waitFor(() => expect(screen.getByTestId('territoire-volumineux-notice')).toBeDefined())
    expect(screen.queryByText('Aucune donnée journalière disponible pour ce territoire')).toBeNull()
  })

  it('une COUPURE rend le même encart, avec son propre texte', async () => {
    mockLoadCalendar.mockResolvedValue({
      days: [],
      degrade: { raison: 'coupure', nbObs: null, seuil: 300000 },
    })
    render(<CalendarObservations codeZone="FR8000057" />)

    await waitFor(() => {
      expect(screen.getByTestId('territoire-volumineux-notice').textContent).toContain('interrompu')
    })
  })

  it('affiche NoDataAnimation quand les donnees sont vides', async () => {
    mockLoadCalendar.mockResolvedValue({ days: [] })
    render(<CalendarObservations codeZone="80001" />)

    await waitFor(() => {
      // B2 — ⚠️ suffixe EN DUR et `portee` ABSENTE, exprès : la route calendrier ne reçoit
      // aucun filtre (grain zone), donc ce vide est toujours territorial. Une `portee` ici
      // ferait dire « pour ce filtre » en comparaison, ce qui serait faux.
      expect(screen.getByText('Aucune donnée journalière disponible pour ce territoire')).toBeDefined()
    })
    expect(screen.getByTestId('no-data').getAttribute('data-portee')).toBe('')
  })

  it('affiche NoDataAnimation quand toutes les donnees sont hors de la plage courante (4 dernières années)', async () => {
    const oldData: CalendarDay[] = [
      { day: '2019-05-10', value: 12 },
      { day: '2020-08-22', value: 5 },
      { day: '2022-12-31', value: 3 },
    ]
    mockLoadCalendar.mockResolvedValue({ days: oldData })
    render(<CalendarObservations codeZone="80001" />)

    // Le wording inclut un range calculé dynamiquement (ex: "2023 — 2026") — on teste le pattern
    await waitFor(() => {
      expect(screen.getByText(/Aucune observation enregistrée sur la période .+/)).toBeDefined()
    })
    // B2 — ce site-ci EST filtrable (mois/années côté client, 18-59) : il délègue sa portée
    // au résolveur. L'asymétrie avec le site « aucune donnée du tout » est le point à tenir.
    expect(screen.getByTestId('no-data').getAttribute('data-portee')).toBe('territoire')
  })

  it('affiche NoDataAnimation en cas d\'erreur réseau', async () => {
    mockLoadCalendar.mockRejectedValue(new Error('Network error'))
    render(<CalendarObservations codeZone="80001" />)

    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeDefined()
    })
  })

  it('recharge les donnees au toggle metric', async () => {
    mockLoadCalendar.mockResolvedValue({ days: sampleData })
    render(<CalendarObservations codeZone="80001" />)

    await waitFor(() => {
      expect(screen.getAllByTestId('responsive-calendar').length).toBeGreaterThan(0)
    })

    // Premier appel avec metric='obs'
    expect(mockLoadCalendar).toHaveBeenCalledWith('com', '80001', 'obs', expect.any(AbortSignal))

    // Toggle vers especes
    const toggleBtn = screen.getByText('Observations')
    await act(async () => {
      fireEvent.click(toggleBtn)
    })

    await waitFor(() => {
      expect(mockLoadCalendar).toHaveBeenCalledWith('com', '80001', 'especes', expect.any(AbortSignal))
    })
  })

  it('recharge les donnees quand codeZone change', async () => {
    mockLoadCalendar.mockResolvedValue({ days: sampleData })
    const { rerender } = render(<CalendarObservations codeZone="80001" />)

    await waitFor(() => {
      expect(screen.getAllByTestId('responsive-calendar').length).toBeGreaterThan(0)
    })

    rerender(<CalendarObservations codeZone="80021" />)

    await waitFor(() => {
      expect(mockLoadCalendar).toHaveBeenCalledWith('com', '80021', 'obs', expect.any(AbortSignal))
    })
  })

  it('annule la requete au demontage', async () => {
    mockLoadCalendar.mockResolvedValue({ days: sampleData })
    const { unmount } = render(<CalendarObservations codeZone="80001" />)

    await waitFor(() => {
      expect(screen.getAllByTestId('responsive-calendar').length).toBeGreaterThan(0)
    })

    // Le abort est appele au unmount via le cleanup du useEffect
    const lastSignal = mockLoadCalendar.mock.calls[0][3] as AbortSignal
    unmount()
    expect(lastSignal.aborted).toBe(true)
  })

  it('affiche le bon label selon la metric', async () => {
    mockLoadCalendar.mockResolvedValue({ days: sampleData })
    render(<CalendarObservations codeZone="80001" />)

    await waitFor(() => {
      expect(screen.getByText('Observations')).toBeDefined()
    })

    await act(async () => {
      fireEvent.click(screen.getByText('Observations'))
    })

    await waitFor(() => {
      expect(screen.getByText('Espèces distinctes')).toBeDefined()
    })
  })
})
