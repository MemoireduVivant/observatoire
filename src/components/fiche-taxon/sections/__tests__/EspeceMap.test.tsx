// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC12 — `<EspeceMap>` (Story 8-7).
 *
 * Périmètre testable en jsdom (limites MapLibre — cf. UX §5.3 + notes de développement) :
 *   - Région carte `role="region"` + aria-label dynamique + aria-describedby
 *     (story prep-postepic9-2-a11y AC1 — ex-`role="img"`, corrige nested-interactive)
 *   - Toggle radio group sémantique + roving tabIndex
 *   - Clic toggle met à jour le mode local
 *   - Auto-fallback si truncated=true : bascule mailles + toast + Points aria-disabled
 *   - URL state initial lu depuis prop `urlMap`
 *
 * Le rendu MapLibre réel (canvas, layers, popup) est validé en E2E (Story 8-9).
 */
import { vi, describe, it, expect, beforeEach, afterEach, type MockInstance } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { CARTE_FICHE_DEFAUT, CARTE_FICHE_LIBELLES } from '@/lib/fiches/carteFicheDefaut'

// Les libellés viennent du MODULE, jamais recopiés : un renommage se propage ici sans
// qu'on ait à le rejouer, et un test qui recopierait la valeur cesserait de prouver le
// câblage au moment précis où il devient intéressant (story B10, AC04/AC17).
const REPARTITION = CARTE_FICHE_LIBELLES.mailles
const DETAILLEES = CARTE_FICHE_LIBELLES.points

// ─── Mocks ────────────────────────────────────────────────────────────────

// ⚠️ Mock STABLE : la version précédente rendait un `vi.fn()` NEUF à chaque appel de
// `useRouter()`, donc aucune assertion sur la synchronisation d'URL n'était possible (AC08).
const routerReplace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: (...args: unknown[]) => routerReplace(...args),
    push: vi.fn(),
  }),
}))

// Mock minimaliste de maplibre-gl pour jsdom — pas de canvas réel
vi.mock('maplibre-gl', () => {
  class MockBounds {
    extend = vi.fn()
    isEmpty = () => false
  }
  class MockPopup {
    setLngLat() { return this }
    setHTML() { return this }
    addTo() { return this }
  }
  class MockMap {
    // ⚠️ Clé COMPOSITE `event:layer` (story backlog-popup-points-obs-cachees) : la version
    // précédente indexait sur le seul nom d'événement, si bien que le handler de clic sur
    // les points écrasait celui des clusters — impossible d'en adresser un sans l'autre.
    handlers: Record<string, (...args: unknown[]) => void> = {}
    constructor() {
      ;(globalThis as Record<string, unknown>).__lastMockMap = this
    }
    on(event: string, handlerOrLayer: unknown, maybeHandler?: unknown) {
      const handler = (typeof handlerOrLayer === 'function' ? handlerOrLayer : maybeHandler) as
        | ((...args: unknown[]) => void)
        | undefined
      const key = typeof handlerOrLayer === 'string' ? `${event}:${handlerOrLayer}` : event
      if (event === 'load' && handler) {
        // immediate "load" pour activer mapReady
        setTimeout(() => handler(), 0)
      }
      if (handler) this.handlers[key] = handler
      return this
    }
    once(event: string, handler: (...args: unknown[]) => void) {
      // idle/styledata : style supposé chargé en test → exécution immédiate
      if (handler) setTimeout(() => handler(), 0)
      return this
    }
    off() { return this }
    // `chargerStyleFond` charge le fond par `setStyle` (backlog-fonds-libres-4).
    setStyle() { return this }
    // backlog-mobile-8 : `replierAttributionAuPremierGeste` cherche le contrôle d'attribution dans le conteneur.
    getContainer() { return document.createElement('div') }
    isStyleLoaded() { return true }
    addControl() { return this }
    addSource() { return this }
    // backlog-admin-27 (AC6) : les couches créées, pour lire leur `paint`.
    couches: Array<{ id: string; paint?: Record<string, unknown> }> = []
    addLayer(couche: { id: string; paint?: Record<string, unknown> }) { this.couches.push(couche); return this }
    getSource() { return undefined }
    getLayer() { return undefined }
    setLayoutProperty() { /* noop */ }
    setPaintProperty() { /* noop */ }
    queryRenderedFeatures() { return [] }
    fitBounds() { /* noop */ }
    easeTo() { /* noop */ }
    remove() { /* noop */ }
  }
  return {
    default: {
      Map: MockMap,
      LngLatBounds: MockBounds,
      Popup: MockPopup,
      AttributionControl: class { },
      NavigationControl: class { },
    },
    Map: MockMap,
    LngLatBounds: MockBounds,
    Popup: MockPopup,
    AttributionControl: class { },
    NavigationControl: class { },
    setWorkerUrl: () => {},
  }
})

vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}))

// ─── Setup fetch global ──────────────────────────────────────────────────

const originalFetch = globalThis.fetch

function mockFetchOnce(url: RegExp, payload: unknown) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const u = typeof input === 'string' ? input : input.toString()
    if (url.test(u)) {
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
}

// ⛔ `?map=` s'écrit par `history.replaceState`, JAMAIS par `router.replace` : la page est un
// Server Component qui lit `searchParams`, donc une navigation Next relance son rendu serveur et
// réaffiche `loading.tsx` à la place de la fiche. La page s'effondre et le visiteur est ramené en
// haut, une fois, au premier montage de la carte. `routerReplace` ne sert plus qu'à prouver
// qu'il n'est pas appelé.
// Typé sur la méthode espionnée : depuis vitest 4, `ReturnType<typeof vi.spyOn>` ne type plus
// `mock.calls` (paramètres implicitement `any`).
let historyReplace: MockInstance<typeof window.history.replaceState>
/** URLs portant `map=` écrites par le composant (les mises en place des tests n'en portent pas). */
function urlsMapEcrites(): string[] {
  return historyReplace.mock.calls.map((c) => String(c[2])).filter((u) => u.includes('map='))
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  routerReplace.mockClear()
  historyReplace = vi.spyOn(window.history, 'replaceState')
})

// P11 — un seul afterEach : flush timers AVANT restore fetch pour éviter
// que des timers en vol ne déclenchent un fetch sur le mock déjà remplacé.
afterEach(() => {
  historyReplace.mockRestore()
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  globalThis.fetch = originalFetch
})

