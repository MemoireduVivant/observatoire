// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-3 (AC1, AC2) : le crédit de la carte que le world territoire donne à
 * la modale d'export, lu AU MOMENT de la capture dans le store.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'

let etat: Record<string, unknown> = createMockStoreState()

vi.mock('@/store/useAppStore', () => {
  const impl = vi.fn((selector: (s: unknown) => unknown) => selector(etat))
  ;(impl as unknown as { getState: () => unknown }).getState = () => etat
  return { useAppStore: impl }
})
vi.mock('@/utils/urlUtils', () => ({ generateTerritoireShareLink: vi.fn(() => 'https://exemple.org/') }))
vi.mock('@/utils/exportUtils', () => ({
  computePeriodeFromSpecies: vi.fn().mockReturnValue({ periodeDebut: 2020, periodeFin: 2024 }),
}))

import { TerritoireShareProvider, useShareWorld } from '../ShareContext'
import type { ShareWorld } from '../shareWorld'
import { MAPTILER_CONFIG } from '@/config/maptiler'
import { fondCaptureHorsEcran, formaterCreditExport } from '@/lib/carte/creditsCarte'

function monterWorld(): ShareWorld {
  let capture: ShareWorld | null = null
  function Sonde() {
    capture = useShareWorld()
    return null
  }
  render(
    <TerritoireShareProvider type="com" code="80021" nomZone="Amiens" isOpen>
      <Sonde />
    </TerritoireShareProvider>,
  )
  return capture as unknown as ShareWorld
}

describe('TerritoireShareProvider.creditCarte', () => {
  it('« affiche » : le fond affiché, puis la mention des contours du tenant', () => {
    etat = createMockStoreState()
    Object.assign(etat, { mapStyle: 'ign', adminAttributionGeo: 'Contours : magOSM (ODbL)' })
    const world = monterWorld()
    expect(world.creditCarte?.('affiche')).toBe(
      '© IGN, Plan IGN 2026 | Licence Ouverte 2.0 | Contours : magOSM (ODbL)',
    )
  })

  it('« affiche » : lu au moment de l’appel, pas au montage du provider', () => {
    etat = createMockStoreState()
    Object.assign(etat, { mapStyle: 'ign' })
    const world = monterWorld()
    etat.mapStyle = 'outdoor-v2'
    expect(world.creditCarte?.('affiche')).toBe(formaterCreditExport('outdoor-v2', {}))
  })

  it('« affiche » : un fond custom est crédité par ses crédits stockés', () => {
    etat = createMockStoreState()
    Object.assign(etat, {
      mapStyle: 'topo',
      adminBasemapsConfig: {
        predefined: [],
        default: 'topo',
        custom: [{ key: 'topo', label: 'Topo', url: 'https://t.exemple.org/{z}/{x}/{y}.png', credits: [{ label: '© Exemple' }] }],
      },
    })
    expect(monterWorld().creditCarte?.('affiche')).toBe('© Exemple')
  })

  it('« affiche » : une clé inconnue est dessinée en OSM, donc créditée OSM', () => {
    etat = createMockStoreState()
    Object.assign(etat, { mapStyle: 'positron' })
    expect(monterWorld().creditCarte?.('affiche')).toContain('openstreetmap.org/copyright')
  })

  it('« horsEcran » : le fond de la capture hors écran, quel que soit le fond affiché', () => {
    etat = createMockStoreState()
    Object.assign(etat, { mapStyle: 'ign', adminAttributionGeo: 'Contours : IGN' })
    expect(monterWorld().creditCarte?.('horsEcran')).toBe(
      formaterCreditExport(fondCaptureHorsEcran(MAPTILER_CONFIG.apiKey), {}, 'Contours : IGN'),
    )
  })
})
