// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-zones-vides-2-communes` (AC8) : la page d'une commune sans observation, ouverte
 * par son URL, dit « Aucune observation à Warluzel dans cette base » avec un retour à l'accueil.
 * Sans le libellé (zone hors du périmètre, réglage absent), « Zone non trouvée » reste.
 *
 * ⚠️ Le cas qui piège : le store porte déjà la commune, à 0, depuis la liste de l'accueil (navigation
 * dans l'application). Le libellé du serveur passe avant : la page ne rend jamais une fiche vide.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/hooks/useTerritoireData', () => ({
  useTerritoireData: () => ({ loading: false, error: null, nomZone: null }),
}))
vi.mock('@/hooks/usePresentationMode', () => ({
  usePresentationMode: () => ({
    isPresenting: false, currentIndex: 0, totalCharts: 0,
    enterPresentation: vi.fn(), exitPresentation: vi.fn(), goNext: vi.fn(), goPrev: vi.fn(),
  }),
}))
vi.mock('@/components/FilterBar', () => ({ default: () => <div data-testid="filter-bar" /> }))
vi.mock('@/components/StatsToggle', () => ({ default: () => <div />, libelleCaseTerritoire: (key: string) => key }))
vi.mock('@/components/SpeciesTable', () => ({ default: () => <div /> }))
vi.mock('@/components/ListePatrimoniale', () => ({ default: () => <div /> }))
vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div /> }))

import { useAppStore } from '@/store/useAppStore'
import TerritoirePageClient from '../TerritoirePageClient'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { layoutTerritoireSansLigne } from '@/test/layoutMondeFixture'

const LAYOUT_SANS_LIGNE = layoutTerritoireSansLigne()

function monter(zoneSansObservation: string | null, type = 'com', code = '62879') {
  return render(
    <TerritoirePageClient
      type={type}
      code={code}
      statutsConfig={resolveStatutsConfig(undefined)}
      regionRef={[]}
      statsConfig={[]}
      layoutTerritoire={LAYOUT_SANS_LIGNE}
      typesTerritoire={[]}
      featuresConfig={{} as never}
      filtersConfig={[]}
      basemapsConfig={undefined as never}
      zoneSansObservation={zoneSansObservation}
    />,
  )
}

beforeEach(() => {
  push.mockReset()
  useAppStore.setState({ communeData: null, speciesData: null })
})

describe('AC8 : la page d’une zone sans observation', () => {
  it('dit « Aucune observation à Warluzel dans cette base », avec un retour à l’accueil', () => {
    monter('Warluzel')
    expect(screen.getByText('Aucune observation à Warluzel dans cette base')).not.toBeNull()
    expect(screen.queryByText('Zone non trouvée')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Retour à l.accueil/ }))
    expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/territoires/))
  })

  it('même quand le store porte la commune à 0 depuis la liste de l’accueil', () => {
    useAppStore.setState({
      communeData: new Map([['62879', { insee: '62879', nom: 'Warluzel', totalObs: 0, totalEsp: 0, observations: [], phenologie: [] } as unknown as CommuneData]]),
      speciesData: new Map(),
    })
    monter('Warluzel')
    expect(screen.getByText('Aucune observation à Warluzel dans cette base')).not.toBeNull()
    expect(screen.queryByTestId('filter-bar')).toBeNull()
  })

  it('sans libellé (hors périmètre) : « Zone non trouvée » reste', () => {
    monter(null)
    expect(screen.getByText('Zone non trouvée')).not.toBeNull()
    expect(screen.queryByText(/Aucune observation à/)).toBeNull()
  })

  it('une ZNIEFF : la phrase du type (story backlog-zones-vides-3-autres-types)', () => {
    monter('MARAIS DE RABUAIS', 'znieff', '110001793')
    expect(screen.getByText('Aucune observation dans la ZNIEFF « MARAIS DE RABUAIS » pour cette base')).not.toBeNull()
    expect(screen.queryByText('Zone non trouvée')).toBeNull()
  })
})
