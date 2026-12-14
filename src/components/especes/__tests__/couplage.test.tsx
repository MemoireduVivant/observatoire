// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests d'intégration — couplage arbre ↔ chip ↔ nœud actif (Story 10-8 + prep-postepic10-9).
 *
 * Rend `EspecesPageClient` avec ses enfants lourds mockés (AxeSwitch / arbre Nivo /
 * Zone5 / zone 6) pour isoler la LOGIQUE DE COUPLAGE du parent. Depuis 10-9, la card
 * mise en avant lit le NŒUD ACTIF UNIQUE du store (`activeNode`), alimenté
 * indifféremment par l'arbre (rang supra) ou la liste (rang `'espece'`) :
 *  - clic nœud arbre → chip (`setTaxoFocus`/`applyFilterEvent`) + `activeNode` taxon
 *    (KPI dérivés du catalogue via `deriveTaxonKpi`) ;
 *  - **C1** : la `treeSource` (donc la structure de l'arbre) ne se réduit PAS ;
 *  - retrait du chip → `activeNode` taxon fermé (si correspondant) ;
 *  - promotion espèce → REMPLACE le taxon par l'espèce (mémoire unique), chips intacts.
 *
 * L'arbre mocké reproduit le comportement 10-7 : un clic pose le chip
 * (`applyFilterEvent`) ET émet `onNodeSelect({rang,lbNom,cdRef})`. La Zone5 mockée lit
 * `activeNode` du store et expose un bouton « promote-espece » (écriture liste).
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { useAppStore } from '@/store/useAppStore'

const base: Omit<EspeceCatalogue, 'cd_ref' | 'famille' | 'nb_obs'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: null,
  regne: 'Animalia', phylum: null, classe: 'Aves', ordre: null,
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_communes: 1,
}

const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, famille: 'Falconidae', nb_obs: 5000 },
  { ...base, cd_ref: 2, famille: 'Falconidae', nb_obs: 1200 },
  { ...base, cd_ref: 3, famille: 'Paridae', nb_obs: 100 },
]

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
// Story prep-postepic10-13 — overlay « Filtres » (desktop) + FiltresPanel (drawer) stubés.
vi.mock('@/components/especes/FiltresOverlay', () => ({ default: () => <div data-testid="filtres-overlay" /> }))
vi.mock('@/components/especes/FiltresPanel', () => ({ default: () => <div data-testid="filtres-panel" /> }))
// Story prep-postepic10-12 — stub du panneau Description (évite un fetch `/description`
// réel : ce test cible le couplage arbre↔card, pas le panneau).
vi.mock('@/components/especes/PanneauDescription', () => ({ default: () => <div data-testid="panneau-description" /> }))

// ⚠️ Module RÉEL préservé (story B3) : `facetPartage` / `optionsMenusPartage` importent
// `facetCatalogue` d'ici. Un stub total le rendrait `undefined` au rendu.
vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return {
    ...actual,
    useCatalogueEspeces: () => ({ catalogue: FIXTURE, loading: false, error: null, facet: () => FIXTURE }),
  }
})

// Arbre mocké = comportement 10-7 : clic ⇒ chip (applyFilterEvent) + onNodeSelect.
vi.mock('@/components/dashboards/TreeTaxonomique', () => ({
  default: ({ treeSource, onNodeSelect }: {
    treeSource: { observedCdRefs: ReadonlySet<string> }
    onNodeSelect?: (s: { rang: string; lbNom: string; cdRef: number | null }) => void
  }) => (
    <button
      data-testid="tree-node"
      data-tree-size={treeSource.observedCdRefs.size}
      onClick={() => {
        useAppStore.getState().applyFilterEvent({ filterKey: 'selectedFamille', value: 'Falconidae', source: 'TreeTaxonomique' })
        onNodeSelect?.({ rang: 'famille', lbNom: 'Falconidae', cdRef: 123 })
      }}
    >
      tree-node
    </button>
  ),
}))

