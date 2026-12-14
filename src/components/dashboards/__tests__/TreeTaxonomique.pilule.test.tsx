// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest'

/**
 * Story `backlog-pilule-zoom-encre-et-parite-zoomables` (AC6) — **l'Arbre récupère la sortie, pas le
 * chiffre.**
 *
 * ⭐ **Deux contrats en un seul fichier, et le second est celui qui protège :**
 *  1. la branche `isEspeceMode` monte la pilule (elle montait un `PanZoomViewport` depuis
 *     prep-postepic10-2 **sans aucun retour au cadre** — fait n°1 de la story) ;
 *  2. elle la rend **SANS `×N`** (D2/D3), et la branche **territoire** ne la monte JAMAIS.
 *
 * ⛔ **Pourquoi pas de chiffre — à ne pas « réparer » dans six mois.** L'Arbre est la seule repr dont
 * `contentWidth/Height` est une taille **dérivée du contenu affiché** (`especeTreeNaturalSize` depuis
 * `renderedDepth`/`leafCount`/`frameSize`) et non une taille de boîte. `fitScale` — le DÉNOMINATEUR
 * de `z = scale / fitScale` — est réactif à ces props, délibérément. Le chiffre saute donc **sans
 * geste de zoom** : à chaque clic de focus et à chaque resize. Ce n'est pas une dérive de 2 % : c'est
 * un pas visible, dans le champ périphérique, pendant que les yeux sont au centre du dessin. Les
 * trois correctifs alternatifs sont REJETÉS et documentés dans la story (figer `contentHeight` casse
 * le fit ; geler `fitScale` rouvre une décision tranchée sur un fichier partagé par les CINQ reprs ;
 * accepter le saut livre un chiffre menteur sur la repr la plus regardée).
 *
 * ⚠️ **Le motif ci-dessus a été CORRIGÉ le 2026-08-01** (revue adverse) : la story invoquait un LOD
 * piloté par le zoom (`onScaleChange` → `lodScale`) qui **n'existe plus depuis 10-3**, et en tirait un
 * critère de sortie (*« le jour où le LOD sera découplé du zoom »*) déjà satisfait — donc un piège
 * armé pour qui l'aurait vérifié de bonne foi. Énoncé + critère de sortie vérifiable font foi sur
 * `REPRESENTATION_ZOOM` (`src/lib/representationsCatalog.ts`).
 *
 * ⚠️ **Fichier FRÈRE de `TreeTaxonomique.cadrage.test.tsx`** : celui-là MOCKE `PanZoomViewport` pour
 * capturer ses props, ce qui rend tout test de la pilule impossible (pas de vrai
 * `PanZoomZoomContext`, donc jamais de sonde qui publie). Deux exigences contradictoires, deux
 * fichiers.
 */

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

vi.mock('@react-spring/web', () => ({
  animated: new Proxy(
    {},
    {
      get:
        () =>
        ({ children }: { children?: React.ReactNode }) =>
          <g>{children}</g>,
    }
  ),
  to: (_values: unknown, fn: (...args: number[]) => unknown) => fn(0, 0),
}))

interface TaxonDatum {
  name: string
  children?: TaxonDatum[]
}

// ⚠️ **`PanZoomViewport` N'EST PAS mocké ici** — c'est tout l'intérêt du fichier : sans le vrai
// viewport, `PanZoomZoomContext` reste à `null` et la pilule n'apparaît jamais, quel que soit le code.
vi.mock('@nivo/tree', () => {
  const makeMock = () => {
    const MockTree = ({ data }: { data: TaxonDatum }) => (
      <div data-testid="responsive-tree">{data.name}</div>
    )
    MockTree.displayName = 'MockTree'
    return MockTree
  }
  return { ResponsiveTree: makeMock(), Tree: makeMock() }
})

const defaultStoreState = {
  communeData: new Map(),
  speciesData: new Map(),
  filters: {
    selectedMois: null, anneeDebut: null, anneeFin: null, selectedGroupe: null, selectedGroup2: null,
    selectedRegne: null, selectedPhylum: null, selectedClasse: null, selectedOrdre: null,
    selectedFamille: null, selectedRedListCategory: null, selectedStatutReglementaire: null,
    selectedAnnee: null,
  },
  applyFilterEvent: vi.fn(),
  setTaxoFocus: vi.fn(),
  chartRenderMode: 'dashboard' as const,
}

vi.mock('../../../store/useAppStore', () => ({ useAppStore: vi.fn(() => defaultStoreState) }))
vi.mock('../../../utils/filterUtils', () => ({ filterObservations: vi.fn((obs: unknown[]) => obs) }))

import TreeTaxonomique from '../TreeTaxonomique'
import { useAppStore } from '../../../store/useAppStore'

