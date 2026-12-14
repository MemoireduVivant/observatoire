// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-smartphone-9`. **Intégration page** : sur le site ÉTROIT de `/especes`, le menu
 * Représentation s'ouvre dans la carte de la vue (`RepresentationCalque`), la vue reste montée
 * derrière, `inert` (AC2), et toucher une tuile applique et ferme (AC3).
 *
 * Les représentations sont remplacées par une SONDE à état : un compteur local (le zoom, la racine
 * explorée d'une vraie vue) et un identifiant tiré au montage. Si la vue était remontée par
 * l'ouverture du calque, l'un ou l'autre changerait.
 *
 * ⚠️ jsdom ne fait aucune mise en page : la boîte du calque (AC1) et le zoom réel se prouvent en
 * E2E (`e2e/mobile/representation-calque-backlog-smartphone-9.spec.ts`).
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, act, fireEvent, within } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { useAppStore } from '@/store/useAppStore'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: null,
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const FIXTURE: EspeceCatalogue[] = [{ ...base, cd_ref: 1, cd_ref_sp: 1 } as EspeceCatalogue]

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
vi.mock('@/components/especes/FiltresOverlay', () => ({ default: () => <div data-testid="filtres-overlay" /> }))
vi.mock('@/components/especes/FiltresPanel', () => ({ default: () => <div data-testid="filtres-panel" /> }))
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

/** Sonde à état : `data-zoom` (état local) et `data-montage` (tiré une fois par montage). */
function sonde(nom: string) {
  return function Sonde() {
    const [zoom, setZoom] = React.useState(1)
    const [montage] = React.useState(() => Math.random().toString(36).slice(2))
    return (
      <div data-testid={`sonde-${nom}`} data-zoom={zoom} data-montage={montage}>
        <button type="button" onClick={() => setZoom((z) => z + 1)}>{`zoomer:${nom}`}</button>
      </div>
    )
  }
}
vi.mock('@/components/dashboards/representations/IcicleRepresentation', () => ({ default: sonde('icicle') }))
vi.mock('@/components/dashboards/representations/SunburstRepresentation', () => ({ default: sonde('sunburst') }))

import EspecesPageClient from '../EspecesPageClient'

const SEO = { title: 'Observatoire', subtitle: 'Espèces' }

function monter() {
  return render(
    <EspecesPageClient
      seoConfigEspece={SEO}
      reprInitial="icicle"
      reprConfig={{ available: ['icicle', 'sunburst', 'table'], default: 'icicle' }}
    />,
  )
}

/** Les deux sites sont montés (F3) : le large d'abord, l'étroit ensuite, dans l'ordre du DOM. */
const boutonEtroit = () => screen.getAllByRole('button', { name: /^Représentation —/ })[1]
const vueEtroite = () => document.querySelectorAll<HTMLElement>('[data-vue-representation]')[0]
const sondeEtroite = () => within(vueEtroite()).getByTestId('sonde-icicle')

beforeEach(() => {
  act(() => {
    useAppStore.getState().clearFilters()
    useAppStore.getState().setActiveNode(null)
  })
  window.history.replaceState({}, '', '/especes')
})

describe('site étroit : le menu Représentation dans la carte de la vue', () => {
  it('l’enveloppe de la vue n’existe que sur le site étroit ; le site large est inchangé', () => {
    monter()
    expect(document.querySelectorAll('[data-vue-representation]')).toHaveLength(1)
    // Le site large garde son panneau flottant modal (AC6).
    act(() => { fireEvent.click(screen.getAllByRole('button', { name: /^Représentation —/ })[0]) })
    expect(screen.getByRole('dialog', { name: 'Représentation' })).toHaveAttribute('aria-modal', 'true')
  })

  it('AC1 · ouvert, le calque est dans la carte de la vue, à côté de la vue, non modal', () => {
    monter()
    act(() => { fireEvent.click(boutonEtroit()) })
    const calque = document.getElementById('especes-representation-calque')!
    expect(calque).not.toBeNull()
    expect(calque).not.toHaveAttribute('aria-modal')
    expect(calque.parentElement).toBe(vueEtroite().parentElement)
    expect(boutonEtroit()).toHaveAttribute('aria-controls', 'especes-representation-calque')
    expect(boutonEtroit()).toHaveAttribute('aria-expanded', 'true')
  })

  it('AC2 · la vue porte `inert` pendant l’ouverture, et n’est pas remontée par une ouverture sans choix', () => {
    monter()
    act(() => { fireEvent.click(within(vueEtroite()).getByText('zoomer:icicle')) })
    const avant = { zoom: sondeEtroite().dataset.zoom, montage: sondeEtroite().dataset.montage, noeud: sondeEtroite() }
    expect(avant.zoom).toBe('2')
    expect(vueEtroite()).not.toHaveAttribute('inert')

    act(() => { fireEvent.click(boutonEtroit()) })
    expect(vueEtroite()).toHaveAttribute('inert')

    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Fermer le choix de représentation' })) })
    expect(document.getElementById('especes-representation-calque')).toBeNull()
    expect(vueEtroite()).not.toHaveAttribute('inert')
    expect(sondeEtroite()).toBe(avant.noeud)
    expect(sondeEtroite().dataset.zoom).toBe('2')
    expect(sondeEtroite().dataset.montage).toBe(avant.montage)
  })

  it('AC3 · toucher une tuile : `?repr` change, la vue change, le calque ferme, le focus revient, l’annonce suit', () => {
    monter()
    act(() => { fireEvent.click(boutonEtroit()) })
    const calque = document.getElementById('especes-representation-calque')!
    act(() => { fireEvent.click(within(calque).getByRole('radio', { name: /Rayonner/ })) })

    expect(new URL(window.location.href).searchParams.get('repr')).toBe('sunburst')
    expect(within(vueEtroite()).getByTestId('sonde-sunburst')).toBeInTheDocument()
    expect(document.getElementById('especes-representation-calque')).toBeNull()
    expect(vueEtroite()).not.toHaveAttribute('inert')
    expect(document.activeElement).toBe(boutonEtroit())
    const annonces = screen.getAllByRole('status').map((s) => s.textContent)
    expect(annonces).toContain('Représentation : Rayonnement')
  })

  it('AC3 · revenir à la valeur par défaut retire `?repr` (URL propre)', () => {
    monter()
    act(() => { fireEvent.click(boutonEtroit()) })
    act(() => { fireEvent.click(within(document.getElementById('especes-representation-calque')!).getByRole('radio', { name: /Rayonner/ })) })
    act(() => { fireEvent.click(boutonEtroit()) })
    act(() => { fireEvent.click(within(document.getElementById('especes-representation-calque')!).getByRole('radio', { name: /Comparer/ })) })
    expect(new URL(window.location.href).searchParams.has('repr')).toBe(false)
  })
})
