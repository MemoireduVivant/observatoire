// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-13a-titres-dans-la-page-rendu` (AC2, AC19) : en mode page, plus d'encart
 * « Statistiques » sur la page territoire (`StatsToggle` n'est pas monté, ni carte ni feuille). Depuis
 * la story 13b (verrou retiré), en public comme en aperçu.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/hooks/useTerritoireData', () => ({
  useTerritoireData: () => ({ loading: false, error: null, nomZone: 'Zone de test' }),
}))
vi.mock('@/hooks/usePresentationMode', () => ({
  usePresentationMode: () => ({
    isPresenting: false, currentIndex: 0, totalCharts: 0,
    enterPresentation: vi.fn(), exitPresentation: vi.fn(), goNext: vi.fn(), goPrev: vi.fn(),
  }),
}))
vi.mock('@/components/FilterBar', () => ({ default: () => <div data-testid="filter-bar" /> }))
vi.mock('@/components/StatsToggle', () => ({
  default: () => <div data-testid="stats-toggle" />,
  // Story backlog-sommaire-12 : le libellé des pilules du sommaire, celui des cases.
  libelleCaseTerritoire: (key: string) => key,
}))
vi.mock('@/components/SpeciesTable', () => ({
  default: ({ actionsSlot }: { actionsSlot?: React.ReactNode }) => <div data-testid="species-table">{actionsSlot}</div>,
}))
// Le menu d'actions réduit à son geste « Infos » : le titre de la table vit dans ce panneau.
vi.mock('@/components/export/ChartExportButton', () => ({
  default: ({ onShowInfo, chartKey }: { onShowInfo?: () => void; chartKey: string }) => (
    <button type="button" onClick={onShowInfo}>{`Infos ${chartKey}`}</button>
  ),
}))
vi.mock('@/components/ListePatrimoniale', () => ({ default: () => <div data-testid="liste-patrimoniale" /> }))
vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))

import { useAppStore } from '@/store/useAppStore'
import TerritoirePageClient from '../TerritoirePageClient'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { DISPOSITIF_PROPOSE } from '@/test/dispositifFixture'
import { PreviewProvider } from '@/components/PreviewProvider'
import { PRESENTATION_PAR_DEFAUT, type LayoutMondePublic } from '@/lib/layoutMonde'

const CODE = '80021'

const layout = (titres: 'page' | 'sommaire', blocs = DISPOSITIF_PROPOSE.blocs): LayoutMondePublic<'territoire'> => ({
  blocs: blocs as LayoutMondePublic<'territoire'>['blocs'],
  presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, titres },
  origine: 'reglee',
})

function monter(opts: { layout: LayoutMondePublic<'territoire'>; apercu: boolean }) {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
  })
  const page = (
    <TerritoirePageClient
      type="com"
      code={CODE}
      statutsConfig={resolveStatutsConfig(undefined)}
      regionRef={[]}
      statsConfig={[]}
      layoutTerritoire={opts.layout}
      typesTerritoire={[]}
      featuresConfig={{} as never}
      filtersConfig={[]}
      basemapsConfig={undefined as never}
    />
  )
  return render(opts.apercu ? <PreviewProvider valeur="brouillon">{page}</PreviewProvider> : page)
}

beforeEach(() => {
  useAppStore.setState({ communeData: null, speciesData: null })
})

describe('AC2, plus d’encart global en mode page', () => {
  it('aperçu, titres « page » et sections : StatsToggle n’est pas monté', () => {
    monter({ layout: layout('page'), apercu: true })
    expect(screen.queryByTestId('stats-toggle')).toBeNull()
  })

  it('public : verrou retiré (story 13b), la même valeur retire l’encart', () => {
    monter({ layout: layout('page'), apercu: false })
    expect(screen.queryByTestId('stats-toggle')).toBeNull()
  })

  it('aperçu, mode sommaire, ou aucune section : l’encart reste', () => {
    const { unmount } = monter({ layout: layout('sommaire'), apercu: true })
    expect(screen.getByTestId('stats-toggle')).toBeTruthy()
    unmount()
    monter({ layout: layout('page', [{ type: 'stat', cle: 'groupes' }]), apercu: true })
    expect(screen.getByTestId('stats-toggle')).toBeTruthy()
  })
})

describe('AC13, le titre des tables suit le plan des titres', () => {
  // Story 13b (AC7) : en mode page, la table est rendue dans son groupe, par `ZoneDashboards`
  // (chargé en différé) : on attend son menu au lieu de le lire tout de suite.
  const titreListe = async () => {
    act(() => {
      if (!useAppStore.getState().visibleStats.listeEspeces) useAppStore.getState().toggleStatVisibility('listeEspeces')
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Infos listeEspeces' }))
    return screen.getByRole('heading', { name: 'Liste des espèces' })
  }

  it('mode page (aperçu) : h3', async () => {
    monter({ layout: layout('page'), apercu: true })
    expect((await titreListe()).tagName).toBe('H3')
  })

  it('public : verrou retiré (story 13b), h3 aussi', async () => {
    monter({ layout: layout('page'), apercu: false })
    expect((await titreListe()).tagName).toBe('H3')
  })

  it('hors mode page (titres « sommaire ») : h4, le plan d’aujourd’hui', async () => {
    monter({ layout: layout('sommaire'), apercu: false })
    expect((await titreListe()).tagName).toBe('H4')
  })
})
