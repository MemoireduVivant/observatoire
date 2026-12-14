// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-13b-titres-dans-la-page-cas-limites`, la page territoire : les deux tables
 * dans leur groupe en mode page, à leur place historique sinon (AC7) ; le bandeau épinglé en
 * `'entete'` sans pilule nulle part (AC9, Q13-2) ; `?lock=1` sans pilule ni « Tout effacer », dans la
 * page comme dans le sommaire (AC6).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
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
  libelleCaseTerritoire: (key: string) => key,
}))
vi.mock('@/components/SpeciesTable', () => ({ default: () => <div data-testid="species-table" /> }))
vi.mock('@/components/ListePatrimoniale', () => ({ default: () => <div data-testid="liste-patrimoniale" /> }))
vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))
vi.mock('@/components/ObsMap', () => ({ default: () => <div data-testid="obs-map" /> }))
vi.mock('@/components/dashboards/GroupBubble', () => ({ default: () => <div data-testid="group-bubble" /> }))

import { useAppStore } from '@/store/useAppStore'
import TerritoirePageClient from '../TerritoirePageClient'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { PreviewProvider } from '@/components/PreviewProvider'
import { PRESENTATION_PAR_DEFAUT, type Bloc, type LayoutMondePublic } from '@/lib/layoutMonde'
import type { StatsKeys } from '@/lib/statsRegistry'

const CODE = '80021'
const section = (id: string, titre: string, cles: string[]): Bloc => ({ type: 'section', id, titre, blocs: cles.map((cle) => ({ type: 'stat', cle })) })

const BLOCS: Bloc[] = [
  section('sec-chiffres', 'Chiffres', ['kpiCards', 'groupes']),
  section('sec-listes', 'Listes', ['listeEspeces', 'listePatrimoniale']),
]
const ALLUMEES = ['kpiCards', 'groupes', 'listeEspeces', 'listePatrimoniale']

const layout = (titres: 'page' | 'sommaire'): LayoutMondePublic<'territoire'> => ({
  blocs: BLOCS as LayoutMondePublic<'territoire'>['blocs'],
  presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, titres },
  origine: 'reglee',
})

function monter(opts: { titres?: 'page' | 'sommaire'; kpiEpingle?: boolean } = {}) {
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
      layoutTerritoire={layout(opts.titres ?? 'page')}
      typesTerritoire={[]}
      featuresConfig={{} as never}
      filtersConfig={[]}
      basemapsConfig={undefined as never}
      kpiEpingle={opts.kpiEpingle}
    />
  )
  const vue = render(<PreviewProvider valeur="brouillon">{page}</PreviewProvider>)
  useAppStore.getState().setStatsFromURL(ALLUMEES as StatsKeys[])
  return vue
}

const groupe = (c: HTMLElement, id: string) => c.querySelector(`[data-groupe-page="${id}"]`) as HTMLElement | null
const clesDesPilules = (c: HTMLElement) => Array.from(c.querySelectorAll('[data-testid="sommaire-pilule"]')).map((p) => p.getAttribute('data-stat-key'))

beforeEach(() => {
  useAppStore.setState({ communeData: null, speciesData: null })
})
afterEach(() => {
  window.history.replaceState(null, '', '/')
})

describe('AC7 : les tables', () => {
  it('mode page : dans leur groupe, à leur rang, une seule fois, seam et ancre gardés', async () => {
    const { container } = monter()
    await waitFor(() => expect(groupe(container, 'sec-listes')?.querySelector('[data-stat-key="listeEspeces"]') ?? null).not.toBeNull(), { timeout: 5000 })
    const listes = groupe(container, 'sec-listes')!
    const seams = Array.from(listes.querySelectorAll('[data-groupe-affiche] div[data-stat-key]')).map((n) => n.getAttribute('data-stat-key'))
    expect(seams.filter((k) => k === 'listeEspeces' || k === 'listePatrimoniale')).toEqual(['listeEspeces', 'listePatrimoniale'])
    expect(container.querySelectorAll('div[data-stat-key="listeEspeces"]')).toHaveLength(1)
    expect(listes.querySelector('div[data-stat-key="listeEspeces"]')!.getAttribute('data-section')).toBe('sec-listes')
  })

  it('mode sommaire : à leur place historique, hors de toute grille de groupe', async () => {
    const { container } = monter({ titres: 'sommaire' })
    await waitFor(() => expect(container.querySelector('div[data-stat-key="listeEspeces"]')).not.toBeNull())
    expect(container.querySelector('div[data-stat-key="listeEspeces"]')!.closest('[data-groupe-affiche]')).toBeNull()
    expect(container.querySelectorAll('[data-groupe-page]')).toHaveLength(0)
  })
})

describe('AC9 : le bandeau épinglé en `entete`', () => {
  it('mode page : épinglé une fois hors des groupes, sans pilule nulle part', async () => {
    const { container } = monter({ kpiEpingle: true })
    await waitFor(() => expect(groupe(container, 'sec-chiffres')).not.toBeNull())
    await waitFor(() => expect(screen.getAllByTestId('kpi-cards')).toHaveLength(1))
    expect(screen.getByTestId('kpi-cards').closest('[data-groupe-page]')).toBeNull()
    expect(clesDesPilules(container)).not.toContain('kpiCards')
    expect(clesDesPilules(container)).toContain('groupes')
  })

  it('mode page en `flux` : le bandeau est dans son groupe, avec sa pilule', async () => {
    const { container } = monter()
    await waitFor(() => expect(groupe(container, 'sec-chiffres')?.querySelector('[data-testid="kpi-cards"]') ?? null).not.toBeNull())
    expect(screen.getAllByTestId('kpi-cards')).toHaveLength(1)
    expect(clesDesPilules(groupe(container, 'sec-chiffres')!)).toContain('kpiCards')
  })
})

describe('AC6 : `?lock=1`', () => {
  it('aucune pilule ni « Tout effacer », dans la page comme dans le sommaire ; les titres restent', async () => {
    window.history.replaceState(null, '', '/?lock=1')
    const { container } = monter()
    await waitFor(() => expect(groupe(container, 'sec-listes')).not.toBeNull())
    expect(clesDesPilules(document.body)).toEqual([])
    expect(screen.queryByRole('button', { name: /^Tout effacer/ })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 2, name: 'Listes' }).length).toBeGreaterThan(0)
  })
})
