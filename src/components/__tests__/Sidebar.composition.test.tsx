// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — Sidebar : COMPOSITION du panneau « Couches »
 * (story `backlog-couches-composition-admin`, T3/T4).
 *
 * ⚠️ Le test central de ce fichier est **AC3**, et c'est le seul dont l'échec rend le
 * produit inutilisable : si la card « Couches » disparaît alors que l'état de dépli vaut
 * `'couches'`, la card « Territoires » est repliée et **plus rien ne peut la déplier** —
 * sidebar morte, l'utilisateur n'a plus aucun contrôle. Le reste du fichier couvre le rendu
 * conditionnel (AC2/AC4/AC5/AC6/AC11).
 *
 * ⚠️ Ces branches ne sont PAS couvrables en E2E : le serveur Playwright tourne SANS DB,
 * `/api/choropleth-ui` y sert donc toujours les défauts (branche « statu quo »). Même
 * précédent que le shim `share_menu` et que `default_world` — ne pas croire un E2E vert sur
 * ce point. La seule preuve de la branche utile est ici.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react'
import { resolveLayersConfig, type LayersConfig } from '@/lib/layersConfig'

// ─── Store mock : même patron que `Sidebar.test.tsx` (store externe minimal) ───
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

// jsdom ne calcule aucun layout ⇒ le vrai virtualiseur monterait zéro ligne (cf. la note
// détaillée de `Sidebar.test.tsx`). Ce fichier teste la COMPOSITION, pas le montage.
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 86,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({ index, start: index * 86, key: index, size: 86 })),
    measure: () => {},
    measureElement: () => {},
    scrollToIndex: vi.fn(),
    scrollToOffset: vi.fn(),
  }),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

// ─── Relief 3D (story `backlog-carte-terrain-3d`) ────────────────────────────────────────
// ⚠️ La disponibilité du relief dépend d'une variable d'ENVIRONNEMENT (`NEXT_PUBLIC_MAPTILER_KEY`,
// lue au chargement du module `@/config/maptiler`). On mocke donc le module qui PORTE la
// question — pas `process.env` — pour pouvoir jouer les deux tenants dans le même fichier.
const terrain = vi.hoisted(() => ({ disponible: true }))
vi.mock('@/lib/terrainSource', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/terrainSource')>()),
  isTerrainAvailable: () => terrain.disponible,
}))

const loadTerritoireStatsMock = vi.fn()
vi.mock('@/utils/csvLoader', () => ({
  loadTerritoireStats: (...args: unknown[]) => loadTerritoireStatsMock(...args),
}))

// ⚠️ `ChoroplethControls` est mocké (ses enfants ont leurs propres suites), mais
// `ChoroplethSection` NE L'EST PAS : c'est elle qui reçoit les props `showOpacity` /
// `showFiltres` de la Sidebar, et on veut vérifier qu'elles descendent réellement.
vi.mock('@/components/ChoroplethControls', () => ({
  default: ({ showOpacity, showFiltres }: { showOpacity?: boolean; showFiltres?: boolean }) => (
    <div
      data-testid="mock-choropleth-controls"
      data-show-opacity={String(showOpacity)}
      data-show-filtres={String(showFiltres)}
    />
  ),
}))
vi.mock('@/components/ChoroplethTaxoSearch', () => ({
  default: () => <div data-testid="mock-choropleth-taxo-search" />,
}))
// ⚠️ Le vrai `ToggleSwitch` est CONSERVÉ ici (contrairement à `Sidebar.test.tsx`, qui le
// neutralise) : ces tests comptent les toggles rendus — les stubber à `null` rendrait
// AC5 vert par absence perpétuelle, ce qui est exactement le test-théâtre à éviter.

import Sidebar from '../Sidebar'

const ZONES = [{ code: '60001', nom: 'Abancourt', nb_obs: 10, nb_esp: 3 }]

/**
 * Deux fonds : sans ça « Fonds de plan » resterait masqué pour une AUTRE raison (AC11). Deux fonds
 * libres : un fond MapTiler sans clé n'est pas proposé (backlog-fonds-libres-4, AC4).
 */
const BASEMAPS = {
  predefined: ['positron', 'ign'],
  dark_basemaps: ['satellite'],
  custom: [],
  api_keys: {},
  labels: {},
  default: 'positron',
}

