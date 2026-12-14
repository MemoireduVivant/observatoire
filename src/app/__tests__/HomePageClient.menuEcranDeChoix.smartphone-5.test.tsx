// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-5 (D5, AC2, AC3) — le menu Territoire sous 1024 px reçoit le contrat
 * de modale qui lui manquait (F4) et devient une FEUILLE : ses listes y sont des lignes, leurs
 * écrans de choix le couvrent dans son unique `FocusLock`, Escape dépile puis ferme.
 *
 * La `Sidebar` est remplacée par un vrai `CustomSelect` « Fonds de plan » (celui qu'elle monte) et
 * par l'écouteur d'Escape de son panneau des types de territoire, qui marque l'événement.
 */
import React, { useEffect } from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import type { AdminConfig } from '@/lib/adminConfig'

vi.mock('react-focus-lock', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="focus-lock">{children}</div>,
}))
vi.mock('@/components/Map', () => ({ default: () => <div data-testid="mock-map" /> }))
vi.mock('@/components/StatsPanel', () => ({ default: () => null }))
vi.mock('@/components/ToggleSwitch', () => ({ default: () => null }))
vi.mock('@/lib/data/home', () => ({ loadGlobalStats: vi.fn(() => Promise.resolve({ totalObs: 0, totalEsp: 0 })) }))

let panneauTypesOuvert = false
vi.mock('@/components/Sidebar', async () => {
  const { default: CustomSelect } = await import('@/components/CustomSelect')
  function SidebarFactice() {
    // Patron de `Sidebar.tsx` : Escape replie le panneau des types et MARQUE l'événement.
    useEffect(() => {
      if (!panneauTypesOuvert) return
      const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); panneauTypesOuvert = false } }
      document.addEventListener('keydown', h)
      return () => document.removeEventListener('keydown', h)
    }, [])
    return (
      <CustomSelect
        placeholder="Fonds de plan"
        selectedSingle="ign"
        options={[{ value: 'ign', label: 'Plan IGN' }, { value: 'osm', label: 'OpenStreetMap' }]}
        onChange={() => {}}
      />
    )
  }
  return { default: SidebarFactice }
})

const mockState = {
  communeData: null, selectedCommune: null, setSelectedCommune: vi.fn(), showCommunes: false,
  setShowCommunes: vi.fn(), show3D: false, setShow3D: vi.fn(), mapStyle: 'streets', setMapStyle: vi.fn(),
  clickToNavigateMode: false, setClickToNavigateMode: vi.fn(), activeTerritoireType: 'com' as const,
  initPublicConfig: vi.fn(), setAttributionGeo: vi.fn(), adminBasemapsConfig: null,
}
vi.mock('@/store/useAppStore', () => ({
  useAppStore: <T,>(selector?: (s: typeof mockState) => T) => (selector ? selector(mockState) : mockState),
}))

import HomePageClient from '../HomePageClient'

const props = {
  basemapsConfig: { predefined: ['streets'], custom: [], labels: {} } as AdminConfig['basemaps'],
  featuresConfig: {} as AdminConfig['features'],
  typesTerritoire: [],
  // Pas de message d'accueil : sa modale ne doit pas se mêler au compte des `FocusLock`.
  editorialConfig: {} as AdminConfig['editorial'],
  seoConfig: { title: 'Observatoire', subtitle: 'Observations' } as AdminConfig['seo'],
}

// Story backlog-bandeau-7 (D7-2) : le bouton du menu de la page, nommé « Menu de la page ».
const ouvrirMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Menu de la page' }))
const menu = () => document.getElementById('mobile-menu-panel')
const escape = () => fireEvent.keyDown(document, { key: 'Escape' })

beforeEach(() => {
  try { sessionStorage.clear() } catch { /* ignore */ }
  panneauTypesOuvert = false
})
afterEach(() => cleanup())

describe('D5 — le contrat de modale du menu Territoire', () => {
  it('role="dialog", aria-modal, nom accessible, ancre de focus sur le conteneur, un seul FocusLock', () => {
    render(<HomePageClient {...props} />)
    ouvrirMenu()
    const m = menu()!
    expect(m).toHaveAttribute('role', 'dialog')
    expect(m).toHaveAttribute('aria-modal', 'true')
    // Story backlog-bandeau-7 (D7-6) : nommé par le titre visible de son en-tête, « Menu ».
    expect(m).toHaveAccessibleName('Menu')
    expect(m).toHaveAttribute('data-autofocus')
    expect(screen.getAllByTestId('focus-lock')).toHaveLength(1)
  })

  it('Escape ferme le menu (il ne le faisait pas)', () => {
    render(<HomePageClient {...props} />)
    ouvrirMenu()
    escape()
    expect(menu()).toBeNull()
  })

  // Story backlog-bandeau-7 (D7-4) : le repli Escape du dialogue partagé écoute `window`, après le
  // panneau des types (sur `document`), comme le faisait le tiroir écrit à la main.
  it('un Escape déjà pris par le panneau des types (marqué) ne ferme PAS le menu du même coup', () => {
    panneauTypesOuvert = true
    render(<HomePageClient {...props} />)
    ouvrirMenu()
    escape()
    expect(panneauTypesOuvert).toBe(false)
    expect(menu()).not.toBeNull()
  })
})

describe('AC2, AC3 — le menu est une feuille : lignes, écran suivant, Escape qui dépile', () => {
  it('« Fonds de plan : Plan IGN » est une ligne ; l’écran couvre le menu dans son FocusLock', () => {
    render(<HomePageClient {...props} />)
    ouvrirMenu()
    expect(within(menu()!).queryByRole('combobox')).toBeNull()
    fireEvent.click(within(menu()!).getByRole('button', { name: 'Fonds de plan : Plan IGN' }))
    const ecran = screen.getByTestId('ecran-de-choix')
    expect(menu()!.contains(ecran)).toBe(true)
    expect(screen.getAllByTestId('focus-lock')).toHaveLength(1)
  })

  it('Escape : le premier revient au menu (focus sur la ligne), le second ferme le menu', () => {
    render(<HomePageClient {...props} />)
    ouvrirMenu()
    fireEvent.click(within(menu()!).getByRole('button', { name: 'Fonds de plan : Plan IGN' }))
    escape()
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(menu()).not.toBeNull()
    expect(document.activeElement).toBe(within(menu()!).getByRole('button', { name: 'Fonds de plan : Plan IGN' }))
    escape()
    expect(menu()).toBeNull()
  })
})
