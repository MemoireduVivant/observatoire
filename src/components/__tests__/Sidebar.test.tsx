// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — Sidebar : sélection inline dans le panneau territoires
 * (story `backlog-selection-inline-panneau-territoires`, T1→T5).
 *
 * Ce que ces tests verrouillent, et pourquoi :
 *   - T1 : plus de card promue en tête → la card sélectionnée reste À SON INDEX
 *     d'origine dans la liste, et rien ne s'insère au-dessus du champ de recherche.
 *   - T2 : état sélectionné = inversion AU GABARIT DE LA LISTE + second canal
 *     non-chromatique (barre latérale) + état ARIA annoncé.
 *   - T3 : désélection par re-clic (toggle), AUCUNE croix ajoutée dans la card.
 *   - T4 : la saisie dans la recherche vide la sélection UNE SEULE FOIS
 *     (transition vide→non-vide, pas à chaque `onChange`).
 *   - T5 : `scrollIntoView({ block: 'nearest' })` quand la sélection vient de la
 *     CARTE ; aucun scroll quand elle vient de la liste ; `behavior: 'auto'` sous
 *     `prefers-reduced-motion: reduce`.
 *
 * ⚠️ ARIA : la card est `role="button"` et contient déjà le bouton « fiche ».
 * `aria-selected` n'est pas autorisé sur `role="button"` (axe `aria-allowed-attr`),
 * et un `role="option"` interdirait le bouton fiche imbriqué (le conflit que T3
 * invoque pour refuser la croix). L'état est donc porté par `aria-pressed`, qui est
 * aussi la sémantique exacte du toggle de T3.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react'
import { expectNoA11yViolations } from '@/test/axe'
import { TERRITOIRE_LABELS } from '@/lib/territoireConfig'

// ─── Store mock : store externe minimal (identité de snapshot stable) ───
//
// `useSyncExternalStore` exige un `getSnapshot` stable : on remplace l'objet d'état
// à chaque `set` (jamais de mutation en place) pour que React re-render exactement
// une fois par écriture, sans boucle infinie.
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

// ─── Virtualiseur : mock « tout monter » ──────────────────────────────────────
//
// ⚠️ Depuis `backlog-perf-sidebar-virtualisation`, la liste des zones est virtualisée.
// jsdom ne calcule AUCUN layout : le conteneur scrollable y mesure 0, donc le vrai
// `useVirtualizer` monterait ZÉRO ligne et TOUS les tests de ce fichier deviendraient
// des assertions sur une liste vide — verts pour trois d'entre eux, rouges pour les
// autres, et sans plus rien prouver du COMPORTEMENT qu'ils couvrent (sélection,
// toggle, ARIA, scroll).
//
// Ce fichier teste le COMPORTEMENT ⇒ on monte tout (patron identique à
// `Zone5Especes.test.tsx`, la liste virtualisée voisine).
// Le MONTAGE (« combien de lignes pour 2 457 zones ») est prouvé ailleurs, par
// `Sidebar.virtualisation.test.tsx`, qui utilise le VRAI virtualiseur avec une
// fenêtre injectée par `observeElementRect`. Les deux fichiers sont complémentaires :
// ne pas fusionner, et ne pas croire que celui-ci prouve quoi que ce soit du plafond.
const { scrollToIndexSpy, scrollToOffsetSpy } = vi.hoisted(() => ({
  scrollToIndexSpy: vi.fn(),
  scrollToOffsetSpy: vi.fn(),
}))

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 86,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({ index, start: index * 86, key: index, size: 86 })),
    measure: () => {},
    measureElement: () => {},
    scrollToIndex: scrollToIndexSpy,
    scrollToOffset: scrollToOffsetSpy,
  }),
}))

const pushMock = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }))

const loadTerritoireStatsMock = vi.fn()
vi.mock('@/utils/csvLoader', () => ({
  loadTerritoireStats: (...args: unknown[]) => loadTerritoireStatsMock(...args),
}))

// ⚠️ Depuis 25-5, ce sont les ENFANTS de `ChoroplethSection` qui sont mockés, et non
// la section elle-même — elle est désormais du rendu inline de la card, pas une pièce
// interchangeable. Chacun a sa propre suite dédiée (`ChoroplethControls.test.tsx`,
// `ChoroplethTaxoSearch.test.tsx`) ; les remonter ici les dupliquerait.
//
// Raison SUPPLÉMENTAIRE de mocker `ChoroplethTaxoSearch` : le vrai composant appelle
// `loadChoroplethSuggestions`, qui est un VRAI `fetch`. Non mocké, il partirait en
// jsdom dès qu'un test focalise le champ.
vi.mock('@/components/ChoroplethControls', () => ({
  // Le bouton n'est pas décoratif : c'est la cible du test « cliquer dans la section
  // choroplèthe ne replie pas la card et n'ouvre aucun panneau ».
  default: () => {
    // ⚠️ Le champ de filtre vit DANS la ligne d'actions de `ChoroplethControls` depuis
    // `backlog-choroplethe-analyses-generiques` (T3) — il a quitté `ChoroplethSection`.
    // C'est donc CE mock qui doit le porter : le laisser dans le mock de
    // `ChoroplethTaxoSearch` (plus rendu par la section) ferait tester à la card une
    // composition morte, et les assertions « monté / démonté » deviendraient vertes par
    // absence perpétuelle.
    //
    // ⚠️ Le mock REND le libellé du filtre actif, tel que le vrai composant le fait via
    // son chip (AC8 de `backlog-choropleth-b`). Sans ça, le test AC7 « le libellé
    // apparaît EXACTEMENT une fois » compterait 0 partout et resterait vert même si la
    // Sidebar re-dupliquait le chip qu'elle est censée avoir perdu.
    const f = store.get().choroplethFiltre as { label: string } | null
    return (
      <div data-testid="mock-choropleth-controls">
        <button>Nombre d&apos;observations</button>
        <div data-testid="mock-choropleth-taxo-search">{f && <span>{f.label}</span>}</div>
      </div>
    )
  },
}))
vi.mock('@/components/ChoroplethTaxoSearch', () => ({
  // ⚠️ Mock CONSERVÉ alors que la section ne rend plus ce composant : c'est le garde-fou
  // contre le vrai `fetch` de `loadChoroplethSuggestions` si un jour la card le remonte
  // ailleurs. Et il porte le MÊME testid que celui de la ligne d'actions à dessein — un
  // second montage ferait alors échouer `getByTestId` (deux nœuds), ce qui est
  // exactement l'anti-duplication qu'on veut voir rougir.
  default: () => <div data-testid="mock-choropleth-taxo-search" />,
}))
vi.mock('@/components/ToggleSwitch', () => ({ default: () => null }))

import Sidebar from '../Sidebar'

const ZONES = [
  { code: '60001', nom: 'Abancourt', nb_obs: 10, nb_esp: 3 },
  { code: '60002', nom: 'Abbecourt', nb_obs: 20, nb_esp: 5 },
  { code: '60003', nom: 'Acy-en-Multien', nb_obs: 30, nb_esp: 7 },
]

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
    setActiveTerritoireType: vi.fn(),
    typesTerritoire: null,
    adminBasemapsConfig: null,
    // ⚠️ Le STRICT MINIMUM que `ChoroplethSection` lit EN PROPRE depuis 25-5 — le reste
    // du slice choroplèthe (métrique, opacité, rangs autorisés…) est lu par ses enfants,
    // qui sont mockés ici. Le répliquer entier ferait de cette fixture un doublon du
    // store, qui dériverait en silence.
    choroplethEnabled: false,
    choroplethError: null,
    choroplethConfigRows: null,
    setChoroplethEnabled: vi.fn(),
    // Lu par le MOCK de `ChoroplethTaxoSearch` (chip du filtre), pas par la Sidebar :
    // depuis 25-5 elle n'affiche plus le filtre elle-même (AC7).
    choroplethFiltre: null,
  }
}

let scrollIntoViewSpy: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.clearAllMocks()
  scrollToIndexSpy.mockClear()
  store.init(baseState())
  loadTerritoireStatsMock.mockResolvedValue(ZONES)
  scrollIntoViewSpy = vi.fn()
  Element.prototype.scrollIntoView = scrollIntoViewSpy as unknown as Element['scrollIntoView']
  // jsdom n'implémente ni scrollTo ni matchMedia
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo']
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia
})

afterEach(() => {
  cleanup()
})

/**
 * Les lignes de zone. ⚠️ Depuis le correctif de revue 2026-07-29 (patron PREP-2), la
 * LIGNE est un `<div>` sans rôle : elle porte le TEXTE. L'état de sélection et le clic
 * vivent sur un `<button aria-pressed>` en overlay À L'INTÉRIEUR — d'où `toggleOf()`.
 * Séparer les deux est ce qui a levé la violation `nested-interactive`.
 */
function zoneCards(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-testid="zone-row"]'))
}

/** Le bouton de sélection en overlay d'une ligne (porte `aria-pressed` et le clic). */
function toggleOf(card: HTMLElement): HTMLElement {
  return card.querySelector<HTMLElement>('button[aria-pressed]')!
}

async function renderSidebar() {
  const utils = render(<Sidebar />)
  await waitFor(() => expect(zoneCards(utils.container)).toHaveLength(ZONES.length))
  return utils
}

describe('Sidebar — T1 : la sélection reste dans la liste (fin de la card promue)', () => {
  it('la card sélectionnée conserve son index d’origine dans la liste', async () => {
    const { container } = await renderSidebar()

    fireEvent.click(toggleOf(zoneCards(container)[1]))

    const cards = zoneCards(container)
    expect(cards).toHaveLength(3)
    expect(cards.map((c) => c.textContent)).toEqual([
      expect.stringContaining('Abancourt'),
      expect.stringContaining('Abbecourt'),
      expect.stringContaining('Acy-en-Multien'),
    ])
    expect(toggleOf(cards[1]).getAttribute('aria-pressed')).toBe('true')
  })

  it('rien n’est inséré au-dessus du champ de recherche quand un territoire est sélectionné', async () => {
    const { container } = await renderSidebar()
    const search = screen.getByPlaceholderText('Nom de la commune')

    fireEvent.click(toggleOf(zoneCards(container)[1]))

    // Aucune card de zone ne précède le champ de recherche dans l’ordre du document.
    const first = zoneCards(container)[0]
    expect(search.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('l’accès à la fiche reste atteignable depuis la card sélectionnée', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(toggleOf(zoneCards(container)[1]))

    const fiche = zoneCards(container)[1].querySelector('button[title="Ouvrir la fiche territoire"]')
    expect(fiche).not.toBeNull()
    fireEvent.click(fiche as Element)
    expect(pushMock).toHaveBeenCalledWith('/territoire/com/60002')
  })
})

describe('Sidebar — T2 : état sélectionné (inversion + second canal)', () => {
  it('la card sélectionnée expose son état ARIA pressé, les autres non', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(toggleOf(zoneCards(container)[1]))

    expect(zoneCards(container).map((c) => toggleOf(c).getAttribute('aria-pressed')))
      .toEqual(['false', 'true', 'false'])
  })

  it('la card sélectionnée porte un marqueur non-chromatique (second canal)', async () => {
    const { container } = await renderSidebar()
    expect(container.querySelector('[data-selected-marker]')).toBeNull()

    fireEvent.click(toggleOf(zoneCards(container)[1]))

    const marker = zoneCards(container)[1].querySelector('[data-selected-marker]')
    expect(marker).not.toBeNull()
    expect(container.querySelectorAll('[data-selected-marker]')).toHaveLength(1)
  })

  it('le second canal est INVISIBLE en rendu normal, et peint UNIQUEMENT en contraste forcé', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(toggleOf(zoneCards(container)[1]))

    const marker = zoneCards(container)[1].querySelector('[data-selected-marker]') as HTMLElement
    // Grief visuel : un trait blanc opaque coupait le dégradé sur le bord gauche.
    expect(marker.className).not.toContain('border-white')
    expect(marker.className).toContain('border-transparent')
    // `transparent` est PRÉSERVÉ par le forced-colors mode (spec css-color-adjust) : sans
    // re-déclaration explicite sous le variant, le second canal disparaîtrait pour de bon.
    expect(marker.className).toContain('forced-colors:border-[CanvasText]')
  })

  it('l’état sélectionné est conforme axe-core (l’attribut ARIA est autorisé sur le rôle)', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(toggleOf(zoneCards(container)[1]))
    // ⚠️ PLUS AUCUNE exclusion `nested-interactive` (correctif de revue 2026-07-29) :
    // le patron PREP-2 rend le bouton fiche SIBLING de l'overlay de sélection, au lieu
    // de l'imbriquer dans une card `role="button"`. Réintroduire `disableRules` ici,
    // c'est revenir au patron que la revue a corrigé.
    await expectNoA11yViolations(container)
  })

  it('le gabarit de la card ne change pas à la sélection (mêmes classes de boîte)', async () => {
    const { container } = await renderSidebar()
    const boxClasses = ['p-2.5', 'rounded-xl']
    const before = zoneCards(container)[1].className

    fireEvent.click(toggleOf(zoneCards(container)[1]))
    const after = zoneCards(container)[1].className

    for (const c of boxClasses) {
      expect(before).toContain(c)
      expect(after).toContain(c)
    }
  })
})

