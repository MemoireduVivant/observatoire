// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtres-especes-4 : **intégration page** des champs à suggestions. Le panneau Filtres
 * RÉEL (overlay du gabarit large) : poser une valeur par un champ de rang réécrit l'adresse
 * (story 1), sa pilule × la rend nue, et le règne à valeur unique n'a pas de champ (AC4).
 *
 * Harnais de `filtresAccueilUrl.page.test.tsx`, sans les sondes de l'overlay et du panneau.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, act, fireEvent, within } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { RepresentationProps, SupraCoord } from '@/components/dashboards/representations/types'
import { useTreeViewSignals } from '@/components/dashboards/representations/TreeViewSignalsContext'
import { useAppStore } from '@/store/useAppStore'
import { _viderCachesDerivation } from '@/lib/especes/catalogueDerivation'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux',
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, cd_ref_sp: 1, nb_obs: 7 } as EspeceCatalogue,
  { ...base, cd_ref: 2, cd_ref_sp: 2, nb_obs: 5, ordre: 'Accipitriformes', famille: 'Accipitridae' } as EspeceCatalogue,
  {
    ...base, cd_ref: 3, cd_ref_sp: 3, nb_obs: 100, group2_inpn: 'Insectes',
    phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae',
  } as EspeceCatalogue,
]

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
vi.mock('@/components/especes/Zone5Especes', () => ({
  default: ({ fromHref }: { fromHref?: string }) => <div data-testid="zone5" data-from={fromHref ?? ''} />,
}))
vi.mock('@/components/especes/PanneauDescription', () => ({
  default: ({ fromHref }: { fromHref?: string }) => <div data-testid="panneau-description" data-from={fromHref ?? ''} />,
}))
vi.mock('@/components/dashboards/TreeTaxonomique', () => ({ default: () => <div data-testid="tree" /> }))
vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))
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

const c = (rang: SupraCoord['rang'], lbNom: string): SupraCoord => ({ kind: 'supra', rang, lbNom })
const CIBLES: Record<string, SupraCoord> = { Aves: c('classe', 'Aves'), Insecta: c('classe', 'Insecta') }

function Sonde({ onFilterNode }: RepresentationProps) {
  const { onZoomNode } = useTreeViewSignals()
  return (
    <div data-testid="sonde">
      {Object.entries(CIBLES).map(([k, coord]) => (
        <React.Fragment key={k}>
          <button type="button" onClick={() => onFilterNode(coord)}>{`clic:${k}`}</button>
          <button type="button" onClick={() => onZoomNode(coord)}>{`zoom:${k}`}</button>
        </React.Fragment>
      ))}
    </div>
  )
}
vi.mock('@/components/dashboards/representations/IcicleRepresentation', () => ({ default: Sonde }))
vi.mock('@/components/dashboards/representations/SunburstRepresentation', () => ({ default: Sonde }))

import EspecesPageClient from '../EspecesPageClient'

const SEO = { title: 'Observatoire', subtitle: 'Espèces' }
const page = () => (
  <EspecesPageClient
    seoConfigEspece={SEO}
    reprInitial="icicle"
    reprConfig={{ available: ['icicle', 'sunburst', 'table'], default: 'icicle' }}
  />
)
const adresse = () => new URL(window.location.href)

beforeEach(() => {
  _viderCachesDerivation()
  act(() => {
    useAppStore.getState().clearFilters()
    useAppStore.getState().setActiveNode(null)
  })
  window.history.replaceState({ __NA: true }, '', '/especes')
})

function ouvrirPanneau() {
  fireEvent.click(screen.getAllByRole('button', { name: /^Filtres —/ })[0])
  return screen.getByRole('dialog', { name: 'Filtres taxonomiques' })
}

describe('champs à suggestions dans le panneau Filtres réel', () => {
  it('poser une famille par la saisie réécrit l’adresse ; sa pilule × la rend nue', () => {
    render(page())
    const panneau = ouvrirPanneau()
    const champ = within(panneau).getByRole('combobox', { name: 'Toutes les familles' })
    fireEvent.click(champ)
    fireEvent.change(champ, { target: { value: 'turd' } })
    const listbox = within(panneau).getByRole('listbox', { name: 'Toutes les familles' })
    fireEvent.click(within(listbox).getByRole('option', { name: /Turdidés/ }))
    expect(useAppStore.getState().filters.selectedFamille).toBe('Turdidae')
    expect(adresse().searchParams.getAll('famille')).toEqual(['Turdidae'])

    fireEvent.click(within(panneau).getByRole('button', { name: 'Retirer Turdidés' }))
    expect(useAppStore.getState().filters.selectedFamille).toBeNull()
    expect(adresse().searchParams.has('famille')).toBe(false)
  })

  it('AC4 : le règne, seul au catalogue, n’a pas de champ dans le panneau', () => {
    render(page())
    const panneau = ouvrirPanneau()
    expect(within(panneau).queryByRole('combobox', { name: 'Tous les règnes' })).toBeNull()
    expect(within(panneau).getByRole('combobox', { name: 'Toutes les classes' })).toBeInTheDocument()
  })
})
