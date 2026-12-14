// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-carte-mailles-territoire` (B12b) — **la carte du territoire est bi-mode**,
 * par le RENDU et par le RÉSEAU (AC01, AC02, AC03, AC05, AC06, AC18).
 *
 * ## ⛔ Pourquoi un test de rendu ici, alors que les autres gardes d'`ObsMap` sont statiques
 *
 * Les gardes existantes de ce composant (`ObsMap.cluster`, `ObsMap.panneauPartage`) sont
 * statiques, et pour une bonne raison : les marqueurs de cluster sont des `<div>` créés
 * impérativement dans une boucle pilotée par un événement MapLibre, et un mock capable de les
 * faire naître testerait surtout le mock.
 *
 * **AC05 n'est pas de cette famille.** Il porte sur une propriété **observable sans MapLibre** :
 * *aucune requête n'est émise vers `/api/territoires/points`*. C'est une assertion sur le
 * RÉSEAU, pas sur le rendu — et c'est la raison d'être de la story. Un test de câblage statique
 * dirait que le gate est écrit ; seul celui-ci dit qu'aucun appel ne part.
 *
 * ⚠️ Les deux dispositifs restent complémentaires : `carteTerritoireCablage.test.ts` voit un
 * maillon coupé entre la page et la carte, ce fichier voit un comportement faux. **Aucun des deux
 * ne voit ce que l'autre voit.**
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { CARTE_TERRITOIRE_LIBELLES } from '@/lib/carteTerritoireDefaut'

// Les libellés viennent du MODULE, jamais recopiés : un renommage se propage ici sans qu'on ait à
// le rejouer, et un test qui recopierait la valeur cesserait de prouver le câblage au moment
// précis où il devient intéressant.
const REPARTITION = CARTE_TERRITOIRE_LIBELLES.mailles
const DETAILLEES = CARTE_TERRITOIRE_LIBELLES.points

// ⚠️ `useSearchParams` relit l'adresse jsdom à chaque rendu : c'est ce que fait le routeur de
// Next une fois `replaceState(null, …)` passé, et c'est le signal qui réaligne une seconde carte.
// ⛔ Aucun `useRouter` : la carte n'en a plus (garde statique `carteTerritoireCablage.test.ts`).
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}))

/** ⛔ Le mouchard d'AC05 : c'est LUI qui dit si la route chère est appelée. */
const chargerPoints = vi.fn()
vi.mock('@/utils/csvLoader', () => ({
  loadTerritoirePoints: (...a: unknown[]) => chargerPoints(...a),
}))

vi.mock('maplibre-gl', () => {
  class MockBounds {
    extend = vi.fn()
    isEmpty = () => true
  }
  class MockMap {
    handlers: Record<string, (...a: unknown[]) => void> = {}
    on(event: string, handlerOrLayer: unknown, maybeHandler?: unknown) {
      const handler = (typeof handlerOrLayer === 'function' ? handlerOrLayer : maybeHandler) as
        | ((...a: unknown[]) => void)
        | undefined
      const key = typeof handlerOrLayer === 'string' ? `${event}:${handlerOrLayer}` : event
      if (event === 'load' && handler) setTimeout(() => handler(), 0)
      if (handler) this.handlers[key] = handler
      return this
    }
    once(_e: string, handler: (...a: unknown[]) => void) {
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
    addLayer() { return this }
    getSource() { return { setData: vi.fn() } }
    getLayer() { return undefined }
    getMaxZoom() { return 18 }
    getZoom() { return 10 }
    getCenter() { return { lng: 0, lat: 0 } }
    getCanvas() { return { style: {} } }
    getBounds() { return { contains: () => true } }
    querySourceFeatures() { return [] }
    queryRenderedFeatures() { return [] }
    setLayoutProperty() {}
    setPaintProperty() {}
    setMinZoom() {}
    fitBounds() {}
    easeTo() {}
    remove() {}
  }
  const lib = {
    Map: MockMap,
    LngLatBounds: MockBounds,
    Marker: class { setLngLat() { return this } addTo() { return this } remove() {} getElement() { return document.createElement('div') } },
    NavigationControl: class {},
    AttributionControl: class {},
  }
  return { default: lib, ...lib, setWorkerUrl: () => {} }
})

const etatStore = {
  communes: null,
  filters: {
    selectedMois: null, selectedAnnee: null, selectedDate: null, selectedGroupe: null,
    selectedRegne: null, selectedPhylum: null, selectedClasse: null, selectedGroup2: null,
    selectedOrdre: null, selectedFamille: null, selectedEspece: null,
    selectedRedListCategory: null, selectedStatutReglementaire: null,
    anneeDebut: null, anneeFin: null, excludeIncompleteYear: false, activeFilters: [],
  },
  mapStyle: 'basic-v2',
  setMapStyle: vi.fn(),
  speciesData: null,
  adminBasemapsConfig: null,
  adminThemeConfig: null,
  adminMapConstraintsConfig: null,
}
vi.mock('../../store/useAppStore', () => ({ useAppStore: () => etatStore }))

import ObsMap from '../ObsMap'

/** Le mouchard réseau de la vue répartition. */
let fetchMock: ReturnType<typeof vi.fn>

/** L'écriture de `?map=` : le vrai `replaceState` de jsdom, espionné. */
let replaceState: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.clearAllMocks()
  // ⚠️ `replaceState` modifie VRAIMENT l'URL de jsdom : sans remise à zéro, un `?map=` laissé par
  // le test précédent ferait sauter l'écriture (l'effet ne réécrit pas une URL déjà juste).
  window.history.replaceState(null, '', '/')
  replaceState = vi.spyOn(window.history, 'replaceState')
  vi.useFakeTimers({ shouldAdvanceTime: true })
  chargerPoints.mockResolvedValue({ type: 'FeatureCollection', features: [], meta: {} })
  fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ type: 'FeatureCollection', features: [] }),
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  replaceState.mockRestore()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Rend la carte et laisse le `load` de MapLibre + le debounce se dérouler. */
async function monter(props: { type: string; code: string; urlMap?: 'points' | 'mailles' }) {
  const vue = render(<ObsMap {...props} />)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400)
  })
  return vue
}

