// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — Sidebar : virtualisation de la liste des territoires
 * (story `backlog-perf-sidebar-virtualisation`, T2→T6).
 *
 * ⚠️ CE QUE CES TESTS PROUVENT, ET CE QU'ILS NE PROUVENT PAS.
 * Ils prouvent le MONTAGE : combien de lignes et combien de `<svg>` entrent dans le
 * DOM pour 2 457 zones. Ils ne prouvent RIEN sur le TBT, le LCP ni la fluidité — ces
 * chiffres-là dépendent du CPU, du bridage et de la présence de données, ils sont
 * mesurés à la main en T8 et consignés dans le fichier de story (AC-6), délibérément
 * HORS CI (un seuil de perf sur runner partagé clignote, et un test qui clignote est
 * mis en `skip` en trois semaines). Ne pas vendre ce fichier comme une preuve de
 * performance.
 *
 * ⚠️ INJECTION DES DIMENSIONS — par `observeElementRect`/`observeElementOffset`, qui
 * sont des OPTIONS PUBLIQUES de `useVirtualizer`, et surtout PAS par un mock de
 * `getBoundingClientRect`. jsdom ne calcule aucun layout : tout rect y vaut 0, donc
 * sans injection le virtualiseur monte zéro ligne et TOUS les plafonds de ce fichier
 * passeraient trivialement. Un mock de `getBoundingClientRect` marcherait aujourd'hui
 * et casserait au prochain bump de `@tanstack/react-virtual` (c'est un détail
 * d'implémentation) ; les deux options, elles, sont du contrat.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react'

// ─── Fenêtre virtuelle injectée ────────────────────────────────────────────────
// 560 px = la hauteur mesurée en production de la zone scrollable de la card
// « Territoires » sur un écran ordinaire. À 86 px la ligne, elle en montre ~7 —
// exactement le chiffre relevé par l'audit (7 visibles pour 2 457 montées).
const FENETRE_PX = 560
/** Décalage de scroll courant — mutable, poussé aux abonnés par `pousserOffset`. */
let offsetCourant = 0
const abonnesOffset = new Set<(offset: number, isScrolling: boolean) => void>()
/**
 * Espion du POINT DE PASSAGE unique de tout scroll programmatique (`scrollToIndex`
 * comme `scrollToOffset` y aboutissent). Compter ici plutôt que de mocker
 * `scrollToIndex` garde le VRAI virtualiseur en jeu : on observe l'effet, pas l'appel.
 */
const scrollToFnSpy = vi.fn<(offset: number) => void>()
/**
 * Espions des DEUX gestes programmatiques, distingués exprès :
 *   - `scrollToIndexSpy`  → « amène la zone sélectionnée à l'écran » (T6 / AC-7-8)
 *   - `scrollToOffsetSpy` → « remets la liste en tête » (T5 / AC-10)
 * Les confondre sur `scrollToFn` les rendrait indistinguables : sous jsdom, le second
 * vaut 0 et le premier est CLAMPÉ à 0 (cf. la note sur `scrollHeight` plus bas).
 */
const scrollToIndexSpy = vi.fn<(index: number, opts?: unknown) => void>()
const scrollToOffsetSpy = vi.fn<(offset: number, opts?: unknown) => void>()

/**
 * Notifie les abonnés SANS `act()` — c'est le chemin des scrolls PROGRAMMATIQUES
 * (`scrollToIndex`/`scrollToOffset`), déclenchés depuis un effect React. Envelopper
 * d'un `act()` imbriqué à cet endroit avale la notification : React refuse d'imbriquer
 * un `act` synchrone dans une phase de commit, le virtualiseur reste sur son ancien
 * offset, et la ligne visée n'est jamais montée.
 */
function notifierOffset(px: number) {
  offsetCourant = px
  abonnesOffset.forEach(cb => cb(px, false))
}

/** Scroll UTILISATEUR, depuis le corps d'un test : lui a besoin de son `act()`. */
function pousserOffset(px: number) {
  act(() => { notifierOffset(px) })
}

vi.mock('@tanstack/react-virtual', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-virtual')>()
  return {
    ...actual,
    useVirtualizer: (options: Parameters<typeof actual.useVirtualizer>[0]) =>
      patcherEspions(actual.useVirtualizer({
        ...options,
        // jsdom n'a ni ResizeObserver utile ni layout : on sert la fenêtre en dur.
        observeElementRect: (_instance, cb) => { cb({ width: 300, height: FENETRE_PX }) },
        observeElementOffset: (_instance, cb) => {
          cb(offsetCourant, false)
          abonnesOffset.add(cb)
          return () => { abonnesOffset.delete(cb) }
        },
        // `scrollToIndex` passe par là ; sans elle jsdom lèverait sur `scrollTo`.
        scrollToFn: (offset: number) => { scrollToFnSpy(offset); notifierOffset(offset) },
      } as Parameters<typeof actual.useVirtualizer>[0])),
  }
})