import EspeceMap from '../EspeceMap'
import { EpaisseurContoursProvider } from '@/contexts/EpaisseurContoursContext'
import { CouleursContourProvider } from '@/contexts/CouleursContourContext'
import { FondCarteProvider } from '@/contexts/FondCarteContext'
import { GrilleMaillesProvider } from '@/contexts/GrilleMaillesContext'
import { fondCarteTenant } from '@/lib/basemapConfig'
import type { ReactNode } from 'react'

const DEFAULT_PROPS = {
  cdRef: 60630,
  nomVern: "Loutre d'Europe",
  lbNom: 'Lutra lutra',
  nbObs: 1247,
  nbCommunes: 127,
}

describe('EspeceMap — région a11y (AC10 / prep-postepic9-2-a11y AC1)', () => {
  it('rend une région role="region" + aria-label dynamique (nom + nb_obs + nb_communes)', () => {
    mockFetchOnce(/\/points$/, {
      type: 'FeatureCollection',
      features: [],
      meta: { truncated: false, returned: 0, limit: 25000 },
    })
    render(<EspeceMap {...DEFAULT_PROPS} />)
    // Le wrapper externe ne porte plus de role="img" (corrige nested-interactive).
    const wrapper = screen.getByTestId('espece-map')
    expect(wrapper).not.toHaveAttribute('role')
    // L'alt de la carte est désormais porté par une région landmark labellisée.
    const region = screen.getByRole('region', { name: /Carte de distribution/i })
    const label = region.getAttribute('aria-label')
    expect(label).toContain("Loutre d'Europe")
    expect(label).toContain('1 247')
    expect(label).toContain('127')
    // aria-describedby relie la région aux instructions clavier (pattern Map.tsx).
    const describedById = region.getAttribute('aria-describedby')
    expect(describedById).toBeTruthy()
    expect(document.getElementById(describedById!)).toBeInTheDocument()
  })

  it('aria-label tombe sur lb_nom quand nomVern absent', () => {
    mockFetchOnce(/\/points$/, {
      type: 'FeatureCollection',
      features: [],
      meta: { truncated: false, returned: 0, limit: 25000 },
    })
    render(<EspeceMap {...DEFAULT_PROPS} nomVern={null} />)
    const region = screen.getByRole('region', { name: /Carte de distribution/i })
    expect(region.getAttribute('aria-label')).toContain('Lutra lutra')
  })
})

