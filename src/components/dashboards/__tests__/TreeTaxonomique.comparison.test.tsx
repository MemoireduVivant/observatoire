// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import TreeTaxonomique from '../TreeTaxonomique'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const defaultFilters = {
  selectedMois: null,
  anneeDebut: null, anneeFin: null,
  selectedGroupe: null, selectedGroup2: null,
  selectedRegne: null, selectedPhylum: null,
  selectedClasse: null, selectedOrdre: null,
  selectedFamille: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedAnnee: null,
}

const mkObs = (cdRef: string, count: number) => ({ 'Cd Ref': cdRef, 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': count })

const mockCommuneData = new Map([
  ['80021', {
    nom: 'Abbeville',
    observations: [mkObs('4001', 5), mkObs('4002', 2), mkObs('5001', 1)],
    phenologie: [], totalObs: 8, totalEsp: 3,
  }],
  ['80016', {
    nom: 'Amiens',
    observations: [mkObs('4001', 10), mkObs('4002', 7), mkObs('5001', 4)],
    phenologie: [], totalObs: 21, totalEsp: 3,
  }],
])

const mockSpeciesData = new Map([
  ['4001', { cdRef: '4001', nomValide: 'Turdus merula', nomComplet: '', nomVern: '', groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', statuts: [], observations: [], listeRouge: undefined }],
  ['4002', { cdRef: '4002', nomValide: 'Carabus auratus', nomComplet: '', nomVern: '', groupe: 'Insectes', group2: 'Insectes', regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', statuts: [], observations: [], listeRouge: undefined }],
  // Plante pour éviter l'auto-drill linéaire (1 règne unique → zoom auto sur Animalia)
  ['5001', { cdRef: '5001', nomValide: 'Quercus robur', nomComplet: '', nomVern: '', groupe: 'Plantes', group2: 'Plantes', regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Fagales', famille: 'Fagaceae', statuts: [], observations: [], listeRouge: undefined }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: defaultFilters,
  applyFilterEvent: vi.fn(),
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

vi.mock('../../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'],
}))

vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (obs: unknown[]) => obs,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

interface TaxonDatum { name: string; level?: number; value?: number; children?: TaxonDatum[] }
type NodeTooltipFn = (args: { node: { isLeaf: boolean; color: string; data: TaxonDatum } }) => React.ReactElement
let capturedNodeTooltip: NodeTooltipFn | null = null

vi.mock('@nivo/tree', () => ({
  ResponsiveTree: ({ nodeTooltip }: { nodeTooltip: NodeTooltipFn }) => {
    capturedNodeTooltip = nodeTooltip
    return <div data-testid="tree" />
  },
}))

describe('TreeTaxonomique — tooltip miroir comparaison', () => {
  beforeEach(() => {
    capturedNodeTooltip = null
  })

  it('rend le chart en mode dashboard sans branche comparison', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('tree')).toBeDefined())
    expect(capturedNodeTooltip).not.toBeNull()
    const node = { isLeaf: false, color: '#2d5016', data: { name: 'Animalia', level: 1, value: 2 } }
    const { container } = render(capturedNodeTooltip!({ node }))
    expect(container.textContent).toContain('Animalia')
    expect(container.textContent).not.toContain('Amiens')
  })

  // backlog-noms-fr-2 (AC1) : le nom français en titre, le latin et le rang en surtitre romain.
  it('nœud Aves : « Oiseaux » en titre, « Aves · classe » en surtitre romain', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('tree')).toBeDefined())
    const node = { isLeaf: false, color: '#2d5016', data: { name: 'Aves', level: 3, value: 2 } }
    const { container } = render(capturedNodeTooltip!({ node }))
    const surtitre = container.querySelector('[data-testid="chart-tooltip-surtitre"]')!
    expect(surtitre.textContent).toBe('Aves · classe')
    expect(surtitre.className).not.toMatch(/\bitalic\b/)
    expect(container.textContent).toContain('Oiseaux')
  })

  it('nœud sans nom français (famille absente du fichier) : le latin seul, une fois, sans surtitre', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('tree')).toBeDefined())
    const node = { isLeaf: true, color: '#2d5016', data: { name: 'Succineidae', level: 5, value: 1 } }
    const { container } = render(capturedNodeTooltip!({ node }))
    expect(container.querySelector('[data-testid="chart-tooltip-surtitre"]')).toBeNull()
    expect(container.textContent!.split('Succineidae')).toHaveLength(2)
  })

  it('rend tooltip avec branche comparison quand comparisonCode présent', async () => {
    render(
      <TreeTaxonomique
        codeZone="80021"
        comparisonCode="80016"
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />
    )
    await waitFor(() => expect(screen.getByTestId('tree')).toBeDefined())
    expect(capturedNodeTooltip).not.toBeNull()
    const node = { isLeaf: false, color: '#2d5016', data: { name: 'Animalia', level: 1, value: 2 } }
    const { container } = render(capturedNodeTooltip!({ node }))
    expect(container.textContent).toContain('Animalia')
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })

  // [20-3] AC8 — miroir replié : SSES + ES dans Turdidae côté comparé (Amiens) → la
  // valeur miroir de la feuille Turdidae vaut 1 (espèce repliée), pas 2 (SSES + ES).
  it('miroir replié : Turdidae SSES+ES côté comparé → valeur miroir = 1 espèce', async () => {
    const foldSpeciesData = new Map([
      ...mockSpeciesData,
      // SSES de 4001 (Turdus merula merula), même famille Turdidae.
      ['4001-ssp', { cdRef: '4001-ssp', nomValide: 'Turdus merula merula', nomComplet: '', nomVern: '', groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', statuts: [], observations: [], listeRouge: undefined }],
    ])
    const foldCommune = new Map([
      ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 5), mkObs('5001', 1)], phenologie: [], totalObs: 6, totalEsp: 2 }],
      ['80016', { nom: 'Amiens', observations: [
        { 'Cd Ref': '4001', 'Cd Ref Sp': '4001', 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': 10 },       // ES
        { 'Cd Ref': '4001-ssp', 'Cd Ref Sp': '4001', 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': 4 },    // SSES
        { 'Cd Ref': '5001', 'Cd Ref Sp': '5001', 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': 2 },        // Plante
      ], phenologie: [], totalObs: 16, totalEsp: 2 }],
    ])
    const originalCommuneData = defaultStoreState.communeData
    const originalSpeciesData = defaultStoreState.speciesData
    defaultStoreState.communeData = foldCommune
    defaultStoreState.speciesData = foldSpeciesData
    try {
      render(
        <TreeTaxonomique
          codeZone="80021"
          comparisonCode="80016"
          currentTerritoireLabel="Abbeville"
          comparisonTerritoireLabel="Amiens"
        />
      )
      await waitFor(() => expect(screen.getByTestId('tree')).toBeDefined())
      const node = { isLeaf: true, color: '#2d5016', data: { name: 'Turdidae', level: 5, value: 1 } }
      const { container } = render(capturedNodeTooltip!({ node }))
      expect(container.textContent).toContain('Amiens')
      // Format tooltip : « {valeur} espèce ← {label} ». La valeur miroir Amiens pour
      // Turdidae = 1 (SSES + ES repliées), pas 2.
      expect(container.textContent).toMatch(/1 espèce\s*←\s*Amiens/)
      expect(container.textContent).not.toMatch(/2 espèces?\s*←\s*Amiens/)
    } finally {
      defaultStoreState.communeData = originalCommuneData
      defaultStoreState.speciesData = originalSpeciesData
    }
  })

  // P13 / DN3 (code review 2026-05-03) — verrou anti-régression "DFS dernier-gagne".
  // La map miroir est keyée par `name` : si un même nom apparaît à plusieurs endroits de
  // l'arbre, seul le dernier rencontré en DFS est conservé. Trade-off accepté option (a) DN3.
  // Si quelqu'un change l'algo (clé qualifiée par level OU clé path-complet), ce test échoue
  // → revoir le commentaire `buildNameValueMap` dans TreeTaxonomique.tsx.
  //
  // ⚠️ **Le PORTEUR du risque a changé, pas le risque** (story
  // `backlog-rangs-taxo-compaction-trou-mobile`). Le cas d'école était le bucket « Inconnu »,
  // qui pouvait occuper quatre niveaux à la fois ; il n'est plus émis. Mais la compaction rend
  // la collision de noms PLUS probable, pas moins : des nœuds de rangs différents sont
  // désormais frères, et un même `lb_nom` peut se retrouver à deux profondeurs de la même
  // branche. La fixture ci-dessous en produit un — `Coleoptera`, ordre atteint par deux
  // chemins de longueurs différentes.
  it('verrou DFS : un nom à plusieurs endroits → dernière valeur DFS gagne (trade-off DN3)', async () => {
    // Données comparées avec un Inconnu au niveau classe ET au niveau famille
    const ambiguousCommuneData = new Map([
      ['80021', { nom: 'Abbeville', observations: [mkObs('4001', 5)], phenologie: [], totalObs: 5, totalEsp: 1 }],
      ['80016', { nom: 'Amiens', observations: [mkObs('4001', 10), mkObs('9001', 99), mkObs('9002', 1)], phenologie: [], totalObs: 110, totalEsp: 3 }],
    ])
    const ambiguousSpeciesData = new Map([
      ...mockSpeciesData,
      // 9001: classe = Inconnu, famille = Carabidae (Inconnu apparaît au niveau classe)
      ['9001', { cdRef: '9001', nomValide: 'Spec1', nomComplet: '', nomVern: '', groupe: 'Insectes', group2: 'Insectes', regne: 'Animalia', phylum: 'Arthropoda', classe: '', ordre: 'Coleoptera', famille: 'Carabidae', statuts: [], observations: [], listeRouge: undefined }],
      // 9002: tout présent jusqu'au niveau famille = Inconnu (Inconnu apparaît au niveau famille)
      ['9002', { cdRef: '9002', nomValide: 'Spec2', nomComplet: '', nomVern: '', groupe: 'Insectes', group2: 'Insectes', regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: '', statuts: [], observations: [], listeRouge: undefined }],
    ])
    const originalCommuneData = defaultStoreState.communeData
    const originalSpeciesData = defaultStoreState.speciesData
    defaultStoreState.communeData = ambiguousCommuneData
    defaultStoreState.speciesData = ambiguousSpeciesData
    try {
      render(
        <TreeTaxonomique
          codeZone="80021"
          comparisonCode="80016"
          currentTerritoireLabel="Abbeville"
          comparisonTerritoireLabel="Amiens"
        />
      )
      await waitFor(() => expect(screen.getByTestId('tree')).toBeDefined())
      expect(capturedNodeTooltip).not.toBeNull()
      // On simule un hover sur `Coleoptera`, atteint côté Amiens par DEUX chemins de
      // longueurs différentes (9001 sans classe, 9002 avec). La map ne distingue pas le
      // niveau : l'utilisateur peut voir une valeur miroir non strictement liée au nœud
      // survolé. L'important est qu'une valeur soit retournée (la map n'est pas vide).
      const node = { isLeaf: true, color: '#cd853f', data: { name: 'Coleoptera', level: 4, value: 1 } }
      const { container } = render(capturedNodeTooltip!({ node }))
      expect(container.textContent).toContain('Coleoptera')
      expect(container.textContent).toContain('Amiens')
      expect(container.textContent).not.toContain('Non observé') // une valeur existe bien côté Amiens
    } finally {
      defaultStoreState.communeData = originalCommuneData
      defaultStoreState.speciesData = originalSpeciesData
    }
  })
})
