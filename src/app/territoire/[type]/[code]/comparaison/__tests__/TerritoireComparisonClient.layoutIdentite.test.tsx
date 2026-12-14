// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-9-bascule-lecteurs-territoire` (AC1 ter, R9-2), jumeau de
 * `TerritoirePageClient.layoutIdentite.test.tsx` pour la comparaison : un `layoutTerritoire` égal en
 * valeur mais neuf en référence ne rejoue ni le nettoyage ni l'init.
 *
 * Mutation consignée : remplacer `useMondeStable(layoutTerritoire)` par `{ ...layoutTerritoire }`
 * dans le client fait rougir le premier cas.
 */
import React from 'react'
import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/utils/csvLoader', () => ({
  loadTerritoireSynthese: vi.fn(async () => []),
  loadTerritoirePheno: vi.fn(async () => []),
  loadTerritoireTaxonomie: vi.fn(async () => []),
  loadTerritoireStatuts: vi.fn(async () => ({ listesRouges: [], statuts: [] })),
  loadTerritoireStats: vi.fn(async () => []),
}))
vi.mock('@/utils/dataJoiner', async (orig) => ({
  ...(await orig<typeof import('@/utils/dataJoiner')>()),
  joinCommuneData: () => new Map([['Z1', { nom: 'Z1', observations: [], phenologie: [], totalObs: 0, totalEsp: 0 }]]),
  joinSpeciesData: () => new Map(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }))
vi.mock('../ZoneSelector', () => ({ default: () => null }))
vi.mock('../ComparisonHeader', () => ({ default: () => null }))

import TerritoireComparisonClient from '../TerritoireComparisonClient'
import { useAppStore } from '@/store/useAppStore'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { typesTerritoireStatuQuo } from '@/lib/typesTerritoire'
import { resolveLayoutConfig, type LayoutMondePublic } from '@/lib/layoutConfig'
import type { StatsConfigItem } from '@/lib/adminConfig'

const STATS_CONFIG: StatsConfigItem[] = [
  { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true },
  { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: true },
  { key: 'listesRouges', label: 'Listes rouges', enabled: true, visible_by_default: true },
]
const TYPES = typesTerritoireStatuQuo()
const STATUTS = resolveStatutsConfig(undefined)
const REGION: string[] = []
const COLONNES: never[] = []
const FEATURES = {} as never
const FILTRES = [] as never
const FONDS = {} as never
const THEME = {} as never

const monde = (stored: unknown): LayoutMondePublic<'territoire'> => {
  const { blocs, presentation, origine } = resolveLayoutConfig('territoire', stored, { stats_config: STATS_CONFIG, visu_config: undefined })
  return { blocs, presentation, origine }
}
const SANS_LIGNE = () => monde({})
const RANGE = () => monde({ version: 1, mondes: { territoire: { blocs: [{ type: 'stat', cle: 'listesRouges' }, { type: 'stat', cle: 'groupes' }] } } })

function comparaison(layoutTerritoire: LayoutMondePublic<'territoire'>) {
  return (
    <TerritoireComparisonClient
      type="com" codeBase="Z1" statsConfig={STATS_CONFIG} layoutTerritoire={layoutTerritoire} typesTerritoire={TYPES}
      featuresConfig={FEATURES} filtersConfig={FILTRES} basemapsConfig={FONDS} themeConfig={THEME}
      statutsConfig={STATUTS} regionRef={REGION} colonnesLr={COLONNES}
    />
  )
}

let init: ReturnType<typeof vi.fn>

beforeEach(() => {
  const vrai = useAppStore.getState().initFromAdminConfig
  init = vi.fn(vrai)
  useAppStore.setState({ adminConfigSignature: null, initFromAdminConfig: init as never })
})

describe('AC1 ter, comparaison : le monde est gardé par valeur', () => {
  it('un monde égal en valeur, neuf en référence : aucune réinitialisation, l’ordre de clic survit', () => {
    const { rerender } = render(comparaison(SANS_LIGNE()))
    expect(init).toHaveBeenCalledTimes(1)
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as never)
    const ordreDeClic = useAppStore.getState().statsOrder
    rerender(comparaison(SANS_LIGNE()))
    rerender(comparaison(structuredClone(SANS_LIGNE())))
    expect(init).toHaveBeenCalledTimes(1)
    expect(useAppStore.getState().statsOrder).toBe(ordreDeClic)
  })

  it('témoin positif : un monde modifié réinitialise, une fois', () => {
    const { rerender } = render(comparaison(SANS_LIGNE()))
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as never)
    rerender(comparaison(RANGE()))
    expect(init).toHaveBeenCalledTimes(2)
    expect(useAppStore.getState().statsOrder.slice(0, 2)).toEqual(['listesRouges', 'groupes'])
    expect(useAppStore.getState().statsOrder).not.toContain('evolutionGroupes')
    rerender(comparaison(RANGE()))
    expect(init).toHaveBeenCalledTimes(2)
  })
})