describe('EspeceMap — toggle radio group (AC6)', () => {
  beforeEach(() => {
    mockFetchOnce(/./, {
      type: 'FeatureCollection',
      features: [],
      meta: { truncated: false, returned: 0, limit: 25000 },
    })
  })

  it('expose role="radiogroup" + 2 role="radio" (AC17 — les libellés du MÉTIER)', () => {
    render(<EspeceMap {...DEFAULT_PROPS} />)
    const group = screen.getByRole('radiogroup', { name: /Mode d'affichage de la carte/i })
    expect(group).toBeInTheDocument()
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(2)
    // D7 — « Points » nommait la technique de dessin, pas ce que le visiteur obtient.
    expect(screen.getByRole('radio', { name: REPARTITION })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: DETAILLEES })).toBeInTheDocument()
  })

  it('AC01 — sans paramètre `map`, la carte s’ouvre en RÉPARTITION', () => {
    render(<EspeceMap {...DEFAULT_PROPS} />)
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('tabIndex', '0')
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('tabIndex', '-1')
  })

  it('AC02 — `?map=points` ouvre en observations détaillées (levier de démonstration)', () => {
    // ⛔ Ne doit JAMAIS régresser : c'est la réponse, à coût nul, au besoin « mon prospect
    // veut voir ses points » — celle qui rend inutile une clé `admin_config` (refusée 4/4).
    render(<EspeceMap {...DEFAULT_PROPS} urlMap="points" />)
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('tabIndex', '0')
  })

  it('AC03 — `?map=mailles` ouvre en répartition', () => {
    render(<EspeceMap {...DEFAULT_PROPS} urlMap="mailles" />)
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('tabIndex', '0')
  })

  it('AC04 — le défaut rendu est CELUI du module, pas un littéral recopié ici', () => {
    // Si quelqu'un inverse `CARTE_FICHE_DEFAUT`, ce test suit — il n'asserte pas « mailles »,
    // il asserte « ce que le module déclare ». Un test qui recopierait la valeur aurait à
    // être corrigé au même endroit que le défaut, et ne prouverait donc plus le câblage.
    render(<EspeceMap {...DEFAULT_PROPS} />)
    const attendu = CARTE_FICHE_LIBELLES[CARTE_FICHE_DEFAUT]
    expect(screen.getByRole('radio', { name: attendu })).toHaveAttribute('aria-checked', 'true')
  })

  it('clic sur « Observations détaillées » bascule le mode (aria-checked s\'inverse)', () => {
    render(<EspeceMap {...DEFAULT_PROPS} />)
    const detail = screen.getByRole('radio', { name: DETAILLEES })
    fireEvent.click(detail)
    expect(detail).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'false')
  })

  it('flèche droite déclenche bascule du mode (clavier)', () => {
    render(<EspeceMap {...DEFAULT_PROPS} />)
    const group = screen.getByRole('radiogroup', { name: /Mode d'affichage/i })
    fireEvent.keyDown(group, { key: 'ArrowRight' })
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-checked', 'true')
  })
})

// ─── AC05 : l'accélération, et c'est la raison d'être de la story ────────────

describe('EspeceMap — AC05/AC06 : ce qui est DEMANDÉ au réseau', () => {
  /** Toutes les URL appelées depuis le montage, dans l'ordre. */
  function traceFetch(): string[] {
    const urls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      urls.push(typeof input === 'string' ? input : input.toString())
      return new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as typeof fetch
    return urls
  }

  it('AC05 — au premier affichage sans paramètre, AUCUNE requête vers la route des points', async () => {
    // ⛔ Zéro requête, pas « une requête rapide ». Le chargement est paresseux par mode :
    // inverser le défaut ne déplace pas un coût, il SUPPRIME un appel. C'est la propriété
    // qui admet cette story dans le lot, et la seule que ce test peut prouver sans réseau.
    const urls = traceFetch()
    render(<EspeceMap {...DEFAULT_PROPS} />)
    await vi.runAllTimersAsync()

    expect(urls.filter((u) => u.includes('/points'))).toEqual([])
    expect(urls.some((u) => u.includes('/mailles'))).toBe(true)
  })

  it('AC06 — la bascule vers « Observations détaillées » déclenche la requête points, et une seule', async () => {
    const urls = traceFetch()
    render(<EspeceMap {...DEFAULT_PROPS} />)
    await vi.runAllTimersAsync()
    expect(urls.filter((u) => u.includes('/points'))).toHaveLength(0)

    fireEvent.click(screen.getByRole('radio', { name: DETAILLEES }))
    await vi.runAllTimersAsync()

    expect(urls.filter((u) => u.includes('/points'))).toHaveLength(1)
  })

  it('AC21 — la fiche taxon supra (maillesOnly) ne demande jamais les points', async () => {
    const urls = traceFetch()
    render(<EspeceMap {...DEFAULT_PROPS} maillesOnly />)
    await vi.runAllTimersAsync()

    expect(urls.filter((u) => u.includes('/points'))).toEqual([])
    // …et son toggle reste masqué (interdiction 9-7 AC8, pas la préférence de B10).
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
  })
})

describe('EspeceMap — auto-fallback espèces ubiquistes (AC7 / AC06-bis)', () => {
  // ⚠️ `urlMap="points"` n'est pas décoratif : depuis B10 la route des points n'est plus
  // appelée à l'ouverture (AC05), donc la troncature ne peut plus survenir toute seule. Le
  // scénario doit être DEMANDÉ — ce qui est aussi, en creux, une seconde preuve d'AC05.
  it('truncated=true → bascule auto en répartition + toast + bouton refusé', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input.toString()
      // ⚠️ B2 — la barre finale est NORMALISÉE, jamais recopiée dans le matcher (D9) : les URL
      // d'API portent désormais leur barre (`trailingSlash: true`), et un `endsWith('/points')`
      // strict cessait d'intercepter — le mock ne répondait plus, et le test rougissait LOIN de
      // sa cause (sur un `aria-checked`, pas sur une URL). Le seul échec MUET du lot.
      if (u.replace(/\/+$/, '').endsWith('/points')) {
        return new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [],
            meta: { truncated: true, returned: 25000, limit: 25000 },
          }),
          { status: 200 }
        )
      }
      // mailles fallback
      return new Response(
        JSON.stringify({ type: 'FeatureCollection', features: [] }),
        { status: 200 }
      )
    }) as typeof fetch

    render(<EspeceMap {...DEFAULT_PROPS} cdRef={3403} urlMap="points" />)

    // Avancer les timers + microtasks pour résoudre le fetch + le setTimeout load du mock
    await vi.runAllTimersAsync()

    await waitFor(() => {
      expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
    })

    const detail = screen.getByRole('radio', { name: DETAILLEES })
    expect(detail).toHaveAttribute('aria-disabled', 'true')

    // Toast informatif présent — vocabulaire aligné sur la bascule (D7).
    const toast = screen.getByRole('status')
    expect(toast.textContent).toMatch(/affichage en répartition/i)
  })

  it('AC06-bis — le refus a une RAISON et une SORTIE à l’écran, liées au bouton', async () => {
    // ⛔ Le défaut que cet AC corrige : un bouton qui cesse de répondre sans un mot. Un
    // `title` ne suffit pas — il n'existe ni au clavier ni au doigt, c'est-à-dire là où ce
    // bouton est atteint.
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input.toString()
      if (u.includes('/points')) {
        return new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [],
            meta: { truncated: true, returned: 25000, limit: 25000 },
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }), { status: 200 })
    }) as typeof fetch

    render(<EspeceMap {...DEFAULT_PROPS} cdRef={3403} urlMap="points" />)
    await vi.runAllTimersAsync()

    const detail = await waitFor(() => {
      const b = screen.getByRole('radio', { name: DETAILLEES })
      expect(b).toHaveAttribute('aria-disabled', 'true')
      return b
    })

    // La raison est VISIBLE, et c'est bien elle que le bouton désigne.
    const idDecrit = detail.getAttribute('aria-describedby')
    expect(idDecrit).toBeTruthy()
    const message = document.getElementById(idDecrit as string)
    expect(message).not.toBeNull()
    expect(message?.textContent).toMatch(/25\s?000 observations/)

    // ⛔ Et la SORTIE annoncée existe : la période est transmise à la route (clauses
    // `an_obs`/`mois_obs`), le zoom ne l'est PAS — la route ne lit aucune emprise. Promettre
    // « zoomez » aurait été le mensonge d'interface que cette story retire.
    expect(message?.textContent).toMatch(/restreignez la période/i)
    expect(message?.textContent).not.toMatch(/zoom/i)
  })

  it('clic sur Points désactivé ne change pas le mode', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input.toString()
      // ⚠️ B2 — la barre finale est NORMALISÉE, jamais recopiée dans le matcher (D9) : les URL
      // d'API portent désormais leur barre (`trailingSlash: true`), et un `endsWith('/points')`
      // strict cessait d'intercepter — le mock ne répondait plus, et le test rougissait LOIN de
      // sa cause (sur un `aria-checked`, pas sur une URL). Le seul échec MUET du lot.
      if (u.replace(/\/+$/, '').endsWith('/points')) {
        return new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [],
            meta: { truncated: true, returned: 25000, limit: 25000 },
          }),
          { status: 200 }
        )
      }
      return new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }), { status: 200 })
    }) as typeof fetch

    render(<EspeceMap {...DEFAULT_PROPS} cdRef={3403} urlMap="points" />)
    await vi.runAllTimersAsync()

    await waitFor(() => {
      expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
    })

    fireEvent.click(screen.getByRole('radio', { name: DETAILLEES }))

    // Toujours en répartition — mais plus en silence : cf. le test AC06-bis ci-dessus.
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
  })

  // ⛔ **Le trou que la revue adverse a trouvé, et il était pire que l'état d'avant B10.**
  //
  // La sortie annoncée par AC06-bis ré-arme le bouton au changement de filtre. Mais la
  // troncature vivait dans un état du hook qui ne retombait JAMAIS à `false` : un second
  // chargement également tronqué rendait `true` → `true`, React faisait un bailout, la
  // dépendance de l'effet de repli ne bougeait pas, et ce repli ne se redéclenchait pas.
  //
  // Le visiteur suivait donc l'instruction affichée à la lettre, revenait aux observations
  // détaillées, et obtenait une carte tronquée à 25 000 points présentée comme complète :
  // pas de bascule, pas de toast, pas de message. Avant B10 cet état était INATTEIGNABLE
  // (le bouton restait refusé pour toute la visite). C'est bien le ré-armement qui a ouvert
  // le chemin, et c'est pourquoi ce test vit à côté de lui.
  //
  // ⚠️ Il mord sur le HOOK (`useFicheMaillesData` remet `truncated` à `false` en veille),
  // pas sur le composant : retirer ce reset rend ce test rouge, et lui seul.
  it('AC06-bis — une période encore trop large RE-déclenche le repli, elle ne le désarme pas', async () => {
    let tours = 0
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input.toString()
      if (u.includes('/points')) {
        tours += 1
        // Les DEUX chargements tronquent : c'est tout le cas de figure. Le second est celui
        // que le visiteur a explicitement demandé après avoir restreint la période.
        return new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [],
            meta: { truncated: true, returned: 25000, limit: 25000 },
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }), { status: 200 })
    }) as typeof fetch

    const { rerender } = render(<EspeceMap {...DEFAULT_PROPS} cdRef={3403} urlMap="points" />)
    await vi.runAllTimersAsync()

    await waitFor(() => {
      expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
    })
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-disabled', 'true')

    // Le visiteur suit l'instruction : il restreint la période.
    rerender(
      <EspeceMap
        {...DEFAULT_PROPS}
        cdRef={3403}
        urlMap="points"
        filters={{ temporal: { anneeMin: 2020, anneeMax: 2024, mois: [], annees: [] }, geographic: null }}
      />,
    )
    await vi.runAllTimersAsync()

    // Le bouton est ré-armé — c'est la promesse d'AC06-bis, et elle est tenue.
    const detail = screen.getByRole('radio', { name: DETAILLEES })
    expect(detail).not.toHaveAttribute('aria-disabled')

    // Il clique. La route tronque ENCORE.
    await act(async () => {
      fireEvent.click(detail)
      await vi.runAllTimersAsync()
    })
    expect(tours).toBeGreaterThanOrEqual(2)

    // ⛔ Ce que la carte NE DOIT PAS faire : rester en observations détaillées, muette, sur
    // 25 000 points présentés comme le tout.
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
    })
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('status').textContent).toMatch(/affichage en répartition/i)
  })
})