describe('AC01 — un EPCI, un PNR ou une RNN s’ouvrent en RÉPARTITION', () => {
  it.each(['epci', 'pnr', 'rnn'])('%s sans paramètre', async (type) => {
    await monter({ type, code: 'Z1' })
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-checked', 'false')
  })
})

describe('AC02 — les trois types hors périmètre sont STRICTEMENT inchangés', () => {
  it.each(['com', 'znieff', 'ens'])('%s s’ouvre en observations détaillées', async (type) => {
    // ⚠️ Sans bascule visible (AC25), la preuve du mode est le RÉSEAU : c'est la route points qui
    // est appelée, et pas celle des mailles. C'est d'ailleurs l'assertion la plus juste — le mode
    // est un fait de chargement avant d'être un fait d'affichage.
    await monter({ type, code: 'Z1' })
    expect(chargerPoints).toHaveBeenCalledTimes(1)
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/api/territoires/mailles'))).toBe(false)
  })

  it('⛔ et leur carte APPELLE la route points, exactement comme avant', async () => {
    await monter({ type: 'com', code: '80001' })
    expect(chargerPoints).toHaveBeenCalledTimes(1)
    expect(chargerPoints).toHaveBeenCalledWith('com', '80001', expect.anything())
  })
})

describe('⛔ AC05 — ZÉRO requête vers `/api/territoires/points`, et c’est la raison d’être de la story', () => {
  it.each(['epci', 'pnr', 'rnn'])('%s : la route chère n’est PAS appelée', async (type) => {
    // ⛔ « Zéro requête », pas « une requête rapide » : inverser un défaut ne déplace pas un coût,
    // il SUPPRIME un appel. Mesuré par B12a : 6 813 Ko de comptes rendus pour en dessiner 12,4 %.
    await monter({ type, code: 'Z1' })
    expect(chargerPoints).not.toHaveBeenCalled()
  })

  it('c’est bien la route MAILLES qui est appelée à la place', async () => {
    await monter({ type: 'epci', code: '200070993' })
    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/api/territoires/mailles'))).toBe(true)
    expect(urls.some((u) => u.includes('/api/territoires/points'))).toBe(false)
  })

  it('la query porte la zone', async () => {
    await monter({ type: 'pnr', code: 'FR8000057' })
    const url = fetchMock.mock.calls.map((c) => String(c[0])).find((u) => u.includes('/mailles'))!
    expect(url).toContain('type=pnr')
    expect(url).toContain('code=FR8000057')
  })
})

