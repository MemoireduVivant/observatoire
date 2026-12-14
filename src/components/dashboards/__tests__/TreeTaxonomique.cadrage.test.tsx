// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

/**
 * Revue navigateur du porteur, 2026-07-29 (`/especes/?repr=tree`) — *« J'aimerais que l'arbre soit
 * le plus collé au bord possible de l'écran »* + *« lorsque je zoom un peu, les labels des classes
 * apparaissent »*.
 *
 * ⚠️ **Ce fichier teste le CÂBLAGE, pas les règles.** Les deux noyaux purs ont leurs propres suites
 * (`treeNaturalSize.test.ts`, `labelFit.test.ts`) et sont exhaustifs. Ce qui reste à prouver est
 * exactement ce que le compilateur NE PEUT PAS voir :
 *
 *  1. la mesure du cadre atteint réellement la taille passée à `@nivo/tree` (une `ref` posée sur le
 *     mauvais nœud, ou un effet qui ne se déclenche pas, compile parfaitement) ;
 *  2. le label lit le contexte de zoom **RELATIF** et non l'absolu. Les deux sont des
 *     `Context<number …>` : intervertir les deux imports compile, passe le typecheck, et redonne
 *     silencieusement le défaut d'origine. C'est le mode de panne exact que ce fichier existe pour
 *     attraper.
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

// `animated.g` → `<g>` nu, et `to(...)` évalué immédiatement : le label n'est testé que pour ce
// qu'il DÉCIDE (écrire ou non), jamais pour son animation.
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
  value?: number
  level?: number
  cdRef?: number | null
  isRest?: boolean
}

let capturedWidth: number | null = null
let capturedHeight: number | null = null
/**
 * La COUCHE de labels de l'Arbre espèce (story `backlog-halo-labels-zoom-trois-moteurs`, D4) : elle
 * a remplacé le `labelComponent` pour peindre en deux passes. Capturée dans `layers`.
 */
let capturedLabelComponent: React.ComponentType<Record<string, unknown>> | null = null
let capturedResetKey: string | number | undefined

// `PanZoomViewport` remplacé par un pass-through qui CAPTURE ses props. Les vrais exports du module
// (dont `PanZoomZoomContext`, que les tests de label fournissent eux-mêmes) sont préservés.
vi.mock('../PanZoomViewport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../PanZoomViewport')>()
  return {
    ...actual,
    default: ({ children, resetKey }: { children: React.ReactNode; resetKey?: string | number }) => {
      capturedResetKey = resetKey
      return <div data-testid="panzoom">{children}</div>
    },
  }
})

vi.mock('@nivo/tree', () => {
  const makeMock = () => {
    const MockTree = ({
      data,
      width,
      height,
      layers,
    }: {
      data: TaxonDatum
      width?: number
      height?: number
      layers?: unknown[]
    }) => {
      capturedWidth = width ?? null
      capturedHeight = height ?? null
      capturedLabelComponent =
        ((layers ?? []).find(
          (l) => typeof l === 'function' && (l as { name?: string }).name === 'EspeceTreeLabels'
        ) as React.ComponentType<Record<string, unknown>> | undefined) ?? null
      return <div data-testid="responsive-tree">{data.name}</div>
    }
    MockTree.displayName = 'MockTree'
    return MockTree
  }
  return {
    ResponsiveTree: makeMock(),
    Tree: makeMock(),
    // La couche de labels appelle le hook de placement de Nivo : ici il rend tels quels les labels
    // factices passés comme « nœuds » : le placement n'est pas l'objet de ces tests.
    useLabels: ({ nodes }: { nodes: unknown[] }) => nodes,
    commonDefaultProps: { label: 'id', labelsPosition: 'outward', orientLabel: true, labelOffset: 6 },
  }
})

const mockApplyFilterEvent = vi.fn()
const mockSetTaxoFocus = vi.fn()

const defaultStoreState = {
  communeData: new Map(),
  speciesData: new Map(),
  filters: {
    selectedMois: null, anneeDebut: null, anneeFin: null, selectedGroupe: null, selectedGroup2: null,
    selectedRegne: null, selectedPhylum: null, selectedClasse: null, selectedOrdre: null,
    selectedFamille: null, selectedRedListCategory: null, selectedStatutReglementaire: null,
    selectedAnnee: null,
  },
  applyFilterEvent: mockApplyFilterEvent,
  setTaxoFocus: mockSetTaxoFocus,
  chartRenderMode: 'dashboard' as const,
}

