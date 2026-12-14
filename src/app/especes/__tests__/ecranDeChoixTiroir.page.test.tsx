// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-4 : le tiroir du menu Espèce est une FEUILLE qui ouvre des écrans de
 * choix (AC3, AC6 pour le pied, D6, D7). Story backlog-bandeau-7 (D7-7) : le tiroir est le menu de
 * la page ; les filtres ont leur écran (« Modifier les filtres »), et les écrans de choix s'ouvrent
 * au NIVEAU 3 (menu, puis « Filtres », puis l'écran de choix), dans le même `FocusLock`. Câblage page seulement : `FiltresPanel` est remplacé par
 * une ligne de choix RÉELLE qui reçoit `compteEspeces` ; les lignes réelles du panneau sont
 * couvertes par `src/components/especes/__tests__/FiltresPanel.lignes.test.tsx`.
 *
 * Mocks repris de `EspecesPageClient.test.tsx` (mêmes stubs, même catalogue de trois espèces).
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, act, fireEvent, within } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { useAppStore } from '@/store/useAppStore'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: null,
  regne: 'Animalia', phylum: null, classe: null, ordre: null, famille: 'Falconidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const FIXTURE: EspeceCatalogue[] = [{ ...base, cd_ref: 1 }, { ...base, cd_ref: 2 }, { ...base, cd_ref: 3 }]

// `docs/accessibility.md` §6 : un mock qui se compte, pour prouver UN SEUL `FocusLock`.
vi.mock('react-focus-lock', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="focus-lock">{children}</div>,
}))
vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
vi.mock('@/components/especes/FiltresOverlay', () => ({ default: () => <div data-testid="filtres-overlay" /> }))
vi.mock('@/components/especes/Zone5Especes', () => ({ default: () => <div data-testid="zone5" /> }))
vi.mock('@/components/especes/PanneauDescription', () => ({ default: () => <div data-testid="panneau-description" /> }))
vi.mock('@/components/dashboards/TreeTaxonomique', () => ({ default: () => <div data-testid="tree" /> }))
vi.mock('@/hooks/useCatalogueEspeces', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useCatalogueEspeces')>('@/hooks/useCatalogueEspeces')
  return {
    ...actual,
    useCatalogueEspeces: () => ({
      catalogue: FIXTURE,
      loading: false,
      error: null,
      facet: (f: Parameters<typeof actual.facetCatalogue>[1]) => actual.facetCatalogue(FIXTURE, f),
    }),
  }
})
// Le panneau, réduit à UNE ligne de choix réelle (coches, multiple) qui reçoit le pied de la page.
vi.mock('@/components/especes/FiltresPanel', async () => {
  const { useState } = await vi.importActual<typeof import('react')>('react')
  const { default: LigneDeChoix } = await vi.importActual<typeof import('@/components/filters/LigneDeChoix')>('@/components/filters/LigneDeChoix')
  const { sourceListeFermee } = await vi.importActual<typeof import('@/lib/filters/ecranDeChoix')>('@/lib/filters/ecranDeChoix')
  return {
    default: function PanneauSonde({ compteEspeces }: { compteEspeces?: string | null }) {
      const [valeurs, setValeurs] = useState<string[]>([])
      return (
        <div data-testid="filtres-panel">
          <LigneDeChoix
            titre="Mois"
            valeur={valeurs.length === 0 ? 'Tous' : valeurs.join(', ')}
            recherche={false}
            compteEspeces={compteEspeces}
            source={sourceListeFermee({
              options: [{ value: '1', label: 'Janvier' }, { value: '2', label: 'Février' }],
              valeurs,
              onChoisir: (v) => setValeurs((vs) => (vs.includes(v) ? vs.filter((x) => x !== v) : [...vs, v])),
              multiple: true,
            })}
          />
        </div>
      )
    },
  }
})

import EspecesPageClient from '../EspecesPageClient'

