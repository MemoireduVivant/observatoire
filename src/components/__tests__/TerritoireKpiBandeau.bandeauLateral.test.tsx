// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-8` (D8-1, D8-6) : `TerritoireKpiBandeau` transmet la forme compacte à
 * `KpiCards`, et lui dit quand le badge de filtres occupe le coin (la bande se réserve alors, et
 * seulement alors). `KpiCards` est simulé : ses propres preuves sont dans `KpiCards.test.tsx`, la
 * géométrie dans `e2e/preview/tete-du-bandeau-bandeau-8.spec.ts` (AC6).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('@/components/dashboards/KpiCards', () => ({
  default: (props: Record<string, unknown>) => <div data-testid="kpi-cards" data-props={JSON.stringify(props)} />,
}))

import { useAppStore } from '@/store/useAppStore'
import TerritoireKpiBandeau from '../TerritoireKpiBandeau'

const CODE = '80021'
const propsDeKpiCards = async () =>
  JSON.parse(
    (await waitFor(() => {
      const el = screen.getByTestId('kpi-cards')
      return el
    })).getAttribute('data-props')!,
  )

beforeEach(() => {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    filters: { ...useAppStore.getState().filters, selectedMois: null },
  })
})

describe('TerritoireKpiBandeau : forme compacte du bandeau latéral (backlog-bandeau-8)', () => {
  it('sans la prop : `KpiCards` reçoit les props d’avant la story, rien de plus', async () => {
    render(<TerritoireKpiBandeau codeZone={CODE} />)
    expect(await propsDeKpiCards()).toEqual({ codeZone: CODE, cadreStat: false })
  })

  it('avec la prop, sans filtre : forme compacte, coin libre (aucune bande réservée)', async () => {
    render(<TerritoireKpiBandeau codeZone={CODE} dansLeBandeauLateral />)
    expect(screen.queryByTestId('kpi-filter-badge')).toBeNull()
    expect(await propsDeKpiCards()).toEqual({ codeZone: CODE, cadreStat: false, dansLeBandeauLateral: true, coinOccupe: false })
  })

  it('avec la prop et un filtre qui touche les chiffres : le badge est rendu, le coin est occupé', async () => {
    useAppStore.setState({ filters: { ...useAppStore.getState().filters, selectedMois: [5] } })
    render(<TerritoireKpiBandeau codeZone={CODE} dansLeBandeauLateral />)
    expect(screen.getByTestId('kpi-filter-badge')).toBeTruthy()
    expect((await propsDeKpiCards()).coinOccupe).toBe(true)
  })
})