vi.mock('../../../store/useAppStore', () => ({ useAppStore: vi.fn(() => defaultStoreState) }))
vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: vi.fn((obs: unknown[]) => obs),
}))

import TreeTaxonomique from '../TreeTaxonomique'
import { useAppStore } from '../../../store/useAppStore'
import { PanZoomScaleContext, PanZoomZoomContext } from '../PanZoomViewport'
import { LABEL_HALO, haloStrokeWidth } from '@/lib/especes/segmentPaint'
import { especeTreeLabelFontSize } from '@/lib/especes/labelFit'

/** 2 règnes (pas d'auto-drill), 3 espèces — `treeDepth` = 3 arêtes au cadrage de base. */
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

/**
 * Arbre RICHE — 24 classes distinctes sous 2 règnes, donc 24 feuilles au cadrage de base
 * (`BASE_RENDER_DEPTH = 3`).
 *
 * ⚠️ **Le nombre de feuilles n'est pas décoratif, c'est ce qui met le geste en régime.** La hauteur
 * vaut `leafCount × 24`, et la largeur visée en découle (`height × ratioCadre`). Sous ~20 feuilles
 * dans un cadre panoramique, la largeur visée tombe SOUS le plancher de colonne et le noyau rend —
 * correctement — la taille historique. Un test bâti sur la fixture à 3 espèces mesure donc le
 * plancher en croyant mesurer le ratio, et reste vert quoi qu'on casse.
 */
const especeTreeSourceRiche = {
  speciesData: new Map(
    Array.from({ length: 24 }, (_, i) => [
      `8${String(i).padStart(3, '0')}`,
      {
        regne: i % 2 === 0 ? 'Fungi' : 'Plantae',
        phylum: `Phylum${i}`,
        classe: `Classe${i}`,
        ordre: `Ordre${i}`,
        famille: `Famille${i}`,
      },
    ])
  ),
  observedCdRefs: new Set(Array.from({ length: 24 }, (_, i) => `8${String(i).padStart(3, '0')}`)),
  cdRefByNode: new Map<string, number>([['regne:Fungi', 5000], ['regne:Plantae', 6000]]),
}

