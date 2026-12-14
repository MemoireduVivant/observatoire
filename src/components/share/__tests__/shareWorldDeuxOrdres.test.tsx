// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le contrat du `world` porte DEUX ordres (story `backlog-sommaire-11b-affichage-replie-store-brut`,
 * AC4) : `statsOrder` brut pour ce qui fabrique une URL (partage, empreinte, README du ZIP),
 * `statsOrderAffiche` pour ce qui montre des graphiques (PDF, PNG, liste du rapport, capture du ZIP).
 * Un export sur le brut contredit l'écran ; un partage sur l'affiché casse la propriété (1) du corpus.
 *
 * Scène du retrait (AC3) : store H1, F, H3, écran H1, H3, F.
 */
import React from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, render } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { StatsKeys } from '@/lib/statsRegistry'
import { TerritoireShareProvider, useShareWorld } from '../ShareContext'
import { FicheShareProvider } from '../FicheShareContext'
import type { ShareWorld } from '../shareWorld'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const ETAT_INITIAL = useAppStore.getState()

function Sonde({ vers }: { vers: (w: ShareWorld) => void }) {
  vers(useShareWorld())
  return null
}

describe('world territoire', () => {
  beforeEach(() => {
    useAppStore.setState(ETAT_INITIAL, true)
    useAppStore.getState().clearAllStats()
    for (const cle of ['groupes', 'phenologie', 'accumulationCurve', 'topEspeces', 'phenologie'] as StatsKeys[]) {
      useAppStore.getState().toggleStatVisibility(cle)
    }
  })

  it('statsOrder brut pour l’URL, statsOrderAffiche pour l’export, au rendu comme à l’instant du ZIP', () => {
    let world: ShareWorld | null = null
    render(
      <TerritoireShareProvider type="com" code="80021" nomZone="Amiens" isOpen>
        <Sonde vers={(w) => { world = w }} />
      </TerritoireShareProvider>,
    )
    const w = world as unknown as ShareWorld
    expect(w.statsOrder).toEqual(['groupes', 'accumulationCurve', 'topEspeces'])
    expect(w.statsOrderAffiche).toEqual(['groupes', 'topEspeces', 'accumulationCurve'])
    // L'URL du lien (périmètre « filtré », celui qui encode `?stats=`) porte l'ordre brut.
    act(() => w.setShareMode('filtered'))
    expect(new URL((world as unknown as ShareWorld).activeUrl).searchParams.get('stats')).toBe('groupes,accumulationCurve,topEspeces')
    // La lecture fraîche du ZIP porte les deux.
    expect(w.snapshotNow()).toMatchObject({
      statsOrder: ['groupes', 'accumulationCurve', 'topEspeces'],
      statsOrderAffiche: ['groupes', 'topEspeces', 'accumulationCurve'],
    })
  })
})

describe('world fiche', () => {
  it('statsOrder brut (ordre admin non replié), statsOrderAffiche replié', () => {
    const statsOrder = ['phenologie', 'observationsAnnuelles', 'radialBarPheno']
    let world: ShareWorld | null = null
    render(
      <FicheStoreProvider statsOrder={statsOrder} visibleStats={Object.fromEntries(statsOrder.map((k) => [k, true]))}>
        <FicheShareProvider affichage={affichageFicheDeTest('espece')} canonicalPath="/espece/60585" titre="Renard roux" rangLabel="Espèce" isOpen>
          <Sonde vers={(w) => { world = w }} />
        </FicheShareProvider>
      </FicheStoreProvider>,
    )
    const w = world as unknown as ShareWorld
    expect(w.statsOrder).toEqual(['phenologie', 'observationsAnnuelles', 'radialBarPheno'])
    expect(w.statsOrderAffiche).toEqual(['phenologie', 'radialBarPheno', 'observationsAnnuelles'])
  })
})
