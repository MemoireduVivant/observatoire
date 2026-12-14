// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests régression a11y — HomePageClient (story backlog-a11y-sweep-30-composants).
 *
 * Verrouille les 3 fixes ARIA appliqués au composant :
 *   1. Welcome popup : role=dialog + aria-modal + aria-labelledby/aria-label + FocusLock + Escape
 *   2. Hamburger mobile : aria-expanded + aria-controls + aria-label dynamique
 *   3. Toggle "Clic sur la carte" : aria-pressed + aria-label
 *
 * Pour mocking minimal : Map / Sidebar / StatsPanel / ToggleSwitch / loadGlobalStats
 * sont stubbés sans logique. Le test ne valide que les attributs ARIA exposés
 * par HomePageClient lui-même.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react'
import type { AdminConfig } from '@/lib/adminConfig'

// ─── Mocks composants enfants (sans logique pour l'a11y test) ───
vi.mock('@/components/Map', () => ({ default: () => <div data-testid="mock-map" /> }))
vi.mock('@/components/Sidebar', () => ({
  default: ({ subHeader }: { subHeader?: React.ReactNode }) => (
    <div data-testid="mock-sidebar">{subHeader}</div>
  ),
}))
vi.mock('@/components/StatsPanel', () => ({ default: () => <div data-testid="mock-stats" /> }))
vi.mock('@/components/ToggleSwitch', () => ({ default: () => null }))
vi.mock('@/lib/data/home', () => ({
  loadGlobalStats: vi.fn(() => Promise.resolve({ totalObs: 0, totalEsp: 0 })),
}))

// ─── Mock Zustand store : signature selector + objet complet ───
const mockState = {
  communeData: null,
  selectedCommune: null,
  setSelectedCommune: vi.fn(),
  showCommunes: false,
  setShowCommunes: vi.fn(),
  show3D: false,
  setShow3D: vi.fn(),
  mapStyle: 'streets',
  setMapStyle: vi.fn(),
  clickToNavigateMode: false,
  setClickToNavigateMode: vi.fn((v?: boolean) => {
    if (typeof v === 'boolean') mockState.clickToNavigateMode = v
    else mockState.clickToNavigateMode = !mockState.clickToNavigateMode
  }),
  activeTerritoireType: 'com' as const,
  initPublicConfig: vi.fn(),
  // Story A3 (AC11) — setter de la mention de source des contours.
  setAttributionGeo: vi.fn(),
  adminBasemapsConfig: null,
}

vi.mock('@/store/useAppStore', () => ({
  useAppStore: <T,>(selector?: (s: typeof mockState) => T) =>
    selector ? selector(mockState) : mockState,
}))

import HomePageClient from '../HomePageClient'

// ─── Props minimaux : welcome popup activée + editorialConfig avec contenu ───
const baseProps = {
  basemapsConfig: { predefined: ['streets'], custom: [], labels: {} } as AdminConfig['basemaps'],
  featuresConfig: {} as AdminConfig['features'],
  typesTerritoire: [],
  editorialConfig: {
    welcome_title: 'Bienvenue sur Observatoire Exemple',
    welcome: 'Texte d\'accueil pour utilisateur naturaliste.',
    welcome_image: undefined,
  } as AdminConfig['editorial'],
  seoConfig: { title: 'Observatoire Exemple', subtitle: 'Observations' } as AdminConfig['seo'],
}

beforeEach(() => {
  // Reset sessionStorage : welcome popup doit s'afficher (pas de clé `welcome_popup_shown_*`)
  try { sessionStorage.clear() } catch { /* ignore */ }
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
})