// ─── AC07 / AC08 / AC09 : l'URL, et ce que la bascule NE refait pas ─────────

describe('EspeceMap — synchronisation de l’URL (AC08/AC09) et retour en répartition (AC07)', () => {
  function lastMap() {
    return (globalThis as Record<string, any>).__lastMockMap
  }

  beforeEach(() => {
    mockFetchOnce(/./, {
      type: 'FeatureCollection',
      features: [],
      meta: { truncated: false, returned: 0, limit: 25000 },
    })
  })

  it('AC08 — `?map=` est écrit MÊME dans le mode par défaut', async () => {
    // ⛔ Avant B10, la ligne `mode === 'points' && currentMap === null` taisait le défaut
    // dans l'URL. La garder après l'inversion aurait recréé la même ambiguïté à l'envers :
    // une URL nue et une URL prévisualisée auraient de nouveau été indiscernables.
    render(<EspeceMap {...DEFAULT_PROPS} />)
    await vi.runAllTimersAsync()

    const urls = urlsMapEcrites()
    expect(urls.some((u) => u.includes(`map=${CARTE_FICHE_DEFAUT}`))).toBe(true)
  })

  it('l’URL s’écrit sans navigation Next : le serveur n’est pas relancé, la page ne remonte pas', async () => {
    window.history.replaceState({}, '', '/espece/60630')
    render(<EspeceMap {...DEFAULT_PROPS} />)
    await vi.runAllTimersAsync()

    expect(urlsMapEcrites().length).toBeGreaterThan(0)
    expect(routerReplace).not.toHaveBeenCalled()
  })

  it('⛔ l’état passé est `null`, jamais celui de Next : son URL canonique doit suivre', async () => {
    // L'état que Next pose sur chaque entrée (`HistoryUpdater`) : un `replaceState` qui le
    // repasse est ignoré par le routeur, dont l'URL canonique resterait sur l'ancienne vue.
    window.history.replaceState({ __NA: true }, '', '/espece/60630')
    render(<EspeceMap {...DEFAULT_PROPS} />)
    await vi.runAllTimersAsync()

    const ecritures = historyReplace.mock.calls.filter((c) => String(c[2]).includes('map='))
    expect(ecritures.length).toBeGreaterThan(0)
    expect(ecritures.every((c) => c[0] === null)).toBe(true)
    window.history.replaceState({}, '', '/')
  })

  it('AC09 — l’URL DÉRIVE de window.location et n’est pas décorée (preview intact)', async () => {
    // Le preview de la requête courante est DÉJÀ dans `window.location` : redécorer
    // produirait `?preview=a&preview=b`, refusé EN BLOC par le middleware, ce qui tuerait le
    // preview sur cette page ET toutes les suivantes.
    window.history.replaceState({}, '', '/espece/60630?preview=XYZ')
    render(<EspeceMap {...DEFAULT_PROPS} />)
    await vi.runAllTimersAsync()

    const url = urlsMapEcrites()[0]
    expect(url).toBeDefined()
    expect(url).toContain('preview=XYZ')
    expect((url as string).match(/preview=/g)).toHaveLength(1)
    window.history.replaceState({}, '', '/')
  })

  it('AC07 — le retour en répartition ne recadre PAS la carte (zoom et centre conservés)', async () => {
    render(<EspeceMap {...DEFAULT_PROPS} />)
    await vi.runAllTimersAsync()

    const map = lastMap()
    const fit = vi.fn()
    map.fitBounds = fit

    // Aller en observations détaillées, puis revenir.
    fireEvent.click(screen.getByRole('radio', { name: DETAILLEES }))
    await vi.runAllTimersAsync()
    fireEvent.click(screen.getByRole('radio', { name: REPARTITION }))
    await vi.runAllTimersAsync()

    // ⛔ Un `fitBounds` au retour renverrait le visiteur à l'emprise initiale, annulant le
    // déplacement qu'il vient de faire — c'est-à-dire lui reprendre l'exploration au moment
    // précis où il revient à la vue qui l'intéresse. `fitDoneRef` est ce qui l'en protège.
    expect(fit).not.toHaveBeenCalled()
    // …et rien n'a rechargé la page : la bascule passe par `history.replaceState`, jamais par une navigation Next.
    expect(screen.getByTestId('espece-map')).toBeInTheDocument()
  })
})

