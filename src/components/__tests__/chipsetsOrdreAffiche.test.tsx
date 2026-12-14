// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les cases actives des deux chipsets suivent l'ordre AFFICHÉ, jamais `statsOrder` brut (story
 * `backlog-sommaire-11b-affichage-replie-store-brut`, AC4) : la case cochée en deuxième est le
 * graphique affiché en deuxième. Les inactives gardent l'ordre du registre.
 *
 * Scène du retrait (AC3) : le store tient H1, F, H3 ; la grille, et donc le chipset, H1, H3, F.
 */
import React from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import StatsToggle from '../StatsToggle'
import FicheStatsToggle from '../fiche-taxon/FicheStatsToggle'
import { STATS_REGISTRY, type StatsKeys } from '@/lib/statsRegistry'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import { DISPOSITIF_SANS_SECTION, affichageFicheDeTest, segmentsDu } from '@/test/dispositifFixture'

const ETAT_INITIAL = useAppStore.getState()

/** Les libellés des cases actives, dans l'ordre du DOM (chaque case active a son « Retirer … »). */
const casesActives = () =>
  screen.getAllByRole('button', { name: /^Retirer / }).map((b) => b.getAttribute('aria-label')!.replace(/^Retirer /, ''))

const titre = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!.title

describe('chipset territoire', () => {
  beforeEach(() => {
    useAppStore.setState(ETAT_INITIAL, true)
    useAppStore.getState().clearAllStats()
  })

  it('cases actives dans l’ordre affiché : H1, H3, F pour un store H1, F, H3', () => {
    for (const cle of ['groupes', 'phenologie', 'accumulationCurve', 'topEspeces', 'phenologie'] as StatsKeys[]) {
      useAppStore.getState().toggleStatVisibility(cle)
    }
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'accumulationCurve', 'topEspeces'])
    render(<StatsToggle dispositif={DISPOSITIF_SANS_SECTION} segments={segmentsDu(DISPOSITIF_SANS_SECTION)} />)
    expect(casesActives()).toEqual([titre('groupes'), titre('topEspeces'), titre('accumulationCurve')])
  })
})

describe('chipset fiche', () => {
  it('cases actives dans l’ordre affiché par la grille : H1, H3, F pour un store H1, F, H3', () => {
    const statsOrder = ['phenologie', 'observationsAnnuelles', 'radialBarPheno']
    render(
      <FicheStoreProvider statsOrder={statsOrder} visibleStats={Object.fromEntries(statsOrder.map((k) => [k, true]))}>
        <FicheStatsToggle
          context="espece"
          ordreFiche={[]}
          dispositif={DISPOSITIF_SANS_SECTION}
          affichage={affichageFicheDeTest('espece', DISPOSITIF_SANS_SECTION.blocs)}
          segments={segmentsDu(DISPOSITIF_SANS_SECTION)}
        />
      </FicheStoreProvider>,
    )
    expect(casesActives()).toEqual(['phenologie', 'radialBarPheno', 'observationsAnnuelles'].map(ficheVisuLabel))
  })
})