/**
 * Enveloppe les deux gestes programmatiques de l'instance RÉELLE, une seule fois par
 * instance (`__espionne`). On garde ainsi le vrai virtualiseur — donc le vrai calcul
 * de fenêtre, qui est ce que ce fichier prouve — tout en observant ce que le composant
 * lui DEMANDE.
 */
function patcherEspions<T extends { scrollToIndex: (...a: never[]) => void; scrollToOffset: (...a: never[]) => void }>(v: T): T {
  const marque = v as T & { __espionne?: boolean }
  if (marque.__espionne) return v
  marque.__espionne = true
  const index = v.scrollToIndex.bind(v)
  const offset = v.scrollToOffset.bind(v)
  // ⚠️ `...args` et non `(x, o)` : une signature fixe enregistrerait un second
  // argument `undefined` que l'appelant n'a jamais passé, et `toHaveBeenCalledWith(0)`
  // échouerait en affirmant le contraire de ce qui s'est produit.
  v.scrollToIndex = ((...args: never[]) => { scrollToIndexSpy(...(args as unknown as [number, unknown])); return index(...args) }) as T['scrollToIndex']
  v.scrollToOffset = ((...args: never[]) => { scrollToOffsetSpy(...(args as unknown as [number, unknown])); return offset(...args) }) as T['scrollToOffset']
  return v
}

// ─── Store mock (même montage que Sidebar.test.tsx) ───────────────────────────
const store = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  let state: Record<string, unknown> = {}
  return {
    get: () => state,
    init: (s: Record<string, unknown>) => { state = s; listeners.clear() },
    set: (patch: Record<string, unknown>) => {
      state = { ...state, ...patch }
      listeners.forEach((l) => l())
    },
    subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } },
  }
})

vi.mock('@/store/useAppStore', async () => {
  const React_ = await import('react')
  return {
    useAppStore: (selector?: (s: Record<string, unknown>) => unknown) => {
      const snap = React_.useSyncExternalStore(store.subscribe, store.get, store.get)
      return selector ? selector(snap) : snap
    },
  }
})

const pushMock = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }))

const loadTerritoireStatsMock = vi.fn()
vi.mock('@/utils/csvLoader', () => ({
  loadTerritoireStats: (...args: unknown[]) => loadTerritoireStatsMock(...args),
}))

vi.mock('@/components/ChoroplethControls', () => ({ default: () => null }))
vi.mock('@/components/ChoroplethTaxoSearch', () => ({ default: () => null }))
vi.mock('@/components/ToggleSwitch', () => ({ default: () => null }))

import Sidebar from '../Sidebar'

/**
 * 2 457 communes — la volumétrie RÉELLE du type `com` sur l'instance mesurée. Ce
 * n'est pas un chiffre rond arbitraire : c'est la baseline de l'audit du 2026-07-28
 * (2 457 lignes montées, 9 828 `<svg>`, 19 656 `<path>`). Le faire baisser
 * affaiblirait tous les plafonds de ce fichier.
 */
const NB_ZONES = 2457
const ZONES = Array.from({ length: NB_ZONES }, (_, i) => ({
  code: String(60000 + i),
  nom: `Commune ${String(i).padStart(4, '0')}`,
  nb_obs: 10 + i,
  nb_esp: 3 + (i % 40),
}))

