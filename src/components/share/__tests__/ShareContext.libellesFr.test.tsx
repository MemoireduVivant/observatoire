// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-libelles-fr-filtres-taxo`, revue adverse : le résumé `filterSummary` du
 * territoire (ligne de contexte de Partager, badge PNG, fiche synthèse PDF) formatait la valeur
 * brute à la main, hors du registre. « Classe : Aves » s'y affichait à côté d'une pastille
 * « Oiseaux » dans la même modale.
 *
 * Traducteur RÉEL (aucun mock de `formatters` ni de `filterConfig`).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'

const etat = createMockStoreState({
  filters: {
    ...(createMockStoreState().filters as Record<string, unknown>),
    selectedClasse: ['Aves', 'Amphibia'],
    selectedFamille: 'Zzyzxidae',
    selectedGroup2: 'Oiseaux',
  },
})

vi.mock('@/store/useAppStore', () => {
  const impl = vi.fn((selector: (s: unknown) => unknown) => selector(etat))
  ;(impl as unknown as { getState: () => unknown }).getState = () => etat
  return { useAppStore: impl }
})

vi.mock('@/utils/urlUtils', () => ({
  generateTerritoireShareLink: vi.fn(() => 'https://exemple.test/territoire/com/80021'),
}))

vi.mock('@/utils/exportUtils', () => ({
  computePeriodeFromSpecies: vi.fn().mockReturnValue({ periodeDebut: 2020, periodeFin: 2024 }),
}))

import { TerritoireShareProvider, useShareWorld } from '../ShareContext'
import type { ShareWorld } from '../shareWorld'

function Probe({ onWorld }: { onWorld: (w: ShareWorld) => void }) {
  onWorld(useShareWorld())
  return null
}

describe('filterSummary territoire : libellés français des rangs', () => {
  it('rangs traduits et énumérés en entier, latin inconnu tel quel, group2 inchangé', () => {
    let w: ShareWorld | null = null
    render(
      <TerritoireShareProvider type="com" code="80021" nomZone="Amiens" isOpen>
        <Probe onWorld={(x) => { w = x }} />
      </TerritoireShareProvider>
    )
    const resume = (w as unknown as ShareWorld).snapshot().filterSummary
    expect(resume).toContain('Classe : Oiseaux, Amphibiens')
    expect(resume).toContain('Famille : Zzyzxidae')
    expect(resume).toContain('Sous-groupe : Oiseaux')
    expect(resume).not.toContain('Aves')
    expect(resume).not.toContain('Amphibia,')
  })
})