function baseState(layers?: LayersConfig | null) {
  return {
    selectedCommune: null,
    setSelectedCommune: vi.fn(),
    selectedZone: null,
    setSelectedZone: vi.fn(),
    showCommunes: true,
    setShowCommunes: vi.fn(),
    show3D: false,
    setShow3D: vi.fn(),
    terrain3d: false,
    setTerrain3D: vi.fn(),
    terrain3dTouched: false,
    mapStyle: 'positron',
    setMapStyle: vi.fn(),
    setCommuneData: vi.fn(),
    activeTerritoireType: 'com',
    setActiveTerritoireType: vi.fn(),
    typesTerritoire: null,
    adminBasemapsConfig: BASEMAPS,
    // ⚠️ `undefined` (le cas « bootstrap pas encore arrivé ») ⇒ `null` dans le store, et le
    // composant replie sur le STATU QUO. C'est le défaut des fixtures : un test qui ne dit
    // rien de la composition doit voir le panneau d'avant la story.
    layersConfig: layers === undefined ? null : resolveLayersConfig(layers),
    setLayersConfig: vi.fn(),
    show3DTouched: false,
    choroplethEnabled: false,
    choroplethError: null,
    choroplethConfigRows: null,
    setChoroplethEnabled: vi.fn(),
    choroplethFiltre: null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  terrain.disponible = true
  loadTerritoireStatsMock.mockResolvedValue(ZONES)
  Element.prototype.scrollIntoView = vi.fn() as unknown as Element['scrollIntoView']
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo']
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia
})

afterEach(() => cleanup())

/** L'en-tête de disclosure d'une card, s'il en reste un. */
const enTete = (nom: string) => screen.queryByRole('button', { name: new RegExp(nom, 'i') })

async function renderSidebar(layers?: LayersConfig | null) {
  store.init(baseState(layers))
  const utils = render(<Sidebar />)
  await waitFor(() => expect(screen.getByText('Territoires')).toBeTruthy())
  return utils
}

/**
 * Déplie la card « Couches » — précondition des tests d'état `'couches'`.
 *
 * ⚠️ ASYNCHRONE depuis la story `backlog-accordeon-sidebar-animation-depli` : la
 * card « Territoires » qui se replie garde sa région montée pendant la FENÊTRE DE
 * SORTIE (`EXIT_MS`, démontage différé). Sans cette attente, les tests de ce
 * fichier lisent le DOM au milieu de la bascule et voient les libellés des DEUX
 * cards — d'où des `getByText` qui trouvent deux nœuds là où ils en attendent un.
 */
async function deplierCouches() {
  const territoires = enTete('Territoires')
  fireEvent.click(enTete('Couches')!)
  // ⚠️ En `staticOpen` (tenant sans card « Couches »), « Territoires » n'est plus
  // un bouton de disclosure : il n'y a alors ni sortie ni région à attendre. Cette
  // branche n'est pas atteinte ici (le helper suppose « Couches » présente) mais la
  // garde évite de faire dépendre le helper d'une précondition non écrite.
  const controls = territoires?.getAttribute('aria-controls')
  if (!controls) return
  await waitFor(() => expect(document.getElementById(controls)).toBeNull())
}

/**
 * « Fonds de plan » est-il rendu ?
 *
 * ⚠️ On compte les occurrences plutôt que d'utiliser `getByText` : ce texte apparaît
 * **DEUX fois par construction** — sur le `<label>` visuel ET comme `placeholder` du
 * `CustomSelect`, qui en fait l'`aria-label` du trigger et du listbox. C'est le garde-fou
 * WCAG 2.5.3 « Label in Name » posé par la revue de 25-4 (AC15) : les désynchroniser
 * rouvrirait la violation où le contrôle s'annonçait « Choisir un fond » pendant que
 * l'écran affichait « Fonds de plan ». Un `getByText` ici rougirait donc sur le
 * FONCTIONNEMENT NORMAL, et la tentation serait de « réparer » le garde-fou.
 */
const nbFondsDePlan = () => screen.queryAllByText('Fonds de plan').length

describe('AC1 — instance vierge : le panneau est STRICTEMENT celui d’avant la story', () => {
  it('aucune valeur de composition (bootstrap pas encore arrivé) ⇒ statu quo', async () => {
    await renderSidebar(undefined)
    await deplierCouches()
    expect(screen.getByText('Bâtiments 3D')).toBeTruthy()
    // 2 = label visuel + placeholder/`aria-label` (garde-fou WCAG 2.5.3, AC15).
    expect(nbFondsDePlan()).toBe(2)
    expect(screen.getByTestId('mock-choropleth-controls')).toBeTruthy()
  })

  it('clé présente mais vide ⇒ identique à l’absence', async () => {
    await renderSidebar({})
    await deplierCouches()
    expect(screen.getByText('Bâtiments 3D')).toBeTruthy()
    expect(screen.getByTestId('mock-choropleth-controls')).toBeTruthy()
  })
})

