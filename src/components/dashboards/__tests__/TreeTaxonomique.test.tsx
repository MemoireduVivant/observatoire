// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen, waitFor, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock ResizeObserver (requis par Nivo)
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

// Mock NoDataAnimation
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

// Capture props transmises à ResponsiveTree
interface TaxonDatum {
  name: string
  children?: TaxonDatum[]
  value?: number
  level?: number
  cdRef?: number | null
  isRest?: boolean
  /** Miroir du champ ÉMIS par `buildTaxoTree` (`backlog-arbre-inconnu-libelle-honnete`, AC0/D3).
   *  ⚠️ Ce type est une COPIE LOCALE du contrat de production : il ne suit pas automatiquement.
   *  Un champ oublié ici ne casse rien à l'exécution (le mock passe l'objet tel quel) — seul le
   *  compilateur le signale, et seulement au site qui s'en sert. */
  isUnknown?: boolean
}

interface FakeComputedNode {
  isLeaf: boolean
  data: TaxonDatum
}

type NodeClickHandler = (node: FakeComputedNode, event: unknown) => void

let capturedData: TaxonDatum | null = null
let capturedOnNodeClick: NodeClickHandler | null = null
// Story prep-postEpic10-2 — distingue le composant Nivo effectivement rendu :
// `ResponsiveTree` (mode territoire, fit-to-card) vs `Tree` (mode espèce, taille fixe
// sous viewport pan/zoom). Les deux mocks capturent `data`/`onNodeClick` à l'identique.
let capturedComponent: 'ResponsiveTree' | 'Tree' | null = null
// Série `backlog-noms-fr` (story 4) : l'accesseur du libellé POSÉ que reçoit `ResponsiveTree`.
let capturedLabel: ((node: FakeComputedNode) => string) | null = null

vi.mock('@nivo/tree', () => {
  const makeMock = (componentName: 'ResponsiveTree' | 'Tree') => {
    const MockTree = ({
      data,
      onNodeClick,
      label,
    }: {
      data: TaxonDatum
      onNodeClick?: NodeClickHandler
      label?: (node: FakeComputedNode) => string
    }) => {
      capturedData = data
      capturedOnNodeClick = onNodeClick ?? null
      capturedComponent = componentName
      capturedLabel = typeof label === 'function' ? label : null
      return (
        <div data-testid="responsive-tree">
          {data.name}
        </div>
      )
    }
    MockTree.displayName = `Mock${componentName}`
    return MockTree
  }
  return {
    ResponsiveTree: makeMock('ResponsiveTree'),
    Tree: makeMock('Tree'),
  }
})

// Mock du store
const mockApplyFilterEvent = vi.fn()
const mockSetTaxoFocus = vi.fn()

const makeFilters = (overrides: Record<string, unknown> = {}) => ({
  selectedMois: null,
  anneeDebut: null,
  anneeFin: null,
  selectedGroupe: null,
  selectedGroup2: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedAnnee: null,
  ...overrides,
})

const mockCommuneData = new Map([
  ['80021', {
    nom: 'Amiens',
    observations: [
      { 'Cd Ref': '4001', 'Nb Obs': 10, 'An Obs': 2024, 'Mois Obs': 4 },
      { 'Cd Ref': '4002', 'Nb Obs': 5,  'An Obs': 2024, 'Mois Obs': 7 },
      { 'Cd Ref': '4003', 'Nb Obs': 3,  'An Obs': 2023, 'Mois Obs': 2 },
      { 'Cd Ref': '5001', 'Nb Obs': 1,  'An Obs': 2024, 'Mois Obs': 5 },
    ],
    phenologie: [],
    totalObs: 19,
    totalEsp: 4,
  }],
])

// Chaque espèce a son propre ordre et sa propre famille (pour tester le drill-down).
// On ajoute un règne Plantae pour éviter l'auto-drill du composant (qui zoome dès que le
// chemin racine est linéaire, c.-à-d. quand il n'existe qu'un règne).
const mockSpeciesData = new Map([
  ['4001', {
    cdRef: '4001', nomValide: 'Sp1', nomComplet: '', nomVern: '',
    groupe: 'Oiseaux', group2: 'Oiseaux',
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
    ordre: 'Passeriformes', famille: 'Turdidae',
    statuts: [], observations: [], listeRouge: undefined,
  }],
  ['4002', {
    cdRef: '4002', nomValide: 'Sp2', nomComplet: '', nomVern: '',
    groupe: 'Oiseaux', group2: 'Oiseaux',
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
    ordre: 'Passeriformes', famille: 'Muscicapidae',
    statuts: [], observations: [], listeRouge: undefined,
  }],
  ['4003', {
    cdRef: '4003', nomValide: 'Sp3', nomComplet: '', nomVern: '',
    groupe: 'Insectes', group2: 'Insectes',
    regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta',
    ordre: 'Coleoptera', famille: 'Carabidae',
    statuts: [], observations: [], listeRouge: undefined,
  }],
  ['5001', {
    cdRef: '5001', nomValide: 'Sp4', nomComplet: '', nomVern: '',
    groupe: 'Plantes', group2: 'Plantes',
    regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida',
    ordre: 'Rosales', famille: 'Rosaceae',
    statuts: [], observations: [], listeRouge: undefined,
  }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: makeFilters(),
  applyFilterEvent: mockApplyFilterEvent,
  setTaxoFocus: mockSetTaxoFocus,
  chartRenderMode: 'dashboard' as const,
  // Vue figée (`?lock=1`) — lue par `useDrillLock`. Voir `poseStore` ci-dessous.
  isViewLocked: false,
}

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

// filterObservations passe-à-travers par défaut
vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: vi.fn((_obs: unknown[], _sp: unknown, _f: unknown) => _obs),
}))

// Import après les mocks
import TreeTaxonomique from '../TreeTaxonomique'
import { useAppStore } from '../../../store/useAppStore'
import { filterObservations } from '../../../utils/filterUtils'