describe('Sidebar — T3 : désélection par re-clic, sans croix', () => {
  it('re-cliquer la card sélectionnée vide la sélection', async () => {
    const { container } = await renderSidebar()

    fireEvent.click(toggleOf(zoneCards(container)[1]))
    expect(toggleOf(zoneCards(container)[1]).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(toggleOf(zoneCards(container)[1]))
    expect(setSelectedCommune).toHaveBeenLastCalledWith(null)
    expect(zoneCards(container).map((c) => toggleOf(c).getAttribute('aria-pressed')))
      .toEqual(['false', 'false', 'false'])
  })

  it('aucune croix n’est ajoutée : la card sélectionnée ne contient que le bouton fiche', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(toggleOf(zoneCards(container)[1]))

    // ⚠️ DEUX boutons depuis le patron PREP-2 (revue 2026-07-29) : l'overlay de
    // sélection et la fiche. Toujours AUCUNE croix — c'est l'objet du test, et le
    // troisième bouton est précisément ce qui rougirait si on en rajoutait une.
    const nested = zoneCards(container)[1].querySelectorAll('button')
    expect(nested).toHaveLength(2)
    expect(nested[0].getAttribute('aria-pressed')).toBe('true')
    expect(nested[1].getAttribute('title')).toBe('Ouvrir la fiche territoire')
  })

  it('la card sélectionnée annonce l’action de désélection SANS perdre le nom du territoire', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(toggleOf(zoneCards(container)[1]))

    // `aria-label` écrase le nom accessible : il doit donc contenir les DEUX informations.
    expect(toggleOf(zoneCards(container)[1]).getAttribute('aria-label'))
      .toBe('Abbecourt — cliquer pour désélectionner')
  })
})

describe('Sidebar — T4 : taper dans la recherche vide la sélection une seule fois', () => {
  it('le 1ᵉʳ caractère vide la sélection, les suivants n’écrivent plus dans le store', async () => {
    const { container } = await renderSidebar()
    const search = screen.getByPlaceholderText('Nom de la commune')

    fireEvent.click(toggleOf(zoneCards(container)[1]))
    setSelectedCommune.mockClear()

    fireEvent.change(search, { target: { value: 'A' } })
    expect(setSelectedCommune).toHaveBeenCalledTimes(1)
    expect(setSelectedCommune).toHaveBeenCalledWith(null)

    fireEvent.change(search, { target: { value: 'Ab' } })
    fireEvent.change(search, { target: { value: 'Abb' } })
    expect(setSelectedCommune).toHaveBeenCalledTimes(1)
  })

  it('effacer puis retaper redéclenche exactement une écriture', async () => {
    const { container } = await renderSidebar()
    const search = screen.getByPlaceholderText('Nom de la commune')

    fireEvent.change(search, { target: { value: 'Abb' } })
    fireEvent.change(search, { target: { value: '' } })
    fireEvent.click(toggleOf(zoneCards(container)[1]))
    setSelectedCommune.mockClear()

    fireEvent.change(search, { target: { value: 'A' } })
    fireEvent.change(search, { target: { value: 'Ac' } })
    expect(setSelectedCommune).toHaveBeenCalledTimes(1)
  })
})