// ─── Story backlog-popup-points-obs-cachees ──────────────────────────────────

describe('EspeceMap — clic sur une pile de points (AC-1 / AC-7)', () => {
  /** Le dernier `MockMap` instancié, exposé par le mock pour adresser ses handlers. */
  function lastMap() {
    return (globalThis as Record<string, any>).__lastMockMap
  }

  function feature(id: number, jour: string) {
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [2.5, 49.8] },
      properties: { id, a: Number(jour.slice(0, 4)), m: Number(jour.slice(5, 7)), d: jour },
    }
  }

  async function renderCarte() {
    mockFetchOnce(/\/points$/, {
      type: 'FeatureCollection',
      features: [feature(1, '2024-08-17')],
      meta: { truncated: false, returned: 1, limit: 25000 },
    })
    // `urlMap="points"` : depuis B10 la couche de points n'existe plus à l'ouverture (AC05),
    // donc son handler de clic non plus. Le scénario de pile se demande explicitement.
    render(<EspeceMap {...DEFAULT_PROPS} urlMap="points" />)
    await vi.runAllTimersAsync()
    await waitFor(() => expect(lastMap()?.handlers['click:especes-unclustered']).toBeTypeOf('function'))
  }

  it('ouvre le panneau avec TOUTE la pile, pas seulement e.features[0]', async () => {
    await renderCarte()
    const map = lastMap()
    const pile = [
      feature(1, '2019-03-02'),
      feature(2, '2024-08-17'),
      feature(3, '2021-11-30'),
    ]
    map.queryRenderedFeatures = vi.fn(() => pile)

    // Le popup supprimé lisait `e.features[0]` : un seul objet, choisi arbitrairement.
    fireEvent.click(screen.getByTestId('espece-map'))
    await act(async () => {
      map.handlers['click:especes-unclustered']({ point: { x: 10, y: 10 }, features: [pile[0]] })
    })

    expect(screen.getByTestId('obs-point-tooltip')).toBeInTheDocument()
    expect(screen.getAllByTestId('obs-ligne')).toHaveLength(3)
    expect(screen.getByText(/^3 observations$/)).toBeInTheDocument()
    // AC-1 — l'appel est filtré sur la couche des points non clusterisés.
    expect(map.queryRenderedFeatures).toHaveBeenCalledWith(
      { x: 10, y: 10 },
      { layers: ['especes-unclustered'] }
    )
  })

  it('le clic sur une maille ouvre le MÊME panneau (AC-7)', async () => {
    mockFetchOnce(/\/mailles$/, {
      type: 'FeatureCollection',
      features: [],
    })
    render(<EspeceMap {...DEFAULT_PROPS} maillesOnly />)
    await vi.runAllTimersAsync()
    await waitFor(() => expect(lastMap()?.handlers['click:especes-mailles-fill']).toBeTypeOf('function'))

    await act(async () => {
      lastMap().handlers['click:especes-mailles-fill']({
        features: [{ properties: { code: 'E050N317', nb_obs: 1482, an_min: 1998, an_max: 2024 } }],
        lngLat: { lng: 2.5, lat: 49.8 },
      })
    })

    // AC15 — la GRILLE est nommée AVEC le code : « E050N317 » seul est un identifiant opaque
    // dont rien ne dit qu'il désigne un carré de 10 km.
    expect(screen.getByText('Maille 10 km · E050N317')).toBeInTheDocument()
    expect(screen.getByText(/1\s?482 observations/)).toBeInTheDocument()
    // AC16 — la période, agrégée par la route dans le MÊME GROUP BY que `nb_obs` : aucune
    // requête par clic, donc la clause de repli de l'AC n'a pas eu à jouer.
    expect(screen.getByText('de 1998 à 2024')).toBeInTheDocument()
  })

  it('AC16 — sans année exploitable, le panneau se TAIT (il n’invente pas de période)', async () => {
    mockFetchOnce(/\/mailles$/, { type: 'FeatureCollection', features: [] })
    render(<EspeceMap {...DEFAULT_PROPS} maillesOnly />)
    await vi.runAllTimersAsync()
    await waitFor(() => expect(lastMap()?.handlers['click:especes-mailles-fill']).toBeTypeOf('function'))

    await act(async () => {
      lastMap().handlers['click:especes-mailles-fill']({
        features: [{ properties: { code: 'E050N317', nb_obs: 3, an_min: null, an_max: null } }],
        lngLat: { lng: 2.5, lat: 49.8 },
      })
    })

    expect(screen.getByText('Maille 10 km · E050N317')).toBeInTheDocument()
    expect(screen.queryByText(/^de .* à /)).not.toBeInTheDocument()
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument()
  })

  it('le panneau se referme au changement de mode (points ↔ mailles)', async () => {
    await renderCarte()
    const map = lastMap()
    map.queryRenderedFeatures = vi.fn(() => [feature(1, '2024-08-17')])

    await act(async () => {
      map.handlers['click:especes-unclustered']({ point: { x: 10, y: 10 }, features: [] })
    })
    expect(screen.getByTestId('obs-point-tooltip')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: REPARTITION }))
    await act(async () => { await vi.runAllTimersAsync() })

    // Sans ce reset, une liste d'observations resterait ouverte au-dessus d'un choroplèthe
    // qui ne la contient pas.
    expect(screen.queryByTestId('obs-point-tooltip')).not.toBeInTheDocument()
  })
})