describe('AC2/AC6 — l’encart disparaît, et « Territoires » prend toute la place', () => {
  it('`enabled: false` ⇒ AUCUNE card « Couches »', async () => {
    await renderSidebar({ enabled: false })
    expect(screen.queryByText('Couches')).toBeNull()
    expect(screen.getByText('Territoires')).toBeTruthy()
  })

  it('AC6 — `blocks: []` ⇒ AUCUN encart, pas une card vide à en-tête dépliable', async () => {
    // Un en-tête d'accordéon `aria-expanded` qui déplie un panneau vide est le pire cas
    // d'accessibilité de la série (ADR-06) : « présence = quelque chose à montrer ».
    await renderSidebar({ enabled: true, blocks: [] })
    expect(screen.queryByText('Couches')).toBeNull()
  })

  it('« Territoires » occupe la hauteur (`flex-1`) quand elle est seule', async () => {
    const { container } = await renderSidebar({ enabled: false })
    const conteneurs = container.querySelectorAll('.container-hover-safe')
    expect(conteneurs).toHaveLength(1)
    expect(conteneurs[0].className).toContain('flex-1')
  })
})

describe('AC3 (VERROU) — la sidebar morte : `enabled:false` + état `couches`', () => {
  it('la card « Territoires » est rendue DÉPLIÉE, et sa liste est atteignable', async () => {
    // Scénario réel : le visiteur déplie « Couches », puis la composition arrive du
    // bootstrap et masque la card. Sans normalisation À LA SOURCE, `expandedCard` reste
    // à `'couches'`, « Territoires » est repliée, et plus AUCUN contrôle ne peut la
    // rouvrir — la card qui portait le chevron n'existe plus.
    const { container } = await renderSidebar({})
    await deplierCouches()
    // Précondition : « Couches » est bien dépliée, donc « Territoires » est repliée.
    expect(container.querySelector('[data-testid="zone-list"]')).toBeNull()

    // La composition arrive et masque le panneau.
    store.set({ layersConfig: resolveLayersConfig({ enabled: false }) })

    await waitFor(() => {
      expect(screen.queryByText('Couches')).toBeNull()
      // ⚠️ L'assertion qui MORD : le contenu de « Territoires » est de nouveau rendu.
      expect(container.querySelector('[data-testid="zone-list"]')).toBeTruthy()
      // ⚠️ **ET SON LAYOUT** — sans cette ligne, le verrou ne mordait PAS (2ᵉ revue adverse).
      // `staticOpen={!couchesVisible}` force à lui seul le rendu de la région, donc
      // `zone-list` réapparaissait même en SUPPRIMANT la normalisation d'`expandedCard` :
      // les deux tests de ce describe restaient verts sur le code cassé. La régression
      // réelle est de LAYOUT — `communesDepliee` reste `false`, le conteneur garde
      // `shrink-0`, et la liste virtualisée (dont l'enfant est `flex-1 min-h-0`) s'effondre
      // à zéro hauteur. Le journal de développement disait « `flex-1` obtenu gratuitement » : c'est
      // précisément ce lien-là qui n'avait aucun gardien.
      const conteneurs = container.querySelectorAll('.container-hover-safe')
      expect(conteneurs).toHaveLength(1)
      expect(conteneurs[0].className).toContain('flex-1')
    })
  })

  it('l’intention de l’utilisateur n’est pas « réparée » : réexposer le panneau la restaure', async () => {
    // La normalisation vit à la LECTURE — la valeur stockée reste une intention (même
    // doctrine que `landingFor`). Si le tenant réexpose la card, l'état d'avant revient.
    const { container } = await renderSidebar({})
    await deplierCouches()
    store.set({ layersConfig: resolveLayersConfig({ enabled: false }) })
    await waitFor(() => expect(screen.queryByText('Couches')).toBeNull())

    store.set({ layersConfig: resolveLayersConfig({}) })
    await waitFor(() => {
      expect(screen.getByText('Couches')).toBeTruthy()
      expect(container.querySelector('[data-testid="zone-list"]')).toBeNull()
    })
  })
})

