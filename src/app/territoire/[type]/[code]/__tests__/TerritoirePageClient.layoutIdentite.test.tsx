// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-9-bascule-lecteurs-territoire` (AC1 ter, R9-2) : un rechargement RSC qui
 * renvoie un `layoutTerritoire` égal en valeur mais neuf en référence ne réinitialise rien.
 *
 * Le cas réel : `ObsMap` fait un `router.replace('?map=…')` au premier affichage d'une page sans
 * `?map=`. Si le monde entrait tel quel dans les dépendances de l'effet d'init, React jouerait le
 * nettoyage (`resetAdminFiltersConfig`, signature remise à `null`) et l'init suivante effacerait
 * l'ordre de clic du visiteur. Les autres props gardent ici leur référence d'un rendu à l'autre :
 * seul le monde est éprouvé (le cas des autres props admin est la question Q9-1 de la story).
 *
 * Mutation consignée : remplacer `useMondeStable(layoutTerritoire)` par `{ ...layoutTerritoire }`
 * dans le client fait rougir le premier cas.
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
vi.mock('@/components/FilterBar', () => ({ default: () => <div /> }))
vi.mock('@/components/StatsToggle', () => ({ default: () => <div />, libelleCaseTerritoire: (key: string) => key }))
vi.mock('@/components/SpeciesTable', () => ({ default: () => <div /> }))
vi.mock('@/components/ListePatrimoniale', () => ({ default: () => <div /> }))

import { useAppStore } from '@/store/useAppStore'
import TerritoirePageClient from '../TerritoirePageClient'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { resolveLayoutConfig, type LayoutMondePublic } from '@/lib/layoutConfig'
import type { StatsConfigItem } from '@/lib/adminConfig'

const CODE = '80021'

// Toutes les props hors du monde gardent LEUR référence d'un rendu à l'autre.
const STATS_CONFIG: StatsConfigItem[] = [
  { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true },
  { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: true },
  { key: 'listesRouges', label: 'Listes rouges', enabled: true, visible_by_default: true },
]
const STATUTS = resolveStatutsConfig(undefined)
const REGION: string[] = []
const TYPES: never[] = []
const FEATURES = {} as never
const FILTRES = [] as never
const FONDS = undefined as never

const monde = (stored: unknown): LayoutMondePublic<'territoire'> => {
  const { blocs, presentation, origine } = resolveLayoutConfig('territoire', stored, { stats_config: STATS_CONFIG, visu_config: undefined })
  return { blocs, presentation, origine }
}
const SANS_LIGNE = () => monde({})
const RANGE = () => monde({ version: 1, mondes: { territoire: { blocs: [{ type: 'stat', cle: 'listesRouges' }, { type: 'stat', cle: 'groupes' }] } } })

function page(layoutTerritoire: LayoutMondePublic<'territoire'>) {
  return (
    <TerritoirePageClient
      type="com" code={CODE} statutsConfig={STATUTS} regionRef={REGION}
      statsConfig={STATS_CONFIG} layoutTerritoire={layoutTerritoire} typesTerritoire={TYPES}
      featuresConfig={FEATURES} filtersConfig={FILTRES} basemapsConfig={FONDS}
    />
  )
}

let init: ReturnType<typeof vi.fn>

beforeEach(() => {
  const vrai = useAppStore.getState().initFromAdminConfig
  init = vi.fn(vrai)
  useAppStore.setState({
    adminConfigSignature: null,
    initFromAdminConfig: init as never,
    communeData: new Map([[CODE, {
      nom: 'Zone de test',
      observations: [{ 'Insee': CODE, 'Cd Ref': 1, 'Nb Obs': 3, 'An Obs': 2024, 'Mois Obs': 5 }],
    } as unknown as CommuneData]]),
    speciesData: new Map(),
  })
})

describe('AC1 ter, page territoire : le monde est gardé par valeur', () => {
  it('un monde égal en valeur, neuf en référence : aucune réinitialisation, l’ordre de clic survit', () => {
    const { rerender } = render(page(SANS_LIGNE()))
    expect(init).toHaveBeenCalledTimes(1)
    expect(useAppStore.getState().statsOrder.slice(0, 3)).toEqual(['groupes', 'phenologie', 'listesRouges'])

    // Le visiteur allume un graphique : l'ordre de clic.
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as never)
    const ordreDeClic = useAppStore.getState().statsOrder
    expect(ordreDeClic).toContain('evolutionGroupes')

    // Le rechargement RSC : mêmes valeurs, nouvelles références.
    rerender(page(SANS_LIGNE()))
    rerender(page(structuredClone(SANS_LIGNE())))
    expect(init).toHaveBeenCalledTimes(1)
    expect(useAppStore.getState().statsOrder).toBe(ordreDeClic)
  })

  it('témoin positif : un monde modifié réinitialise, une fois', () => {
    const { rerender } = render(page(SANS_LIGNE()))
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as never)
    rerender(page(RANGE()))
    expect(init).toHaveBeenCalledTimes(2)
    expect(useAppStore.getState().statsOrder.slice(0, 2)).toEqual(['listesRouges', 'groupes'])
    expect(useAppStore.getState().statsOrder).not.toContain('evolutionGroupes')
    rerender(page(RANGE()))
    expect(init).toHaveBeenCalledTimes(2)
  })

  it('le store garde la référence stabilisée, celle du premier rendu', () => {
    const premier = SANS_LIGNE()
    const { rerender } = render(page(premier))
    rerender(page(SANS_LIGNE()))
    expect(useAppStore.getState().adminLayoutTerritoire).toBe(premier)
  })
})