// ─── AC10 à AC14 : la légende de la vue devenue DÉFAUT ──────────────────────
//
// ⛔ Ces cinq AC n'avaient **aucun test** à la livraison, alors que D6 en fait « le gros du
// travail » : supprimer le bloc légende entier laissait la suite verte. Or c'est désormais
// l'image de couverture du produit — une carte de densité sans échelle lisible est un aplat
// qui ne dit rien, et une échelle qui se trompe est pire qu'une absence d'échelle.
describe('EspeceMap — légende de la répartition (AC10 à AC14)', () => {
  function lastMap() {
    return (globalThis as Record<string, any>).__lastMockMap
  }

  function maillesAvec(nbObs: number[]) {
    return {
      type: 'FeatureCollection',
      features: nbObs.map((n, i) => ({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[[2, 49], [2, 50], [3, 50], [3, 49], [2, 49]]] },
        properties: { code: `E${i}`, nb_obs: n, an_min: 2000, an_max: 2024 },
      })),
    }
  }

  async function rendreAvec(nbObs: number[]) {
    mockFetchOnce(/\/mailles/, maillesAvec(nbObs))
    render(<EspeceMap {...DEFAULT_PROPS} maillesOnly />)
    await vi.runAllTimersAsync()
    // La légende est peinte par l'effet de rendu MapLibre (`renderMailles`), pas par le
    // fetch : attendre le handler de couche, c'est attendre que cet effet ait tourné.
    await waitFor(() =>
      expect(lastMap()?.handlers['click:especes-mailles-fill']).toBeTypeOf('function'),
    )
  }

  it('AC11/AC12/AC14 — l’unité, le nombre de classes et l’aveu des mailles vides', async () => {
    await rendreAvec([1, 4, 12, 40, 900])

    // AC11 — la taille de la grille vit ICI, et nulle part ailleurs (D7).
    expect(screen.getByText('Observations par maille de 10 km')).toBeInTheDocument()
    // AC12 — le nombre de classes est DÉCLARÉ, et la méthode avec lui. Depuis
    // backlog-smartphone-13 (P4-5), derrière le ⓘ de la légende : la région existe, cachée,
    // et le ⓘ la commande.
    const methode = screen.getByText(/classes \(quantiles\)/)
    expect(methode).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /méthode des classes/i }).getAttribute('aria-controls')).toBe(methode.id)
    // AC14 — ⛔ l'aveu qui compte le plus : absence de DONNÉE n'est pas absence d'ESPÈCE.
    // Sa violation est muette — la story le reconnaît elle-même —, donc elle exige un test.
    // backlog-smartphone-13 (D2) : réduit à une ligne, jamais caché (gardien complet :
    // `src/components/carte/__tests__/MaillesLegende.test.tsx`).
    expect(screen.getByText('Mailles sans observation non affichées')).toBeVisible()
  })

  it('AC12 — les bornes affichées sont RÉELLES, et jamais deux fois la même', async () => {
    // ⛔ Le défaut mesuré en revue adverse : `quantileBreaks` déduplique ses seuils entre eux,
    // jamais contre le MINIMUM. Le premier quintile d'une distribution naturaliste étant
    // presque toujours occupé par la valeur la plus basse — **96,4 % des espèces d'une base réelle** —,
    // la légende affichait « 1 · 1 · 3 · 4 000 » et peignait en exemple une classe `< 1` que la
    // carte ne contient par construction pas.
    await rendreAvec([1, 1, 1, 1, 1, 3, 4000])

    // backlog-smartphone-13 : le titre vit dans sa ligne (titre + ⓘ) ; la légende est l'encart.
    const legende = screen.getByText('Observations par maille de 10 km').closest('.shadow-md')!
    const bornes = Array.from(legende.querySelectorAll('.tabular-nums')).map((n) =>
      (n.textContent ?? '').trim(),
    )
    expect(bornes.length).toBeGreaterThan(0)
    expect(new Set(bornes).size, `bornes dupliquées : ${bornes.join(' · ')}`).toBe(bornes.length)
    // La borne HAUTE est celle de la donnée, pas un « ≥ » qui la tairait.
    expect(bornes[bornes.length - 1]).toMatch(/4\s?000/)
  })

  it('AC12 — une maille unique n’est pas un intervalle : une borne, pas deux', async () => {
    // 21,2 % des taxons d'une base réelle n'ont qu'une seule maille. La barre affichait « 3 » puis
    // « 3 » : un intervalle là où il n'y a qu'un nombre.
    await rendreAvec([3])

    // backlog-smartphone-13 : le titre vit dans sa ligne (titre + ⓘ) ; la légende est l'encart.
    const legende = screen.getByText('Observations par maille de 10 km').closest('.shadow-md')!
    const bornes = Array.from(legende.querySelectorAll('.tabular-nums')).map((n) =>
      (n.textContent ?? '').trim(),
    )
    expect(bornes).toEqual(['3'])
  })

  it('AC12 — le texte accessible énonce les MÊMES bornes que la barre, maximum compris', async () => {
    // ⛔ `formatRange` rendait la dernière classe « ≥ borne basse » : le maximum était lu par
    // tout voyant sur la barre, et n'existait pour aucun lecteur d'écran.
    await rendreAvec([1, 1, 1, 1, 1, 3, 4000])

    // backlog-smartphone-13 : le titre vit dans sa ligne (titre + ⓘ) ; la légende est l'encart.
    const legende = screen.getByText('Observations par maille de 10 km').closest('.shadow-md')!
    const srOnly = legende.querySelector('.sr-only')
    expect(srOnly?.textContent).toMatch(/4\s?000/)
    expect(srOnly?.textContent).not.toMatch(/[≤≥]/)
  })

  it('AC10 — zéro maille ⇒ AUCUN encart, jamais une card à titre et à vide', async () => {
    // Doctrine `isCouchesPanelVisible` : un encart vide est le pire des trois états. Le
    // prédicat est unique, pour l'encart ET son contenu.
    await rendreAvec([])
    expect(screen.queryByText('Observations par maille de 10 km')).not.toBeInTheDocument()
  })
})

