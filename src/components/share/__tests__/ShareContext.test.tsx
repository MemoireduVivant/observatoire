// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'

vi.mock('@/store/useAppStore', () => {
  const impl = vi.fn((selector: (s: unknown) => unknown) => selector(createMockStoreState()))
  ;(impl as unknown as { getState: () => unknown }).getState = () => createMockStoreState()
  return { useAppStore: impl }
})

vi.mock('@/utils/urlUtils', () => ({
  generateTerritoireShareLink: vi.fn(
    (type: string, code: string) => `https://observatoire.example/territoire/${type}/${code}`
  ),
}))

vi.mock('@/utils/exportUtils', () => ({
  computePeriodeFromSpecies: vi.fn().mockReturnValue({ periodeDebut: 2020, periodeFin: 2024 }),
}))

import { generateTerritoireShareLink } from '@/utils/urlUtils'
import { TerritoireShareProvider, useShareWorld } from '../ShareContext'
import type { ShareWorld } from '../shareWorld'

function Probe({ onWorld }: { onWorld: (w: ShareWorld) => void }) {
  const world = useShareWorld()
  onWorld(world)
  return <div data-testid="probe">{world.identity.nomZone}</div>
}

describe('ShareContext / TerritoireShareProvider (14-2a c3)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('useShareWorld throw hors provider', () => {
    // Silence l'erreur React attendue
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Probe onWorld={() => {}} />)).toThrow(/ShareProvider/)
    spy.mockRestore()
  })

  it('le provider construit un ShareWorld territoire cohérent', () => {
    let captured: ShareWorld | null = null
    render(
      <TerritoireShareProvider type="com" code="80021" nomZone="Amiens" isOpen>
        <Probe onWorld={(w) => { captured = w }} />
      </TerritoireShareProvider>
    )
    expect(screen.getByTestId('probe').textContent).toBe('Amiens')
    const w = captured as unknown as ShareWorld
    expect(w.surface).toBe('territoire')
    expect(w.identity.nomZone).toBe('Amiens')
    // tabsPolicy résolue par `getShareConfig('territoire', …)` — les 2 clés admin sont `null`
    // dans le mock store ⇒ étape 3 de la cascade = défauts tout-ON (fail-open, 14-5).
    expect(w.tabsPolicy.tabs).toContain('donnees')
    expect(w.tabsPolicy.options.qrcode).toBe(true)
    // serializeLink délègue à generateTerritoireShareLink (mocké)
    expect(w.serializeLink({ mode: 'quick' })).toBe('https://observatoire.example/territoire/com/80021')
    expect(w.activeUrl).toBe('https://observatoire.example/territoire/com/80021')
    // stats pré-calculées présentes
    expect(w.stats.ficheStats).toBeDefined()
    expect(w.stats.periodeMax).toBe(2024)
    // capacités injectées
    expect(typeof w.removeFilter).toBe('function')
    expect(typeof w.notify).toBe('function')
  })

  // 14-3 (D11) : l'ex-test « present mode ajoute view=present&lock=1 » a disparu avec le mode
  // qu'il décrivait (`ShareLinkMode = 'quick'`). La CAPACITÉ survit par `options` — seul foyer
  // restant du mode présentation. Ici, `generateTerritoireShareLink` est MOCKÉE et ignore les
  // options : ce test prouve donc ce qu'il peut prouver à ce niveau — que l'adaptateur TRANSMET
  // bien les options au générateur. Que `viewPresent` produise `?view=present` est prouvé sans
  // mock dans `territoireShareUrl.test.ts` (ne pas ré-assurer ici contre un mock).
  it('serializeLink transmet les options au générateur (ex-mode present, D11)', () => {
    let captured: ShareWorld | null = null
    render(
      <TerritoireShareProvider type="com" code="80021" nomZone="Amiens" isOpen>
        <Probe onWorld={(w) => { captured = w }} />
      </TerritoireShareProvider>
    )
    const w = captured as unknown as ShareWorld
    w.serializeLink({ mode: 'quick', options: { viewPresent: true, lock: true } })
    expect(vi.mocked(generateTerritoireShareLink)).toHaveBeenCalledWith(
      'com', '80021', expect.anything(), expect.anything(), undefined,
      { viewPresent: true, lock: true }
    )
  })

  // AC7 / D3 — le foyer de la dette D7 : ces libellés étaient EN DUR dans le tronc.
  it('expose des scopeLabels territoire (jamais rendus en dur par le tronc)', () => {
    let captured: ShareWorld | null = null
    render(
      <TerritoireShareProvider type="com" code="80021" nomZone="Amiens" isOpen>
        <Probe onWorld={(w) => { captured = w }} />
      </TerritoireShareProvider>
    )
    const w = captured as unknown as ShareWorld
    expect(w.scopeLabels).toEqual({ filtered: 'Vue filtrée actuelle', full: 'Territoire entier' })
  })

  it('contextLine est undefined sans filtre actif (§4ter — pas de faux choix)', () => {
    let captured: ShareWorld | null = null
    render(
      <TerritoireShareProvider type="com" code="80021" nomZone="Amiens" isOpen>
        <Probe onWorld={(w) => { captured = w }} />
      </TerritoireShareProvider>
    )
    const w = captured as unknown as ShareWorld
    expect(w.contextLine).toBeUndefined()
  })
})