type StoreShape = typeof defaultStoreState

/**
 * Pose l'état du store en HONORANT le sélecteur.
 *
 * ⚠️ `mockReturnValue(state)` ne suffit plus : `useDrillLock` lit `useAppStore(s => s.isViewLocked)`,
 * et un mock qui ignore le sélecteur lui rendait l'objet d'état COMPLET — truthy. La vue passait
 * donc pour figée en permanence et tous les clics devenaient inertes, sans qu'aucune ligne de
 * composant ne soit en cause. Un mock qui ne respecte pas le contrat Zustand ment sur le code.
 */
const poseStore = (state: StoreShape) => {
  vi.mocked(useAppStore).mockImplementation(
    ((sel?: (s: StoreShape) => unknown) => (typeof sel === 'function' ? sel(state) : state)) as unknown as typeof useAppStore
  )
}

beforeEach(() => {
  poseStore(defaultStoreState)
  vi.mocked(filterObservations).mockImplementation(
    (_obs: unknown[], _sp: unknown, _f: unknown) => _obs as ReturnType<typeof filterObservations>
  )
  mockApplyFilterEvent.mockClear()
  mockSetTaxoFocus.mockClear()
  capturedData = null
  capturedOnNodeClick = null
  capturedComponent = null
})

describe('TreeTaxonomique', () => {
  // AC 1 — Le composant s'affiche et utilise @nivo/tree
  it('affiche le composant ResponsiveTree avec données valides', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('responsive-tree')).toBeInTheDocument()
    })
  })

  // Story prep-postEpic10-2 (AC1 / GARDE #1) — mode territoire INCHANGÉ : sans
  // `treeSource`, le rendu reste sur `ResponsiveTree` (fit-to-card), PAS de viewport.
  it('mode territoire (sans treeSource) → rend ResponsiveTree (fit-to-card, pas de viewport pan/zoom)', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => {
      expect(capturedComponent).toBe('ResponsiveTree')
    })
  })

  // AC 2 — Compte les espèces distinctes (cd_ref), pas nb_obs
  it('construit un arbre avec Vivant comme racine', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
      expect(capturedData!.name).toBe('Vivant')
    })
  })

  it('déduplique les cd_ref : 3 espèces → Passeriformes agrège 2 familles (Turdidae + Muscicapidae)', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => {
      expect(capturedData).not.toBeNull()
    })
    // Animalia → Chordata → Aves → Passeriformes → [Turdidae(1), Muscicapidae(1)]
    const animalia = capturedData!.children?.find(r => r.name === 'Animalia')
    expect(animalia).toBeDefined()
    const chordata = animalia!.children?.find(p => p.name === 'Chordata')
    expect(chordata).toBeDefined()
    const aves = chordata!.children?.find(cl => cl.name === 'Aves')
    expect(aves).toBeDefined()
    const passeriformes = aves!.children?.find(or => or.name === 'Passeriformes')
    expect(passeriformes).toBeDefined()
    // computeAggregates : Passeriformes.value = somme de ses familles = 2
    expect(passeriformes!.value).toBe(2)
    // Feuilles : Turdidae(1) et Muscicapidae(1)
    expect(passeriformes!.children?.find(f => f.name === 'Turdidae')?.value).toBe(1)
    expect(passeriformes!.children?.find(f => f.name === 'Muscicapidae')?.value).toBe(1)
  })

  // [20-3] AC6 — repli SSES + ES sur une seule espèce : la feuille famille compte 1 (pas 2)
  it('replie sous-espèce + espèce : Turdidae compte 1 espèce (pas 2) quand SSES+ES observées', async () => {
    const foldSpecies = new Map([
      // ES (4001) + SSES (4001-ssp) partagent la même famille Turdidae → 1 feuille repliée.
      ['4001', {
        cdRef: '4001', nomValide: 'Turdus merula', nomComplet: '', nomVern: '',
        groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata',
        classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
        statuts: [], observations: [], listeRouge: undefined,
      }],
      ['4001-ssp', {
        cdRef: '4001-ssp', nomValide: 'Turdus merula merula', nomComplet: '', nomVern: '',
        groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata',
        classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
        statuts: [], observations: [], listeRouge: undefined,
      }],
      // 2ᵉ règne pour éviter l'auto-drill (racine non linéaire).
      ['5001', {
        cdRef: '5001', nomValide: 'Quercus robur', nomComplet: '', nomVern: '',
        groupe: 'Plantes', group2: 'Plantes', regne: 'Plantae', phylum: 'Tracheophyta',
        classe: 'Magnoliopsida', ordre: 'Fagales', famille: 'Fagaceae',
        statuts: [], observations: [], listeRouge: undefined,
      }],
    ])
    const foldCommune = new Map([
      ['80021', { nom: 'Amiens', observations: [
        { 'Cd Ref': '4001-ssp', 'Cd Ref Sp': '4001', 'Nb Obs': 3, 'An Obs': 2024, 'Mois Obs': 4 }, // SSES
        { 'Cd Ref': '4001', 'Cd Ref Sp': '4001', 'Nb Obs': 5, 'An Obs': 2024, 'Mois Obs': 5 },     // ES
        { 'Cd Ref': '5001', 'Cd Ref Sp': '5001', 'Nb Obs': 1, 'An Obs': 2024, 'Mois Obs': 6 },     // Plante
      ], phenologie: [], totalObs: 9, totalEsp: 2 }],
    ])
    poseStore({
      ...defaultStoreState,
      communeData: foldCommune,
      speciesData: foldSpecies,
    } as StoreShape)

    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => expect(capturedData).not.toBeNull())

    const animalia = capturedData!.children?.find(r => r.name === 'Animalia')!
    const turdidae = animalia.children?.find(p => p.name === 'Chordata')!
      .children?.find(cl => cl.name === 'Aves')!
      .children?.find(or => or.name === 'Passeriformes')!
      .children?.find(f => f.name === 'Turdidae')
    // SSES + ES repliées → la feuille Turdidae vaut 1 espèce, pas 2
    expect(turdidae?.value).toBe(1)

    // AC7 — somme des feuilles = nb espèces repliées distinctes (Turdidae 1 + Fagaceae 1 = 2)
    const plantae = capturedData!.children?.find(r => r.name === 'Plantae')!
    const fagaceae = plantae.children?.find(p => p.name === 'Tracheophyta')!
      .children?.find(cl => cl.name === 'Magnoliopsida')!
      .children?.find(or => or.name === 'Fagales')!
      .children?.find(f => f.name === 'Fagaceae')
    expect((turdidae?.value ?? 0) + (fagaceae?.value ?? 0)).toBe(2)
  })

  // AC 9 — État no-data
  it('affiche NoDataAnimation quand communeData est null', async () => {
    poseStore({
      ...defaultStoreState,
      communeData: null,
    } as StoreShape)

    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  it('affiche NoDataAnimation quand codeZone est inconnu', async () => {
    render(<TreeTaxonomique codeZone="INCONNU" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  it('affiche NoDataAnimation quand les observations filtrées sont vides', async () => {
    vi.mocked(filterObservations).mockReturnValueOnce(
      [] as ReturnType<typeof filterObservations>
    )

    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toBeInTheDocument()
    })
  })

  // AC 6 — Filtre croisé sur nœud feuille (arbre 5 niveaux, feuilles = Familles)
  it('appelle applyFilterEvent avec selectedFamille quand on clique sur un nœud feuille en vue racine', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => {
      expect(capturedOnNodeClick).not.toBeNull()
    })

    act(() => {
      capturedOnNodeClick!(
        { isLeaf: true, data: { name: 'Turdidae', level: 5, value: 1 } },
        {}
      )
    })

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedFamille',
      value: 'Turdidae',
      source: 'TreeTaxonomique',
    })
  })

  // AC 5 — Drill-down sur nœud interne (utiliser 'Animalia' = enfant direct de 'Vivant')
  // Le bouton "← Retour" a été extrait du composant — le parent le rend via `onDrillChange`.
  // On vérifie donc le drill via onDrillChange + le filtre appliqué.
  it('entre en drill-down et applique le filtre quand on clique sur un nœud interne', async () => {
    const onDrillChange = vi.fn()
    render(<TreeTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(capturedOnNodeClick).not.toBeNull()
    })

    onDrillChange.mockClear()

    // Clic sur Animalia (enfant direct de Vivant — drill-down + filtre selectedRegne)
    act(() => {
      capturedOnNodeClick!(
        { isLeaf: false, data: { name: 'Animalia', level: 1, children: [] } },
        {}
      )
    })

    // Après drill-down, onDrillChange doit avoir été notifié avec un parentLabel non-null
    await waitFor(() => {
      const lastCall = onDrillChange.mock.calls.at(-1)
      expect(lastCall?.[0]).toBeTruthy()
      expect(typeof lastCall?.[1]).toBe('function')
    })

    // Le filtre selectedRegne doit aussi avoir été appliqué
    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedRegne',
      value: 'Animalia',
      source: 'TreeTaxonomique',
    })
  })

  // Série `backlog-noms-fr` (story 4, D4-1, D-N2) : le libellé posé d'un nœud, en mode territoire,
  // est son nom français ; le nom latin reste l'identité du nœud et la valeur du filtre.
  it('mode territoire : libellé posé en français (« Oiseaux »), latin sans traduction tel quel', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => expect(capturedLabel).not.toBeNull())
    expect(capturedComponent).toBe('ResponsiveTree')
    expect(capturedLabel!({ isLeaf: false, data: { name: 'Aves', level: 3 } })).toBe('Oiseaux')
    expect(capturedLabel!({ isLeaf: true, data: { name: 'Pieridae', level: 5 } })).toBe('Piéridés')
    expect(capturedLabel!({ isLeaf: true, data: { name: 'Succineidae', level: 5 } })).toBe('Succineidae')
    expect(capturedLabel!({ isLeaf: false, data: { name: 'Vivant', level: 0 } })).toBe('Vivant')
  })

  it('bouton retour du drill : le parent nommé en français (« ← Animaux »), le filtre posé reste latin', async () => {
    const onDrillChange = vi.fn()
    render(<TreeTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => expect(capturedOnNodeClick).not.toBeNull())

    // Deux crans : Animalia (règne) puis Chordata (embranchement) ⇒ le retour remonte à Animalia.
    act(() => {
      capturedOnNodeClick!({ isLeaf: false, data: { name: 'Animalia', level: 1, children: [] } }, {})
    })
    act(() => {
      capturedOnNodeClick!({ isLeaf: false, data: { name: 'Chordata', level: 2, children: [] } }, {})
    })

    await waitFor(() => {
      expect(onDrillChange.mock.calls.at(-1)?.[0]).toBe('Animaux')
    })
    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedPhylum',
      value: 'Chordata',
      source: 'TreeTaxonomique',
    })
  })

  // Story `backlog-vue-tableau-6` (D6-5, AC5) : le drill local est publié pour la Vue tableau.
  it('publie le chemin de drill (`onEtatVue`) : racine au montage, puis le nœud cliqué', async () => {
    const onEtatVue = vi.fn()
    render(<TreeTaxonomique codeZone="80021" onEtatVue={onEtatVue} />)
    await waitFor(() => {
      expect(capturedOnNodeClick).not.toBeNull()
      expect(onEtatVue).toHaveBeenLastCalledWith({ chemin: [] })
    })

    act(() => {
      capturedOnNodeClick!({ isLeaf: false, data: { name: 'Animalia', level: 1, children: [] } }, {})
    })
    await waitFor(() => {
      expect(onEtatVue).toHaveBeenLastCalledWith({ chemin: ['Animalia'] })
    })
  })

  // AC 6 — Filtre croisé avec selectedFamille en mode drill-down
  it('appelle applyFilterEvent avec selectedFamille quand on clique sur un nœud feuille en drill-down', async () => {
    const onDrillChange = vi.fn()
    render(<TreeTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(capturedOnNodeClick).not.toBeNull()
    })

    // Drill-down dans Animalia (enfant direct de Vivant)
    act(() => {
      capturedOnNodeClick!(
        { isLeaf: false, data: { name: 'Animalia', level: 1, children: [] } },
        {}
      )
    })

    // Attendre que le drill soit propagé au parent via onDrillChange
    await waitFor(() => {
      const lastCall = onDrillChange.mock.calls.at(-1)
      expect(lastCall?.[0]).toBeTruthy()
    })

    mockApplyFilterEvent.mockClear() // Reset après le filtre du drill-down

    // Clic sur un nœud feuille (en mode drill-down → filtre selectedFamille)
    act(() => {
      capturedOnNodeClick!(
        { isLeaf: true, data: { name: 'Turdidae', level: 5, value: 1 } },
        {}
      )
    })

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedFamille',
      value: 'Turdidae',
      source: 'TreeTaxonomique',
    })
  })

  // Story 7-18 AC6 (source 7-10 D8) — auto-drill sur chemin linéaire (règne unique)
  // Auparavant, la 4ème espèce Plantae empêchait l'auto-drill dans toutes les fixtures,
  // masquant un test positif. On ré-injecte un communeData à un seul règne (Animalia)
  // pour vérifier que onDrillChange est invoqué avec un parentLabel non-null.
  it('auto-drill : règne unique → onDrillChange est notifié avec un parentLabel non-null', async () => {
    const onDrillChange = vi.fn()

    // 2 espèces Animalia → Chordata → Aves avec 2 ordres différents (stoppe l'auto-drill à Aves)
    const singleRegneSpecies = new Map(
      [['4001', {
        cdRef: '4001', nomValide: 'Sp1', nomComplet: '', nomVern: '',
        groupe: 'Oiseaux', group2: 'Oiseaux',
        regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
        ordre: 'Passeriformes', famille: 'Turdidae',
        statuts: [], observations: [], listeRouge: undefined,
      }],
      ['4002', {
        cdRef: '4002', nomValide: 'Sp2', nomComplet: '', nomVern: '',
        groupe: 'Oiseaux', group2: 'Oiseaux',
        regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
        ordre: 'Falconiformes', famille: 'Falconidae',
        statuts: [], observations: [], listeRouge: undefined,
      }]] as Array<[string, typeof mockSpeciesData extends Map<string, infer V> ? V : never]>,
    )

    const singleRegneCommune = new Map([
      ['80021', {
        nom: 'Amiens',
        observations: [
          { 'Cd Ref': '4001', 'Nb Obs': 10, 'An Obs': 2024, 'Mois Obs': 4 },
          { 'Cd Ref': '4002', 'Nb Obs': 5,  'An Obs': 2024, 'Mois Obs': 7 },
        ],
        phenologie: [],
        totalObs: 15,
        totalEsp: 2,
      }],
    ])

    poseStore({
      ...defaultStoreState,
      communeData: singleRegneCommune,
      speciesData: singleRegneSpecies,
    } as StoreShape)

    render(<TreeTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)

    // Auto-drill effectif : au moins un label taxonomique émis, sur un niveau valide. Série
    // `backlog-noms-fr` (story 4) : le libellé du retour nomme le parent en FRANÇAIS (« Chordés »
    // pour Chordata), jamais le `lb_nom` ; le chemin de drill, lui, reste latin.
    await waitFor(() => {
      const nonNullLabels = onDrillChange.mock.calls.map(c => c[0]).filter(l => l !== null)
      expect(nonNullLabels.length).toBeGreaterThan(0)
      expect(nonNullLabels[nonNullLabels.length - 1]).toMatch(/^(Animaux|Chordés|Oiseaux)$/)
    })
  })

  // Story 7-23 AC2 — bucket 'Inconnu' = pas de filtre côté SQL (NULL en DB)
  it('ne déclenche pas applyFilterEvent quand on clique sur un nœud "Inconnu"', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => {
      expect(capturedOnNodeClick).not.toBeNull()
    })

    mockApplyFilterEvent.mockClear()

    // Clic sur un nœud feuille de rang non renseigné.
    // ⚠️ `isUnknown` est ÉMIS par `buildTaxoTree` depuis `backlog-arbre-inconnu-libelle-honnete`
    // (AC0/D3) — le gate ne lit plus le nom. Une fixture sans le drapeau décrirait un nœud que
    // la production ne construit pas, et ce test cesserait de prouver que le clic est bloqué.
    act(() => {
      capturedOnNodeClick!(
        { isLeaf: true, data: { name: 'Inconnu', level: 5, value: 1, isUnknown: true } },
        {}
      )
    })

    expect(mockApplyFilterEvent).not.toHaveBeenCalled()
  })

  it('ne déclenche pas applyFilterEvent quand on clique sur un nœud interne "Inconnu"', async () => {
    const onDrillChange = vi.fn()
    render(<TreeTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(capturedOnNodeClick).not.toBeNull()
    })

    mockApplyFilterEvent.mockClear()

    // Clic sur un nœud interne de rang non renseigné (drapeau ÉMIS, cf. ci-dessus).
    act(() => {
      capturedOnNodeClick!(
        { isLeaf: false, data: { name: 'Inconnu', level: 1, children: [], isUnknown: true } },
        {}
      )
    })

    expect(mockApplyFilterEvent).not.toHaveBeenCalled()
  })

  // AC 4 — Drill-down + retour (bouton désormais rendu par le parent via onDrillChange)
  it('notifie onDrillChange en entrée/sortie de drill-down et le callback onBack revient à la racine', async () => {
    const onDrillChange = vi.fn()
    render(<TreeTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(capturedOnNodeClick).not.toBeNull()
    })

    onDrillChange.mockClear()

    // Drill-down dans Animalia
    act(() => {
      capturedOnNodeClick!(
        { isLeaf: false, data: { name: 'Animalia', level: 1, children: [] } },
        {}
      )
    })

    // Le parent reçoit un parentLabel et un handler onBack
    let onBack: (() => void) | null = null
    await waitFor(() => {
      const lastCall = onDrillChange.mock.calls.at(-1)
      expect(lastCall?.[0]).toBeTruthy()
      onBack = lastCall?.[1] as () => void
      expect(typeof onBack).toBe('function')
    })

    // Clic sur onBack → retour à la racine → onDrillChange(null, null)
    act(() => {
      onBack!()
    })

    await waitFor(() => {
      const lastCall = onDrillChange.mock.calls.at(-1)
      expect(lastCall?.[0]).toBeNull()
      expect(lastCall?.[1]).toBeNull()
    })
  })
})