describe('AC4 — un accordéon à UN SEUL membre n’est plus un accordéon', () => {
  it('« Territoires » seule ⇒ ni chevron, ni `aria-expanded`, ni en-tête cliquable', async () => {
    const { container } = await renderSidebar({ enabled: false })
    // Plus aucun bouton de disclosure : le heading porte un `<span>`, pas un `<button>`.
    expect(enTete('Territoires')).toBeNull()
    expect(container.querySelector('h3 button[aria-expanded]')).toBeNull()
  })

  it('cliquer l’en-tête ne replie rien (il n’y a plus de cible)', async () => {
    const { container } = await renderSidebar({ enabled: false })
    fireEvent.click(screen.getByText('Territoires'))
    expect(container.querySelector('[data-testid="zone-list"]')).toBeTruthy()
  })

  it('les DEUX cards présentes ⇒ le chevron et `aria-expanded` sont conservés', async () => {
    // Contre-épreuve : sans elle, le test ci-dessus resterait vert si `staticOpen` était
    // câblé en dur — on prouverait « il n'y a jamais de chevron », pas la dégradation.
    await renderSidebar({})
    expect(enTete('Territoires')).toBeTruthy()
    expect(enTete('Territoires')!.getAttribute('aria-expanded')).toBe('true')
  })
})

describe('AC5 — chaque bloc retiré disparaît, les autres restent', () => {
  it('`buildings3d` retiré ⇒ le toggle disparaît, « Communes » RESTE', async () => {
    // ⚠️ Le toggle de la couche de territoires n'est PAS composable (ADR-02) : le masquer
    // laisserait une carte dont on ne peut plus afficher les zones.
    await renderSidebar({ blocks: ['basemaps', 'choropleth', 'opacity', 'choropleth_filters'] })
    await deplierCouches()
    expect(screen.queryByText('Bâtiments 3D')).toBeNull()
    expect(screen.getByText('Communes')).toBeTruthy()
  })

  it('`choropleth` retiré ⇒ toute la section choroplèthe disparaît', async () => {
    await renderSidebar({ blocks: ['basemaps', 'buildings3d'] })
    await deplierCouches()
    expect(screen.queryByTestId('mock-choropleth-controls')).toBeNull()
    expect(screen.queryByText('Choroplèthe')).toBeNull()
    expect(screen.getByText('Bâtiments 3D')).toBeTruthy()
  })

  it('ADR-05 — `opacity`/`choropleth_filters` sont GATÉS EN AVAL, pas au niveau de la section', async () => {
    // Le parent n'allume jamais, il éteint : `choropleth` présent, ses deux enfants
    // retirés ⇒ la section est là, mais elle sait que ses enfants sont coupés.
    await renderSidebar({ blocks: ['choropleth'] })
    await deplierCouches()
    const controls = screen.getByTestId('mock-choropleth-controls')
    expect(controls.getAttribute('data-show-opacity')).toBe('false')
    expect(controls.getAttribute('data-show-filtres')).toBe('false')
  })

  it('les enfants présents ⇒ les props descendent bien à `true`', async () => {
    await renderSidebar({})
    await deplierCouches()
    const controls = screen.getByTestId('mock-choropleth-controls')
    expect(controls.getAttribute('data-show-opacity')).toBe('true')
    expect(controls.getAttribute('data-show-filtres')).toBe('true')
  })
})