/** 2 règnes (pas d'auto-drill), 3 espèces — miroir de la fixture du fichier de cadrage. */
const especeTreeSource = {
  speciesData: new Map<string, {
    regne: string | null; phylum: string | null; classe: string | null
    ordre: string | null; famille: string | null
  }>([
    ['9001', { regne: 'Fungi', phylum: 'Basidiomycota', classe: 'Agaricomycetes', ordre: 'Agaricales', famille: 'Amanitaceae' }],
    ['9002', { regne: 'Fungi', phylum: 'Basidiomycota', classe: 'Agaricomycetes', ordre: 'Agaricales', famille: 'Tricholomataceae' }],
    ['9003', { regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae' }],
  ]),
  observedCdRefs: new Set(['9001', '9002', '9003']),
  cdRefByNode: new Map<string, number>([['regne:Fungi', 5000], ['regne:Plantae', 6000]]),
}

let widthSpy: PropertyDescriptor | undefined
let heightSpy: PropertyDescriptor | undefined
beforeAll(() => {
  widthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  heightSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1149 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 582 })
})
afterAll(() => {
  vi.unstubAllGlobals()
  if (widthSpy) Object.defineProperty(HTMLElement.prototype, 'clientWidth', widthSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
})

beforeEach(() => {
  vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
})
afterEach(cleanup)

describe('AC6 — l’Arbre (mode espèce) monte la pilule, sans le chiffre', () => {
  it('au repos (fit) → AUCUNE pilule (AC8)', async () => {
    const { container } = render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} />)
    await waitFor(() => expect(container.querySelector('[data-testid="responsive-tree"]')).not.toBeNull())
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  it('⭐ un cran de molette → « recadrer » SEUL : la pilule est là, le `×N` n’y est PAS', async () => {
    const { container } = render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} />)
    await waitFor(() => expect(container.querySelector('[data-testid="responsive-tree"]')).not.toBeNull())

    fireEvent.wheel(container.querySelector('.overflow-hidden')!, { deltaY: -100, clientX: 500, clientY: 300 })

    const pilule = container.querySelector('[data-testid="repr-zoom-cluster"]')
    expect(pilule, 'la pilule doit apparaître au premier cran').not.toBeNull()
    // ⛔ Le contrat D3, verrouillé sur le TEXTE et pas seulement sur le testid : un futur rendu qui
    // écrirait le niveau ailleurs (préfixe, `title`, second span) échapperait à `queryByTestId`.
    expect(container.querySelector('[data-testid="repr-zoom-level"]')).toBeNull()
    expect(pilule!.textContent).toBe('recadrer')
  })

  it('le clic sur « recadrer » ramène au cadre (la pilule disparaît — donc `reset()` a bien couru)', async () => {
    const { container } = render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} />)
    await waitFor(() => expect(container.querySelector('[data-testid="responsive-tree"]')).not.toBeNull())

    fireEvent.wheel(container.querySelector('.overflow-hidden')!, { deltaY: -100, clientX: 500, clientY: 300 })
    fireEvent.click(screen.getByRole('button', { name: 'recadrer', hidden: true }))
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  it('⛔ la branche TERRITOIRE ne monte JAMAIS de pilule (elle n’a pas de viewport)', async () => {
    // ⚠️ Assertion-témoin indispensable : les deux branches de rendu sont disjointes, mais rien dans
    // le fichier ne l'IMPOSE. Un ajout mal placé les rejoindrait sans qu'aucun autre test ne bouge —
    // et la pilule apparaîtrait sur toutes les fiches territoire, où elle ne recadre rien.
    //
    // ⛔⛔ **Le store DOIT être peuplé, et le rendu territoire assERTÉ POSITIVEMENT — sinon ce test
    // est une tautologie** (défaut trouvé en revue adverse, 2026-08-01, et c'était la 4ᵉ mutation que
    // le mutation-check n'avait pas cherchée). Avec `communeData` vide, `territoireTree` vaut `null`
    // (`if (!commune) return null`) et le composant rend l'état **no-data**, pas l'arbre : on
    // asserait l'absence de pilule sur un écran qui n'a jamais contenu d'arbre. Coller une
    // `<RepresentationZoomAffordance>` dans la branche territoire laissait la suite ENTIÈREMENT
    // verte — c'est-à-dire que le seul garde-fou de la disjonction ne gardait rien.
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: new Map([['80001', { observations: [{ 'Cd Ref': '9001' }, { 'Cd Ref': '9003' }] }]]),
      speciesData: especeTreeSource.speciesData,
    } as unknown as ReturnType<typeof useAppStore>)

    const { container } = render(<TreeTaxonomique codeZone="80001" />)

    // 1. Le TÉMOIN POSITIF : on est bien dans la branche territoire, pas dans le no-data.
    const arbre = container.querySelector('[data-testid="responsive-tree"]')
    expect(arbre, 'la branche territoire doit RÉELLEMENT rendre son arbre — sinon ce test ne teste rien').not.toBeNull()
    expect(container.querySelector('[data-testid="no-data"]')).toBeNull()

    // 2. Le contrat : aucune pilule, ni au repos, ni après un geste de molette. La molette est tirée
    //    sur l'arbre lui-même (le tirer sur `container` ne se propage pas vers le bas : ce serait un
    //    second faux témoin).
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
    fireEvent.wheel(arbre!, { deltaY: -100, clientX: 500, clientY: 300 })
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })
})