/** Stub des dimensions du cadre — jsdom rend `clientWidth`/`clientHeight` à 0 en toutes circonstances. */
function stubTailleDuCadre(width: number, height: number) {
  const descW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  const descH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => height })
  return () => {
    if (descW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', descW)
    if (descH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', descH)
  }
}

let restaurerTaille: (() => void) | null = null

beforeEach(() => {
  vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
  capturedWidth = null
  capturedHeight = null
  capturedLabelComponent = null
  capturedResetKey = undefined
})

afterEach(() => {
  restaurerTaille?.()
  restaurerTaille = null
})

describe('TreeTaxonomique — l’arbre prend la forme de son cadre (levier 1)', () => {
  it('cadre NON mesuré → taille historique : aucune régression au premier rendu', async () => {
    // jsdom sans stub = `clientWidth` 0. C'est aussi l'état du tout premier rendu en navigateur,
    // avant que l'effet de mesure n'ait couru.
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} />)
    await waitFor(() => expect(capturedWidth).not.toBeNull())
    // ⚠️ Gouttière droite portée de 200 à 280 px par `backlog-arbre-inconnu-libelle-honnete` :
    // les libellés de rang non renseigné (`Embranchement non renseigné`, ~266 px à la police
    // plafond) sortaient du SVG et étaient rognés SANS ellipse. Le golden suit la constante ;
    // ce qu'il verrouille est la FORMULE (colonnes × pas + gouttières), pas le nombre.
    expect(capturedWidth).toBe(3 * 190 + 140 + 280) // 990
  })

  it('cadre PANORAMIQUE mesuré → la largeur suit le cadre (le vide des 2/3 disparaît)', async () => {
    restaurerTaille = stubTailleDuCadre(1149, 582) // l'écran du porteur
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSourceRiche} />)

    // ⚠️ `waitFor` sur l'assertion FINALE, jamais sur « une valeur est arrivée » : le tout premier
    // rendu passe forcément par 990 (cadre pas encore mesuré), et attendre `!== null` capturerait
    // cet état transitoire — un test qui échouerait pour la raison inverse de celle qu'il croit.
    await waitFor(() => expect(capturedWidth!).toBeGreaterThan(990))
    // … et sa forme est celle du cadre, à 2 % près — c'est ce qui empêche le `Math.min` de
    // `computeFitWhole` de laisser un axe perdant, donc ce qui colle le dessin aux bords.
    const ratio = capturedWidth! / capturedHeight!
    expect(ratio).toBeGreaterThan((1149 / 582) * 0.98)
    expect(ratio).toBeLessThan((1149 / 582) * 1.02)
  })

  it('⭐ un changement de taille de contenu REFIT le viewport (sinon l’arbre part à droite)', async () => {
    // ⚠️ CE TEST NAÎT D'UNE RÉGRESSION VUE À L'ÉCRAN, pas d'une revue de code. `usePanZoom` lit la
    // taille de contenu depuis une ref NON RÉACTIVE et ne re-fit que sur `resetKey` / resize du
    // viewport — délibérément, pour qu'un changement de LOD n'écrase pas la reposition focus.
    // Conséquence : la largeur passait de 910 à ~1620 au 2ᵉ rendu (mesure du cadre) SANS que le
    // cadrage suive. Le fit restait celui de 910 ⇒ `tx = (1149 − 0,665×910)/2 = 272` au lieu de 34 :
    // l'arbre partait ~240 px à droite et se faisait couper au bord. Tout était juste sauf le
    // cadrage — et aucun test unitaire de taille ne pouvait le voir.
    //
    // Le `resetKey` est assis sur la MESURE DU CADRE, jamais sur la taille naturelle : sinon chaque
    // focus (qui change `leafCount`) re-fitterait et annulerait la reposition — précisément ce que
    // la ref non réactive de `usePanZoom` protège.
    restaurerTaille = stubTailleDuCadre(1149, 582)
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSourceRiche} />)
    await waitFor(() => expect(capturedResetKey).toBe('1149x582'))
  })

  it('cadre PORTRAIT mesuré → jamais plus étroit qu’avant le geste', async () => {
    restaurerTaille = stubTailleDuCadre(420, 1100)
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSourceRiche} />)
    await waitFor(() => expect(capturedWidth).not.toBeNull())
    // Plancher = la largeur naturelle (colonnes + gouttières), pas un nombre en soi : il suit
    // `LABEL_GUTTER_RIGHT`, porté à 280 par `backlog-arbre-inconnu-libelle-honnete`.
    expect(capturedWidth).toBe(990)
  })
})

