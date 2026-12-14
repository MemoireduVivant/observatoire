// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-instances-gbif-5a-bloc-provenance` — S5 (`/especes`, bureau et étroit).
 * Montage repris de `EspecesPageClient.test.tsx`. Les deux branches sont dans le DOM.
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
const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1 }, { ...base, cd_ref: 2 }, { ...base, cd_ref: 3 },
]

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
// Story prep-postepic10-13 — la card « Filtres » a été remplacée par l'overlay-dialog
// (desktop, trigger entonnoir) + `FiltresPanel` (contenu partagé, drawer mobile). On
// stub les deux pour isoler le câblage page (leur comportement est testé séparément).
// Le stub FORWARDE `onClearAll` (bouton poubelle) : le câblage page de ce handler
// est un contrat testé ici (le rendu du bouton lui-même est couvert par
// `FiltresOverlay.test.tsx`). Un stub qui l'avale laisserait passer une régression muette.
vi.mock('@/components/especes/FiltresOverlay', () => ({
  default: ({ count, onClearAll }: { count: number; onClearAll?: () => void }) => (
    <div data-testid="filtres-overlay" data-count={count}>
      <button type="button" onClick={onClearAll}>
        Vider tous les filtres
      </button>
    </div>
  ),
}))
vi.mock('@/components/especes/FiltresPanel', () => ({ default: () => <div data-testid="filtres-panel" /> }))
vi.mock('@/components/especes/Zone5Especes', () => ({ default: () => <div data-testid="zone5" /> }))
// Story prep-postepic10-12 — stub du panneau Description (comme Zone5/Zone6/arbre) :
// ce test porte sur le câblage page (fil d'Ariane, KPI), pas sur le panneau, et son
// mock évite un fetch `/description` réel (rejet async polluant la suite).
vi.mock('@/components/especes/PanneauDescription', () => ({ default: () => <div data-testid="panneau-description" /> }))
vi.mock('@/components/dashboards/TreeTaxonomique', () => ({
  default: ({ treeSource }: { treeSource: { observedCdRefs: ReadonlySet<string> } }) => (
    <div data-testid="tree" data-tree-size={treeSource.observedCdRefs.size} />
  ),
}))
// `facet` réel (importActual) → la dérivation KPI réagit vraiment aux filtres taxo.
vi.mock('@/hooks/useCatalogueEspeces', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useCatalogueEspeces')>(
    '@/hooks/useCatalogueEspeces'
  )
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

import EspecesPageClient from '../EspecesPageClient'
import { ProvenanceProvider } from '@/components/ProvenanceProvider'
import { resolveProvenance, type Provenance } from '@/lib/provenance'

const SEO = { title: 'Observatoire', subtitle: 'Espèces' }

beforeEach(() => {
  act(() => useAppStore.getState().clearFilters())
})

function monter(provenance: Provenance | null) {
  return render(
    <ProvenanceProvider valeur={provenance}>
      <EspecesPageClient seoConfigEspece={SEO} />
    </ProvenanceProvider>,
  )
}

const lignes = () => screen.queryAllByTestId('provenance-ligne')
const PROV = resolveProvenance({ source: 'GBIF', qualificatif_especes: 'tous règnes' })

describe('/especes — provenance (S5)', () => {
  it('AC1 — sans provenance : aucune ligne, aucun qualificatif', () => {
    monter(null)
    expect(lignes()).toHaveLength(0)
    expect(screen.queryByText(/tous règnes/)).toBeNull()
  })

  // Story backlog-mobile-1 (D10, AC11) — la ligne étroite a quitté l'en-tête pour le tiroir ;
  // backlog-mobile-10 (D1, D2) l'en retire : le gabarit étroit n'en a plus aucune.
  it('AC2/AC6 — bureau : qualificatif sous « Espèces » ; tiroir ouvert : aucune ligne', () => {
    monter(PROV)
    expect(lignes()).toHaveLength(1)
    expect(screen.getByText('tous règnes')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Menu de la page/ }))
    expect(lignes()).toHaveLength(1)
    const tiroir = document.getElementById('especes-mobile-drawer') as HTMLElement
    expect(tiroir).not.toBeNull()
    expect(within(tiroir).queryAllByTestId('provenance-ligne')).toHaveLength(0)
    expect(within(tiroir).queryByRole('button', { name: 'À propos des données' })).toBeNull()
  })
})