// Story 10-7 (AC7) — mode espèce : source globale injectée (`treeSource`), C1
// (arbre stable jamais réduit par un chip), cd_ref par nœud, callback de clic.
describe('TreeTaxonomique — mode espèce (Story 10-7)', () => {
  // Source globale : 2 règnes (Fungi + Plantae) ABSENTS du store mock (Animalia/Plantae)
  // → 'Fungi' discrimine source injectée vs store. 'Tricholomataceae' OMIS de cdRefByNode
  // → cd_ref manquant. 2 règnes ⇒ pas d'auto-drill (racine non linéaire).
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
    // Story 23-1 — la map de CONTRAT `cdRefByNode` est re-keyée `${rang}:${lbNom}` (monnaie
    // du socle) : ces clés de fixture suivent la re-clé (exception étendue au fixture, décision
    // 23-1 — mêmes assertions `cdRef === 5000`, seules les CLÉS changent). Les clés
    // `focusKey` ci-dessous restent `${level}:${name}` (string interne @nivo, audit §D-1).
    cdRefByNode: new Map<string, number>([
      ['regne:Fungi', 5000],
      ['phylum:Basidiomycota', 5001],
      ['classe:Agaricomycetes', 5002],
      ['ordre:Agaricales', 5003],
      ['famille:Amanitaceae', 5004],
      // 'famille:Tricholomataceae' VOLONTAIREMENT absent → cd_ref manquant
      ['regne:Plantae', 6000],
    ]),
  }

  // Story prep-postEpic10-2 (AC1) — mode espèce : rendu via `Tree` (taille fixe)
  // sous le viewport pan/zoom, et NON `ResponsiveTree`.
  it('mode espèce (treeSource) → rend Tree (taille fixe) sous le viewport pan/zoom', async () => {
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} />)
    await waitFor(() => {
      expect(capturedComponent).toBe('Tree')
    })
  })

  // AC1 — prop absente → lecture store (mode territoire intact, Animalia présent)
  it('prop absente → arbre bâti depuis le store (Animalia présent, Fungi absent)', async () => {
    render(<TreeTaxonomique codeZone="80021" />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    const names = capturedData!.children!.map(c => c.name)
    expect(names).toContain('Animalia')
    expect(names).not.toContain('Fungi')
  })

  // AC1 — prop fournie → arbre bâti depuis la source injectée (Fungi présent, Animalia absent)
  it('prop treeSource → arbre bâti depuis la source globale (Fungi présent, Animalia absent)', async () => {
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    const names = capturedData!.children!.map(c => c.name).sort()
    expect(names).toEqual(['Fungi', 'Plantae'])
    expect(names).not.toContain('Animalia')
  })

  // AC2 — cd_ref porté par nœud (présent) + null quand absent, jamais de crash.
  // Route A : le rendu /especes est élagué à DISPLAY_MAX_DEPTH=3 (Règne→Phylum→Classe),
  // donc on vérifie la propagation cd_ref sur les nœuds RENDUS (≤ profondeur 3) — la
  // couverture « présent » (Fungi/Basidiomycota/Agaricomycetes) ET « null » (Tracheophyta,
  // absent du cdRefByNode) est préservée. Le cd_ref des familles est couvert après drill-down.
  it('buildTaxoTree porte le cd_ref par nœud (présent) et null (absent)', async () => {
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    // Présent — chaîne supra Fungi → Basidiomycota → Agaricomycetes (rendue, profondeur ≤3)
    const fungi = capturedData!.children!.find(c => c.name === 'Fungi')!
    expect(fungi.cdRef).toBe(5000)
    const basidio = fungi.children![0]
    expect(basidio.name).toBe('Basidiomycota')
    expect(basidio.cdRef).toBe(5001)
    const agarico = basidio.children![0]
    expect(agarico.name).toBe('Agaricomycetes')
    expect(agarico.cdRef).toBe(5002)
    // Null — Plantae présent (6000) mais Tracheophyta absent du cdRefByNode → null, pas de crash
    const plantae = capturedData!.children!.find(c => c.name === 'Plantae')!
    expect(plantae.cdRef).toBe(6000)
    expect(plantae.children![0].name).toBe('Tracheophyta')
    expect(plantae.children![0].cdRef).toBeNull()
  })

  // Story 10-3 (focus-map) — racine /especes élaguée à N=3 (base) ; le clic ne re-rootue
  // PLUS l'arbre (le drill-down zoom-remplace est abandonné) : il pose le filtre (chip),
  // d'où le parent dérive la focusKey (source unique). La racine reste 'Vivant'.
  it('élague le rendu à N=3 (base) ; en focus-map le clic ne re-rootue plus (pose le filtre)', async () => {
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    // Profondeur rendue bornée : Vivant→Règne→Phylum→Classe, Ordre/Famille élagués
    const agarico = capturedData!.children!.find(c => c.name === 'Fungi')!.children![0].children![0]
    expect(agarico.name).toBe('Agaricomycetes')
    expect(agarico.children).toBeUndefined()
    // Clic sur la Classe (level 3) → pose un parcours taxo UNIQUE (setTaxoFocus) MAIS
    // ne re-rootue pas. Navigation focus-map (parcours unique), pas cumul applyFilterEvent.
    mockSetTaxoFocus.mockClear()
    mockApplyFilterEvent.mockClear()
    act(() => {
      capturedOnNodeClick!({ isLeaf: true, data: { name: 'Agaricomycetes', level: 3 } }, {})
    })
    expect(mockSetTaxoFocus).toHaveBeenCalledWith('selectedClasse', 'Agaricomycetes')
    expect(mockApplyFilterEvent).not.toHaveBeenCalled()
    // Focus-map : la racine reste 'Vivant' (pas de drill zoom-remplace)
    expect(capturedData!.name).toBe('Vivant')
  })

  // Story 10-3 (AC1 / C1) — focusKey actif : l'arbre n'est ni re-rooté ni réduit ;
  // la lignée est colorée et le reste grisé (coloriage non observable via le mock,
  // couvert par treeFocus.test). On vérifie ici la non-régression structurelle.
  it('focusKey actif : structure enracinée à Vivant, aucun nœud supprimé (grisage, pas suppression)', async () => {
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} focusKey="1:Fungi" />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    expect(capturedData!.name).toBe('Vivant')
    // Fungi (focus) ET Plantae (hors focus → grisé mais PRÉSENT) restent dans l'arbre
    expect(capturedData!.children!.map((c) => c.name).sort()).toEqual(['Fungi', 'Plantae'])
  })

  // Story prep-postEpic10-3 (décision du 2026-06-05) — focus PROFOND (famille) :
  // les sœurs de chaque nœud de la lignée restent PRÉSENTES (grisées, pas supprimées).
  // Avant le correctif `parentOnLineage`, focus sur Amanitaceae effondrait Agaricales en
  // une seule famille (Tricholomataceae supprimée car prof. 5 > base 3) → ligne droite.
  it('focus famille : la famille sœur reste présente (grise au lieu de disparaître)', async () => {
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} focusKey="5:Amanitaceae" />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    // Descend la lignée rendue jusqu'à Agaricales
    const fungi = capturedData!.children!.find((c) => c.name === 'Fungi')!
    const basidio = fungi.children!.find((c) => c.name === 'Basidiomycota')!
    const agarico = basidio.children!.find((c) => c.name === 'Agaricomycetes')!
    const agaricales = agarico.children!.find((c) => c.name === 'Agaricales')!
    // Les DEUX familles sœurs sont conservées (Amanitaceae = focus + Tricholomataceae = sœur)
    const familles = agaricales.children!.map((c) => c.name).sort()
    expect(familles).toEqual(['Amanitaceae', 'Tricholomataceae'])
  })

  // Story prep-postEpic10-3 (garde-fou explosion famille, 2026-06-05) — focus
  // sur une CLASSE ne déploie PAS le niveau famille (sinon une grande classe gèlerait l'UI).
  // L'ordre est révélé (fan), mais ses familles restent élaguées jusqu'à ce qu'on focalise
  // l'ordre lui-même.
  it('focus classe : révèle les ordres mais PAS les familles (garde-fou anti-gel)', async () => {
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} focusKey="3:Agaricomycetes" />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    const fungi = capturedData!.children!.find((c) => c.name === 'Fungi')!
    const basidio = fungi.children!.find((c) => c.name === 'Basidiomycota')!
    const agarico = basidio.children!.find((c) => c.name === 'Agaricomycetes')!
    const agaricales = agarico.children!.find((c) => c.name === 'Agaricales')!
    // L'ordre Agaricales est présent (déployé), mais ses familles sont élaguées (depth 5 > cap 4)
    expect(agaricales.name).toBe('Agaricales')
    expect(agaricales.children).toBeUndefined()
  })

  // Story prep-postEpic10-3 (option C — éventail tronqué, 2026-06-05) — focus
  // sur une ORDRE riche (45 familles) : l'éventail est tronqué aux 40 plus observées + un
  // nœud agrégat « … +5 autres ». Évite le gel pour Coleoptera/Lepidoptera (≈ 200 familles).
  it('focus ordre riche : éventail famille tronqué à 40 + nœud « … +X autres »', async () => {
    // 45 familles sous Fungi→Basidiomycota→Agaricomycetes→Agaricales, value décroissante.
    const speciesData = new Map<string, {
      regne: string | null; phylum: string | null; classe: string | null
      ordre: string | null; famille: string | null
    }>()
    const cdRefByNode = new Map<string, number>([['ordre:Agaricales', 7000]]) // Story 23-1 — re-key ${rang}:${lbNom}
    const observed = new Set<string>()
    for (let i = 0; i < 45; i++) {
      const cd = String(8000 + i)
      speciesData.set(cd, {
        regne: 'Fungi', phylum: 'Basidiomycota', classe: 'Agaricomycetes',
        ordre: 'Agaricales', famille: `Fam${String(i).padStart(2, '0')}`,
      })
      observed.add(cd)
    }
    const richSource = { speciesData, observedCdRefs: observed, cdRefByNode }

    render(<TreeTaxonomique codeZone="" treeSource={richSource} focusKey="4:Agaricales" />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    const agaricales = capturedData!
      .children!.find((c) => c.name === 'Fungi')!
      .children!.find((c) => c.name === 'Basidiomycota')!
      .children!.find((c) => c.name === 'Agaricomycetes')!
      .children!.find((c) => c.name === 'Agaricales')!
    // 40 vraies familles + 1 nœud agrégat
    expect(agaricales.children).toHaveLength(41)
    const rest = agaricales.children!.find((c) => c.isRest)
    expect(rest).toBeDefined()
    expect(rest!.name).toBe('… +5 autres')
    // Chaque famille = 1 espèce distincte → les 5 familles repliées totalisent value 5
    expect(rest!.value).toBe(5)
  })

  // AC3 / C1 — l'arbre n'est JAMAIS réduit par un chip actif (structure = catalogue complet)
  it('C1 : un filtre actif ne réduit pas la structure (Fungi ET Plantae restent présents)', async () => {
    poseStore({
      ...defaultStoreState,
      filters: makeFilters({ selectedRegne: 'Fungi' }),
    } as StoreShape)
    vi.mocked(filterObservations).mockClear() // isole le compteur des tests territoire précédents

    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} />)
    await waitFor(() => expect(capturedData).not.toBeNull())
    // filterObservations ne doit PAS être consulté en mode espèce (source = catalogue)
    expect(filterObservations).not.toHaveBeenCalled()
    expect(capturedData!.children!.map(c => c.name).sort()).toEqual(['Fungi', 'Plantae'])
  })

  // AC4 — callback clic expose { rang, lbNom, cdRef } + parcours taxo UNIQUE (focus-map)
  it('clic nœud (mode espèce) : onNodeSelect reçoit { rang, lbNom, cdRef } + setTaxoFocus (parcours unique)', async () => {
    const onNodeSelect = vi.fn()
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} onNodeSelect={onNodeSelect} />)
    await waitFor(() => expect(capturedOnNodeClick).not.toBeNull())

    act(() => {
      capturedOnNodeClick!(
        { isLeaf: true, data: { name: 'Amanitaceae', level: 5, value: 1, cdRef: 5004 } },
        {}
      )
    })

    expect(onNodeSelect).toHaveBeenCalledWith({ rang: 'famille', lbNom: 'Amanitaceae', cdRef: 5004 })
    // Mode espèce : NAVIGATION (parcours unique) via setTaxoFocus, PAS de cumul applyFilterEvent.
    expect(mockSetTaxoFocus).toHaveBeenCalledWith('selectedFamille', 'Amanitaceae')
    expect(mockApplyFilterEvent).not.toHaveBeenCalled()
  })

  // AC2/AC4 — cd_ref manquant : onNodeSelect cdRef null, pas de crash
  it('clic nœud sans cd_ref → onNodeSelect avec cdRef null (pas de crash)', async () => {
    const onNodeSelect = vi.fn()
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} onNodeSelect={onNodeSelect} />)
    await waitFor(() => expect(capturedOnNodeClick).not.toBeNull())

    act(() => {
      capturedOnNodeClick!(
        { isLeaf: true, data: { name: 'Tricholomataceae', level: 5, value: 1 } },
        {}
      )
    })

    expect(onNodeSelect).toHaveBeenCalledWith({ rang: 'famille', lbNom: 'Tricholomataceae', cdRef: null })
  })

  // AC4 — un règne (level 1) expose rang 'regne'
  it('clic règne (level 1) : onNodeSelect rang=regne', async () => {
    const onNodeSelect = vi.fn()
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} onNodeSelect={onNodeSelect} />)
    await waitFor(() => expect(capturedOnNodeClick).not.toBeNull())

    act(() => {
      capturedOnNodeClick!(
        { isLeaf: false, data: { name: 'Fungi', level: 1, cdRef: 5000, children: [] } },
        {}
      )
    })

    expect(onNodeSelect).toHaveBeenCalledWith({ rang: 'regne', lbNom: 'Fungi', cdRef: 5000 })
  })

  // AC2 — bucket 'Inconnu' : pas de onNodeSelect (early return inchangé)
  it('clic nœud "Inconnu" (mode espèce) : ni chip ni onNodeSelect', async () => {
    const onNodeSelect = vi.fn()
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} onNodeSelect={onNodeSelect} />)
    await waitFor(() => expect(capturedOnNodeClick).not.toBeNull())

    mockApplyFilterEvent.mockClear()
    act(() => {
      capturedOnNodeClick!(
        { isLeaf: true, data: { name: 'Inconnu', level: 5, value: 1, isUnknown: true } },
        {}
      )
    })

    expect(onNodeSelect).not.toHaveBeenCalled()
    expect(mockApplyFilterEvent).not.toHaveBeenCalled()
  })

  // AC5 — catalogue vide (source à 0) → NoDataAnimation message espèce
  it('source vide → NoDataAnimation « Aucune espèce au catalogue »', async () => {
    const emptySource = {
      speciesData: new Map(),
      observedCdRefs: new Set<string>(),
      cdRefByNode: new Map<string, number>(),
    }
    render(<TreeTaxonomique codeZone="" treeSource={emptySource} />)
    await waitFor(() => {
      expect(screen.getByTestId('no-data')).toHaveTextContent('Aucune espèce au catalogue')
    })
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Vue figée (`?lock=1`) — story `spec-vue-figee-drilldown-inerte`
// ─────────────────────────────────────────────────────────────────────────────

describe('TreeTaxonomique — vue figée (?lock=1)', () => {
  it('le clic est INERTE : ni filtre, ni drill, ni notification au parent', async () => {
    const onDrillChange = vi.fn()
    poseStore({ ...defaultStoreState, isViewLocked: true } as StoreShape)
    render(<TreeTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(capturedOnNodeClick).not.toBeNull()
    })

    onDrillChange.mockClear()
    mockApplyFilterEvent.mockClear()
    const racineAvant = capturedData?.name

    act(() => {
      capturedOnNodeClick!({ isLeaf: false, data: { name: 'Animalia', level: 1, children: [] } }, {})
    })

    expect(mockApplyFilterEvent).not.toHaveBeenCalled()
    // ⚠️ Preuve DIRECTE que le cadrage n'a pas bougé : la racine rendue est identique avant et
    // après le clic. S'appuyer sur `onDrillChange` seul serait plus faible qu'il n'y paraît —
    // cette assertion-là ne serait verte que parce que ce jeu de données n'auto-drille pas
    // (le 3ᵉ test ci-dessous prouve justement l'inverse sur un jeu mono-règne).
    expect(capturedData?.name).toBe(racineAvant)
    expect(onDrillChange.mock.calls.every((c) => c[0] === null)).toBe(true)
  })

  it('mode ESPÈCE : le verrou ne coupe PAS la navigation (le figé est territoire-only)', async () => {
    // Le `&& !isEspeceMode` de la garde. `onNodeSelect` promeut vers `/taxon/{rang}/{cd_ref}` et
    // n'a jamais été filtré par le store : si une fuite de verrou survenait, l'arbre de
    // `/especes` deviendrait non navigable en silence. On ne dépend pas de cette hypothèse.
    const onNodeSelect = vi.fn()
    // Source espèce locale (celle du describe « mode espèce » n'est pas dans ce scope).
    const sourceEspece = {
      speciesData: new Map<string, {
        regne: string | null; phylum: string | null; classe: string | null
        ordre: string | null; famille: string | null
      }>([
        ['9001', { regne: 'Fungi', phylum: 'Basidiomycota', classe: 'Agaricomycetes', ordre: 'Agaricales', famille: 'Amanitaceae' }],
        ['9003', { regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae' }],
      ]),
      observedCdRefs: new Set(['9001', '9003']),
      cdRefByNode: new Map<string, number>([['Fungi', 5000]]),
    }
    poseStore({ ...defaultStoreState, isViewLocked: true } as StoreShape)
    render(<TreeTaxonomique codeZone="" treeSource={sourceEspece} onNodeSelect={onNodeSelect} />)
    await waitFor(() => {
      expect(capturedOnNodeClick).not.toBeNull()
    })

    act(() => {
      capturedOnNodeClick!(
        { isLeaf: false, data: { name: 'Fungi', level: 1, cdRef: 5000, children: [] } },
        {}
      )
    })

    expect(onNodeSelect).toHaveBeenCalledWith({ rang: 'regne', lbNom: 'Fungi', cdRef: 5000 })
  })

  it('vue LIBRE : le même clic filtre et drille (non-régression du geste)', async () => {
    const onDrillChange = vi.fn()
    render(<TreeTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(capturedOnNodeClick).not.toBeNull()
    })

    onDrillChange.mockClear()

    act(() => {
      capturedOnNodeClick!({ isLeaf: false, data: { name: 'Animalia', level: 1, children: [] } }, {})
    })

    expect(mockApplyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedRegne',
      value: 'Animalia',
      source: 'TreeTaxonomique',
    })
    await waitFor(() => {
      expect(onDrillChange.mock.calls.at(-1)?.[0]).toBeTruthy()
    })
  })

  it('le RESET au changement de territoire survit au verrou (ligne 4 de la matrice I/O)', async () => {
    // Seconde écriture dérivée, distincte de l'auto-drill : elle aussi doit rester active sous
    // verrou, sinon un lien figé sur le territoire A garderait le cadrage de A en affichant B.
    const monoRegne = new Map([
      ['80021', {
        nom: 'Amiens',
        observations: [{ 'Cd Ref': '4001', 'Nb Obs': 10, 'An Obs': 2024, 'Mois Obs': 4 }],
        phenologie: [], totalObs: 10, totalEsp: 1,
      }],
      ['80016', {
        nom: 'Abbeville',
        observations: [
          { 'Cd Ref': '4001', 'Nb Obs': 4, 'An Obs': 2024, 'Mois Obs': 4 },
          { 'Cd Ref': '5001', 'Nb Obs': 2, 'An Obs': 2024, 'Mois Obs': 5 },
        ],
        phenologie: [], totalObs: 6, totalEsp: 2,
      }],
    ])
    const onDrillChange = vi.fn()
    poseStore({ ...defaultStoreState, isViewLocked: true, communeData: monoRegne } as unknown as StoreShape)

    // 80021 est mono-règne ⇒ auto-drill ⇒ drillPath non vide, sous verrou.
    const { rerender } = render(<TreeTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(onDrillChange.mock.calls.at(-1)?.[0]).toBeTruthy()
    })

    // 80016 porte deux règnes ⇒ plus de chaîne linéaire ⇒ le reset doit ramener à la racine.
    rerender(<TreeTaxonomique codeZone="80016" onDrillChange={onDrillChange} />)
    await waitFor(() => {
      expect(onDrillChange.mock.calls.at(-1)?.[0]).toBeNull()
    })
  })

  it('l’AUTO-DRILL dérivé des filtres survit au verrou (c’est lui qui rend la vue figée)', async () => {
    // Le piège de cette story : garder `setDrillPath` au lieu du geste neutraliserait AUSSI cet
    // effet, et un lien figé sur une lignée s'ouvrirait sur l'arbre entier — sans erreur.
    // Jeu mono-règne ⇒ chaîne racine linéaire ⇒ le composant auto-drille.
    const monoRegne = new Map([
      ['80021', {
        nom: 'Amiens',
        observations: [{ 'Cd Ref': '4001', 'Nb Obs': 10, 'An Obs': 2024, 'Mois Obs': 4 }],
        phenologie: [],
        totalObs: 10,
        totalEsp: 1,
      }],
    ])
    const onDrillChange = vi.fn()
    poseStore({
      ...defaultStoreState,
      isViewLocked: true,
      communeData: monoRegne,
    } as unknown as StoreShape)

    render(<TreeTaxonomique codeZone="80021" onDrillChange={onDrillChange} />)

    await waitFor(() => {
      expect(onDrillChange.mock.calls.at(-1)?.[0]).toBeTruthy()
    })
  })
})
