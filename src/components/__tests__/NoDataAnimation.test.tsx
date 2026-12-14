// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/components/NoDataAnimation.tsx
 *
 * Story backlog-cleanup-a11y-residuel AC5 — CTA « Réinitialiser les filtres »
 * dans empty state quand au moins un filtre est actif.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useAppStore } from '../../store/useAppStore'
import { ComparisonScaleProvider } from '../../contexts/ComparisonScaleContext'
import NoDataAnimation from '../NoDataAnimation'

vi.mock('lucide-react', () => ({
  Inbox: (props: Record<string, unknown>) => <svg data-testid="icone-vide" {...props} />,
  RotateCcw: ({ size }: { size?: number }) => <span data-testid="rotate-ccw" data-size={size} />,
}))

describe('NoDataAnimation : le dessin de l’état vide', () => {
  it('une icône fixe, masquée aux lecteurs d’écran, sous la racine repérée par data-etat-vide', () => {
    const { container } = render(<NoDataAnimation message="Aucune donnée" size="small" />)
    const racine = container.firstElementChild as HTMLElement
    expect(racine.hasAttribute('data-etat-vide')).toBe(true)
    const icone = screen.getByTestId('icone-vide')
    expect(icone.getAttribute('aria-hidden')).toBe('true')
    expect(racine.contains(icone)).toBe(true)
    expect(icone.parentElement?.className).toContain('w-16 h-16')
    expect(screen.getByText('Aucune donnée')).toBeTruthy()
  })

  it.each([
    ['small', 'w-16 h-16'],
    ['medium', 'w-24 h-24'],
    ['large', 'w-32 h-32'],
  ] as const)('taille %s : boîte %s, comme l’animation qu’elle remplace', (size, classes) => {
    render(<NoDataAnimation message="Aucune donnée" size={size} />)
    expect(screen.getByTestId('icone-vide').parentElement?.className).toContain(classes)
  })
})

describe('NoDataAnimation — AC5 CTA Réinitialiser les filtres', () => {
  beforeEach(() => {
    // Reset complet du store entre tests
    useAppStore.setState((state) => ({
      filters: { ...state.filters, activeFilters: [], selectedMois: null },
    }))
  })

  it('default : prop showResetFiltersCTA absente → bouton non rendu (régression-safety)', () => {
    useAppStore.setState((state) => ({
      filters: { ...state.filters, activeFilters: ['selectedMois'], selectedMois: 3 },
    }))
    render(<NoDataAnimation message="Aucune donnée" />)
    expect(screen.queryByRole('button', { name: /Réinitialiser les filtres/i })).toBeNull()
  })

  it('showResetFiltersCTA=true mais 0 filtre actif → bouton non rendu (BD vide, pas de filtre)', () => {
    render(<NoDataAnimation message="Aucune donnée" showResetFiltersCTA />)
    expect(screen.queryByRole('button', { name: /Réinitialiser les filtres/i })).toBeNull()
  })

  it('showResetFiltersCTA=true ET filtre actif → bouton présent ; click → clearFilters appelé', () => {
    useAppStore.setState((state) => ({
      filters: { ...state.filters, activeFilters: ['selectedMois'], selectedMois: 3 },
    }))
    const clearSpy = vi.spyOn(useAppStore.getState(), 'clearFilters')

    render(<NoDataAnimation message="Aucune donnée" showResetFiltersCTA />)
    const btn = screen.getByRole('button', { name: /Réinitialiser les filtres/i })
    expect(btn).toBeTruthy()

    fireEvent.click(btn)
    expect(clearSpy).toHaveBeenCalledTimes(1)
  })
})

/**
 * Story backlog-comparaison-colonne-vide-message (B2) — la portée du vide.
 *
 * ⚠️ Mesuré en navigateur le 2026-08-04 (Amiens × Saint-Quentin-en-Tourmont, filtre
 * « Spatule blanche ») : 13 des 33 cartes d'une colonne vidée PAR LE FILTRE affichaient
 * « … pour ce territoire » alors que le territoire portait 45 592 observations. Le
 * message accusait le territoire de ce que le filtre avait fait — le lecteur en conclut
 * « il n'y a rien à Amiens », qui est faux.
 *
 * ⚠️ Le prédicat est `useIsComparisonMode()`, JAMAIS un simple `activeFilters.length > 0` :
 * les composants de présentation sont PARTAGÉS avec les fiches taxon, qui ont leur propre
 * store de filtres. Hors comparaison, `NoDataAnimation` lit le store TERRITOIRE ; une fiche
 * afficherait donc « pour ce filtre » et un bouton de reset câblés sur des filtres qui ne
 * sont pas les siens. Une fiche n'est jamais dans un `ComparisonScaleProvider`.
 */
describe('NoDataAnimation — B2 : le vide dit sa cause (filtre vs territoire)', () => {
  beforeEach(() => {
    useAppStore.setState((state) => ({
      filters: { ...state.filters, activeFilters: [], selectedMois: null },
    }))
  })

  const filtreActif = () =>
    useAppStore.setState((state) => ({
      filters: { ...state.filters, activeFilters: ['selectedMois'], selectedMois: 3 },
    }))

  it('portee absente → message rendu tel quel, aucun suffixe (non-régression des 17 autres sites)', () => {
    filtreActif()
    render(
      <ComparisonScaleProvider>
        <NoDataAnimation message="Aucune donnée disponible" />
      </ComparisonScaleProvider>
    )
    expect(screen.getByText('Aucune donnée disponible')).toBeTruthy()
  })

  it('portee=territoire HORS comparaison → « pour ce territoire » (byte-identique à avant B2)', () => {
    filtreActif()
    render(<NoDataAnimation message="Aucune donnée d'accumulation disponible" portee="territoire" />)
    expect(screen.getByText("Aucune donnée d'accumulation disponible pour ce territoire")).toBeTruthy()
  })

  it('portee=territoire EN comparaison SANS filtre actif → « pour ce territoire » (le vide est bien territorial)', () => {
    render(
      <ComparisonScaleProvider>
        <NoDataAnimation message="Aucune donnée d'accumulation disponible" portee="territoire" />
      </ComparisonScaleProvider>
    )
    expect(screen.getByText("Aucune donnée d'accumulation disponible pour ce territoire")).toBeTruthy()
  })

  it('portee=territoire EN comparaison AVEC filtre actif → « pour ce filtre », et plus jamais « ce territoire »', () => {
    filtreActif()
    render(
      <ComparisonScaleProvider>
        <NoDataAnimation message="Aucune donnée d'accumulation disponible" portee="territoire" />
      </ComparisonScaleProvider>
    )
    expect(screen.getByText("Aucune donnée d'accumulation disponible pour ce filtre")).toBeTruthy()
    expect(screen.queryByText(/ce territoire/)).toBeNull()
  })

  it('portee=territoire EN comparaison AVEC filtre actif → CTA offert sans opt-in explicite', () => {
    filtreActif()
    render(
      <ComparisonScaleProvider>
        <NoDataAnimation message="Aucune donnée d'accumulation disponible" portee="territoire" />
      </ComparisonScaleProvider>
    )
    expect(screen.getByRole('button', { name: /Réinitialiser les filtres/i })).toBeTruthy()
  })

  it('portee=territoire HORS comparaison AVEC filtre actif → PAS de CTA (store territoire ≠ store fiche)', () => {
    filtreActif()
    render(<NoDataAnimation message="Aucune donnée d'accumulation disponible" portee="territoire" />)
    expect(screen.queryByRole('button', { name: /Réinitialiser les filtres/i })).toBeNull()
  })
})
