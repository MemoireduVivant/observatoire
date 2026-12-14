// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.0 — ancres de section A3 (`listeEspeces`) et A4 (`listePatrimoniale`).
 *
 * ⚠️ Ces deux tables sont rendues **hors** de la grille de graphiques, par le parent. L'ancre
 * unique prescrite par le cadrage de l'Epic (`ZoneDashboards`) les aurait laissées sans section,
 * c'est-à-dire « Liste · 0 » grisée sur une page où la liste est à l'écran — pire que pas de
 * sommaire du tout.
 *
 * ⚠️ **`data-section` S'AJOUTE au seam `data-stat-key`, il ne le remplace pas** : ce dernier est
 * verrouillé par le test paramétrique registry de la story 8-9.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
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
vi.mock('@/components/SpeciesTable', () => ({ default: () => <div data-testid="species-table" /> }))
vi.mock('@/components/ListePatrimoniale', () => ({ default: () => <div data-testid="liste-patrimoniale" /> }))
vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))

import { useAppStore } from '@/store/useAppStore'
import TerritoirePageClient from '../TerritoirePageClient'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { layoutTerritoireSansLigne } from '@/test/layoutMondeFixture'
import { DISPOSITIF_PROPOSE } from '@/test/dispositifFixture'
import { PRESENTATION_PAR_DEFAUT, type LayoutMondePublic } from '@/lib/layoutMonde'

const LAYOUT_SANS_LIGNE = layoutTerritoireSansLigne()
/**
 * Story `backlog-sommaire-11a` (AC4) : les ancres lisent les sections du LAYOUT. Le layout proposé
 * (ids = anciens identifiants de section) garde les valeurs attendues ci-dessous ; sans ligne, aucune
 * ancre (AC3, cas témoin plus bas).
 */
const LAYOUT_PROPOSE: LayoutMondePublic<'territoire'> = {
  blocs: DISPOSITIF_PROPOSE.blocs as LayoutMondePublic<'territoire'>['blocs'],
  presentation: PRESENTATION_PAR_DEFAUT.territoire,
  origine: 'reglee',
}

const CODE = '80021'

function communeData(): Map<string, CommuneData> {
  return new Map([[CODE, {
    nom: 'Zone de test',
    observations: [{ 'Insee': CODE, 'Cd Ref': 1, 'Nb Obs': 3, 'An Obs': 2024, 'Mois Obs': 5 }],
  } as unknown as CommuneData]])
}

function monter(opts: { listeEspeces: boolean; listePatrimoniale: boolean; kpiEpingle?: boolean; layout?: LayoutMondePublic<'territoire'> }) {
  useAppStore.setState({
    communeData: communeData(),
    speciesData: new Map(),
    statsOrder: [],
    visibleStats: {
      ...useAppStore.getState().visibleStats,
      kpiCards: true,
      listeEspeces: opts.listeEspeces,
      listePatrimoniale: opts.listePatrimoniale,
    },
  })
  return render(
    <TerritoirePageClient
      type="com"
      code={CODE}
      // Requises depuis `backlog-lr-territoire-verdict-partage` ; la définition patrimoniale y est
      // lue au rendu (backlog-patrimoniale-definition-instance, AC7).
      statutsConfig={resolveStatutsConfig(undefined)}
      regionRef={[]}
      statsConfig={[]}
      layoutTerritoire={opts.layout ?? LAYOUT_PROPOSE}
      typesTerritoire={[]}
      featuresConfig={{} as never}
      filtersConfig={[]}
      basemapsConfig={undefined as never}
      kpiEpingle={opts.kpiEpingle ?? false}
    />,
  )
}

beforeEach(() => {
  useAppStore.setState({ communeData: null, speciesData: null })
})

describe('story backlog-sommaire-11a (AC3) : sans ligne layout_config, aucune ancre', () => {
  it('les deux tables visibles, aucune `data-section` dans la page', () => {
    const { container } = monter({ listeEspeces: true, listePatrimoniale: true, layout: LAYOUT_SANS_LIGNE })
    expect(container.querySelectorAll('[data-section]')).toHaveLength(0)
  })
})

describe('AC5 — A3/A4, les deux tables hors grille portent leur section', () => {
  it('`listeEspeces` visible ⇒ une ancre `liste`, à côté du seam `data-stat-key`', () => {
    const { container } = monter({ listeEspeces: true, listePatrimoniale: false })
    const noeud = container.querySelector('[data-stat-key="listeEspeces"]')
    expect(noeud).not.toBeNull()
    expect(noeud!.getAttribute('data-section')).toBe('liste')
    expect(container.querySelectorAll('[data-section="liste"]')).toHaveLength(1)
  })

  it('`listePatrimoniale` visible ⇒ une ancre `conservation` (sa CATÉGORIE, pas son nom)', () => {
    // ⚠️ Le piège nominal : la table s'appelle « liste » et sa section est `conservation`,
    // parce que sa `category` de registre l'est. Un littéral aurait menti ici.
    const { container } = monter({ listeEspeces: false, listePatrimoniale: true })
    const noeud = container.querySelector('[data-stat-key="listePatrimoniale"]')
    expect(noeud).not.toBeNull()
    expect(noeud!.getAttribute('data-section')).toBe('conservation')
  })

  it('témoin — les deux masquées ⇒ aucune des deux ancres', () => {
    // Sur la ligne absente, comme avant la story 11a : un layout réglé repasse par l'init du store
    // (story 9), qui réaffiche les tables visibles par défaut. Ce témoin mesure la visibilité.
    const { container } = monter({ listeEspeces: false, listePatrimoniale: false, layout: LAYOUT_SANS_LIGNE })
    expect(container.querySelectorAll('[data-stat-key]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-section="liste"]')).toHaveLength(0)
  })

  it('aucune ancre à valeur vide sur cette surface', () => {
    const { container } = monter({ listeEspeces: true, listePatrimoniale: true })
    const ancres = Array.from(container.querySelectorAll('[data-section]'))
    expect(ancres.length).toBeGreaterThan(0)
    for (const n of ancres) expect(n.getAttribute('data-section')).not.toBe('')
  })
})

describe('AC6 — le bandeau KPI épinglé ne porte aucune ancre', () => {
  it('mode `entete` : le bandeau est remonté, sans section', () => {
    const { container } = monter({ listeEspeces: false, listePatrimoniale: false, kpiEpingle: true })
    const bandeau = container.querySelector('[data-testid="territoire-kpi-bandeau"]')
    expect(bandeau).not.toBeNull() // témoin
    expect(bandeau!.hasAttribute('data-section')).toBe(false)
    expect(bandeau!.closest('[data-section]')).toBeNull()
  })
})