describe('AC25 — sur les types hors périmètre, la page est STRICTEMENT inchangée', () => {
  it.each(['com', 'znieff', 'ens'])('%s : AUCUNE bascule n’apparaît', async (type) => {
    // ⛔ La vue de répartition y est un pictogramme de deux à quatre carrés de 100 km² pour un
    // territoire de quelques kilomètres carrés. Offrir un bouton qui y mène serait offrir un
    // mauvais choix, et la page de 6 900 territoires sur 7 006 doit rester celle d'avant.
    await monter({ type, code: 'Z1' })
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('⛔ elle n’apparaît PAS non plus après que la carte a écrit l’URL elle-même', async () => {
    // ⛔ **Le défaut que ce test existe pour empêcher, trouvé en REVUE NAVIGATEUR et par aucun
    // test.** `ObsMap` écrit `?map=` à chaque montage (D9) ; la page se re-rend alors avec le
    // paramètre, et un prédicat qui lirait la prop VIVANTE conclurait que le visiteur l'a demandé.
    // L'affordance s'auto-justifiait, sur les 6 900 territoires qu'AC25 protège.
    const { rerender } = await monter({ type: 'com', code: '80001' })
    expect(screen.queryByRole('radiogroup')).toBeNull()
    // Ce que le serveur renvoie au rendu suivant, une fois `?map=points` écrit dans l'URL.
    await act(async () => {
      rerender(<ObsMap type="com" code="80001" urlMap="points" />)
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('⛔ mais elle APPARAÎT dès qu’un `?map=` a été honoré — sinon c’est un cul-de-sac', () => {
    // Une commune ouverte en `?map=mailles` sans bascule afficherait la répartition sans aucun
    // moyen d'en sortir. C'est le pire des trois états de dégradation, et B10 l'a déjà payé une
    // fois (AC06-bis : « un bouton qui cesse de répondre sans un mot »).
    return monter({ type: 'com', code: '80001', urlMap: 'mailles' }).then(() => {
      expect(screen.getByRole('radiogroup')).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: DETAILLEES })).toBeInTheDocument()
    })
  })
})

describe('AC03 — `?map=` honore le visiteur, sur TOUS les types', () => {
  it('`?map=points` ouvre en points sur un EPCI, et appelle la route points', async () => {
    await monter({ type: 'epci', code: 'Z1', urlMap: 'points' })
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-checked', 'true')
    expect(chargerPoints).toHaveBeenCalledTimes(1)
  })

  it('`?map=mailles` ouvre en répartition sur une COMMUNE', async () => {
    // ⛔ Le paramètre honore le visiteur ; il ne re-décide pas du périmètre de D1. Une commune en
    // répartition est un pictogramme, mais c'est ce que le visiteur a demandé.
    await monter({ type: 'com', code: '80001', urlMap: 'mailles' })
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
    expect(chargerPoints).not.toHaveBeenCalled()
  })
})

describe('AC06 — la bascule déclenche la requête points, et UNE SEULE', () => {
  it('un clic sur « Observations détaillées » appelle la route, une fois', async () => {
    await monter({ type: 'epci', code: 'Z1' })
    expect(chargerPoints).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: DETAILLEES }))
      await vi.advanceTimersByTimeAsync(400)
    })

    await waitFor(() => expect(chargerPoints).toHaveBeenCalledTimes(1))
  })

  it('AC07 — le retour en répartition ne relance PAS la route points', async () => {
    await monter({ type: 'epci', code: 'Z1' })
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: DETAILLEES }))
      await vi.advanceTimersByTimeAsync(400)
    })
    await waitFor(() => expect(chargerPoints).toHaveBeenCalledTimes(1))

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: REPARTITION }))
      await vi.advanceTimersByTimeAsync(400)
    })
    // ⚠️ Toujours UN seul appel : revenir ne recharge rien.
    expect(chargerPoints).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('aria-checked', 'true')
  })
})

describe('AC18 — le badge de comptage est MASQUÉ en répartition', () => {
  it('aucun compteur d’observations n’est affiché sur la carte de mailles', async () => {
    // ⛔ Il compte les features de la source affichée ; en répartition ce sont des MAILLES, donc
    // il annoncerait « 23 observations » sur un territoire qui en compte 202 235. Et leur somme
    // n'est pas davantage un nombre d'observations : 41,9 % des observations du lot SiRF ne sont
    // pas ponctuelles, donc une observation compte une fois dans chaque maille qu'elle touche
    // (217 189 pour 202 235 distinctes, mesuré par B12a).
    const { container } = await monter({ type: 'epci', code: 'Z1' })
    expect(container.querySelector('[data-obsmap-counter]')).toBeNull()
  })

  it('il RÉAPPARAÎT en observations détaillées', async () => {
    const { container } = await monter({ type: 'epci', code: 'Z1' })
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: DETAILLEES }))
      await vi.advanceTimersByTimeAsync(400)
    })
    await waitFor(() => {
      expect(container.querySelector('[data-obsmap-counter]')).not.toBeNull()
    })
  })
})