const setSelectedCommune = vi.fn((v: string | null) => store.set({ selectedCommune: v }))
const setSelectedZone = vi.fn((v: unknown) => store.set({ selectedZone: v }))

function baseState() {
  return {
    selectedCommune: null,
    setSelectedCommune,
    selectedZone: null,
    setSelectedZone,
    showCommunes: true,
    setShowCommunes: vi.fn(),
    show3D: false,
    setShow3D: vi.fn(),
    mapStyle: 'streets',
    setMapStyle: vi.fn(),
    setCommuneData: vi.fn(),
    activeTerritoireType: 'com',
    setActiveTerritoireType: vi.fn((v: string) => store.set({ activeTerritoireType: v })),
    typesTerritoire: null,
    adminBasemapsConfig: null,
    choroplethEnabled: false,
    choroplethError: null,
    choroplethConfigRows: null,
    setChoroplethEnabled: vi.fn(),
    choroplethFiltre: null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  store.init(baseState())
  loadTerritoireStatsMock.mockResolvedValue(ZONES)
  offsetCourant = 0
  abonnesOffset.clear()
  scrollToFnSpy.mockClear()
  scrollToIndexSpy.mockClear()
  scrollToOffsetSpy.mockClear()
  Element.prototype.scrollIntoView = vi.fn() as unknown as Element['scrollIntoView']
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo']
  handlersMotion.length = 0
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: (_: string, h: (e: { matches: boolean }) => void) => { handlersMotion.push(h) },
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia
})

afterEach(cleanup)

/**
 * Handlers `change` posés par `usePrefersReducedMotion` — permettent de simuler
 * l'activation OS de « Réduire les animations » EN COURS DE SESSION. C'est un geste
 * utilisateur réel, et c'est le seul qui fasse varier une dépendance de l'effect
 * scroll-to-selected SANS toucher à la sélection : exactement ce qu'il faut pour
 * prouver que la garde d'identité mord (cf. AC-8, 3ᵉ cas).
 */
const handlersMotion: Array<(e: { matches: boolean }) => void> = []

// ⚠️ STUB DE LAYOUT — `scrollHeight` / `clientHeight`, et RIEN D'AUTRE.
//
// jsdom ne calcule aucun layout : ces deux propriétés y valent 0 sur tout élément.
// Or `getMaxScrollOffset()` du virtualiseur les lit directement
// (`scrollHeight - clientHeight`) et CLAMPE tout scroll programmatique à cette borne :
// sans stub, `scrollToIndex(1200)` demande bien l'index 1200 mais atterrit à l'offset
// 0, et les tests T5/T6 deviennent indistinguables.
//
// ⚠️ Ce n'est PAS le mock de `getBoundingClientRect` que le cadrage interdit : celui-là
// détournerait la MESURE DE FENÊTRE du virtualiseur (un détail d'implémentation, qui
// casse au prochain bump). La fenêtre, elle, reste injectée par `observeElementRect`,
// l'option publique. Ici on ne fait que rendre à jsdom deux propriétés DOM standard
// qu'un vrai navigateur calcule.
// ⚠️ RESTAURÉ EN `afterAll` (correctif de revue 2026-07-29). Ces deux getters sont
// posés sur le PROTOTYPE GLOBAL, au chargement du module. Tant que Vitest isole par
// fichier, c'est sans conséquence — mais le jour où quelqu'un passe la CI en
// `--no-isolate` / `singleThread` pour l'accélérer, TOUT élément de TOUTES les suites
// se mettrait à rapporter `clientHeight === 560`, avec des échecs à distance
// impossibles à rattacher à ce fichier.
const descripteursOriginaux = {
  clientHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight'),
  scrollHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight'),
}
Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
  configurable: true,
  get() { return FENETRE_PX },
})
Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
  configurable: true,
  get(this: HTMLElement) {
    // La hauteur réservée par le spacer virtuel — pour le conteneur scrollable, c'est
    // exactement ce que le navigateur mesurerait ; pour tout autre élément, 0.
    const liste = this.querySelector?.('[data-testid="zone-list"]') as HTMLElement | null
    return liste ? parseInt(liste.style.height, 10) || 0 : 0
  },
})
afterAll(() => {
  for (const [nom, desc] of Object.entries(descripteursOriginaux)) {
    if (desc) Object.defineProperty(HTMLElement.prototype, nom, desc)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[nom]
  }
})