describe('TreeTaxonomique — le label lit le zoom RELATIF au fit (levier 2)', () => {
  /** Label factice : la couche ne lit que `level`, `uid` et les champs de placement. */
  const faireLabel = (level: number, uid: string) => ({
    id: uid,
    x: 10,
    y: 20,
    rotation: 0,
    label: 'Agaricomycetes',
    textAnchor: 'start' as const,
    baseline: 'central' as const,
    node: { uid, data: { name: 'Agaricomycetes', level } },
  })

  async function recupererLabelComponent() {
    render(<TreeTaxonomique codeZone="" treeSource={especeTreeSource} />)
    await waitFor(() => expect(capturedLabelComponent).not.toBeNull())
    return capturedLabelComponent!
  }

  it('⭐ z = 1 (cadrage initial) → le rang Classe est NOMMÉ — le défaut rapporté', async () => {
    const Label = await recupererLabelComponent()
    const { container } = render(
      <PanZoomZoomContext.Provider value={1}>
        <svg><Label nodes={[faireLabel(3, 'Vivant.Fungi.Basidiomycota.Agaricomycetes')]} /></svg>
      </PanZoomZoomContext.Provider>
    )
    expect(container.querySelector('text')).not.toBeNull()
  })

  it('⭐⭐ z = 0,3 (dézoom) → la Classe est muette : c’est bien le contexte RELATIF qui est lu', async () => {
    // ⚠️ CE TEST EST LE DISCRIMINANT. Le composant est monté sous un Provider du contexte
    // RELATIF seulement. S'il lisait `PanZoomScaleContext` (l'absolu, défaut hors Provider = 1),
    // il verrait « 1 » et écrirait le label → rouge. Intervertir les deux imports ne casse ni la
    // compilation ni aucun autre test : celui-ci est le seul filet.
    const Label = await recupererLabelComponent()
    const { container } = render(
      <PanZoomZoomContext.Provider value={0.3}>
        <svg><Label nodes={[faireLabel(3, 'Vivant.Fungi.Basidiomycota.Agaricomycetes')]} /></svg>
      </PanZoomZoomContext.Provider>
    )
    expect(container.querySelector('text')).toBeNull()
  })

  it('⭐ le label porte le style de la Couronne : halo blanc, graisse par rang, teinte de branche', async () => {
    // Revue navigateur 2026-07-29 (2ᵉ passe) — *« appliquer la couleur, la taille et le contour
    // blanc des labels travaillés pour la Couronne »*. Les constantes viennent du module de
    // peinture PARTAGÉ : ce test échoue si l'Arbre se met à en recopier un 2ᵉ exemplaire.
    const Label = await recupererLabelComponent()
    const { container } = render(
      <PanZoomScaleContext.Provider value={4}>
        <PanZoomZoomContext.Provider value={1}>
          <svg><Label nodes={[faireLabel(3, 'Vivant.Fungi.Basidiomycota.Agaricomycetes')]} /></svg>
        </PanZoomZoomContext.Provider>
      </PanZoomScaleContext.Provider>
    )
    // Story `backlog-halo-labels-zoom-trois-moteurs` (D4) : DEUX passes : le halo seul, puis le
    // texte seul, par-dessus TOUS les halos. Le halo d'un nom ne peut plus manger la lettre voisine.
    const halo = container.querySelector('[data-passe="halo"] text')!
    const texte = container.querySelector('[data-passe="texte"] text')!
    const passes = [...container.querySelectorAll('[data-passe]')].map((g) => g.getAttribute('data-passe'))
    expect(passes).toEqual(['halo', 'texte'])

    expect(halo.getAttribute('stroke')).toBe(LABEL_HALO)
    expect(halo.getAttribute('fill')).toBe('none')
    // D1 + D5 : largeur en UNITÉS UTILISATEUR, proportionnelle à la police écran, au MÊME scale.
    const police = especeTreeLabelFontSize(4)
    expect(Number(halo.getAttribute('stroke-width'))).toBeCloseTo(haloStrokeWidth(4, police * 4), 10)
    // ⛔ Plus de `non-scaling-stroke` : faux dans les trois moteurs sous le `scale()` CSS (spike P1).
    expect(halo.getAttribute('vector-effect')).toBeNull()
    // D3 : pas d'éperons de `miter` sur les angles des glyphes.
    expect(halo.getAttribute('stroke-linejoin')).toBe('round')

    expect(texte.getAttribute('stroke')).toBeNull()
    // Même position, même police, même libellé : le halo reste exactement sous sa lettre.
    for (const attr of ['transform', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline']) {
      expect(halo.getAttribute(attr), attr).toBe(texte.getAttribute(attr))
    }
    expect(halo.textContent).toBe(texte.textContent)
    // Rang 3 (Classe) = hors tronc ⇒ fût épaissi, pas graisse de titre.
    expect(texte.getAttribute('font-weight')).toBe('500')
    // ⚠️ L'encre n'est PAS le gris en dur d'avant le geste : c'est une teinte de branche.
    expect(texte.getAttribute('fill')).not.toBe('#374151')
    expect(texte.getAttribute('fill')).not.toBe('none')
  })

  it('le TRONC (Vivant/Règne/Phylum) garde la graisse de titre — parité Couronne', async () => {
    const Label = await recupererLabelComponent()
    const { container } = render(
      <PanZoomZoomContext.Provider value={1}>
        <svg><Label nodes={[faireLabel(1, 'Vivant.Fungi')]} /></svg>
      </PanZoomZoomContext.Provider>
    )
    expect(container.querySelector('text')!.getAttribute('font-weight')).toBe('600')
  })

  it('hors viewport (contexte à `null`) → écrit : aucun masquage sans mesure', async () => {
    const Label = await recupererLabelComponent()
    const { container } = render(
      <svg><Label nodes={[faireLabel(5, 'Vivant.Fungi.Basidiomycota.Agaricomycetes.Agaricales.Amanitaceae')]} /></svg>
    )
    expect(container.querySelector('text')).not.toBeNull()
  })
})