describe('AC11 — « Fonds de plan » : le toggle admin est une SECONDE condition', () => {
  it('bloc autorisé + UN SEUL fond ⇒ toujours masqué', async () => {
    // Une liste déroulante à une option n'est pas un choix — la raison historique de
    // masquage survit à la composition. Les deux conditions sont indépendantes.
    store.init({ ...baseState({}), adminBasemapsConfig: { ...BASEMAPS, predefined: ['positron'], custom: [] } })
    render(<Sidebar />)
    await waitFor(() => expect(screen.getByText('Territoires')).toBeTruthy())
    await deplierCouches()
    expect(nbFondsDePlan()).toBe(0)
  })

  it('bloc retiré + DEUX fonds ⇒ masqué aussi', async () => {
    await renderSidebar({ blocks: ['buildings3d', 'choropleth'] })
    await deplierCouches()
    expect(nbFondsDePlan()).toBe(0)
  })

  it('bloc autorisé + DEUX fonds ⇒ affiché (contre-épreuve)', async () => {
    await renderSidebar({})
    await deplierCouches()
    // AC15 — le garde-fou « placeholder mot pour mot = texte du label » reste vert.
    expect(nbFondsDePlan()).toBe(2)
  })

  it('ADR-06, SECONDE porte — `[\'basemaps\']` + un seul fond ⇒ AUCUN encart, pas une card vide', async () => {
    // ⚠️ Trou trouvé par la 2ᵉ revue adverse. La condition « au moins deux fonds » était
    // ré-inlinée en `&&` au rendu, donc INVISIBLE à `isCouchesPanelVisible` : l'encart était
    // rendu avec un en-tête `aria-expanded` dépliant un panneau dont le seul contenu était le
    // toggle « Communes » — exactement la card qu'ADR-06 interdit, atteinte par une autre
    // porte que l'enfant orphelin. Le tenant à un seul fond est un cas RÉEL et documenté.
    store.init({
      ...baseState({ blocks: ['basemaps'] }),
      adminBasemapsConfig: { ...BASEMAPS, predefined: ['positron'], custom: [] },
    })
    render(<Sidebar />)
    await waitFor(() => expect(screen.getByText('Territoires')).toBeTruthy())
    expect(screen.queryByText('Couches')).toBeNull()
    // Et « Territoires » récupère la hauteur, comme dans tous les cas d'encart absent.
    expect(enTete('Territoires')).toBeNull()
  })

  it('contre-épreuve — `[\'basemaps\']` + DEUX fonds ⇒ l\'encart tient', async () => {
    // Sans elle, le test ci-dessus resterait vert si `basemaps` avait été rendu
    // inconditionnellement non rendable : on prouverait « cet encart n'apparaît jamais ».
    await renderSidebar({ blocks: ['basemaps'] })
    expect(screen.getByText('Couches')).toBeTruthy()
    await deplierCouches()
    expect(nbFondsDePlan()).toBe(2)
  })
})

/**
 * Story `backlog-carte-terrain-3d` — le 6ᵉ bloc.
 *
 * ⚠️ **L'exigence « le toggle Relief au-dessus de Bâtiments 3D » ne se satisfait QUE dans le
 * JSX** (D2). L'ordre de `LAYER_BLOCK_IDS` n'a aucun effet visuel — `blocks` n'y sert qu'à un
 * test d'appartenance, contrairement à `share_config.tabs` où l'ordre stocké EST l'ordre. Un
 * test sur `LAYER_BLOCK_IDS[1]` serait vert et inutile ; c'est **l'ordre DOM** qui est la
 * seule preuve, et il est ici.
 */