// ⚠️ T5 a changé de GESTE, pas d'OBJET (story `backlog-perf-sidebar-virtualisation`).
// `scrollIntoView` ne peut plus servir en liste virtualisée : il vise un nœud DOM, or
// la ligne visée n'est PAS MONTÉE quand elle est hors fenêtre — précisément le cas où
// l'on voudrait la faire apparaître. `scrollToIndex` en est l'équivalent exact, et
// `align: 'auto'` celui de `block: 'nearest'` (ne fait rien si la ligne est déjà
// visible : pas de recentrage gratuit).
describe('Sidebar — T5 : la zone sélectionnée depuis la carte est amenée à l’écran', () => {
  it('une sélection venue de la carte scrolle au minimum nécessaire', async () => {
    await renderSidebar()
    scrollToIndexSpy.mockClear()

    act(() => { store.set({ selectedCommune: '60003' }) })

    expect(scrollToIndexSpy).toHaveBeenCalledTimes(1)
    // Index 2 = la 3ᵉ zone de la fixture : c'est l'INDEX qui est visé, pas un nœud.
    expect(scrollToIndexSpy).toHaveBeenCalledWith(2, { align: 'auto', behavior: 'smooth' })
  })

  it('un clic depuis la liste ne scrolle pas la liste', async () => {
    const { container } = await renderSidebar()
    scrollToIndexSpy.mockClear()

    fireEvent.click(toggleOf(zoneCards(container)[2]))

    expect(scrollToIndexSpy).not.toHaveBeenCalled()
  })

  it('sous prefers-reduced-motion, le scroll est instantané', async () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia

    await renderSidebar()
    scrollToIndexSpy.mockClear()

    act(() => { store.set({ selectedCommune: '60003' }) })

    expect(scrollToIndexSpy).toHaveBeenCalledWith(2, { align: 'auto', behavior: 'auto' })
  })

  it('plus AUCUN scrollIntoView : le geste DOM est mort avec la virtualisation', async () => {
    // ⚠️ Négatif volontaire. Le réintroduire « juste pour la sélection visible »
    // marcherait dans 24 cas sur 2 457 et ne ferait RIEN dans les autres — sans erreur,
    // sans test rouge. C'est la régression naturelle de cette story.
    await renderSidebar()
    scrollIntoViewSpy.mockClear()

    act(() => { store.set({ selectedCommune: '60003' }) })

    expect(scrollIntoViewSpy).not.toHaveBeenCalled()
  })

  it('le focus clavier n’est pas déplacé vers la liste', async () => {
    const { container } = await renderSidebar()
    const active = document.activeElement

    act(() => { store.set({ selectedCommune: '60003' }) })

    expect(document.activeElement).toBe(active)
    expect(zoneCards(container).some((c) => c === document.activeElement)).toBe(false)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 25-4 — « Fonds de plan » redevient une liste déroulante (`CustomSelect`)
// posée DANS la card « Couches ». Révoque `backlog-fonds-de-plan-entree-panneau`
// (entrée cliquable ouvrant un panneau dédié, supprimé ici), dont les deux acquis
// sont conservés : nom du fond au repos (D3, servi autrement par `selectedSingle`)
// et masquage sous 2 fonds (D5, repris tel quel).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Le libellé visible du bloc. Doit rester STRICTEMENT égal au `placeholder` passé à
 * `CustomSelect`, qui en fait l'`aria-label` du trigger et du listbox — voir le test
 * « le nom accessible EST le libellé visible » plus bas (WCAG 2.5.3).
 */
const BASEMAP_LABEL = 'Fonds de plan'

/**
 * Le trigger du dropdown « Fonds de plan » (null si non rendu). Depuis 25-4 : un
 * `role="combobox"`, plus un bouton à panneau.
 *
 * ⚠️ Résolu par le RÔLE SEUL, délibérément, et non par `{ name: … }` : le nom
 * accessible est une chaîne libre recopiée du composant, et s'il changeait, un
 * helper nommé renverrait `null` pour toujours — rendant vertes, d'un coup, TOUTES
 * les assertions `expect(basemapSelect()).toBeNull()` de ce fichier. C'est le faux
 * positif structurel exact que 25-1, 25-2 et 25-4 ont chacune dû corriger. Le rôle,
 * lui, est structurel. Le nom est verrouillé séparément par un test dédié — et
 * `queryByRole` LÈVE une erreur s'il trouve plusieurs comboboxes, donc l'ajout d'un
 * second dropdown dans la sidebar échouera bruyamment au lieu de dériver en silence.
 *
 * ⚠️ Les OPTIONS sont portalisées sur `document.body` — les chercher via `screen`,
 * jamais via `container` (un `container.querySelector('[role="option"]')` rendrait
 * `null`, et une assertion d'absence écrite ainsi serait verte à tort).
 */
function basemapSelect(): HTMLElement | null {
  return screen.queryByRole('combobox')
}

/**
 * Le `<label>` visible du bloc « Fonds de plan » (null si le bloc n'est pas rendu).
 *
 * ⚠️ NE PAS revenir à `screen.queryByText(BASEMAP_LABEL)` : depuis que le
 * `placeholder` vaut « Fonds de plan » (revue de code 25-4, WCAG 2.5.3), CE TEXTE
 * EXISTE DEUX FOIS DANS LE DOM. `CustomSelect` rend un span de dimensionnement
 * invisible dont le contenu (`sizeText`) est le plus long entre le placeholder et le
 * mot le plus long des options — ici le placeholder ([CustomSelect.tsx:93-110],
 * [:231-237]). Ce span est `aria-hidden` et `invisible`, donc sans effet pour
 * l'utilisateur, mais `getByText` lève « multiple elements » et `queryByText` le
 * trouverait à la place du `<label>`. Cibler l'élément, pas la chaîne.
 */
function basemapLabel(container: HTMLElement): HTMLElement | null {
  return Array.from(container.querySelectorAll('label'))
    .find(l => l.textContent?.trim() === BASEMAP_LABEL) ?? null
}

/**
 * Le listbox portalisé du dropdown « Fonds de plan » (null s'il est fermé).
 * ⚠️ Scopé par `aria-label` ici, à l'inverse de `basemapSelect()` : l'overlay du
 * sélecteur de territoire est LUI AUSSI un `role="listbox"` (`aria-label="Type de
 * territoire"`), donc le rôle seul ne discrimine pas. Le nom est verrouillé par le
 * test de parité libellé/nom accessible.
 */
function basemapListbox(): HTMLElement | null {
  return screen.queryByRole('listbox', { name: BASEMAP_LABEL })
}

/** Config admin à 2 fonds — le cas nominal de la garde D5 (`length > 1`). */
function deuxFonds() {
  store.set({
    mapStyle: 'positron',
    adminBasemapsConfig: { predefined: ['positron', 'ign'], custom: [], labels: {} },
  })
}

/** Le déclencheur de dépli de la card « Couches » (disclosure, story 25-2). */
function couchesTrigger(): HTMLButtonElement {
  return screen.getByRole('button', { name: 'Couches' }) as HTMLButtonElement
}

/**
 * Le déclencheur de dépli de la card « Territoires » (25-7 / D2-D3).
 *
 * ⚠️ Le libellé est GÉNÉRIQUE (« Territoires »), plus le nom du type actif : c'est le
 * correctif de la duplication de mot qu'AC3b interdit. Un helper qui chercherait
 * `{ name: 'Communes' }` retomberait sur le `TerritoireSelector` voisin — et resterait
 * vert en testant l'autre bouton.
 */
function territoiresTrigger(): HTMLButtonElement {
  return screen.getByRole('button', { name: 'Territoires' }) as HTMLButtonElement
}

/**
 * Déplie « Couches ». Obligatoire depuis 25-2 : ses contrôles sont DÉMONTÉS au repli,
 * et la card est repliée au chargement.
 *
 * ⚠️ À appeler AUSSI dans les tests qui assertent une ABSENCE (`… n'est PAS rendue`) :
 * card repliée, ils passeraient trivialement en ne testant plus rien — trois faux
 * positifs silencieux, exactement le mode d'échec que la revue de 25-1 a corrigé.
 *
 * ⚠️ Depuis 25-7 ce helper présuppose toujours que « Couches » est repliée au
 * chargement — c'est TOUJOURS vrai (`expandedCard` démarre à `'communes'`). Ce qui
 * change, c'est le REPLI : re-cliquer ce même déclencheur est désormais un NO-OP
 * (accordéon strict, AC3). Pour replier « Couches », il faut ouvrir l'autre card.
 *
 * ⚠️ ASYNCHRONE depuis la story `backlog-accordeon-sidebar-animation-depli`, et
 * ce n'est pas une commodité : la card qui se replie garde sa région montée
 * pendant la FENÊTRE DE SORTIE (`EXIT_MS`, démontage différé, D1). Sans cette
 * attente, tous les tests d'ABSENCE qui suivent un dépliage lisent le DOM au
 * milieu de la sortie et voient les DEUX régions. `await` obligatoire à chaque
 * appel — l'oublier ne casse rien immédiatement, ça décale juste l'assertion dans
 * un état transitoire, ce qui est exactement le genre d'échec qu'on ne diagnostique
 * pas. On attend le DÉMONTAGE réel, jamais un délai en dur.
 */
async function openCouches() {
  fireEvent.click(couchesTrigger())
  await attendreSortieTerminee(territoiresTrigger)
}

/** Replie « Couches » — par l'accordéon, le seul chemin qui existe encore (AC3). */
async function closeCouches() {
  fireEvent.click(territoiresTrigger())
  await attendreSortieTerminee(couchesTrigger)
}

/**
 * Attend que la région pilotée par `getTrigger` ait QUITTÉ le DOM.
 *
 * ⚠️ Résolu par `aria-controls` → `getElementById` : c'est le DOM qui fait foi, pas
 * `aria-expanded` (qui bascule, lui, dans le tick du clic — AC3). Confondre les deux
 * ferait passer l'attente pour instantanée.
 */
async function attendreSortieTerminee(getTrigger: () => HTMLButtonElement) {
  await waitFor(() =>
    expect(document.getElementById(getTrigger().getAttribute('aria-controls')!)).toBeNull(),
  )
}

describe('Sidebar — « Fonds de plan » en dropdown (25-4 : D3/D5 portés)', () => {
  it('affiche le NOM du fond actif au repos, pas le placeholder ni la clé (D3)', async () => {
    deuxFonds()
    await renderSidebar()
    await openCouches()

    const trigger = basemapSelect()
    expect(trigger).not.toBeNull()
    expect(trigger!.textContent).toContain('OpenFreeMap Positron')
    // Le placeholder ne doit PAS être le libellé visible : c'est tout l'écart entre
    // `selectedSingle` et l'ancien montage `placeholder={nom du fond}` (D2).
    expect(trigger!.textContent).not.toContain(BASEMAP_LABEL)
    expect(trigger!.textContent).not.toContain('positron')
  })

  it('le nom accessible du contrôle EST son libellé visible (WCAG 2.5.3)', async () => {
    // ⚠️ Trouvé par la revue de code de 25-4, par les TROIS couches indépendamment.
    // Le `<label>` « Fonds de plan » n'a ni `htmlFor` ni contrôle enveloppé : il est
    // INERTE pour l'arbre d'accessibilité. Le nom accessible vient entièrement de
    // l'`aria-label` que `CustomSelect` dérive de son `placeholder`. Tant que celui-ci
    // valait « Choisir un fond », l'écran affichait un mot et la technologie
    // d'assistance en annonçait un autre : un utilisateur en commande vocale disant
    // « Fonds de plan » ne déclenchait rien (WCAG 2.5.3 Label in Name, niveau A).
    //
    // ⚠️ Ce test est le SEUL filet sur ce point : `expectNoA11yViolations` en est
    // structurellement incapable — axe n'a pas de règle sur les `<label>` orphelins,
    // et `label-content-name-mismatch` exige une association qui n'existe pas ici.
    // Ne pas le supprimer en croyant l'audit axe redondant : il ne l'est pas.
    deuxFonds()
    const { container } = await renderSidebar()
    await openCouches()

    // Le libellé visible, lu depuis le DOM et non recopié dans l'assertion.
    const labelVisible = container.querySelector('label')?.textContent?.trim()
    expect(labelVisible).toBe(BASEMAP_LABEL)

    // …est exactement le nom accessible du trigger ET du listbox ouvert.
    expect(screen.getByRole('combobox', { name: labelVisible })).toBe(basemapSelect())
    fireEvent.click(basemapSelect()!)
    expect(screen.getByRole('listbox', { name: labelVisible })).toBe(basemapListbox())
  })

  it('le nom affiché suit le fond actif', async () => {
    deuxFonds()
    await renderSidebar()
    await openCouches()
    expect(basemapSelect()!.textContent).toContain('OpenFreeMap Positron')

    act(() => { store.set({ mapStyle: 'ign' }) })

    expect(basemapSelect()!.textContent).toContain('Plan IGN')
    expect(basemapSelect()!.textContent).not.toContain('OpenFreeMap Positron')
  })

  it('le nom du fond est tronqué visuellement mais reste lisible en entier (title)', async () => {
    store.set({
      mapStyle: 'perso',
      adminBasemapsConfig: {
        predefined: ['positron'],
        custom: [{ key: 'perso', name: 'Un libellé de tenant particulièrement long', url: 'https://x/{z}/{x}/{y}.png' }],
        labels: {},
      },
    })
    await renderSidebar()
    await openCouches()

    // ⚠️ Depuis 25-4 le `title` est porté par le TRIGGER lui-même (et non par un span
    // interne), et n'apparaît qu'au-delà de 35 caractères (`MAX_TRIGGER_CHARS`). Le
    // libellé de fixture en fait 42 : il reste au-dessus du seuil.
    const trigger = basemapSelect()!
    expect(trigger.getAttribute('title')).toBe('Un libellé de tenant particulièrement long')
    // …et l'écran, lui, montre bien une version RACCOURCIE — sinon le `title` ne
    // servirait à rien et ce test se contenterait d'un attribut décoratif.
    expect(trigger.textContent).toContain('…')
    expect(trigger.textContent).not.toContain('Un libellé de tenant particulièrement long')
  })

  it('un seul fond disponible ⇒ ni label ni dropdown ne sont rendus (D5)', async () => {
    store.set({
      mapStyle: 'positron',
      adminBasemapsConfig: { predefined: ['positron'], custom: [], labels: {} },
    })
    const { container } = await renderSidebar()
    // ⚠️ Card dépliée AVANT l'assertion d'absence : sans ça le test passerait
    // trivialement (tout est démonté au repli) sans plus rien prouver de D5.
    await openCouches()
    expect(basemapSelect()).toBeNull()
    expect(basemapLabel(container)).toBeNull()
    // Preuve que la card est bien dépliée : l'entrée voisine, elle, est là.
    expect(screen.getByText('Choroplèthe')).toBeTruthy()
  })

  it('aucun fond disponible ⇒ ni label ni dropdown ne sont rendus (D5)', async () => {
    store.set({ adminBasemapsConfig: { predefined: [], custom: [], labels: {} } })
    const { container } = await renderSidebar()
    await openCouches()
    expect(basemapSelect()).toBeNull()
    expect(basemapLabel(container)).toBeNull()
    expect(screen.getByText('Choroplèthe')).toBeTruthy()
  })

  it('deux fonds ou plus ⇒ le dropdown est rendu, avec son label (D5)', async () => {
    deuxFonds()
    const { container } = await renderSidebar()
    await openCouches()
    expect(basemapSelect()).not.toBeNull()
    expect(basemapLabel(container)).not.toBeNull()
  })

  it('le contrôle est bien un dropdown (combobox), PAS une entrée à panneau', async () => {
    // ⚠️ Ce test remplace « plus aucun <select> de fond de plan dans la card », qui
    // était un FAUX POSITIF STRUCTUREL : `CustomSelect` ne rend pas non plus de
    // `<select>` natif (c'est un `<button role="combobox">`), donc l'assertion serait
    // restée verte après la migration tout en affirmant l'inverse de la réalité.
    deuxFonds()
    await renderSidebar()
    await openCouches()

    const trigger = basemapSelect()
    expect(trigger).not.toBeNull()
    expect(trigger!.getAttribute('aria-haspopup')).toBe('listbox')
    expect(trigger!.getAttribute('aria-expanded')).toBe('false')
    // Aucun panneau ne s'ouvre : c'est le dropdown qui se déploie, en place.
    // ⚠️ Le témoin « rien n'a été remplacé » est POSITIF depuis 25-5 : la section
    // choroplèthe voisine est toujours montée. L'assertion d'avant portait sur
    // `queryByTestId('choropleth-panel')`, un testid qui n'existe plus — la garder
    // aurait été un `toBeNull()` vert pour toujours, quoi que fasse le code.
    fireEvent.click(trigger!)
    expect(screen.getByTestId('mock-choropleth-controls')).toBeTruthy()
    expect(basemapListbox()).not.toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 25-1 — filet de tests du sélecteur de territoire.
//
// Ce comportement existe depuis toujours mais n'avait AUCUN test : c'est ce filet
// qui protège le refactor `selectorOpen` → `expandedCard` (AC7), puis les stories
// 25-2 → 25-5 qui brancheront la card « Couches » sur le même état.
//
// ⚠️ AC4c — la garde d'entrée de l'effect clic-extérieur est
// `expandedCard !== 'territoire'`, et NON `!expandedCard` : cliquer à l'intérieur de
// la card « Couches » est « hors `cardRef` » (qui est la card TERRITOIRE), donc une
// garde générique la replierait sous le doigt de l'utilisateur. Cette distinction
// n'était PAS observable en 25-1 (`'couches'` y était inatteignable) — elle l'est
// depuis 25-2 et elle est testée : voir « un clic DANS la card "Couches" dépliée ne
// la replie pas » dans le bloc 25-2 en fin de fichier.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Le bouton-chevron du sélecteur de territoire (null si `canSelect === false`).
 * ⚠️ `:not([role="combobox"])` n'est pas décoratif : depuis 25-4 la sidebar contient
 * un SECOND `button[aria-haspopup="listbox"]` (le trigger du dropdown « Fonds de
 * plan »). Sans cette exclusion le helper ne tient que par l'ordre du document —
 * il désignerait silencieusement le mauvais bouton le jour où les deux cards sont
 * réordonnées, en restant vert. `TerritoireSelector` n'a pas de `role` explicite
 * (grammaire combobox portée par les seuls attributs `aria-*`, ADR-25-02).
 */
function selectorButton(container: HTMLElement): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]:not([role="combobox"])')
}

/**
 * L'overlay de choix du type de territoire (null quand le sélecteur est replié).
 * ⚠️ Scopé par `aria-label` et NON par `[role="listbox"]` seul : 25-2 → 25-5
 * ajouteront d'autres widgets dans la sidebar, et un sélecteur générique irait
 * silencieusement interroger le premier listbox du DOM — vert en testant autre chose.
 */
function territoireListbox(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('[role="listbox"][aria-label="Type de territoire"]')
}

/**
 * Le conteneur scrollable que l'overlay masque (`opacity-0` déplié / `opacity-100` replié).
 * Ciblé depuis le champ de recherche, qui vit dedans — aucun `data-testid` à ajouter au
 * rendu (AC2 : le DOM produit doit rester inchangé).
 */
function scrollContainer(): HTMLElement {
  const el = screen.getByPlaceholderText('Nom de la commune').closest('.transition-opacity')
  expect(el).not.toBeNull()
  return el as HTMLElement
}

describe('Sidebar — sélecteur de territoire : ouverture / fermeture (25-1)', () => {
  it('au repos, aucun overlay de choix n’est monté et le sélecteur s’annonce replié', async () => {
    const { container } = await renderSidebar()

    expect(territoireListbox(container)).toBeNull()
    expect(selectorButton(container)!.getAttribute('aria-expanded')).toBe('false')
  })

  it('cliquer le sélecteur déplie l’overlay et l’annonce déplié', async () => {
    const { container } = await renderSidebar()

    fireEvent.click(selectorButton(container)!)

    expect(territoireListbox(container)).not.toBeNull()
    expect(selectorButton(container)!.getAttribute('aria-expanded')).toBe('true')
    // Le listbox est bien celui que le bouton déclare piloter (contrat combobox).
    expect(selectorButton(container)!.getAttribute('aria-controls'))
      .toBe(territoireListbox(container)!.id)
  })

  it('re-cliquer le sélecteur le referme, séquence navigateur réelle mousedown → click', async () => {
    const { container } = await renderSidebar()

    fireEvent.click(selectorButton(container)!)

    // ⚠️ La séquence complète, PAS un `click` seul : c'est elle qui verrouille l'invariant
    // « le chevron est À L'INTÉRIEUR de `cardRef` ». S'il en sortait (refactor 25-2 qui
    // scoperait `cardRef` sur le corps de la card), le `mousedown` serait vu comme un
    // clic-extérieur (→ null) et le `click` rouvrirait aussitôt : l'overlay ne se
    // refermerait PLUS JAMAIS par son propre bouton. Avec un `click` seul, le test reste vert.
    fireEvent.mouseDown(selectorButton(container)!)
    fireEvent.click(selectorButton(container)!)

    expect(territoireListbox(container)).toBeNull()
    expect(selectorButton(container)!.getAttribute('aria-expanded')).toBe('false')
  })

  it('déplier masque le contenu scrollable sous l’overlay, replier le rétablit', async () => {
    // 3ᵉ call-site du refactor (la classe d'opacité), sinon jamais observé : le remplacer
    // par `expandedCard !== null` ou l'oublier laisserait la liste des zones pleinement
    // visible SOUS l'overlay translucide, tous les autres tests restant verts.
    const { container } = await renderSidebar()
    expect(scrollContainer().classList.contains('opacity-100')).toBe(true)

    fireEvent.click(selectorButton(container)!)
    expect(scrollContainer().classList.contains('opacity-0')).toBe(true)

    fireEvent.mouseDown(selectorButton(container)!)
    fireEvent.click(selectorButton(container)!)
    expect(scrollContainer().classList.contains('opacity-100')).toBe(true)
  })

  it('choisir un type de territoire applique CE type ET referme l’overlay (AC4a)', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)

    const options = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="option"]'))
    const choix = options.find(o => !o.disabled && o.getAttribute('aria-selected') === 'false')
    expect(choix).toBeDefined()

    fireEvent.click(choix!)

    const setType = store.get().setActiveTerritoireType as ReturnType<typeof vi.fn>
    expect(setType).toHaveBeenCalledTimes(1)
    // …et avec le type de l'option RÉELLEMENT cliquée : un `toHaveBeenCalledTimes` seul
    // laisserait passer un off-by-one dans le `.map` des options (l'utilisateur clique
    // « EPCI » et obtient « Communes »).
    expect(TERRITOIRE_LABELS[setType.mock.calls[0][0] as string]).toBe(choix!.textContent?.trim())
    expect(territoireListbox(container)).toBeNull()
  })

  it('un clic HORS de la card territoire referme l’overlay (AC4b)', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)
    expect(territoireListbox(container)).not.toBeNull()

    fireEvent.mouseDown(document.body)

    expect(territoireListbox(container)).toBeNull()
  })

  it('un clic DANS la card territoire laisse l’overlay ouvert', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)

    fireEvent.mouseDown(territoireListbox(container)!)

    expect(territoireListbox(container)).not.toBeNull()
  })

  it('le listener de clic-extérieur n’est posé que déplié, et RETIRÉ au repli (garde + cleanup)', async () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    try {
      const { container } = await renderSidebar()
      const posés = () => addSpy.mock.calls.filter(([type]) => type === 'mousedown').length
      const retirés = () => removeSpy.mock.calls.filter(([type]) => type === 'mousedown').length

      // Replié : la garde d'entrée sort avant `addEventListener`.
      expect(posés()).toBe(0)

      fireEvent.click(selectorButton(container)!)
      expect(posés()).toBe(1)
      expect(retirés()).toBe(0)

      fireEvent.mouseDown(selectorButton(container)!)
      fireEvent.click(selectorButton(container)!)
      // Refermé : aucun nouveau listener posé, ET l'ancien a bien été retiré.
      // ⚠️ Le compteur d'`addEventListener` SEUL ne prouve rien du cleanup : supprimer le
      // `return () => removeEventListener(...)` le laisserait vert, en empilant un handler
      // périmé par cycle ouvrir/fermer (qui écrit dans un composant démonté côté drawer mobile).
      expect(posés()).toBe(1)
      expect(retirés()).toBe(1)
    } finally {
      addSpy.mockRestore()
      removeSpy.mockRestore()
    }
  })
})

