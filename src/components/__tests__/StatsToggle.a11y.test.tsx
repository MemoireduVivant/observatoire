// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests a11y régression — story `backlog-a11y-quinn-trous-v010` (AC1, AC4).
 *
 * Verrouille le contrat ARIA des boutons X "Retirer une stat active" :
 * - `aria-label={\`Retirer ${stat.label}\`}` posé sur le `<button>`
 * - `aria-hidden="true"` posé sur l'icône `<X>` décorative
 *
 * Régression bloquée : violations axe-core `button-name` sur StatsToggle
 * (relevé QA du 2026-05-04).
 */
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Mock du store Zustand (pattern objet complet, comme StatsToggle l'appelle) ───

const toggleStatVisibility = vi.fn()
const clearAllStats = vi.fn()

let storeState: Record<string, unknown>

vi.mock('../../store/useAppStore', () => ({
  // Sans sélecteur : l'objet complet (destructuring de StatsToggle) ; avec : sa valeur (le hook de
  // l'ordre affiché, story backlog-sommaire-11b, sélectionne `statsOrder` et le monde).
  useAppStore: vi.fn((selecteur?: (s: Record<string, unknown>) => unknown) => (selecteur ? selecteur(storeState) : storeState)),
}))

// useIsMobile : forcer desktop pour tester directement le rendu sans collapse mobile
vi.mock('../../hooks/useIsMobile', () => ({
  useIsMobile: () => false,
}))

vi.mock('../../hooks/useMobileInitialCollapse', () => ({
  useMobileInitialCollapse: () => undefined,
}))

import StatsToggle from '../StatsToggle'
import { DISPOSITIF_SANS_SECTION, segmentsDu } from '@/test/dispositifFixture'

beforeEach(() => {
  vi.clearAllMocks()
  storeState = {
    visibleStats: { groupes: true, phenologie: true },
    statsOrder: ['groupes', 'phenologie'],
    adminEnabledStats: null,
    adminStatsLabels: {},
    toggleStatVisibility,
    clearAllStats,
  }
})

describe('StatsToggle — a11y AC1 (button-name régression)', () => {
  it('chaque bouton X actif expose un aria-label "Retirer <label>"', () => {
    render(<StatsToggle dispositif={DISPOSITIF_SANS_SECTION} segments={segmentsDu(DISPOSITIF_SANS_SECTION)} />)

    // 2 stats actives → 2 boutons "Retirer …"
    const removeButtons = screen.getAllByRole('button', { name: /^Retirer / })
    expect(removeButtons.length).toBe(2)

    // Vérifie les labels attendus exactement (titre du registre, pas la clé)
    expect(screen.getByRole('button', { name: 'Retirer Groupes taxonomiques' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retirer Phénologie mensuelle' })).toBeInTheDocument()
  })

  it('honore les overrides admin de label dans l\'aria-label', () => {
    storeState = {
      ...storeState,
      adminStatsLabels: { groupes: 'Mes groupes' },
    }
    render(<StatsToggle dispositif={DISPOSITIF_SANS_SECTION} segments={segmentsDu(DISPOSITIF_SANS_SECTION)} />)

    expect(screen.getByRole('button', { name: 'Retirer Mes groupes' })).toBeInTheDocument()
  })

  it('le clic sur le bouton X déclenche toggleStatVisibility avec la bonne clé', () => {
    render(<StatsToggle dispositif={DISPOSITIF_SANS_SECTION} segments={segmentsDu(DISPOSITIF_SANS_SECTION)} />)

    const button = screen.getByRole('button', { name: 'Retirer Groupes taxonomiques' })
    fireEvent.click(button)

    expect(toggleStatVisibility).toHaveBeenCalledWith('groupes')
  })

  it('l\'icône X est marquée aria-hidden pour ne pas dupliquer la sémantique du bouton', () => {
    const { container } = render(<StatsToggle dispositif={DISPOSITIF_SANS_SECTION} segments={segmentsDu(DISPOSITIF_SANS_SECTION)} />)

    // Les icônes <X> de lucide-react sont des SVG ; on vérifie la présence
    // d'au moins 2 svg `aria-hidden="true"` enfants directs des boutons "Retirer …".
    const removeButtons = container.querySelectorAll('button[aria-label^="Retirer "]')
    expect(removeButtons.length).toBe(2)
    removeButtons.forEach((btn) => {
      const svg = btn.querySelector('svg')
      expect(svg).not.toBeNull()
      expect(svg!.getAttribute('aria-hidden')).toBe('true')
    })
  })

  // Branches défensives — code review 2026-05-04 (F1, F2).
  // Couvre les cas dégénérés où `statsOrder` est vide ou
  // un `adminStatsLabels` admin contient une chaîne vide.

  it('n\'expose aucun bouton "Retirer …" quand statsOrder est vide', () => {
    storeState = {
      ...storeState,
      visibleStats: {},
      statsOrder: [],
    }
    render(<StatsToggle dispositif={DISPOSITIF_SANS_SECTION} segments={segmentsDu(DISPOSITIF_SANS_SECTION)} />)

    const removeButtons = screen.queryAllByRole('button', { name: /^Retirer / })
    expect(removeButtons.length).toBe(0)
  })

  it('utilise un fallback non-vide quand adminStatsLabels override est une chaîne vide', () => {
    // Si un admin sauvegarde un label vide, l\'aria-label devait être "Retirer "
    // (espace seul) qui passe axe-core mais est imprononçable par AT — on
    // garantit ici un fallback "Retirer cette statistique".
    storeState = {
      ...storeState,
      adminStatsLabels: { groupes: '' },
    }
    render(<StatsToggle dispositif={DISPOSITIF_SANS_SECTION} segments={segmentsDu(DISPOSITIF_SANS_SECTION)} />)

    expect(screen.getByRole('button', { name: 'Retirer cette statistique' })).toBeInTheDocument()
    // L\'autre stat conserve son label normal
    expect(screen.getByRole('button', { name: 'Retirer Phénologie mensuelle' })).toBeInTheDocument()
  })
})
