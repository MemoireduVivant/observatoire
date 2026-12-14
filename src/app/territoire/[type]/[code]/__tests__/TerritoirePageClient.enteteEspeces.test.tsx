// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'en-tête du territoire (« Observations », « Espèces ») compte les espèces comme le bandeau KPI
 * (`compteEspecesFeed`, INV-004) : une sous-espèce compte pour son espèce, un genre ne compte pas.
 *
 * Mesuré le 2026-10-31 sur herpetologie.memoireduvivant.com, commune d'Arles : l'en-tête annonçait
 * 40 « espèces » (les `Cd Ref` distincts, donc des taxons) au-dessus d'un bandeau qui en annonçait 29.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'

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
vi.mock('@/components/StatsToggle', () => ({ default: () => <div data-testid="stats-toggle" />, libelleCaseTerritoire: (key: string) => key }))
vi.mock('@/components/SpeciesTable', () => ({ default: () => <div /> }))
vi.mock('@/components/ListePatrimoniale', () => ({ default: () => <div /> }))
vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))

import { useAppStore } from '@/store/useAppStore'
import TerritoirePageClient from '../TerritoirePageClient'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { layoutTerritoireSansLigne } from '@/test/layoutMondeFixture'

const CODE = '13004'

/** Une espèce, sa sous-espèce et un genre : 3 taxons, 1 espèce. */
function monter() {
  const obs = (cdRef: string, cdRefSp: string | null, nb: number) =>
    ({ 'Insee': CODE, 'Cd Ref': cdRef, 'Cd Ref Sp': cdRefSp, 'Nb Obs': nb, 'An Obs': 2024, 'Mois Obs': 5 })
  const observations = [obs('92', '92', 5), obs('965096', '92', 2), obs('191361', null, 3)]
  const espece = (cdRef: string) => [cdRef, {
    cdRef, nomValide: cdRef, groupe: 'Chordés', group2: 'Amphibiens', observations: observations.filter((o) => o['Cd Ref'] === cdRef),
  } as unknown as SpeciesData] as const
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations } as unknown as CommuneData]]),
    speciesData: new Map([espece('92'), espece('965096'), espece('191361')]),
    visibleStats: { ...useAppStore.getState().visibleStats, kpiCards: true, listeEspeces: false, listePatrimoniale: false },
  })
  return render(
    <TerritoirePageClient
      type="com"
      code={CODE}
      statutsConfig={resolveStatutsConfig(undefined)}
      regionRef={[]}
      statsConfig={[]}
      layoutTerritoire={layoutTerritoireSansLigne()}
      typesTerritoire={[]}
      featuresConfig={{} as never}
      filtersConfig={[]}
      basemapsConfig={undefined as never}
      kpiEpingle={false}
    />,
  )
}

beforeEach(() => {
  useAppStore.setState({ communeData: null, speciesData: null })
})

describe('en-tête du territoire : les espèces comme le bandeau', () => {
  it('une espèce, sa sous-espèce et un genre font 1 espèce et 10 observations', () => {
    monter()
    const entete = screen.getByTestId('territoire-header-kpis')
    const chiffres = [...entete.querySelectorAll('.text-gradient')].map((e) => e.textContent?.replace(/\s/g, ''))
    expect(chiffres).toEqual(['10', '1'])
  })
})