describe('Relief 3D — 6ᵉ bloc du panneau (story backlog-carte-terrain-3d)', () => {
  /** Position du premier nœud portant ce texte dans l'ordre du document. */
  const position = (texte: string) => {
    const noeuds = Array.from(document.querySelectorAll('*')).filter(
      (el) => el.children.length === 0 && el.textContent?.trim() === texte,
    )
    return noeuds.length ? Array.from(document.querySelectorAll('*')).indexOf(noeuds[0]) : -1
  }

  it('D2 — le toggle « Relief 3D » précède « Bâtiments 3D » dans l’ORDRE DU DOM', async () => {
    await renderSidebar(undefined)
    await deplierCouches()
    const relief = position('Relief 3D')
    const batiments = position('Bâtiments 3D')
    expect(relief).toBeGreaterThan(-1)
    expect(batiments).toBeGreaterThan(-1)
    expect(relief).toBeLessThan(batiments)
  })

  it('AC1 — instance vierge : le bloc est exposé (statu quo ÉTENDU, pas restreint)', async () => {
    await renderSidebar({})
    await deplierCouches()
    expect(screen.getByText('Relief 3D')).toBeTruthy()
  })

  it('AC5 — bloc retiré par le tenant ⇒ le toggle disparaît, les voisins restent', async () => {
    await renderSidebar({ blocks: ['basemaps', 'buildings3d', 'choropleth'] })
    await deplierCouches()
    expect(screen.queryByText('Relief 3D')).toBeNull()
    expect(screen.getByText('Bâtiments 3D')).toBeTruthy()
  })

  it('D4 — sans clé MapTiler : le toggle disparaît, les voisins RESTENT', async () => {
    // ⚠️ Un tenant sans clé (fonds entièrement personnalisés, autre fournisseur) doit garder
    // son panneau : la suppression vise UN bloc, pas l'encart.
    terrain.disponible = false
    await renderSidebar(undefined)
    await deplierCouches()
    expect(screen.queryByText('Relief 3D')).toBeNull()
    expect(screen.getByText('Bâtiments 3D')).toBeTruthy()
    expect(screen.getByText('Couches')).toBeTruthy()
  })

  it('D4 (VERROU) — `[\'terrain3d\']` sans clé ⇒ AUCUN encart, pas une card VIDE', async () => {
    // ⚠️ La TROISIÈME porte du même cul-de-sac (après l'enfant orphelin et le tenant à un seul
    // fond). Si la condition « pas de clé » était ré-inlinée en `&&` au rendu, le noyau de
    // composition ne la verrait pas : `isCouchesPanelVisible` répondrait `true`, et l'encart
    // serait rendu avec un en-tête `aria-expanded` dépliant un panneau vide — le pire cas
    // d'a11y de la série, déjà atteint deux fois par deux portes différentes.
    terrain.disponible = false
    store.init(baseState({ blocks: ['terrain3d'] }))
    render(<Sidebar />)
    await waitFor(() => expect(screen.getByText('Territoires')).toBeTruthy())
    expect(screen.queryByText('Couches')).toBeNull()
    expect(enTete('Territoires')).toBeNull()
  })

  it('contre-épreuve — `[\'terrain3d\']` AVEC clé ⇒ l’encart tient', async () => {
    // Sans elle, le verrou ci-dessus resterait vert si `terrain3d` avait été rendu
    // inconditionnellement non rendable : on prouverait « ce bloc n'apparaît jamais ».
    await renderSidebar({ blocks: ['terrain3d'] })
    expect(screen.getByText('Couches')).toBeTruthy()
    await deplierCouches()
    expect(screen.getByText('Relief 3D')).toBeTruthy()
  })
  // Story backlog-fonds-libres-9-estompage-ign, AC9 : l'estompage se lit à plat.
  it('AC9 (estompage) : source 2D ⇒ « Relief ombré », jamais « Relief 3D », à la même place', async () => {
    await renderSidebar({ relief: 'ign-estompage' })
    await deplierCouches()
    expect(screen.getByText('Relief ombré')).toBeTruthy()
    expect(screen.queryByText('Relief 3D')).toBeNull()
    expect(position('Relief ombré')).toBeLessThan(position('Bâtiments 3D'))
  })

  it('AC9 (estompage) : source 3D choisie ⇒ « Relief 3D » inchangé', async () => {
    await renderSidebar({ relief: 'mapterhorn' })
    await deplierCouches()
    expect(screen.getByText('Relief 3D')).toBeTruthy()
    expect(screen.queryByText('Relief ombré')).toBeNull()
  })
})

// ─── Bâtiments 3D sur un fond qui n'en porte pas (story backlog-fonds-libres-10, AC5, D10-1) ───
describe('AC5 (fonds libres 10) : la case « Bâtiments 3D » suit le fond affiché', () => {
  const caseBatiments = () => screen.getByRole('switch', { name: 'Bâtiments 3D' })

  it('Positron (schéma OpenMapTiles) : la case est active', async () => {
    await renderSidebar(undefined)
    await deplierCouches()
    expect(caseBatiments()).not.toBeDisabled()
    expect(caseBatiments()).not.toHaveAccessibleDescription(/Pas de bâtiments/)
  })

  it('Plan IGN : la case est grisée, éteinte, et dit pourquoi ; le choix du visiteur est gardé', async () => {
    store.init({ ...baseState(undefined), mapStyle: 'ign', show3D: true })
    render(<Sidebar />)
    await waitFor(() => expect(screen.getByText('Territoires')).toBeTruthy())
    await deplierCouches()
    expect(caseBatiments()).toBeDisabled()
    expect(caseBatiments()).toHaveAttribute('aria-checked', 'false')
    expect(caseBatiments()).toHaveAccessibleDescription('Pas de bâtiments sur ce fond de plan.')
    fireEvent.click(caseBatiments())
    expect(store.get().setShow3D).not.toHaveBeenCalled()
    // Retour sur un fond compatible : l'état choisi revient, sans geste.
    act(() => store.set({ mapStyle: 'positron' }))
    expect(caseBatiments()).not.toBeDisabled()
    expect(caseBatiments()).toHaveAttribute('aria-checked', 'true')
  })

  it('un fond personnalisé : grisée aussi (rien ne dit ce que portent ses tuiles)', async () => {
    store.init({ ...baseState(undefined), mapStyle: 'custom-1' })
    render(<Sidebar />)
    await waitFor(() => expect(screen.getByText('Territoires')).toBeTruthy())
    await deplierCouches()
    expect(caseBatiments()).toBeDisabled()
  })
})
