// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-comparaison-echelle-registre-filtres` (lot A), AC10 — `BumpStatutsLR`
 * rejoint le contrat d'échelle partagée.
 *
 * `399083cc` le listait parmi les 10 graphiques couverts ; il ne consommait plus
 * `useComparisonScale`, donc il affichait en silence DEUX échelles log différentes entre
 * gauche et droite. Sur un log, le lecteur délègue la lecture au dessin : deux courbes de
 * même pente apparente pouvaient valoir 40 d'un côté et 400 de l'autre.
 *
 * Le second test couvre le cas nommé par D3 : ce graphique est le seul à avoir des états où
 * il ne rend PAS le graphe (`noDataReason`). Y publier quand même laisserait un max fantôme.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import BumpStatutsLR from '../BumpStatutsLR'
import { ComparisonScaleProvider } from '@/contexts/ComparisonScaleContext'

const defaultFilters = {
  selectedMois: null,
  anneeDebut: null, anneeFin: null,
  selectedGroupe: null, selectedGroup2: null,
  selectedRegne: null, selectedPhylum: null,
  selectedClasse: null, selectedOrdre: null,
  selectedFamille: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
}

const obs = (cdRef: string, annee: number) => ({
  'Cd Ref': cdRef, 'An Obs': annee, 'Mois Obs': 3, 'Nb Obs': 1,
})

// A culmine à 2 espèces VU sur une année ; B à 6. B domine donc l'échelle partagée — c'est
// ce qui rend le retrait de B (2ᵉ test) observable sur A.
const OBS_A = [obs('1', 2010), obs('1', 2011), obs('2', 2011)]
const OBS_B = [obs('1', 2010), obs('2', 2010), obs('3', 2010), obs('4', 2010), obs('5', 2010), obs('6', 2010), obs('1', 2011)]
// Une seule année ⇒ `noDataReason = 'insufficientYears'` ⇒ le graphe n'est pas rendu.
const OBS_B_MONO = [obs('1', 2010), obs('2', 2010), obs('3', 2010), obs('4', 2010), obs('5', 2010), obs('6', 2010)]

const speciesData = new Map(
  ['1', '2', '3', '4', '5', '6'].map(cd => [cd, { listeRouge: { 'Code Statut': 'VU' } }]),
)

let communeData = new Map<string, { observations: ReturnType<typeof obs>[] }>()

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: () => ({ communeData, speciesData, filters: defaultFilters, applyFilterEvent: vi.fn() }),
}))
vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (o: unknown[]) => o,
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('../presentation/BumpStatutsLRPresentation', () => ({
  default: ({ yMax }: { yMax: number }) => <div data-testid="bump" data-ymax={String(yMax)} />,
}))

const lireYMax = (col: string) => within(screen.getByTestId(col)).getByTestId('bump').getAttribute('data-ymax')

// ⚠️ Fonction, pas constante : réutiliser la même référence JSX ferait court-circuiter le
// rendu par React, et le test de bascule serait vert sans avoir rien exercé.
const arbre = () => (
  <ComparisonScaleProvider>
    <div data-testid="col-a"><BumpStatutsLR codeZone="A" /></div>
    <div data-testid="col-b"><BumpStatutsLR codeZone="B" /></div>
  </ComparisonScaleProvider>
)

describe('BumpStatutsLR — échelle log partagée (AC10)', () => {
  it('les deux colonnes reçoivent le même `yMax`', () => {
    communeData = new Map([['A', { observations: OBS_A }], ['B', { observations: OBS_B }]])
    render(arbre())
    expect(lireYMax('col-a')).toBe('6')
    expect(lireYMax('col-b')).toBe('6')
  })

  it('une colonne qui BASCULE en état de repli désenregistre sa contribution (D3)', () => {
    communeData = new Map([['A', { observations: OBS_A }], ['B', { observations: OBS_B }]])
    const { rerender } = render(arbre())
    expect(lireYMax('col-a')).toBe('6')

    // Un filtre réduit B à une seule année : le graphe cesse d'être rendu. Son 6 déjà publié
    // ne doit pas survivre dans le registre, sinon A resterait gradué jusqu'à 6 pour des
    // données qui plafonnent à 2 — le bug d'origine, revenu par la porte de derrière.
    communeData = new Map([['A', { observations: OBS_A }], ['B', { observations: OBS_B_MONO }]])
    rerender(arbre())
    expect(within(screen.getByTestId('col-b')).getByTestId('no-data')).toBeInTheDocument()
    expect(lireYMax('col-a')).toBe('2')
  })

  it('hors mode comparaison, le graphique garde son échelle locale', () => {
    communeData = new Map([['A', { observations: OBS_A }]])
    render(<div data-testid="col-a"><BumpStatutsLR codeZone="A" /></div>)
    expect(lireYMax('col-a')).toBe('2')
  })
})