// ⚠️ Ce bloc s'appelait « panneaux exclusifs (D6) » et contenait quatre tests. 25-4
// en a supprimé trois, faute d'objet (et non par confort) :
//   - « cliquer "Fonds de plan" ouvre le panneau des fonds » : il n'y a plus de
//     panneau des fonds. Son successeur est « le contrôle est bien un dropdown »
//     dans le bloc 25-4 ci-dessus, qui vérifie qu'AUCUN panneau ne s'ouvre.
//   - les deux tests de RETOUR DE FOCUS : tout cet appareil n'existait que parce que
//     le bouton déclencheur était DÉMONTÉ pendant l'ouverture d'un panneau non modal.
//     Le trigger du dropdown, lui, survit à l'ouverture : il n'y a plus de déclencheur
//     disparu à retrouver, donc plus d'objet à ces deux tests.
//     ⚠️ Ne PAS en déduire que le focus est bien géré — la revue de code de 25-4 a
//     réfuté la formulation d'origine (« `CustomSelect` ne démonte rien et gère son
//     propre focus »), fausse sur les deux moitiés : il démonte son listbox portalisé
//     au choix d'une option, et ne rend le focus à personne (aucun `.focus()` dans
//     `CustomSelect.tsx`) ⇒ `document.activeElement` retombe sur `<body>`. C'est un
//     trou de `CustomSelect`, partagé par ses 14 call-sites et hors du périmètre AC10 ;
//     il est déposé en `deferred-work.md` (§ Deferred from: 25-4), pas couvert ici.
//
// ⚠️ 25-5 a supprimé le QUATRIÈME et dernier test de ce bloc (« cliquer "Choroplèthe"
// ouvre son panneau »), faute d'objet lui aussi : il n'y a plus d'entrée-bouton
// « Choroplèthe », plus de sous-panneau, et `activePanel` n'existe plus. L'exclusivité
// qu'il protégeait n'a plus rien à exclure. Son successeur ci-dessous vérifie
// l'INVERSE — que cliquer dans la section ne fait justement RIEN de tout ça.
describe('Sidebar — le choroplèthe est INLINE, sans panneau (25-5 / AC1)', () => {
  it('cliquer dans la section choroplèthe n’ouvre aucun panneau et ne replie pas la card', async () => {
    deuxFonds()
    await renderSidebar()
    await openCouches()

    // ⚠️ Séquence navigateur réelle (`mousedown` puis `click`) : c'est le `mousedown`
    // qui déclenche le listener de clic-extérieur. Un `click` seul ne prouverait rien.
    const cible = screen.getByRole('button', { name: "Nombre d'observations" })
    fireEvent.mouseDown(cible)
    fireEvent.click(cible)

    // La card n'a pas bougé : ni repliée, ni remplacée par quoi que ce soit.
    expect(couchesTrigger().getAttribute('aria-expanded')).toBe('true')
    // Les DEUX voisins de la section sont toujours montés — c'est la preuve qu'aucun
    // panneau n'a pris la place du contenu (le mode d'échec de l'ancien montage, où le
    // panneau REMPLAÇAIT la card en desktop).
    expect(basemapSelect()).not.toBeNull()
    expect(screen.getByTestId('mock-choropleth-controls')).toBeTruthy()
    expect(screen.getByTestId('mock-choropleth-taxo-search')).toBeTruthy()
  })

  it('il n’existe plus AUCUN bouton « Choroplèthe » : le mot n’est qu’un titre de section', async () => {
    await renderSidebar()
    await openCouches()

    // Le heading existe (témoin positif : la card est bien dépliée)…
    const titres = screen.getAllByText('Choroplèthe')
    expect(titres).toHaveLength(1)
    expect(titres[0].closest('h5')).not.toBeNull()
    // …mais il n'est plus enveloppé dans un déclencheur. `closest('button')` était
    // précisément la façon dont les tests d'avant 25-5 attrapaient l'entrée-bouton.
    expect(titres[0].closest('button')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Choroplèthe' })).toBeNull()
  })

  it('card DÉPLIÉE ⇒ les contrôles et la recherche taxo sont montés', async () => {
    await renderSidebar()
    await openCouches()

    expect(screen.getByTestId('mock-choropleth-controls')).toBeTruthy()
    expect(screen.getByTestId('mock-choropleth-taxo-search')).toBeTruthy()
  })

  it('card REPLIÉE ⇒ ils sont DÉMONTÉS (pas masqués)', async () => {
    await renderSidebar()
    await openCouches()
    expect(screen.getByTestId('mock-choropleth-controls')).toBeTruthy()

    // ⚠️ 25-7 : le repli ne passe PLUS par un re-clic sur le même déclencheur (c'est
    // devenu un no-op, AC3) mais par l'ouverture de l'autre card. L'OBJET du test est
    // inchangé — « replié ⇒ démonté, pas masqué » — seul le geste de repli change.
    await closeCouches()

    expect(couchesTrigger().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByTestId('mock-choropleth-controls')).toBeNull()
    expect(screen.queryByTestId('mock-choropleth-taxo-search')).toBeNull()
    // …et le titre de section aussi : c'est ce qui distingue « démonté » de « masqué ».
    expect(screen.queryByText('Choroplèthe')).toBeNull()
  })

  it('AC7 — le libellé du filtre actif apparaît EXACTEMENT une fois dans la card', async () => {
    // ⚠️ Avant 25-5, la card l'affichait DEUX fois : une fois en entier dans le chip de
    // `ChoroplethTaxoSearch`, et une fois TRONQUÉ À 8 CARACTÈRES dans un badge de
    // l'entrée-bouton. Le badge est mort avec l'entrée (D3).
    store.set({ choroplethFiltre: { kind: 'supra', rang: 'classe', id: 'Aves', label: 'Lepidoptera' } })
    await renderSidebar()
    await openCouches()

    expect(screen.getAllByText('Lepidoptera')).toHaveLength(1)
    // …et aucune version tronquée ne traîne à côté (le badge coupait à 7 car. + « … »).
    expect(screen.queryByText(/^Lepidop/)).toBe(screen.getByText('Lepidoptera'))
    expect(screen.queryByText('Lepidop…')).toBeNull()
  })

  it('la card dépliée, section choroplèthe comprise, est conforme axe-core', async () => {
    deuxFonds()
    const { container } = await renderSidebar()
    await openCouches()

    // ⚠️ PLUS AUCUNE exclusion `nested-interactive` (correctif de revue 2026-07-29) :
    // le patron PREP-2 rend le bouton fiche SIBLING de l'overlay de sélection, au lieu
    // de l'imbriquer dans une card `role="button"`. Réintroduire `disableRules` ici,
    // c'est revenir au patron que la revue a corrigé.
    await expectNoA11yViolations(container)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 25-2 — la card « Couches » devient un disclosure contrôlé par le MÊME
// `expandedCard` que le sélecteur de territoire (`<CollapsibleSidebarCard>`).
//
// Ce bloc couvre ce que 25-1 ne pouvait pas atteindre : l'exclusion mutuelle
// réellement observée (AC5), le non-repli au clic interne (AC6 — la garde
// `!== 'territoire'` de l'effect clic-extérieur), et la dette a11y de l'overlay
// territoire soldée (AC8 : Échap, retour de focus ×3, `inert`).
// ─────────────────────────────────────────────────────────────────────────────

describe('Sidebar — card « Couches » repliable (25-2)', () => {
  it('au chargement, la card est REPLIÉE : header et signature seuls, contrôles démontés (AC4)', async () => {
    deuxFonds()
    const { container } = await renderSidebar()

    // Le header du disclosure et la signature « Mémoire du Vivant » sont là…
    expect(couchesTrigger()).toBeTruthy()
    expect(couchesTrigger().getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByText('Mémoire du Vivant')).toBeTruthy()

    // …et le contenu repliable est ABSENT du DOM, pas masqué.
    // ⚠️ `ToggleSwitch` est mocké à `null` : on asserte sur « Choroplèthe » et
    // « Fonds de plan », qui sont du vrai rendu.
    expect(screen.queryByText('Choroplèthe')).toBeNull()
    expect(basemapLabel(container)).toBeNull()
    // ⚠️ La ligne ci-dessus ne prouve à elle seule QUE l'absence d'un mot : depuis
    // 25-4 « Fonds de plan » est le texte d'un `<label>`, pas le libellé du contrôle.
    // C'est le dropdown lui-même qui doit être démonté — sans cette assertion, laisser
    // le `CustomSelect` rendu hors de la zone repliable passerait inaperçu.
    expect(basemapSelect()).toBeNull()
  })

  it('déplier monte les contrôles et l’annonce déplié', async () => {
    deuxFonds()
    await renderSidebar()

    await openCouches()

    expect(couchesTrigger().getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Choroplèthe')).toBeTruthy()
    expect(basemapSelect()).not.toBeNull()
    // La signature n'a pas bougé : elle est rendue dans les DEUX états (D3).
    expect(screen.getByText('Mémoire du Vivant')).toBeTruthy()
  })

  it('AC5 sens 1 — déplier « Couches » referme l’overlay du sélecteur de territoire', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)
    expect(territoireListbox(container)).not.toBeNull()

    await openCouches()

    expect(territoireListbox(container)).toBeNull()
    expect(couchesTrigger().getAttribute('aria-expanded')).toBe('true')
  })

  // ⚠️ 25-7 a RÉÉCRIT ce test (« AC5 sens 2 — ouvrir le sélecteur de territoire replie
  // "Couches" »). Il n'a pas perdu son objet, il a changé de chemin : le sélecteur de
  // type a quitté l'EN-TÊTE pour la première ligne du CORPS (décision du porteur au
  // contrôle visuel — deux contrôles ne tiennent pas dans 256 px de large). Il est donc
  // DÉMONTÉ quand « Couches » est ouverte, et la séquence d'origine (ouvrir Couches,
  // puis cliquer le sélecteur) n'est plus jouable par un utilisateur.
  // L'exclusion mutuelle qu'il protégeait est désormais portée par l'accordéon
  // lui-même — c'est le bloc 25-7 ci-dessous qui la couvre, sur les trois états.
  it('AC5 sens 2 (25-7) — le sélecteur est DÉMONTÉ quand « Couches » prend la main', async () => {
    const { container } = await renderSidebar()
    expect(selectorButton(container)).not.toBeNull() // témoin positif

    await openCouches()

    // Conséquence ASSUMÉE du déplacement : card repliée, le type n'est plus
    // changeable sans déplier. C'est l'abandon explicite du négatif d'AC3b,
    // arbitré par le porteur au profit d'un en-tête à un seul chevron.
    expect(selectorButton(container)).toBeNull()
    expect(territoireListbox(container)).toBeNull()
    expect(screen.getByText('Choroplèthe')).toBeTruthy()
  })

  it('AC5 sens 1 (25-7) — ouvrir le sélecteur laisse « Couches » repliée', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)

    expect(territoireListbox(container)).not.toBeNull()
    expect(couchesTrigger().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('Choroplèthe')).toBeNull()
  })

  it('AC6 — un clic DANS la card « Couches » dépliée ne la replie pas', async () => {
    await renderSidebar()
    await openCouches()

    // ⚠️ Séquence navigateur réelle : c'est le `mousedown` qui déclenche le listener
    // de clic-extérieur. Un `click` seul laisserait ce test vert quelle que soit la
    // garde de l'effect — il ne prouverait rien.
    //
    // ⚠️ 25-5 : la CIBLE change, pas l'objet du test. « Choroplèthe » était une
    // entrée-bouton (`closest('button')`), c'est désormais un titre de section — le
    // `closest('button')` d'avant rendrait `null` et `fireEvent` lèverait. On vise donc
    // le heading lui-même, qui reste du VRAI rendu (`ToggleSwitch` est mocké à `null`).
    // La garde `expandedCard !== 'territoire'` de l'effect, elle, est inchangée.
    fireEvent.mouseDown(screen.getByText('Choroplèthe'))

    // La section « Choroplèthe » est hors de `cardRef` (la card TERRITOIRE) : avec une
    // garde `!expandedCard`, la card se serait repliée sous le doigt de l'utilisateur.
    expect(screen.getByText('Choroplèthe')).toBeTruthy()
    expect(couchesTrigger().getAttribute('aria-expanded')).toBe('true')
  })

  // ⚠️ 25-5 a supprimé ici DEUX tests d'aller-retour dans un sous-panneau (« la card
  // survit à un aller-retour complet », et sa variante « …même si le sélecteur de
  // territoire a été ouvert entre-temps »). Tous deux exerçaient `closeSubPanel()`,
  // qui n'existe plus : il n'y a plus de sous-panneau à refermer, donc plus de card à
  // rendre dépliée au retour.
  //
  // ⚠️ Le second protégeait AUSSI un scénario propre : « ouvrir le sélecteur de
  // territoire pendant que le panneau est ouvert », qui faisait quitter `'couches'` à
  // `expandedCard` sous le panneau. Ce scénario n'est plus ATTEIGNABLE — il n'existe
  // plus de couche qui survive à un changement d'`expandedCard`, la section
  // choroplèthe étant démontée avec la card. Ce n'est donc pas une couverture perdue,
  // c'est un état devenu non représentable. Le voisin « AC5 sens 2 » couvre ce qui
  // reste du sujet (ouvrir le sélecteur replie « Couches »).

  it('AC8a — Échap replie l’overlay du sélecteur de territoire (WCAG 2.1.2)', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)
    expect(territoireListbox(container)).not.toBeNull()

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(territoireListbox(container)).toBeNull()
    expect(selectorButton(container)!.getAttribute('aria-expanded')).toBe('false')
  })

  it('AC8a — aucun listener Échap n’est posé au repos, et il est RETIRÉ au repli', async () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    try {
      const { container } = await renderSidebar()
      const posés = () => addSpy.mock.calls.filter(([type]) => type === 'keydown').length
      const retirés = () => removeSpy.mock.calls.filter(([type]) => type === 'keydown').length

      expect(posés()).toBe(0)

      fireEvent.click(selectorButton(container)!)
      expect(posés()).toBe(1)
      expect(retirés()).toBe(0)

      fireEvent.keyDown(document, { key: 'Escape' })
      // Le cleanup compte autant que la garde : sans lui, chaque cycle
      // ouvrir/fermer empilerait un handler périmé (écriture dans un composant
      // démonté côté drawer mobile).
      expect(posés()).toBe(1)
      expect(retirés()).toBe(1)
    } finally {
      addSpy.mockRestore()
      removeSpy.mockRestore()
    }
  })

  it('AC8b — le focus revient au chevron après Échap', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(document.activeElement).toBe(selectorButton(container))
  })

  it('AC8b — le focus revient au chevron après le choix d’un type', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)

    const options = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="option"]'))
    const choix = options.find(o => !o.disabled && o.getAttribute('aria-selected') === 'false')
    expect(choix).toBeDefined()
    fireEvent.click(choix!)

    // Le clic a démonté l'option focalisée : sans restauration explicite,
    // `document.activeElement` retomberait sur <body>.
    expect(document.activeElement).toBe(selectorButton(container))
  })

  it('AC8b — le focus revient au chevron après un clic extérieur (après l’action par défaut du mousedown)', async () => {
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)

    fireEvent.mouseDown(document.body)
    // ⚠️ SIMULATION EXPLICITE de l'action par défaut du `mousedown`, que jsdom
    // n'implémente pas : la cible (`<body>`) n'étant pas focalisable, le navigateur
    // ramène le focus au document APRÈS avoir exécuté les listeners. Sans cette
    // ligne, un `.focus()` synchrone dans le handler rendrait ce test vert ET faux
    // — c'est exactement l'état d'avant la revue.
    ;(document.activeElement as HTMLElement | null)?.blur()

    // Le retour de focus doit donc être ASYNCHRONE (rAF), pour repasser après.
    await waitFor(() => {
      expect(document.activeElement).toBe(selectorButton(container))
    })
  })

  it('AC8b — mais le focus n’est PAS volé à la cible du clic extérieur', async () => {
    const { container } = await renderSidebar()
    const cible = document.createElement('button')
    document.body.appendChild(cible)
    try {
      fireEvent.click(selectorButton(container)!)
      fireEvent.mouseDown(cible)
      // Simule l'action par défaut du navigateur, que jsdom n'exécute pas.
      cible.focus()

      // Rendre le focus au chevron ici arracherait le focus au contrôle que
      // l'utilisateur vient délibérément de viser.
      await new Promise(r => requestAnimationFrame(() => r(null)))
      await waitFor(() => expect(territoireListbox(container)).toBeNull())
      expect(document.activeElement).toBe(cible)
    } finally {
      cible.remove()
    }
  })

  it('AC8c — le conteneur masqué sous l’overlay devient inert, et le perd au repli', async () => {
    const { container } = await renderSidebar()
    expect(scrollContainer().hasAttribute('inert')).toBe(false)

    fireEvent.click(selectorButton(container)!)
    // `opacity-0` ne retire RIEN du parcours clavier : sans `inert`, Tab atteindrait
    // le champ de recherche invisible puis les boutons « fiche » (→ router.push()
    // depuis un contrôle que l'utilisateur ne voit pas).
    expect(scrollContainer().hasAttribute('inert')).toBe(true)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(scrollContainer().hasAttribute('inert')).toBe(false)
  })

  it('AC7 — le chevron de « Couches » n’emprunte pas l’habillage du combobox territoire', async () => {
    await renderSidebar()

    // Grammaire disclosure, pas combobox : aucun attribut de listbox sur ce bouton.
    expect(couchesTrigger().getAttribute('aria-haspopup')).toBeNull()
    expect(couchesTrigger().getAttribute('aria-controls')).toBeTruthy()
    // Le chevron est accompagné de son libellé texte, jamais nu.
    expect(couchesTrigger().textContent?.trim()).toBe('Couches')
    // …et il ne porte AUCUN des 5 tokens de la pastille du sélecteur de territoire
    // (TerritoireSelector.tsx). N'en tester qu'un laisserait passer une copie
    // partielle — c'est précisément la ressemblance qu'ADR-25-02 interdit.
    const html = couchesTrigger().innerHTML
    for (const token of ['w-6', 'h-6', 'rounded-md', 'border-field-border/50', 'input-search-bg']) {
      expect(html).not.toContain(token)
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 25-4 — le geste lui-même : ouvrir, choisir, refermer. C'est la promesse de
// la story (« changer de fond en UN geste »), et c'est ce que l'entrée à panneau
// avait coûté.
//
// ⚠️ Le listbox est PORTALISÉ sur `document.body` (`createPortal`, CustomSelect) :
// toutes les assertions passent par `screen`, jamais par `container`. Un
// `container.querySelector('[role="option"]')` rendrait `null` — et une assertion
// d'absence écrite ainsi serait verte à tort.
// ─────────────────────────────────────────────────────────────────────────────

describe('Sidebar — « Fonds de plan » : le geste (25-4)', () => {
  it('cliquer le trigger déploie le listbox et l’annonce déployé', async () => {
    deuxFonds()
    await renderSidebar()
    await openCouches()
    expect(basemapListbox()).toBeNull()

    fireEvent.click(basemapSelect()!)

    expect(basemapListbox()).not.toBeNull()
    expect(basemapSelect()!.getAttribute('aria-expanded')).toBe('true')
    // Contrat combobox : le trigger déclare bien piloter CE listbox.
    expect(basemapSelect()!.getAttribute('aria-controls')).toBe(basemapListbox()!.id)
  })

  it('le fond actif est annoncé aux technologies d’assistance, et lui SEUL (AC3)', async () => {
    // ⚠️ C'est la régression a11y silencieuse de l'ancien montage : avec
    // `placeholder={nom du fond}` et `selectedSingle` laissé à `undefined`,
    // `aria-selected` valait `false` pour TOUTES les options — un lecteur d'écran
    // n'apprenait jamais quel fond était en place, alors que l'écran, lui, l'affichait.
    deuxFonds()
    await renderSidebar()
    await openCouches()
    fireEvent.click(basemapSelect()!)

    const options = Array.from(basemapListbox()!.querySelectorAll<HTMLElement>('[role="option"]'))
    expect(options.length).toBe(2)
    const selected = options.filter(o => o.getAttribute('aria-selected') === 'true')
    expect(selected).toHaveLength(1)
    expect(selected[0].textContent).toContain('OpenFreeMap Positron')
  })

  it('choisir une option applique le fond ET referme le dropdown — un seul geste (AC2)', async () => {
    deuxFonds()
    await renderSidebar()
    await openCouches()
    fireEvent.click(basemapSelect()!)

    const autre = Array.from(basemapListbox()!.querySelectorAll<HTMLElement>('[role="option"]'))
      .find(o => o.getAttribute('aria-selected') === 'false')
    expect(autre).toBeDefined()
    expect(autre!.textContent).toContain('Plan IGN')

    fireEvent.click(autre!)

    const setMapStyle = store.get().setMapStyle as ReturnType<typeof vi.fn>
    expect(setMapStyle).toHaveBeenCalledTimes(1)
    // …avec la CLÉ de l'option réellement cliquée : un `toHaveBeenCalledTimes` seul
    // laisserait passer un décalage entre le libellé montré et la valeur appliquée.
    expect(setMapStyle).toHaveBeenCalledWith('ign')
    // Aucune étape « Fermer » : le dropdown se referme de lui-même.
    expect(basemapListbox()).toBeNull()
    expect(basemapSelect()!.getAttribute('aria-expanded')).toBe('false')
  })

  it('aucun sous-panneau n’est ouvert par le choix d’un fond (plus d’aller-retour)', async () => {
    deuxFonds()
    await renderSidebar()
    await openCouches()
    fireEvent.click(basemapSelect()!)
    // ⚠️ L'option NON sélectionnée, pas `querySelector('[role="option"]')` : celui-ci
    // rend la PREMIÈRE du DOM, qui est le fond déjà actif (`positron`). Le test
    // exercerait alors « re-choisir le fond courant » — un chemin qui peut très bien
    // être un no-op —, sans jamais prouver qu'un VRAI changement de fond ne replie
    // pas la card ni n'ouvre de panneau. Corrigé en revue de code.
    const autre = Array.from(basemapListbox()!.querySelectorAll<HTMLElement>('[role="option"]'))
      .find(o => o.getAttribute('aria-selected') === 'false')
    expect(autre).toBeDefined()
    fireEvent.click(autre!)

    // La card « Couches » n'a pas bougé : ni remplacée par un panneau, ni repliée.
    // (Témoin POSITIF plutôt qu'une absence de testid disparu — cf. note 25-5 ci-dessus.)
    expect(screen.getByTestId('mock-choropleth-controls')).toBeTruthy()
    expect(couchesTrigger().getAttribute('aria-expanded')).toBe('true')
    expect(basemapSelect()).not.toBeNull()
  })

  it('la card dépliée, dropdown OUVERT, est conforme axe-core', async () => {
    deuxFonds()
    await renderSidebar()
    await openCouches()
    fireEvent.click(basemapSelect()!)

    // ⚠️ Audit sur `document.body` et NON sur `container` : le listbox est portalisé,
    // il n'est PAS dans le container. Auditer le container laisserait le dropdown
    // hors du scan — vert sans avoir rien regardé de ce que la story ajoute.
    expect(basemapListbox()).not.toBeNull()
    // ⚠️ PLUS AUCUNE exclusion `nested-interactive` (correctif de revue 2026-07-29) :
    // le patron PREP-2 rend le bouton fiche SIBLING de l'overlay de sélection, au lieu
    // de l'imbriquer dans une card `role="button"`. Réintroduire `disableRules` ici,
    // c'est revenir au patron que la revue a corrigé.
    await expectNoA11yViolations(document.body)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 25-7 — accordéon STRICT. `expandedCard` perd `null` et gagne `'communes'` :
// « jamais zéro card ouverte » cesse d'être une règle à tenir pour devenir un état
// non représentable (D2). La card « Territoires » devient un disclosure contrôlé,
// et le `max-h-[30vh]` de 25-5 meurt avec l'arbitrage qui le justifiait (D4).
//
// ⚠️ Ce bloc est majoritairement fait d'assertions NÉGATIVES. C'est délibéré : les
// ACs de 25-2 / 25-5 / 25-6 décrivaient du COMPORTEMENT (« le switch bascule de
// monde », « la card se déplie ») et sont restées vertes pendant que trois défauts
// de RENDU passaient en production. Un négatif ne se satisfait pas d'une
// fonctionnalité qui marche mal.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Les régions de contenu RÉELLEMENT MONTÉES, nommées par leur déclencheur.
 *
 * ⚠️ Résolu par `aria-controls` → `getElementById`, et non en comptant les
 * `aria-expanded="true"` : c'est le DOM qui fait foi. Un composant qui annoncerait
 * `aria-expanded="true"` sans monter sa région (ou l'inverse) est exactement la
 * classe de bug que ce test doit voir — la compter sur l'attribut la rendrait
 * invisible.
 */
function regionsMontees(): string[] {
  return [territoiresTrigger(), couchesTrigger()]
    .filter(t => document.getElementById(t.getAttribute('aria-controls')!) !== null)
    .map(t => t.textContent!.trim())
}

/** La rangée d'en-tête de la card « Territoires » : heading + accessoire, en frères. */
function enteteTerritoires(): HTMLElement {
  return territoiresTrigger().closest('h3')!.parentElement as HTMLElement
}

/** Toutes les classes CSS présentes dans l'arbre rendu, aplaties. */
function toutesLesClasses(container: HTMLElement): string {
  return Array.from(container.querySelectorAll<HTMLElement>('*'))
    .map(el => el.getAttribute('class') ?? '')
    .join(' ')
}

describe('Sidebar — accordéon strict (25-7 / AC2, AC3)', () => {
  it('au chargement, « Territoires » est DÉPLIÉE et « Couches » repliée', async () => {
    await renderSidebar()
    expect(territoiresTrigger().getAttribute('aria-expanded')).toBe('true')
    expect(couchesTrigger().getAttribute('aria-expanded')).toBe('false')
  })

  it('AC2 — exactement UNE région de contenu est montée, dans chacun des trois états', async () => {
    const { container } = await renderSidebar()

    // État 'communes' (repos).
    expect(regionsMontees()).toEqual(['Territoires'])

    // État 'couches'.
    await openCouches()
    expect(regionsMontees()).toEqual(['Couches'])

    // État 'territoire' — l'overlay du sélecteur n'est PAS une troisième card : il
    // vit DANS la région de « Territoires », qui est donc dépliée avec lui.
    await closeCouches()
    fireEvent.click(selectorButton(container)!)
    expect(territoireListbox(container)).not.toBeNull()
    expect(regionsMontees()).toEqual(['Territoires'])
  })

  it('AC2 — ouvrir « Couches » replie « Territoires » ENTIÈREMENT (liste et champ démontés)', async () => {
    await renderSidebar()
    expect(screen.getByPlaceholderText('Nom de la commune')).toBeTruthy()

    await openCouches()

    // En-tête seul : le déclencheur survit, tout le corps est DÉMONTÉ (pas masqué).
    expect(territoiresTrigger()).toBeTruthy()
    expect(territoiresTrigger().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByPlaceholderText('Nom de la commune')).toBeNull()
    expect(screen.queryByText('Abancourt')).toBeNull()
  })

  it('AC3 — cliquer l’en-tête de la card DÉJÀ ouverte BASCULE vers l’autre (jamais un no-op)', async () => {
    // ⚠️ RÉÉCRIT sur demande du porteur (revue navigateur 2026-07-27) : la première
    // version faisait de ce clic un NO-OP, ce qui se ressentait comme un bouton mort.
    // « Le clic sur le chevron de l'accordéon doit TOUJOURS avoir une action. »
    // ⚠️ Deux propriétés à ne pas confondre — c'est tout l'objet de ce test :
    //   (1) le chevron AGIT toujours          → comportement, vérifié ici ;
    //   (2) une card est TOUJOURS ouverte     → type, `null` non représentable.
    // La bascule satisfait les deux ; un repli vers `null` satisferait (1) en cassant
    // (2), et c'est exactement la régression que le test voisin guette.
    await renderSidebar()

    fireEvent.click(territoiresTrigger())
    // ⚠️ `aria-expanded` bascule DANS LE TICK DU CLIC (AC3 de la story
    // `backlog-accordeon-sidebar-animation-depli`) : l'état déclaré aux
    // technologies d'assistance ne se négocie pas avec une courbe de Bézier.
    // Assertion SYNCHRONE, exprès — c'est elle qui rougirait si un successeur
    // repoussait la bascule en fin d'animation.
    expect(territoiresTrigger().getAttribute('aria-expanded')).toBe('false')
    // Le DÉMONTAGE, lui, est différé de la fenêtre de sortie.
    await waitFor(() => expect(regionsMontees()).toEqual(['Couches']))

    fireEvent.click(couchesTrigger())
    expect(couchesTrigger().getAttribute('aria-expanded')).toBe('false')
    await waitFor(() => expect(regionsMontees()).toEqual(['Territoires']))
  })

  it('AC3 — il n’existe AUCUNE séquence de clics qui laisse zéro card ouverte', async () => {
    const { container } = await renderSidebar()

    // Sept gestes qui, avant 25-7, pouvaient tous écrire `null` : les deux en-têtes,
    // le sélecteur, Échap, et un clic extérieur.
    // ⚠️ Le sélecteur est cliqué QUAND IL EST MONTÉ (il vit dans le corps de la card
    // « Territoires » depuis le contrôle visuel de 25-7) : un `selectorButton(…)!`
    // inconditionnel lèverait sur l'état 'couches' et ferait rougir ce test pour une
    // raison qui n'est pas la sienne.
    const cliqueSelecteurSiMonte = () => {
      const b = selectorButton(container)
      if (b) fireEvent.click(b)
    }
    const gestes: Array<() => void> = [
      cliqueSelecteurSiMonte,                          // 'communes' → 'territoire'
      () => fireEvent.keyDown(document, { key: 'Escape' }),
      () => fireEvent.mouseDown(document.body),
      () => fireEvent.click(couchesTrigger()),         // → 'couches'
      cliqueSelecteurSiMonte,                          // démonté : no-op
      () => fireEvent.click(couchesTrigger()),         // no-op (déjà ouverte)
      () => fireEvent.click(territoiresTrigger()),     // → 'communes'
    ]
    for (const geste of gestes) {
      geste()
      // ⚠️ `waitFor` et non une assertion sèche : depuis la fenêtre de sortie, le
      // DOM porte BRIÈVEMENT deux régions (celle qui s'ouvre + celle qui finit de
      // sortir). Ce que le test garde reste le même — « jamais ZÉRO card ouverte »
      // — mais il ne peut plus le lire au milieu de la bascule. ⚠️ Le `>= 1` serait
      // le raccourci tentant et faux : il laisserait passer un état à deux cards
      // ouvertes AU REPOS, qui est justement l'autre moitié de l'accordéon strict.
      await waitFor(() => expect(regionsMontees()).toHaveLength(1))
    }
  })

  it('AC5 — replier puis rouvrir « Territoires » ne vide pas la recherche, et ne refetch pas', async () => {
    // ⚠️ Acquis PAR CONSTRUCTION (`searchQuery` est un `useState` de `Sidebar`, il vit
    // AU-DESSUS du démontage de `CollapsibleSidebarCard`) — mais non testé jusqu'ici.
    // Cette AC pose le filet : elle n'implémente rien, elle empêche qu'un futur
    // déplacement de l'état DANS la zone dépliable passe inaperçu.
    await renderSidebar()
    fireEvent.change(screen.getByPlaceholderText('Nom de la commune'), { target: { value: 'Abb' } })
    const appelsAvant = loadTerritoireStatsMock.mock.calls.length

    await openCouches()
    expect(screen.queryByPlaceholderText('Nom de la commune')).toBeNull()
    await closeCouches()

    const champ = screen.getByPlaceholderText('Nom de la commune') as HTMLInputElement
    expect(champ.value).toBe('Abb')
    // …et le filtre est toujours APPLIQUÉ (la valeur seule pourrait être un simple
    // `defaultValue` restauré sans effet sur la liste).
    expect(screen.getByText('Abbecourt')).toBeTruthy()
    expect(screen.queryByText('Abancourt')).toBeNull()
    expect(loadTerritoireStatsMock.mock.calls.length).toBe(appelsAvant)
  })
})

describe('Sidebar — le pansement de hauteur est mort (25-7 / AC4)', () => {
  it('AC4 — plus AUCUNE hauteur en `vh` ne subsiste dans la sidebar, dans aucun état', async () => {
    // ⚠️ Négatif porté sur `vh]` et non sur la chaîne exacte `max-h-[30vh]` : la
    // valeur mesurée de 25-5 était un arbitrage, pas une constante. Un successeur qui
    // reviendrait à `max-h-[45vh]` — ou à `h-[40vh]` — referait exactement la faute
    // que D4 dissout, et un test littéral le laisserait passer.
    const { container } = await renderSidebar()
    deuxFonds()
    await openCouches()

    expect(screen.getByTestId('mock-choropleth-controls')).toBeTruthy() // témoin positif
    expect(toutesLesClasses(container)).not.toMatch(/vh\]/)
    expect(toutesLesClasses(document.body)).not.toMatch(/vh\]/)
  })

  it('AC4 — la zone dépliable de « Couches » prend la hauteur disponible et garde sa gouttière', async () => {
    const { container } = await renderSidebar()
    await openCouches()

    // La zone scrollable du choroplèthe, ciblée depuis un enfant réel plutôt que par
    // un testid ajouté pour le test.
    const zone = screen.getByTestId('mock-choropleth-controls').closest('.overflow-y-auto')
    expect(zone).not.toBeNull()
    expect(zone!.className).toContain('flex-1')
    expect(zone!.className).toContain('min-h-0')
    // `pr-1` est le correctif de GOUTTIÈRE : sans lui l'ascenseur mange la bordure
    // droite du champ de recherche taxo (le défaut remonté par la revue du porteur).
    expect(zone!.className).toContain('pr-1')
    expect(container).toBeTruthy()
  })
})

describe('Sidebar — l’en-tête « Territoires » ne redit jamais le type (25-7 / AC3b, AC6)', () => {
  it('AC3b — le nom du type actif n’apparaît JAMAIS deux fois, dans aucun état', async () => {
    const { container } = await renderSidebar()
    const nomDuType = TERRITOIRE_LABELS['com'] // 'Communes' — le type actif de la fixture
    const compte = (el: HTMLElement) =>
      (el.textContent!.match(new RegExp(nomDuType, 'g')) ?? []).length
    const carte = () => territoiresTrigger().closest('.modern-card') as HTMLElement

    // ⚠️ LE défaut d'origine, et il a eu trois visages successifs — ce test les couvre
    // tous. (a) montage NAÏF : garder `label={TERRITOIRE_LABELS[type]}` en enveloppant
    // la card écrit « Communes ⌄ » PUIS « Communes [⌄] » dans la même rangée ;
    // (b) sélecteur REMONTÉ dans l'en-tête sans masquer le libellé générique — même
    // symptôme, autre cause ; (c) sélecteur redescendu dans le corps mais libellé
    // redevenu dynamique — le mot réapparaîtrait en haut ET en bas.
    // ⚠️ Le compte est fait sur la CARD ENTIÈRE, pas sur la seule rangée d'en-tête :
    // depuis que le sélecteur vit dans le corps, une assertion scopée à l'en-tête
    // resterait verte en ne testant plus rien.
    expect(compte(carte())).toBe(1) // état 'communes'
    expect(compte(enteteTerritoires())).toBe(0) // l'en-tête ne dit JAMAIS le type
    expect(selectorButton(container)!.textContent).toContain(nomDuType)

    await openCouches()
    // Repliée, le corps est démonté avec le sélecteur : le nom du type disparaît
    // complètement de la card.
    expect(compte(carte())).toBe(0) // état 'couches'
    expect(enteteTerritoires().textContent).toContain('Territoires') // témoin positif

    await closeCouches()
    fireEvent.click(selectorButton(container)!)
    // État 'territoire' : l'overlay ajoute une occurrence — celle de l'OPTION active,
    // qui est le contenu du menu, pas un second titre. Le sélecteur reste le seul
    // titre à porter le mot.
    expect(compte(enteteTerritoires())).toBe(0)
    expect(compte(territoireListbox(container)!)).toBe(1)
  })

  it('AC3b — le libellé de l’en-tête est TOUJOURS visible et TOUJOURS générique', async () => {
    // ⚠️ L'assertion `compte()` ci-dessus garde le nom du TYPE ; celle-ci garde
    // l'autre moitié — le libellé GÉNÉRIQUE. Sans elle, masquer « Territoires » en
    // `sr-only` (ce que faisait la version où le sélecteur vivait dans l'en-tête)
    // resterait vert : le type n'apparaîtrait toujours qu'une fois.
    // ⚠️ Le sélecteur étant redescendu dans le corps, il n'y a plus AUCUNE redondance
    // à masquer — et un chevron d'en-tête sans libellé visible retomberait sous
    // l'interdit d'ADR-25-02.
    const { container } = await renderSidebar()
    const libelle = () => territoiresTrigger().querySelector('span:not([aria-hidden])')!

    // Dépliée : libellé visible, générique, et le sélecteur est ailleurs.
    expect(libelle().className).not.toContain('sr-only')
    expect(libelle().textContent).toBe('Territoires')
    expect(territoiresTrigger()).toHaveAccessibleName('Territoires')
    expect(selectorButton(container)).not.toBeNull()

    await openCouches()

    // Repliée : le libellé n'a pas bougé d'un iota, le sélecteur est démonté.
    expect(libelle().className).not.toContain('sr-only')
    expect(libelle().textContent).toBe('Territoires')
    expect(territoiresTrigger()).toHaveAccessibleName('Territoires')
    expect(selectorButton(container)).toBeNull()
  })

  it('AC3b — le nom du type peut TRONQUER sans jamais pousser le chevron dehors', async () => {
    // ⚠️ FILET FAIBLE, et il faut le dire : jsdom ne calcule aucun layout, donc aucun
    // test unitaire ne peut voir un débordement. Ce qui a trouvé le défaut est la
    // MESURE NAVIGATEUR — « Réserves naturelles nationales » sortait de la card de
    // 68 px. Ce test ne vérifie donc que la PRÉSENCE de la chaîne de troncature, qui
    // a trois maillons et casse silencieusement si l'un saute :
    //   `flex` (un `<span>` inline ne contraint pas son enfant),
    //   `min-w-0` sur le bouton ET sur le libellé (`min-width:auto` par défaut),
    //   `truncate` sur le libellé seul (jamais sur le chevron, `shrink-0` chez lui).
    store.set({ activeTerritoireType: 'rnn' }) // le libellé le plus long des sept
    const { container } = await renderSidebar()

    const enveloppe = selectorButton(container)!.parentElement!
    expect(enveloppe.className).toContain('flex')
    expect(enveloppe.className).toContain('min-w-0')
    expect(enveloppe.className).toContain('[&>button]:min-w-0')
    expect(enveloppe.className).toContain('[&>button>span:first-child]:min-w-0')
    expect(enveloppe.className).toContain('[&>button>span:first-child]:truncate')
  })

  it('AC3b — le sélecteur porte la taille des SOUS-SECTIONS, imposée depuis l’appelant', async () => {
    // ⚠️ Demande du porteur (3ᵉ revue) : le sélecteur descendu dans le corps doit lire
    // comme un réglage de la card — même grammaire que « Fonds de plan » /
    // « Choroplèthe » / « Filtres » côté « Couches » —, pas comme un second titre en
    // concurrence avec « Territoires ».
    // ⚠️ `TerritoireSelector` est GELÉ (ADR-25-02 / AC8) et porte `text-lg` en dur :
    // la taille ne peut venir que de l'appelant, par variantes arbitraires. Elle mord
    // par SPÉCIFICITÉ (`.[&>button]:text-sm > button` = (0,1,1) contre (0,1,0) pour
    // `.text-lg`), pas par ordre de déclaration — un `text-sm` posé sur le wrapper
    // seul serait hérité… et écrasé par le `text-lg` du bouton. Vert et sans effet.
    // ⚠️ Les DEUX variantes sont nécessaires : `>button` couvre le cas multi-types,
    // `>span` le cas mono-type (`canSelect === false` rend un `<span>`), lui aussi en
    // `text-lg`. N'en garder qu'une laisserait un tenant mono-type avec un titre géant.
    const { container } = await renderSidebar()
    const enveloppe = selectorButton(container)!.parentElement!
    expect(enveloppe.className).toContain('[&>button]:text-sm')
    expect(enveloppe.className).toContain('[&>span]:text-sm')
  })

  it('AC3b — l’icône de l’EN-TÊTE est fixe et générique ; celle du TYPE vit avec le sélecteur', async () => {
    // ⚠️ INVERSE de la version précédente, sur demande du porteur (3ᵉ revue).
    // L'en-tête nomme la CARD (« Territoires »), pas le territoire courant : son icône
    // doit donc être stable. Une icône qui suit le type dans un en-tête au libellé
    // générique dit deux choses différentes sur la même ligne.
    // ⚠️ Et l'identité du type n'est pas perdue : elle descend d'un cran, à côté du
    // sélecteur — la seule ligne qui NOMME le territoire est aussi celle qui le montre.
    const { container } = await renderSidebar()
    const iconeEntete = () => enteteTerritoires().querySelector('svg')!.getAttribute('class')
    const iconeSelecteur = () =>
      selectorButton(container)!.parentElement!.previousElementSibling!.getAttribute('class')

    expect(iconeEntete()).toContain('land-plot') // générique, quel que soit le type
    expect(iconeSelecteur()).toContain('house')  // 'com' → Home

    act(() => { store.set({ activeTerritoireType: 'znieff' }) })
    expect(iconeEntete()).toContain('land-plot') // …et elle N'A PAS bougé
    expect(iconeSelecteur()).toContain('land-plot') // 'znieff' → LandPlot

    act(() => { store.set({ activeTerritoireType: 'ens' }) })
    expect(iconeEntete()).toContain('land-plot')
    expect(iconeSelecteur()).toContain('tree-pine') // 'ens' → TreePine
  })

  it('AC3b — l’icône de l’en-tête ne grossit plus pour les libellés à deux lignes', async () => {
    // ⚠️ Verrouille un RETRAIT. Le `size={32}` conditionnel (`ens`/`pnr`/`rnn`)
    // compensait un libellé de card qui portait le NOM DU TYPE et retombait à la
    // ligne. Libellé générique ⇒ une seule ligne ⇒ plus rien à compenser, et une icône
    // de 32 px dans une rangée de 20 px déséquilibrait la sidebar (défaut remonté par
    // le porteur : « ces icônes sont trop grandes »).
    const taille = () => {
      const svg = enteteTerritoires().querySelector('svg')!
      return [svg.getAttribute('width'), svg.getAttribute('height')]
    }
    store.set({ activeTerritoireType: 'rnn' }) // l'un des trois ex-« deux lignes »
    await renderSidebar()
    expect(taille()).toEqual(['20', '20'])

    act(() => { store.set({ activeTerritoireType: 'com' }) })
    expect(taille()).toEqual(['20', '20']) // …la même, pour tous les types
  })

  it('AC3b — le libellé de la card est GÉNÉRIQUE : il ne suit pas le type actif', async () => {
    store.set({ activeTerritoireType: 'znieff' })
    await renderSidebar()
    expect(territoiresTrigger().textContent!.trim()).toBe('Territoires')
    expect(territoiresTrigger().textContent).not.toContain('ZNIEFF')
  })

  it('AC3b — le sélecteur vit dans le CORPS, jamais imbriqué dans le déclencheur de dépli', async () => {
    const { container } = await renderSidebar()

    // Un `<button>` dans un `<button>` est du HTML invalide : l'imbriqué devient
    // inatteignable au clavier et l'externe intercepte l'activation. C'est ce qui a
    // tué la sortie « passer le sélecteur COMME titre de la card ».
    expect(territoiresTrigger().querySelector('button')).toBeNull()
    const selecteur = selectorButton(container)!
    expect(selecteur).not.toBeNull()
    expect(territoiresTrigger().contains(selecteur)).toBe(false)

    // ⚠️ Et il n'est PLUS dans la rangée d'en-tête (3ᵉ revue du porteur) : il y avait
    // séjourné le temps d'une revue, où il ne tenait pas en largeur. Il est désormais
    // dans la RÉGION RÉVÉLÉE, en première ligne du corps.
    expect(enteteTerritoires().contains(selecteur)).toBe(false)
    const region = document.getElementById(territoiresTrigger().getAttribute('aria-controls')!)!
    expect(region.contains(selecteur)).toBe(true)

    // …et bien en PREMIÈRE ligne : sinon « dans le corps » serait vrai en le
    // reléguant sous la liste des zones, ce qui n'est pas la demande.
    expect(region.firstElementChild!.contains(selecteur)).toBe(true)
  })

  it('AC3b — le sélecteur reste HORS de la zone `inert` : il peut refermer ce qu’il a ouvert', async () => {
    // ⚠️ Piège réel du déplacement : le corps de la card contient un conteneur rendu
    // `inert` pendant que l'overlay est déplié. Si le sélecteur y était enfermé, il
    // deviendrait inatteignable — au clavier ET à la souris — une fois l'overlay
    // ouvert. Aucun test d'OUVERTURE ne le verrait ; seul un test de FERMETURE mord.
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)
    expect(territoireListbox(container)).not.toBeNull()
    expect(scrollContainer().hasAttribute('inert')).toBe(true)

    const selecteur = selectorButton(container)!
    expect(selecteur.closest('[inert]')).toBeNull()

    fireEvent.mouseDown(selecteur)
    fireEvent.click(selecteur)
    expect(territoireListbox(container)).toBeNull()
  })

  it('AC3b — card DÉPLIÉE, le choix du type est atteignable au clavier et opérant sur la CARTE', async () => {
    // ⚠️ Le fait qui commande cette AC : `activeTerritoireType` PILOTE LA CARTE
    // (`Map.tsx` recharge le GeoJSON dessus), pas seulement cette liste. Le déplacement
    // décidé au contrôle visuel de 25-7 restreint l'accès à la card DÉPLIÉE — il ne
    // doit pas dégrader ce qui s'y passe.
    const { container } = await renderSidebar()

    const selecteur = selectorButton(container)
    expect(selecteur).not.toBeNull()
    expect(selecteur!.tagName).toBe('BUTTON') // focusable au clavier, pas un `<span>`
    expect(selecteur!.hasAttribute('disabled')).toBe(false)

    fireEvent.click(selecteur!)
    const choix = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="option"]'))
      .find(o => !o.disabled && o.getAttribute('aria-selected') === 'false')
    expect(choix).toBeDefined()
    fireEvent.click(choix!)

    const setType = store.get().setActiveTerritoireType as ReturnType<typeof vi.fn>
    expect(setType).toHaveBeenCalledTimes(1)
    expect(TERRITOIRE_LABELS[setType.mock.calls[0][0] as string]).toBe(choix!.textContent?.trim())
  })

  it('AC6 — la card « Territoires » n’a PAS de footer, ni déplié ni replié', async () => {
    // ⚠️ Amendement explicite de la décision D3 de 25-2 (« le slot `footer` est rendu
    // dans les DEUX états ») : elle vaut pour la card QUI A un footer, elle ne crée
    // aucune obligation d'en donner un aux autres.
    //
    // ⚠️ Assertion STRUCTURELLE, et c'est la 2ᵉ version. La 1ʳᵉ cherchait l'absence
    // du texte « Mémoire du Vivant » dans la card — elle est restée VERTE sous la
    // mutation T6 qui ajoute justement un `footer` à cette card : la signature de
    // « Couches » est un `<a>` au texte EXACT, un footer recopié en `<p>Une
    // production Mémoire du Vivant</p>` n'en produit aucun, et `getByText` n'y voyait
    // rien. Le test ne prouvait donc pas ce qu'il annonçait. On compte désormais les
    // ENFANTS du wrapper de card : `CollapsibleSidebarCard` rend exactement la
    // rangée d'en-tête, puis la région si dépliée, puis le footer s'il existe.
    await renderSidebar()
    const wrapper = territoiresTrigger().closest('h3')!.parentElement!.parentElement!

    // Dépliée : rangée d'en-tête + région révélée. Rien d'autre.
    expect(wrapper.children).toHaveLength(2)
    expect(wrapper.lastElementChild!.id).toBe(territoiresTrigger().getAttribute('aria-controls'))

    await openCouches()

    // Repliée : la rangée d'en-tête, SEULE. Un footer, lui, survivrait au repli (c'est
    // toute la raison d'être du slot) — il apparaîtrait donc ici.
    expect(wrapper.children).toHaveLength(1)
    expect(wrapper.firstElementChild!.contains(territoiresTrigger())).toBe(true)

    // …et la signature « Mémoire du Vivant » reste unique, sous « Couches ».
    const signature = screen.getByText('Mémoire du Vivant')
    expect(couchesTrigger().closest('.modern-card')!.contains(signature)).toBe(true)
    expect(territoiresTrigger().closest('.modern-card')!.contains(signature)).toBe(false)
    expect(signature.closest('a')!.getAttribute('href')).toBe('https://memoireduvivant.com')
  })

  it('aucune violation axe dans les TROIS états d’expandedCard', async () => {
    deuxFonds()
    const { container } = await renderSidebar()

    // ⚠️ PLUS AUCUNE exclusion `nested-interactive` (correctif de revue 2026-07-29) :
    // le patron PREP-2 rend le bouton fiche SIBLING de l'overlay de sélection, au lieu
    // de l'imbriquer dans une card `role="button"`. Réintroduire `disableRules` ici,
    // c'est revenir au patron que la revue a corrigé.
    await expectNoA11yViolations(container) // 'communes'

    await openCouches()
    await expectNoA11yViolations(container) // 'couches'

    await closeCouches()
    fireEvent.click(selectorButton(container)!)
    expect(territoireListbox(container)).not.toBeNull() // témoin positif
    await expectNoA11yViolations(container) // 'territoire'
  })
})

// Story backlog-smartphone-2 (P5-3, D2, AC6) avait posé le X du tiroir mobile dans l'en-tête de la
// carte « Territoires ». Story backlog-bandeau-7 (D7-6) : le tiroir est devenu le dialogue du menu de
// la page, dont l'en-tête porte le X (`DialogueMenu`, testé dans
// `src/components/navigation/__tests__/DialogueMenu.bandeau-7.test.tsx`). La `Sidebar` n'en rend
// plus aucun, à aucune largeur : un second X dans le menu serait un doublon.
describe('Sidebar : aucun X (backlog-bandeau-7, D7-6)', () => {
  it('la Sidebar ne rend pas de bouton « Fermer le menu »', async () => {
    await renderSidebar()
    expect(screen.queryByRole('button', { name: 'Fermer le menu' })).toBeNull()
    expect(enteteTerritoires().querySelectorAll('button[data-tour-fermer]')).toHaveLength(0)
  })
})

// ─── Story backlog-territoires-5 (AC5, D5-8, D5-9, D5-11) : le menu lit la liste résolue ───
describe('Sidebar — menu des types : la liste résolue (story backlog-territoires-5)', () => {
  const ligneRegistre = (id_type: string, famille: 'administratif' | 'grille', libelle: string, zones: number) => ({
    id_type, code_source: id_type.toUpperCase(), libelle, libelle_singulier: libelle.replace(/s\b/g, ''),
    famille, construit: true, a_des_observations: true, zones_servies: zones,
  })
  async function typesAvec(stocke: Array<{ key: string; label: string; enabled: boolean; order: number }>) {
    const { resolveTypesTerritoire } = await import('@/lib/typesTerritoire')
    return resolveTypesTerritoire({
      registre: [ligneRegistre('dep', 'administratif', 'Départements', 5), ligneRegistre('m5', 'grille', 'Mailles 5×5 km', 2000)],
      accueilHistoriques: null,
      stocke,
    })
  }
  const options = (container: HTMLElement) =>
    Array.from(territoireListbox(container)!.querySelectorAll('[role="option"]')).map((o) => o.textContent)

  it('ordre de l’admin, libellé du registre pour un type de la base, jamais l’identifiant ni « (bientôt) »', async () => {
    store.set({
      typesTerritoire: await typesAvec([
        { key: 'com', label: 'Communes', enabled: true, order: 0 },
        { key: 'dep', label: 'x', enabled: true, order: 1 },
        { key: 'znieff', label: 'ZNIEFF Type I', enabled: true, order: 2 },
      ]),
    })
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)
    expect(options(container)).toEqual(['Communes', 'Départements', TERRITOIRE_LABELS.znieff])
    expect(territoireListbox(container)!.textContent).not.toMatch(/bientôt|\bdep\b/)
  })

  it('choisir un type de la base le rend actif', async () => {
    store.set({ typesTerritoire: await typesAvec([{ key: 'com', label: 'C', enabled: true, order: 0 }, { key: 'dep', label: 'x', enabled: true, order: 1 }]) })
    const { container } = await renderSidebar()
    fireEvent.click(selectorButton(container)!)
    fireEvent.click(screen.getByRole('option', { name: 'Départements' }))
    expect(store.get().setActiveTerritoireType).toHaveBeenCalledWith('dep')
  })

  it('type de la base actif : sa liste de zones se charge ; une grille de la base n’en a pas (D5-9)', async () => {
    store.set({ typesTerritoire: await typesAvec([]), activeTerritoireType: 'dep' })
    const vue = render(<Sidebar />)
    await waitFor(() => expect(loadTerritoireStatsMock).toHaveBeenCalledWith('dep', expect.anything(), null, false))
    vue.unmount()

    loadTerritoireStatsMock.mockClear()
    store.set({ activeTerritoireType: 'm5' })
    render(<Sidebar />)
    expect(await screen.findByText('Cliquez sur une maille pour voir le détail')).toBeDefined()
    // Le seul chargement permis est celui des communes en arrière-plan, jamais la grille.
    expect(loadTerritoireStatsMock.mock.calls.some(([t]) => t === 'm5')).toBe(false)
    expect(screen.queryByPlaceholderText(/Nom de/)).toBeNull()
  })
})