// Zone5 mockée : lit le NŒUD ACTIF du store (10-9) et expose une écriture liste
// (« promote-espece » → pose une espèce active). Plus de props de couplage.
vi.mock('@/components/especes/Zone5Especes', () => {
  function MockZone5() {
    const activeNode = useAppStore((s) => s.activeNode)
    const setActiveNode = useAppStore((s) => s.setActiveNode)
    const especeFixture: EspeceCatalogue = { ...base, cd_ref: 1, famille: 'Falconidae', nb_obs: 5000 }
    return (
      <div>
        {activeNode && activeNode.rang !== 'espece' ? (
          <div data-testid="promoted">{`${activeNode.nom}|${activeNode.nbEspeces}|${activeNode.nbObs}|${activeNode.cdRef}`}</div>
        ) : activeNode && activeNode.rang === 'espece' ? (
          <div data-testid="promoted-espece">{activeNode.cdRef}</div>
        ) : (
          <div data-testid="no-promoted" />
        )}
        <button
          onClick={() =>
            setActiveNode({ rang: 'espece', cdRef: especeFixture.cd_ref, nom: 'Espèce', espece: especeFixture })
          }
        >
          promote-espece
        </button>
        <button onClick={() => setActiveNode(null)}>close-taxon</button>
      </div>
    )
  }
  return { default: MockZone5 }
})

import EspecesPageClient, { deriveTaxonKpi } from '@/app/especes/EspecesPageClient'

const SEO = { title: 'Observatoire', subtitle: 'Espèces' }

beforeEach(() => {
  act(() => {
    useAppStore.getState().clearFilters()
    useAppStore.getState().setActiveNode(null)
  })
})

describe('deriveTaxonKpi (AC3 — KPI dérivés du catalogue)', () => {
  it('somme les obs et compte les espèces du rang', () => {
    expect(deriveTaxonKpi(FIXTURE, 'famille', 'Falconidae')).toEqual({ nbObs: 6200, nbEspeces: 2 })
    expect(deriveTaxonKpi(FIXTURE, 'famille', 'Paridae')).toEqual({ nbObs: 100, nbEspeces: 1 })
  })
})

describe('Couplage D5 — clic nœud arbre (AC3)', () => {
  it('pose un chip ET promeut la card mise en avant taxon (KPI catalogue)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    fireEvent.click(screen.getAllByTestId('tree-node')[0])
    // (1) chip de filtre posé
    expect(useAppStore.getState().filters.selectedFamille).toBe('Falconidae')
    // (2) card mise en avant taxon promue, KPI = deriveTaxonKpi
    expect(screen.getByTestId('promoted').textContent).toBe('Falconidae|2|6200|123')
  })

  it('C1 — la structure de l’arbre (treeSource) ne se réduit PAS', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    const sizeBefore = screen.getAllByTestId('tree-node')[0].getAttribute('data-tree-size')
    fireEvent.click(screen.getAllByTestId('tree-node')[0])
    const sizeAfter = screen.getAllByTestId('tree-node')[0].getAttribute('data-tree-size')
    expect(sizeBefore).toBe('3')
    expect(sizeAfter).toBe('3')
  })
})

describe('Couplage D5 — retrait & promotion espèce (AC2/AC4)', () => {
  it('le retrait du chip correspondant ferme la card mise en avant taxon', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    fireEvent.click(screen.getAllByTestId('tree-node')[0])
    expect(screen.getByTestId('promoted')).toBeInTheDocument()
    act(() => useAppStore.getState().removeFilter('selectedFamille'))
    expect(screen.getByTestId('no-promoted')).toBeInTheDocument()
  })

  it('promotion espèce REMPLACE le taxon (mémoire unique) SANS toucher les chips (§6.4)', () => {
    render(<EspecesPageClient seoConfigEspece={SEO} />)
    fireEvent.click(screen.getAllByTestId('tree-node')[0])
    expect(screen.getByTestId('promoted')).toBeInTheDocument()
    fireEvent.click(screen.getByText('promote-espece'))
    // Le taxon n'est plus la card active : l'espèce a pris sa place (un seul activeNode)…
    expect(screen.queryByTestId('promoted')).toBeNull()
    expect(screen.getByTestId('promoted-espece')).toBeInTheDocument()
    expect(useAppStore.getState().activeNode?.rang).toBe('espece')
    // …mais le chip reste (promotion espèce = inchangée côté chips, UX-A)
    expect(useAppStore.getState().filters.selectedFamille).toBe('Falconidae')
  })
})