/** Les lignes de zone RÉELLEMENT MONTÉES dans le DOM. */
function lignes(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-testid="zone-row"]'))
}

/**
 * ⚠️ SENTINELLE DE RENDU — les lignes montées, et plus le compteur de résultats.
 * Tout ce fichier attendait auparavant `zone-count` pour savoir que les zones étaient
 * chargées ; ce compteur a été RETIRÉ le 2026-07-29 (arbitrage produit, AC-3/AC-A4
 * annulés — cf. la note dans `Sidebar.tsx`). La sentinelle de remplacement doit rester
 * un signal POSITIF de montage : `toBeGreaterThan(0)` et jamais un simple `getByRole`,
 * sinon un virtualiseur qui monterait ZÉRO ligne (mode d'échec n°1 en jsdom, quand la
 * fenêtre injectée vaut 0) laisserait passer tous les plafonds de ce fichier.
 */
async function renderSidebar() {
  const utils = render(<Sidebar />)
  await waitFor(() => expect(lignes(utils.container).length).toBeGreaterThan(0))
  return utils
}

function chercher(valeur: string) {
  fireEvent.change(screen.getByPlaceholderText('Nom de la commune'), { target: { value: valeur } })
}

// ─────────────────────────────────────────────────────────────────────────────
// T2 — AC-3 / AC-A4 : SUPPRIMÉS le 2026-07-29 (arbitrage produit).
//
// Le compteur « 2 457 résultats » et sa région `aria-live` ont été retirés de la
// Sidebar sur demande explicite, avec la totalité du bandeau qui les portait. Les
// 5 tests qui les verrouillaient sont donc partis avec eux — les GARDER en les
// pointant vers un nœud absent en aurait fait des tests toujours rouges, et les
// mettre en `skip` aurait laissé croire à un différé alors que la décision est prise.
//
// ⚠️ CE QUI RESTE VRAI ET N'EST PLUS TESTÉ ICI : la virtualisation retire du DOM le
// texte des ~2 433 lignes non montées, donc `Ctrl+F` ne trouve plus les communes hors
// fenêtre. Le seul chemin restant vers elles est le champ de recherche collant —
// c'est `AC-A5` (E2E `sidebar-virtualisation.spec.ts`) qui le tient désormais SEUL.
// Le supprimer laisserait la liste sans aucune porte d'entrée pour 2 433 communes.
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// T3 — AC-1 / AC-2 / AC-9 : la virtualisation elle-même.
// ─────────────────────────────────────────────────────────────────────────────
describe('T3 — virtualisation du montage', () => {
  it('AC-1 — 2 457 zones, fenêtre 560 px ⇒ au plus 24 lignes montées', async () => {
    const { container } = await renderSidebar()
    // 7 visibles + overscan 8 en haut + 8 en bas + marge. Le seuil d'échec dur du
    // cadrage est 100 ; 24 est le plafond serré qu'on tient réellement.
    expect(lignes(container).length).toBeLessThanOrEqual(24)
    // …et le témoin POSITIF : la liste n'est pas vide. Sans lui, une régression qui
    // monterait ZÉRO ligne (le mode d'échec n°1 de `useVirtualizer` en jsdom, quand
    // la fenêtre mesure 0) laisserait ce test vert en ne prouvant plus rien.
    expect(lignes(container).length).toBeGreaterThanOrEqual(7)
  })

  it('AC-2 — au plus 96 <svg> dans la liste (≤ 24 lignes × 4 icônes)', async () => {
    // ⚠️ SEUL chiffre de la mesure prod qui se transporte fidèlement en jsdom : c'est
    // un ratio de MONTAGE, pas un coût de rendu. Baseline : 9 828 `<svg>` produits par
    // la liste, soit 100 % des `<path>` de la page.
    const { container } = await renderSidebar()
    const liste = container.querySelector('[data-testid="zone-list"]') as HTMLElement
    expect(liste).not.toBeNull()
    expect(liste.querySelectorAll('svg').length).toBeLessThanOrEqual(96)
  })

  it('AC-9 — filtre sans résultat : aucun crash, zéro ligne', async () => {
    // ⚠️ `useVirtualizer` est un HOOK : il doit être appelé HORS de la garde
    // `visibleZones.length > 0`. `count: 0` est parfaitement légal ; l'appeler dans la
    // branche produit « Rendered fewer hooks than expected » au premier filtre vide —
    // c'est-à-dire à la première frappe malheureuse d'un utilisateur.
    const { container } = await renderSidebar()
    chercher('zzzzz-aucune-chance')
    await waitFor(() => expect(lignes(container)).toHaveLength(0))
    // Puis on revient : la liste se remonte (preuve qu'on n'a pas cassé le hook).
    chercher('')
    await waitFor(() => expect(lignes(container).length).toBeGreaterThan(0))
  })

  it('AC-NEG-1 — aucune animation d’entrée sur les lignes, au montage ET après scroll', async () => {
    const { container } = await renderSidebar()
    const liste = container.querySelector('[data-testid="zone-list"]') as HTMLElement
    expect(liste.querySelectorAll('.slide-in-right, .fade-in-scale')).toHaveLength(0)

    // Un scroll qui rend de NOUVEAUX index — c'est le recyclage, le seul moment où une
    // animation d'entrée se voit (et où un « animer seulement au premier rendu »
    // mentirait).
    const avant = lignes(container).map(l => l.textContent)
    pousserOffset(86 * 400)
    await waitFor(() => expect(lignes(container).map(l => l.textContent)).not.toEqual(avant))
    expect(liste.querySelectorAll('.slide-in-right, .fade-in-scale')).toHaveLength(0)
  })

  it('AC-NEG-3 — aucun id de dégradé dupliqué dans le DOM, avant et après scroll', async () => {
    // Deux `id` identiques dans un document SVG = rendu INDÉFINI : l'icône devient
    // grise, sans qu'aucune erreur ne soit levée. Le recyclage est ce qui pourrait
    // remonter deux fois la même zone pendant une transition.
    const { container } = await renderSidebar()
    const ids = () => Array.from(container.querySelectorAll('linearGradient')).map(g => g.id)
    expect(new Set(ids()).size).toBe(ids().length)

    pousserOffset(86 * 400)
    await waitFor(() => expect(lignes(container).length).toBeGreaterThan(0))
    expect(new Set(ids()).size).toBe(ids().length)
  })

  it('la liste reste montée quand la card « Territoires » est masquée par l’overlay', async () => {
    // ⚠️ Piège identifié au cadrage : l'overlay du sélecteur passe le conteneur
    // scrollable en `inert` + `opacity-0`. Si une hauteur 0 remontait dans la chaîne,
    // `observeElementRect` renverrait 0 et le virtualiseur monterait ZÉRO ligne — la
    // liste réapparaîtrait VIDE au repli de l'overlay.
    const { container } = await renderSidebar()
    const selecteur = container.querySelector<HTMLButtonElement>(
      'button[aria-haspopup="listbox"]:not([role="combobox"])'
    )!
    fireEvent.click(selecteur)
    fireEvent.mouseDown(selecteur)
    fireEvent.click(selecteur)
    await waitFor(() => expect(lignes(container).length).toBeGreaterThanOrEqual(7))
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// T4 — AC-5 : la hauteur totale, donc la FIN DE LISTE atteignable.
// ─────────────────────────────────────────────────────────────────────────────
describe('T4 — hauteur totale et fin de liste (AC-5)', () => {
  it('le conteneur réserve la hauteur des 2 457 lignes, pas celle des lignes montées', async () => {
    // ⚠️ PIÈGE N°1 DE LA VIRTUALISATION. Si le spacer vaut la hauteur des lignes
    // MONTÉES (24 × 86) au lieu du total (2 457 × 86), l'ascenseur n'a plus de course :
    // la liste paraît complète, on scrolle de deux crans, et les 2 400 dernières
    // communes deviennent INATTEIGNABLES. Aucune erreur, aucun test naturellement rouge.
    const { container } = await renderSidebar()
    const liste = container.querySelector('[data-testid="zone-list"]') as HTMLElement
    expect(liste.style.height).toBe(`${NB_ZONES * 86}px`)
  })

  it('scrollé tout en bas, la DERNIÈRE zone est montée et cliquable', async () => {
    const { container } = await renderSidebar()
    pousserOffset(NB_ZONES * 86 - FENETRE_PX)

    const derniere = ZONES[NB_ZONES - 1]
    await waitFor(() => {
      expect(lignes(container).some(l => l.textContent?.includes(derniere.nom))).toBe(true)
    })
    const ligne = lignes(container).find(l => l.textContent?.includes(derniere.nom))!
    // ⚠️ Le clic porte sur le BOUTON OVERLAY, pas sur la ligne (patron PREP-2, revue
    // 2026-07-29) : c'est lui qui porte `onClick`, la ligne est un `<div>` inerte.
    fireEvent.click(ligne.querySelector('button[aria-pressed]')!)
    expect(setSelectedCommune).toHaveBeenCalledWith(derniere.code)
  })

  it('la hauteur totale suit le FILTRE (sinon l’ascenseur ment après une recherche)', async () => {
    const { container } = await renderSidebar()
    chercher('Commune 000')  // 10 résultats : 0000 → 0009
    await waitFor(() => expect(lignes(container)).toHaveLength(10))
    const liste = container.querySelector('[data-testid="zone-list"]') as HTMLElement
    expect(liste.style.height).toBe(`${10 * 86}px`)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// T5 — AC-10 : réinitialisation du scroll.
// ─────────────────────────────────────────────────────────────────────────────
describe('T5 — réinitialisation du scroll (AC-10)', () => {
  it('changer la recherche ramène en tête, et la 1ʳᵉ ligne est la 1ʳᵉ zone FILTRÉE', async () => {
    const { container } = await renderSidebar()
    pousserOffset(86 * 1500)
    await waitFor(() => expect(lignes(container)[0].textContent).not.toContain('Commune 0000'))

    chercher('Commune 02')
    await waitFor(() => expect(lignes(container)[0]?.textContent).toContain('Commune 0200'))
    expect(offsetCourant).toBe(0)
  })

  it('changer de type de territoire ramène en tête', async () => {
    const { container } = await renderSidebar()
    pousserOffset(86 * 1500)
    await waitFor(() => expect(offsetCourant).toBe(86 * 1500))

    act(() => { store.set({ activeTerritoireType: 'epci' }) })
    await waitFor(() => expect(scrollToOffsetSpy).toHaveBeenCalledWith(0))
    expect(offsetCourant).toBe(0)
    expect(lignes(container)[0]?.textContent).toContain('Commune 0000')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// T6 — AC-7 / AC-8 : rendre visible la zone sélectionnée depuis la CARTE.
// ─────────────────────────────────────────────────────────────────────────────
describe('T6 — scroll-to-selected (AC-7 / AC-8)', () => {
  it('AC-7 — une sélection venue de la carte, à l’index 1 200, est amenée à l’écran UNE FOIS', async () => {
    // ⚠️ `scrollIntoView` ne peut PAS servir en liste virtualisée : la ligne visée
    // n'est pas montée quand elle est hors fenêtre — précisément le cas où l'on
    // voudrait scroller. `scrollToIndex` en est l'équivalent exact.
    const { container } = await renderSidebar()
    scrollToIndexSpy.mockClear()

    act(() => { store.set({ selectedCommune: ZONES[1200].code }) })

    await waitFor(() => expect(scrollToIndexSpy).toHaveBeenCalledTimes(1))
    // …avec le bon INDEX, et sans recentrage gratuit (`align: 'auto'` = l'équivalent
    // virtualisé de l'ancien `block: 'nearest'`).
    expect(scrollToIndexSpy).toHaveBeenCalledWith(1200, expect.objectContaining({ align: 'auto' }))
    // …et l'effet est RÉEL : la ligne est effectivement montée.
    await waitFor(() => {
      expect(lignes(container).some(l => l.textContent?.includes(ZONES[1200].nom))).toBe(true)
    })
  })

  it('AC-8 — il NE se redéclenche PAS au scroll manuel', async () => {
    await renderSidebar()
    act(() => { store.set({ selectedCommune: ZONES[1200].code }) })
    await waitFor(() => expect(scrollToIndexSpy).toHaveBeenCalled())
    scrollToIndexSpy.mockClear()

    pousserOffset(86 * 5)
    pousserOffset(86 * 900)

    expect(scrollToIndexSpy).not.toHaveBeenCalled()
  })

  it('AC-8 — il NE se redéclenche PAS à chaque frappe dans la recherche', async () => {
    // ⚠️ Sans cet AC on livre pire que le bug d'origine : une liste qui ramène
    // l'utilisateur de force sur sa sélection à chaque caractère tapé. Le déclencheur
    // doit être le CHANGEMENT D'IDENTITÉ sélectionnée, jamais l'index — qui, lui,
    // bouge à chaque frappe puisqu'il est dérivé de la liste filtrée.
    const { container } = await renderSidebar()
    act(() => { store.set({ selectedCommune: ZONES[1200].code }) })
    await waitFor(() => expect(scrollToIndexSpy).toHaveBeenCalled())
    scrollToIndexSpy.mockClear()

    chercher('Commune 12')
    chercher('Commune 120')
    await waitFor(() => expect(lignes(container)).toHaveLength(10))

    // AUCUN recentrage sur la sélection…
    expect(scrollToIndexSpy).not.toHaveBeenCalled()
    // …et le témoin POSITIF : la remise en tête d'AC-10, elle, a bien eu lieu. Sans
    // lui, ce test resterait vert si plus rien ne scrollait du tout.
    expect(scrollToOffsetSpy).toHaveBeenCalledWith(0)
  })

  it('AC-8 — il NE se redéclenche PAS quand une AUTRE dépendance de l’effet change', async () => {
    // ⚠️ CE TEST EST LE SEUL QUI MORDE SUR LA GARDE D'IDENTITÉ
    // (`derniereZoneScrolleeRef`). Les deux cas précédents ne la touchent pas : au
    // scroll manuel l'effet ne rejoue pas du tout, et taper dans la recherche VIDE la
    // sélection (cf. `handleSearchChange`), donc l'effet sort par sa première garde.
    // Contrôle de mutation : retirer la ligne `if (derniereZoneScrolleeRef.current ===
    // selectedCode) return` laissait les 20 autres tests VERTS.
    //
    // Le chemin utilisé ici est réel : activer « Réduire les animations » dans l'OS
    // pendant la session change `prefersReducedMotion`, qui est une dépendance de
    // l'effet — la sélection, elle, n'a pas bougé. Sans la garde, la liste ramène
    // l'utilisateur de force sur sa sélection alors qu'il avait scrollé ailleurs.
    await renderSidebar()
    act(() => { store.set({ selectedCommune: ZONES[1200].code }) })
    await waitFor(() => expect(scrollToIndexSpy).toHaveBeenCalled())
    pousserOffset(0)
    scrollToIndexSpy.mockClear()

    expect(handlersMotion.length).toBeGreaterThan(0)  // témoin : le chemin existe
    act(() => { handlersMotion.forEach(h => h({ matches: true })) })

    expect(scrollToIndexSpy).not.toHaveBeenCalled()
  })

  it('une sélection venue de la LISTE ne scrolle pas la liste', async () => {
    const { container } = await renderSidebar()
    scrollToIndexSpy.mockClear()

    fireEvent.click(lignes(container)[2])

    await waitFor(() => expect(setSelectedCommune).toHaveBeenCalled())
    expect(scrollToIndexSpy).not.toHaveBeenCalled()
  })
})