// ─── AC17 : les libellés de D7 ──────────────────────────────────────────────
//
// ⛔ Le reste de ce fichier lit les libellés DEPUIS le module — c'est le bon réflexe pour
// prouver le câblage, et c'est précisément ce qui rendait D7 intestable : remettre
// « Points » / « Mailles 10km » dans `carteFicheDefaut.ts` laissait les 28 tests verts. La
// décision produit a donc besoin d'une assertion sur les VALEURS, et d'une seule.
describe('EspeceMap — AC17/D7 : les libellés nomment le métier, pas la technique', () => {
  it('« Répartition » et « Observations détaillées », jamais « Points » ni « Mailles 10km »', () => {
    // « Points » nommait la technique de dessin, pas ce que le visiteur obtient ; « Répartition »
    // est le mot des atlas naturalistes français depuis quarante ans. ⛔ Et la TAILLE de la
    // grille est sortie du bouton pour entrer dans la légende (AC11) : avec une maille
    // adaptative (B13), l'étiquette varierait d'une page à l'autre.
    expect(CARTE_FICHE_LIBELLES.mailles).toBe('Répartition')
    expect(CARTE_FICHE_LIBELLES.points).toBe('Observations détaillées')
    expect(Object.values(CARTE_FICHE_LIBELLES)).not.toContain('Points')
    expect(Object.values(CARTE_FICHE_LIBELLES)).not.toContain('Mailles 10km')
  })
})

// ─── AC08 : la moitié de la décision D3 qui n'était prouvée par rien ────────
describe('EspeceMap — AC08/D3 : l’URL dit ce qu’elle montre, dans les DEUX modes', () => {
  it('écrit `?map=points` même quand l’URL n’en portait aucun', async () => {
    // ⛔ La ligne que D3 supprime est `mode === 'points' && currentMap === null`. Le test
    // d'origine ne couvrait que le mode par défaut (`mailles`) : ré-insérer la ligne interdite
    // laissait la suite entière verte, et l'ambiguïté que D3 existe pour fermer — une URL qui
    // ne dit pas ce que la carte montre — pouvait revenir en silence, à l'envers.
    mockFetchOnce(/\/points/, {
      type: 'FeatureCollection',
      features: [],
      meta: { truncated: false, returned: 0, limit: 25000 },
    })
    window.history.replaceState({}, '', '/espece/60630')
    render(<EspeceMap {...DEFAULT_PROPS} urlMap="points" />)
    await vi.runAllTimersAsync()

    const urls = urlsMapEcrites()
    expect(urls.some((u) => u.includes('map=points')), `URLs écrites : ${urls.join(' | ')}`).toBe(
      true,
    )
  })
})

// Story `backlog-admin-27-epaisseur-contours-partout` (AC6) : les mailles des fiches suivent
// l'épaisseur des contours réglée par l'admin, lue dans le contexte posé par `FicheTaxon`.
describe('EspeceMap — épaisseur des contours des mailles (backlog-admin-27, AC6)', () => {
  function lastMap() {
    return (globalThis as Record<string, any>).__lastMockMap
  }

  async function largeurDesMailles(enveloppe?: (n: ReactNode) => ReactNode) {
    mockFetchOnce(/\/mailles/, { type: 'FeatureCollection', features: [] })
    const carte = <EspeceMap {...DEFAULT_PROPS} maillesOnly />
    render(<>{enveloppe ? enveloppe(carte) : carte}</>)
    await vi.runAllTimersAsync()
    await waitFor(() => expect(lastMap()?.handlers['click:especes-mailles-fill']).toBeTypeOf('function'))
    const ligne = lastMap().couches.find((c: { id: string }) => c.id === 'especes-mailles-line')
    return ligne?.paint?.['line-width']
  }

  it('sous un fournisseur à 1,5 : la couche des mailles est créée à 0,75', async () => {
    const largeur = await largeurDesMailles((n) => <EpaisseurContoursProvider value={1.5}>{n}</EpaisseurContoursProvider>)
    expect(largeur).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0.75, 15, 0.75])
  })

  it('sans fournisseur : 0,5, l’épaisseur d’avant le réglage', async () => {
    expect(await largeurDesMailles()).toEqual(['interpolate', ['linear'], ['zoom'], 5, 0.5, 15, 0.5])
  })
})

// Story `backlog-admin-28-contours-mailles-suivent-le-theme` (AC3) : les mailles des fiches prennent
// la couleur des contours du thème du tenant, au ton du fond de la fiche.
describe('EspeceMap : couleur des contours des mailles (backlog-admin-28, AC3)', () => {
  function lastMap() {
    return (globalThis as Record<string, any>).__lastMockMap
  }

  async function couleurDesMailles(enveloppe?: (n: ReactNode) => ReactNode) {
    mockFetchOnce(/\/mailles/, { type: 'FeatureCollection', features: [] })
    const carte = <EspeceMap {...DEFAULT_PROPS} maillesOnly />
    render(<>{enveloppe ? enveloppe(carte) : carte}</>)
    await vi.runAllTimersAsync()
    await waitFor(() => expect(lastMap()?.handlers['click:especes-mailles-fill']).toBeTypeOf('function'))
    const ligne = lastMap().couches.find((c: { id: string }) => c.id === 'especes-mailles-line')
    return ligne?.paint?.['line-color']
  }

  const THEME = { claire: '#8b0000', sombre: '#00ffff' }

  it('fond clair : la couleur claire du thème du tenant', async () => {
    const couleur = await couleurDesMailles((n) => <CouleursContourProvider value={THEME}>{n}</CouleursContourProvider>)
    expect(couleur).toBe('#8b0000')
  })

  it('fond sombre : la couleur sombre du thème du tenant', async () => {
    // Avec une clé : sans elle, un fond MapTiler se lit Positron, clair (backlog-fonds-libres-4, AC4).
    const satellite = fondCarteTenant({ predefined: ['satellite'], default: 'satellite' }, 'cle-env')
    const couleur = await couleurDesMailles((n) => (
      <FondCarteProvider value={satellite}>
        <CouleursContourProvider value={THEME}>{n}</CouleursContourProvider>
      </FondCarteProvider>
    ))
    expect(couleur).toBe('#00ffff')
  })

  it('hors fournisseur : le défaut du thème, le vert d’avant la story', async () => {
    expect(await couleurDesMailles()).toBe('#2d5016')
  })
})