const SEO = { title: 'Observatoire', subtitle: 'Espèces' }
const tiroir = () => document.getElementById('especes-mobile-drawer') as HTMLElement
const ouvrirTiroirEtFiltres = () => {
  act(() => fireEvent.click(screen.getByRole('button', { name: /^Menu de la page/ })))
  // Le focus d'abord : l'écran rend le focus au contrôle actif à son ouverture (jsdom ne
  // focalise pas un bouton au clic).
  act(() => {
    const modifier = within(tiroir()).getByTestId('menu-filtres-modifier')
    modifier.focus()
    fireEvent.click(modifier)
  })
}
/** L'écran « Filtres » (niveau 2) et son premier niveau imbriqué, inerte sous un écran de choix. */
const ecranFiltres = () => screen.queryByTestId('menu-filtres-ecran')
const niveau2 = () => within(ecranFiltres()!).getByTestId('feuille-premier-niveau')
const ligneMois = () => within(tiroir()).getByRole('button', { name: /^Mois :/ })
const ecran = () => screen.queryByTestId('ecran-de-choix')

beforeEach(() => {
  act(() => useAppStore.getState().clearFilters())
  window.history.replaceState(null, '', '/especes')
})

describe('le tiroir est une feuille (AC3, D2, D8)', () => {
  it('l’écran s’ouvre DANS le tiroir et dans son unique `FocusLock` ; le menu reste monté, inerte', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    ouvrirTiroirEtFiltres()
    expect(screen.getAllByTestId('focus-lock')).toHaveLength(1)
    act(() => fireEvent.click(ligneMois()))
    expect(ecran()).not.toBeNull()
    expect(tiroir().contains(ecran())).toBe(true)
    expect(screen.getAllByTestId('focus-lock')).toHaveLength(1)
    expect(screen.getAllByTestId('focus-lock')[0].contains(ecran())).toBe(true)
    // Niveau 3 : l'écran « Filtres » reste monté dessous, inerte, sa ligne toujours là (D8).
    expect(niveau2().hasAttribute('inert')).toBe(true)
    expect(within(ecranFiltres()!).getByTestId('filtres-panel')).toBeTruthy()
  })
})

describe('Escape dépile d’abord (AC3, D6)', () => {
  it('un niveau par appui : l’écran de choix (focus sur la ligne), puis « Filtres », puis le menu', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    ouvrirTiroirEtFiltres()
    act(() => fireEvent.click(ligneMois()))
    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    expect(ecran()).toBeNull()
    expect(ecranFiltres()).not.toBeNull()
    expect(niveau2().hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(ligneMois())
    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    expect(ecranFiltres()).toBeNull()
    expect(tiroir()).not.toBeNull()
    expect(document.activeElement).toBe(within(tiroir()).getByTestId('menu-filtres-modifier'))
    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    expect(document.getElementById('especes-mobile-drawer')).toBeNull()
  })

  it('un re-rendu de la page, écran ouvert, ne casse pas la pile : Escape revient toujours au menu', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    ouvrirTiroirEtFiltres()
    act(() => fireEvent.click(ligneMois()))
    act(() => fireEvent.click(within(ecran()!).getByRole('option', { name: /Janvier/ })))
    act(() => useAppStore.getState().setFilter('selectedRegne', 'Animalia'))
    expect(ecran()).not.toBeNull()
    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    expect(ecran()).toBeNull()
    expect(ecranFiltres()).not.toBeNull()
  })
})

describe('le pied dit le chiffre de l’en-tête (AC6, D7)', () => {
  it('« Retour · 3 espèces », le nombre de la cellule « Espèces »', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    ouvrirTiroirEtFiltres()
    act(() => fireEvent.click(ligneMois()))
    expect(within(ecran()!).getByRole('button', { name: 'Retour · 3 espèces' })).toBeTruthy()
    // Toujours aucun bouton en dégradé dans le tiroir, écran ouvert (backlog-smartphone-2, AC3).
    expect(tiroir().querySelector('button.bg-gradient-primary')).toBeNull()
  })

  it('il suit l’en-tête : un filtre qui ne garde aucune espèce donne « 0 espèce », jamais un défaut', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    act(() => useAppStore.getState().setFilter('selectedClasse', 'Aves'))
    ouvrirTiroirEtFiltres()
    act(() => fireEvent.click(ligneMois()))
    expect(within(ecran()!).getByRole('button', { name: 'Retour · 0 espèce' })).toBeTruthy()
  })
})