describe('L’accessibilité de la bascule', () => {
  it('est un radiogroup à `tabIndex` glissant', async () => {
    await monter({ type: 'epci', code: 'Z1' })
    const groupe = screen.getByRole('radiogroup', { name: /mode d.affichage/i })
    expect(groupe).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: REPARTITION })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('tabindex', '-1')
  })

  it('les flèches basculent le mode', async () => {
    await monter({ type: 'epci', code: 'Z1' })
    await act(async () => {
      fireEvent.keyDown(screen.getByRole('radiogroup'), { key: 'ArrowRight' })
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-checked', 'true')
  })

  it('⛔ l’ordre des boutons suit le DÉFAUT DE LA PAGE', async () => {
    // Un contrôle dont la position active saute d'un bout à l'autre du segment selon le type de
    // territoire désignerait mal ce qu'il gouverne.
    const { unmount } = await monter({ type: 'epci', code: 'Z1' })
    let radios = screen.getAllByRole('radio')
    expect(radios[0]).toHaveTextContent(REPARTITION)
    unmount()

    // ⚠️ Sur une commune, la bascule n'existe que si `?map=` l'a demandée (AC25).
    await monter({ type: 'com', code: '80001', urlMap: 'points' })
    radios = screen.getAllByRole('radio')
    expect(radios[0]).toHaveTextContent(DETAILLEES)
  })
})

describe('D9 — l’URL dit TOUJOURS ce que la carte montre', () => {
  it('écrit `?map=` même quand le mode est le défaut', async () => {
    // L'état que Next pose sur chaque entrée d'historique (`HistoryUpdater`).
    window.history.replaceState({ __NA: true }, '', '/')
    await monter({ type: 'epci', code: 'Z1' })
    await waitFor(() => expect(replaceState).toHaveBeenCalled())
    expect(window.location.search).toBe('?map=mailles')
    // ⛔ `null`, jamais `window.history.state` : Next ignore un état marqué `__NA` et son URL
    // canonique resterait sur l'ancienne vue.
    expect(replaceState.mock.calls.at(-1)?.[0]).toBeNull()
  })

  it('garde les autres paramètres, le preview sans doublon, et l’ancre', async () => {
    window.history.replaceState(null, '', '/?preview=XYZ&stats=a,b&map=points#carte')
    await monter({ type: 'epci', code: 'Z1' })
    // L'adresse portait `points` : c'est elle que la carte honore (prop absente).
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-checked', 'true')
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: REPARTITION }))
      await vi.advanceTimersByTimeAsync(400)
    })
    const params = new URLSearchParams(window.location.search)
    expect(params.get('map')).toBe('mailles')
    expect(params.getAll('preview')).toEqual(['XYZ'])
    expect(params.get('stats')).toBe('a,b')
    expect(window.location.hash).toBe('#carte')
  })

  it('⛔ une écriture refusée (Safari, ~100 appels/30 s) ne fait pas tomber la page', async () => {
    await monter({ type: 'epci', code: 'Z1' })
    replaceState.mockImplementation(() => {
      throw new DOMException('trop d’appels', 'SecurityError')
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: DETAILLEES }))
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-checked', 'true')
  })

  it('met l’URL à jour à la bascule', async () => {
    await monter({ type: 'epci', code: 'Z1' })
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: DETAILLEES }))
      await vi.advanceTimersByTimeAsync(400)
    })
    await waitFor(() => expect(window.location.search).toBe('?map=points'))
  })
})

describe('La prop servie est FIGÉE : la carte lit l’adresse (2026-10-16)', () => {
  // ⚠️ Depuis que `?map=` s'écrit par `replaceState`, le serveur ne re-rend plus la page : `urlMap`
  // garde la valeur du chargement. Les trois cas suivants repartaient sur l'ancienne vue.

  it('remontée (stat masquée puis réaffichée) : la carte garde la vue basculée', async () => {
    const { unmount } = await monter({ type: 'epci', code: 'Z1' })
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: DETAILLEES }))
      await vi.advanceTimersByTimeAsync(400)
    })
    unmount()
    await monter({ type: 'epci', code: 'Z1' })
    expect(screen.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-checked', 'true')
    expect(window.location.search).toBe('?map=points')
  })

  it('deux cartes à la fois (page et plein écran) : la bascule de l’une réaligne l’autre', async () => {
    // Le plein écran monte une seconde instance avec la MÊME prop (`ZoneDashboards`).
    const deux = () => (
      <>
        <div data-testid="page"><ObsMap type="epci" code="Z1" /></div>
        <div data-testid="plein-ecran"><ObsMap type="epci" code="Z1" /></div>
      </>
    )
    const { rerender } = render(deux())
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    const page = within(screen.getByTestId('page'))
    const pleinEcran = within(screen.getByTestId('plein-ecran'))
    await act(async () => {
      fireEvent.click(pleinEcran.getByRole('radio', { name: DETAILLEES }))
      await vi.advanceTimersByTimeAsync(400)
    })
    // Le routeur de Next re-rend les consommateurs de `useSearchParams` : on rejoue ce rendu.
    await act(async () => {
      rerender(deux())
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(page.getByRole('radio', { name: DETAILLEES })).toHaveAttribute('aria-checked', 'true')
    expect(window.location.search).toBe('?map=points')
  })
})