// ─── backlog-carte-fiche-sans-grille-maille : une base sans grille de mailles ─────────────
//
// Sur `installation` (copie du PNR Livradois-Forez, mailles M10 abandonnées), la route des
// mailles rend `200 { features: [] }` : la carte s'ouvrait en « Répartition », vide et muette.
// La page lit le signal en base (`grilleMailleServiePresente`) et le pose en contexte.
describe('EspeceMap : grille de mailles absente (backlog-carte-fiche-sans-grille-maille)', () => {
  function sansGrille(ui: ReactNode) {
    return <GrilleMaillesProvider value={false}>{ui}</GrilleMaillesProvider>
  }

  /** Toutes les URL appelées depuis le montage ; `tronque` décide de la réponse des points. */
  function traceFetch(tronque: () => boolean = () => false): string[] {
    const urls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input.toString()
      urls.push(u)
      const meta = u.includes('/points') && tronque()
        ? { truncated: true, returned: 25000, limit: 25000 }
        : { truncated: false, returned: 0, limit: 25000 }
      return new Response(JSON.stringify({ type: 'FeatureCollection', features: [], meta }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as typeof fetch
    return urls
  }

  const versMailles = (urls: string[]) => urls.filter((u) => u.includes('/mailles'))
  const versPoints = (urls: string[]) => urls.filter((u) => u.includes('/points'))

  afterEach(() => {
    window.history.replaceState({}, '', '/')
  })

  it('AC5 : s’ouvre sur les observations détaillées : /points/ appelée, /mailles/ jamais', async () => {
    const urls = traceFetch()
    render(sansGrille(<EspeceMap {...DEFAULT_PROPS} />))
    await vi.runAllTimersAsync()

    expect(versPoints(urls)).toHaveLength(1)
    expect(versMailles(urls)).toEqual([])
  })

  it('AC6 : `?map=mailles` montre les points et l’adresse devient `?map=points` (fragment gardé, sans navigation)', async () => {
    const urls = traceFetch()
    window.history.replaceState({}, '', '/espece/60630?map=mailles#carte')
    render(sansGrille(<EspeceMap {...DEFAULT_PROPS} urlMap="mailles" />))
    await vi.runAllTimersAsync()

    expect(versPoints(urls)).toHaveLength(1)
    expect(versMailles(urls)).toEqual([])
    const ecrite = urlsMapEcrites().at(-1)
    expect(ecrite).toBe('/espece/60630?map=points#carte')
    expect(routerReplace).not.toHaveBeenCalled()
  })

  it('AC7 : ni bascule, ni bouton « Répartition », ni légende de répartition', async () => {
    traceFetch()
    render(sansGrille(<EspeceMap {...DEFAULT_PROPS} />))
    await vi.runAllTimersAsync()

    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(screen.queryAllByRole('radio')).toEqual([])
    expect(screen.queryByText(REPARTITION)).not.toBeInTheDocument()
    expect(screen.queryByText(/maille/i)).not.toBeInTheDocument()
  })

  it('AC8 : précédent/suivant vers une entrée `?map=mailles` laisse la carte en points', async () => {
    const urls = traceFetch()
    const { rerender } = render(sansGrille(<EspeceMap {...DEFAULT_PROPS} urlMap="points" />))
    await vi.runAllTimersAsync()

    rerender(sansGrille(<EspeceMap {...DEFAULT_PROPS} urlMap="mailles" />))
    await vi.runAllTimersAsync()

    expect(versMailles(urls)).toEqual([])
    expect(urlsMapEcrites().every((u) => u.includes('map=points'))).toBe(true)
  })

  it('AC9 : au-delà de 25 000 points : pas de repli, pas de toast, un texte permanent lié à la carte', async () => {
    let tronque = true
    const urls = traceFetch(() => tronque)
    const { rerender } = render(sansGrille(<EspeceMap {...DEFAULT_PROPS} cdRef={3403} />))
    await vi.runAllTimersAsync()

    expect(versMailles(urls)).toEqual([])
    expect(screen.queryByText(/affichage en répartition/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    const texte = screen.getByText(/seule une partie est dessinée/i)
    expect(texte.textContent).toMatch(/25\s?000 observations/)
    expect(texte.textContent).toMatch(/restreignez la période/i)
    expect(texte.textContent).not.toMatch(/premières/i)
    const region = screen.getByRole('region')
    expect(region.getAttribute('aria-describedby')?.split(' ')).toContain(texte.id)

    // Une période qui ramène la réponse sous le seuil efface le texte.
    tronque = false
    rerender(
      sansGrille(
        <EspeceMap
          {...DEFAULT_PROPS}
          cdRef={3403}
          filters={{ temporal: null, geographic: null, annee: { min: 2020, max: 2024 } }}
        />,
      ),
    )
    await vi.runAllTimersAsync()

    await waitFor(() => {
      expect(screen.queryByText(/seule une partie est dessinée/i)).not.toBeInTheDocument()
    })
    expect(screen.getByRole('region').getAttribute('aria-describedby')?.split(' ')).toHaveLength(1)
    expect(versMailles(urls)).toEqual([])
  })

  it('AC11 : fiche taxon supra : aucune route, MapLibre non monté, la carte avoue son absence', async () => {
    const urls = traceFetch()
    ;(globalThis as Record<string, unknown>).__lastMockMap = undefined
    render(sansGrille(<EspeceMap {...DEFAULT_PROPS} maillesOnly maillesEndpoint="/api/taxons/classe/185961/mailles/" />))
    await vi.runAllTimersAsync()

    expect(urls).toEqual([])
    expect((globalThis as Record<string, unknown>).__lastMockMap).toBeUndefined()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(screen.getByText("La carte de répartition n'est pas disponible sur cet observatoire.")).toBeInTheDocument()
    // La boîte garde sa place : même `data-testid`, même hauteur que la carte.
    expect(screen.getByTestId('espece-map')).toBeInTheDocument()
  })

  it('grille présente explicitement : le chemin d’avant la story (répartition, aucune requête points)', async () => {
    const urls = traceFetch()
    render(
      <GrilleMaillesProvider value={true}>
        <EspeceMap {...DEFAULT_PROPS} />
      </GrilleMaillesProvider>,
    )
    await vi.runAllTimersAsync()

    expect(versPoints(urls)).toEqual([])
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
  })
})