describe('HomePageClient — a11y régression (sweep 30 composants)', () => {
  describe('Welcome popup', () => {
    it('expose role=dialog + aria-modal=true', async () => {
      render(<HomePageClient {...baseProps} />)
      // Le popup s'affiche via useEffect (sessionStorage check) — laisse le effect se résoudre
      const dialog = await screen.findByRole('dialog')
      expect(dialog).toHaveAttribute('aria-modal', 'true')
    })

    it('expose aria-labelledby pointant sur h2 quand welcome_title défini', async () => {
      render(<HomePageClient {...baseProps} />)
      const dialog = await screen.findByRole('dialog')
      const labelledby = dialog.getAttribute('aria-labelledby')
      expect(labelledby).toBe('welcome-popup-title')
      const heading = document.getElementById('welcome-popup-title')
      expect(heading?.textContent).toBe('Bienvenue sur Observatoire Exemple')
    })

    it('expose aria-label fallback quand welcome_title absent ou whitespace-only', async () => {
      const props = {
        ...baseProps,
        editorialConfig: {
          ...baseProps.editorialConfig,
          welcome_title: '   ', // whitespace only — doit fallback sur aria-label
        } as AdminConfig['editorial'],
      }
      render(<HomePageClient {...props} />)
      const dialog = await screen.findByRole('dialog')
      expect(dialog.getAttribute('aria-labelledby')).toBeNull()
      expect(dialog).toHaveAttribute('aria-label', "Message d'accueil")
    })

    it('ferme la popup à la touche Escape (contrat WCAG 2.1.2)', async () => {
      render(<HomePageClient {...baseProps} />)
      await screen.findByRole('dialog')
      // Simule Escape sur document (handler global au composant)
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      })
      // La popup ne doit plus être présente
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  describe('Hamburger mobile', () => {
    // Story backlog-bandeau-7 (D7-2) : le bouton du menu de la page. Il OUVRE seulement (le
    // dialogue le couvre ensuite), son nom est fixe, et `aria-controls` n'est posé que menu ouvert.
    it('expose aria-haspopup + aria-expanded + nom « Menu de la page », aria-controls menu ouvert seulement', async () => {
      render(<HomePageClient {...baseProps} />)
      // Le hamburger n'est rendu que dans le layout mobile (always rendered, hidden via CSS).
      const hamburger = screen.getByRole('button', { name: 'Menu de la page' })
      expect(hamburger).toHaveAttribute('aria-haspopup', 'dialog')
      expect(hamburger).toHaveAttribute('aria-expanded', 'false')
      expect(hamburger).not.toHaveAttribute('aria-controls')
      // Flush microtasks (loadGlobalStats useEffect resolution) avant cleanup pour
      // éviter le warning "update was not wrapped in act" en React 19 strict mode.
      await waitFor(() => expect(hamburger).toBeInTheDocument())
    })

    it('au clic : aria-expanded=true, aria-controls vers le menu, X « Fermer le menu » dans son en-tête', async () => {
      render(<HomePageClient {...baseProps} />)
      const hamburger = screen.getByRole('button', { name: 'Menu de la page' })
      await act(async () => {
        fireEvent.click(hamburger)
      })
      expect(hamburger).toHaveAttribute('aria-expanded', 'true')
      expect(hamburger).toHaveAttribute('aria-controls', 'mobile-menu-panel')
      const menu = screen.getByRole('dialog', { name: 'Menu' })
      expect(menu).toHaveAttribute('id', 'mobile-menu-panel')
      expect(screen.getAllByRole('button', { name: 'Fermer le menu' })).toHaveLength(1)
    })
  })

  describe('Toggle "Clic sur la carte" (subHeader Sidebar mobile)', () => {
    it('expose aria-pressed=false initial + aria-label explicite', async () => {
      render(<HomePageClient {...baseProps} />)
      // Ouvrir le menu hamburger pour que le subHeader (qui contient le toggle) soit rendu
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Menu de la page' }))
      })
      const toggle = screen.getByRole('button', { name: /Activer le clic sur la carte/i })
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      expect(toggle.getAttribute('aria-label')).toMatch(/Activer le clic sur la carte/)
    })
  })
})
