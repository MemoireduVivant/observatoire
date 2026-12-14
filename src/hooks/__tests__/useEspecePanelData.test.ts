// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `useEspecePanelData(cdRef)` (story `backlog-cadre-2`, T5 / AC-B9).
 *
 * Le hook du **cadre 2 en mode espèce**. Il n'existe QUE parce que `useFicheEspeceData` n'est
 * pas paramétrable (D10 de 26-12) : y ajouter une option créerait, dans un hook servant
 * `/espece/[cd_ref]` en production, un chemin dont l'échec est MUET.
 *
 * ⚠️ **Ce fichier est né d'un correctif de code-review.** Le hook avait été livré sans aucun
 * test, alors que son jumeau `useTaxonPanelData` en a un nommé pour l'abort : AC-B9
 * (« quitter le mode Tableau annule les requêtes en vol ») était donc revendiqué sans preuve,
 * et la « discipline identique au jumeau » que documente l'en-tête du hook n'était vérifiée
 * nulle part.
 *
 * Ce qui est verrouillé ici, et pourquoi :
 *  - l'**URL exacte** et son **slash final** (anti-308, INV-C) — un 308 en vol double le coût
 *    et casse l'abort ; et l'absence de query string EST la clause locale 3 du cadrage
 *    (« aucun filtre ne part d'ici », l'agrégat doit rester ABSOLU) ;
 *  - l'**abort au démontage** (AC-B9), asserté sur le signal réellement passé à `fetch` ;
 *  - `cdRef === null` ⇒ **zéro fetch** ;
 *  - le **reset synchrone** au changement d'identité — sans lui, le cadre peint le NOUVEAU nom
 *    au-dessus des ANCIENS chiffres ;
 *  - un **`200` sans `kpi` ⇒ ERREUR**, jamais un bloc vide et muet (correctif de code-review) ;
 *  - `NaN` ⇒ repos, et non une boucle de rendu infinie (correctif de code-review).
 *
 * ⚠️ **Le hook charge DEUX routes depuis `backlog-cadre-statuts-b`** : `/stats/` (les KPI) et
 * `/identite/` (les lignes de statut du bloc « Détail des statuts »). Ce qui s'y ajoute :
 *  - **un second `fetch`, JAMAIS un élargissement de `/stats`** — celle-ci sert aussi la fiche,
 *    qui reçoit déjà ces lignes par `/identite` : l'élargir ferait payer la même donnée deux
 *    fois sur la surface la plus chaude, au bénéfice d'une seule surface froide ;
 *  - **un drapeau d'erreur PAR ROUTE** (AC-12h) : les deux sont indépendantes, un drapeau
 *    unique ferait afficher une erreur de chiffres au-dessus de chiffres intacts ;
 *  - **le vide de `statuts` n'est PAS une erreur** — c'est l'état de 72,5 % du catalogue.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useEspecePanelData } from '../useEspecePanelData'

const statsPayload = {
  kpi: { nb_obs: 1200, nb_communes: 42, an_min: 1998, an_max: 2025 },
  pheno: [],
  annuel: [],
  decouvertes: [],
  anMois: [],
}

const identitePayload = {
  identite: { cd_ref: '999', lb_nom: 'Parus major' },
  statuts: [
    { cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'Vulnérable', cd_sig: 'INSEEC', lb_type_statut: 'Liste rouge nationale', regroupement_type: 'Liste rouge' },
  ],
}

/**
 * ⚠️ **`/identite` est testée AVANT `/stats`** — pas par superstition : les deux URLs partagent
 * le préfixe `/api/especes/{cd}/`, et un routeur qui répondrait `statsPayload` à `/identite`
 * rendrait le test de statuts vert sur un payload qui ment.
 */
function makeFetchMock() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : String(input)
    if (url.includes('/identite')) return new Response(JSON.stringify(identitePayload), { status: 200 })
    return new Response(JSON.stringify(statsPayload), { status: 200 })
  })
}

function calledUrls(mock: ReturnType<typeof makeFetchMock>): string[] {
  return mock.mock.calls.map((c: unknown[]) => (typeof c[0] === 'string' ? c[0] : String(c[0])))
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('useEspecePanelData — identité et URL', () => {
  it('`cdRef` null ⇒ état de repos, zéro fetch', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useEspecePanelData(null))
    expect(result.current.loading).toBe(false)
    expect(result.current.kpi).toBeNull()
    expect(result.current.errorKpi).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('appelle `/stats/` ET `/identite/` — slash final, AUCUNE query string', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useEspecePanelData(999))

    // `loading` vrai dès le PREMIER rendu (initialiseur paresseux) : sans lui le bloc KPI
    // disparaîtrait une frame avant de réapparaître — un saut de layout, pas un chargement.
    expect(result.current.loading).toBe(true)

    await waitFor(() => expect(result.current.loadingStatuts).toBe(false))
    await waitFor(() => expect(result.current.loading).toBe(false))
    // ⚠️ Un `Set` : les deux partent en parallèle, leur ORDRE d'arrivée dans le mock n'est pas
    // un contrat — l'asserter fabriquerait un test qui rougit sur rien.
    expect(new Set(calledUrls(fetchMock))).toEqual(
      new Set(['/api/especes/999/stats/', '/api/especes/999/identite/'])
    )
    // ⛔ Clause locale 3 du cadrage : les agrégats sont ABSOLUS. Les routes ACCEPTENT des
    // filtres — c'est précisément pourquoi l'absence de `?` est assertée et non supposée.
    for (const u of calledUrls(fetchMock)) expect(u).not.toContain('?')
    expect(result.current.kpi).toEqual(statsPayload.kpi)
    expect(result.current.statuts).toEqual(identitePayload.statuts)
    expect(result.current.errorStatuts).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  /**
   * ⛔ **AC-12h vaut pour la LATENCE autant que pour l'erreur** (correctif de revue adverse,
   * 2026-08-06). La première version de la story bornait les drapeaux d'ERREUR par route mais
   * gardait un `Promise.allSettled`, donc un `loading` UNIQUE : les 4 cartes KPI, qui existaient
   * avant la story et n'avaient rien demandé, se mettaient à attendre `/identite`. Régression de
   * latence pure, payée à chaque clic d'espèce, et qu'aucun test ne pouvait voir — ils attendent
   * tous la fin de TOUT. On mesure donc le seul moment où la faute est visible : quand une
   * route a répondu et pas l'autre.
   */
  it('AC-12h — les KPI n’attendent PAS `/identite` : un drapeau de chargement par route', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String(input)
      // `/identite` ne répond JAMAIS — la route lente, celle du bloc neuf.
      if (url.includes('/identite')) return await new Promise<Response>(() => {})
      return new Response(JSON.stringify(statsPayload), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useEspecePanelData(999))

    await waitFor(() => expect(result.current.kpi).toEqual(statsPayload.kpi))
    expect(result.current.loading, 'le bloc KPI doit sortir du squelette dès `/stats`').toBe(false)
    // …et le bloc de statuts, lui, est TOUJOURS en chargement : il est le seul à attendre.
    expect(result.current.loadingStatuts).toBe(true)
    expect(result.current.errorStatuts).toBeNull()
  })

  /**
   * ⛔ **Un `404` d'`/identite` n'est PAS une panne** (correctif de revue adverse). La route rend
   * `404` dès que `taxonomie.taxref` n'a pas de ligne pour ce `cd_ref` — catalogue en retard d'un
   * refresh, `cd_ref` devenu synonyme après un import TaxRef. Le traiter comme une erreur de
   * transport affichait « Statuts **momentanément** indisponibles » à chaque visite, pour
   * toujours, sur un taxon qui n'a simplement aucun statut : le mot « momentanément » était faux,
   * et l'état majoritaire légitime (aucun statut) était peint en panne.
   */
  it('un `404` d’`/identite` ⇒ aucun statut, AUCUNE erreur (le mensonge serait permanent)', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String(input)
      if (url.includes('/identite')) return new Response('{"error":"Espèce inconnue"}', { status: 404 })
      return new Response(JSON.stringify(statsPayload), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useEspecePanelData(999))

    await waitFor(() => expect(result.current.loadingStatuts).toBe(false))
    expect(result.current.statuts).toEqual([])
    expect(result.current.errorStatuts).toBeNull()
    // …et le `500`, lui, reste une panne : sinon ce test aurait supprimé le drapeau, pas borné.
    expect(result.current.kpi).toEqual(statsPayload.kpi)
  })

  it('re-fetch au changement d’identité, et PAS sur un simple re-rendu', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const { rerender } = renderHook(({ c }: { c: number | null }) => useEspecePanelData(c), {
      initialProps: { c: 999 as number | null },
    })
    // Deux routes par identité depuis `backlog-cadre-statuts-b` : le compte va donc par PAIRES.
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    rerender({ c: 999 })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    rerender({ c: 1234 })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4))
    expect(calledUrls(fetchMock)).toContain('/api/especes/1234/stats/')
    expect(calledUrls(fetchMock)).toContain('/api/especes/1234/identite/')
  })

  it('reset SYNCHRONE au changement d’espèce — jamais les chiffres du taxon précédent', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const { result, rerender } = renderHook(({ c }: { c: number | null }) => useEspecePanelData(c), {
      initialProps: { c: 999 as number | null },
    })
    await waitFor(() => expect(result.current.kpi).toEqual(statsPayload.kpi))

    // ⚠️ Le cœur du reset : au rendu qui SUIT le changement d'identité — donc avant tout effet —
    // les anciens chiffres ont DÉJÀ disparu. Un état qui décrit une autre espèce que son titre
    // est un mensonge, pas un délai.
    rerender({ c: 1234 })
    expect(result.current.kpi).toBeNull()
    // ⚠️ **Les statuts aussi** : une ligne « Vulnérable » restée sous le nom de l'espèce
    // SUIVANTE est un mensonge d'un genre plus grave qu'un chiffre en retard — c'est une
    // affirmation réglementaire sur le mauvais taxon.
    expect(result.current.statuts).toEqual([])
    expect(result.current.loading).toBe(true)
  })

  it('`NaN` ⇒ repos et zéro fetch (et non une boucle de rendu infinie)', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    // ⚠️ `NaN !== NaN` : comparé nu, il déclencherait `setState` à CHAQUE rendu — « Too many
    // re-renders », page blanche. C'est pourquoi la clé d'identité est une chaîne, comme chez
    // le jumeau. Le test rougirait par crash, pas par assertion.
    const { result } = renderHook(() => useEspecePanelData(Number.NaN))
    expect(result.current.loading).toBe(false)
    expect(result.current.kpi).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useEspecePanelData — annulation et erreurs', () => {
  it('AC-B9 — abort la requête en vol au démontage (bascule Tableau → autre repr)', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const { unmount } = renderHook(() => useEspecePanelData(999))

    // ⚠️ On assert le SIGNAL RÉELLEMENT PASSÉ à `fetch`, pas un spy sur
    // `AbortController.prototype.abort` : un spy de prototype est satisfait par n'importe quel
    // contrôleur du process, si bien que remplacer `fetch(url, {signal})` par `fetch(url)` tout
    // en gardant `controller.abort()` au cleanup rendrait la requête NON annulable et le test
    // resterait vert. Ici, il rougit.
    const signaux = fetchMock.mock.calls.map(
      (c: unknown[]) => (c[1] as { signal?: AbortSignal } | undefined)?.signal
    )
    // ⚠️ **LES DEUX routes, pas seulement la première** (AC9) : un second `fetch` ajouté sans
    // son `signal` reste parfaitement fonctionnel à l'écran et n'est simplement plus annulable
    // — le cadre peindrait alors les statuts du nœud précédent après un changement rapide.
    expect(signaux).toHaveLength(2)
    for (const s of signaux) {
      expect(s).toBeInstanceOf(AbortSignal)
      expect(s!.aborted).toBe(false)
    }

    unmount()
    for (const s of signaux) expect(s!.aborted).toBe(true)
  })

  it('route en panne ⇒ drapeau d’erreur, sans throw', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })))
    const { result } = renderHook(() => useEspecePanelData(999))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.errorKpi).toBeTruthy()
    expect(result.current.kpi).toBeNull()
    expect(result.current.errorStatuts).toBeTruthy()
    expect(result.current.statuts).toEqual([])
  })

  it('AC-12h — `/identite` en panne SEULE : les KPI restent, seul le bloc statuts est rouge', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String(input)
      if (url.includes('/identite')) return new Response('boom', { status: 500 })
      return new Response(JSON.stringify(statsPayload), { status: 200 })
    }))
    const { result } = renderHook(() => useEspecePanelData(999))
    await waitFor(() => expect(result.current.loading).toBe(false))

    // ⚠️ Le cas que le drapeau par route existe pour couvrir : avec un `error` unique, le cadre
    // afficherait « Chiffres momentanément indisponibles » AU-DESSUS de chiffres intacts.
    expect(result.current.kpi).toEqual(statsPayload.kpi)
    expect(result.current.errorKpi).toBeNull()
    expect(result.current.errorStatuts).toBeTruthy()
    expect(result.current.statuts).toEqual([])
  })

  it('AC-12h — `/stats` en panne SEULE : les statuts arrivés sont CONSERVÉS', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String(input)
      if (url.includes('/identite')) return new Response(JSON.stringify(identitePayload), { status: 200 })
      return new Response('boom', { status: 500 })
    }))
    const { result } = renderHook(() => useEspecePanelData(999))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.statuts).toEqual(identitePayload.statuts)
    expect(result.current.errorStatuts).toBeNull()
    expect(result.current.errorKpi).toBeTruthy()
    expect(result.current.kpi).toBeNull()
  })

  it('un `200` sans tableau `statuts` ⇒ `[]`, JAMAIS une erreur (le vide est le cas courant)', async () => {
    // ⛔ **Règle INVERSE de celle des KPI, et c'est délibéré.** 72,5 % des 9 549 espèces du
    // catalogue d'une base réelle ne portent aucune ligne de statut : peindre ce cas en rouge apprendrait
    // au visiteur à ignorer le message, et le lui apprendrait sur le cas MAJORITAIRE. Seule la
    // panne de transport allume le drapeau (tests ci-dessus).
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String(input)
      if (url.includes('/identite')) return new Response(JSON.stringify({ identite: {} }), { status: 200 })
      return new Response(JSON.stringify(statsPayload), { status: 200 })
    }))
    const { result } = renderHook(() => useEspecePanelData(999))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.statuts).toEqual([])
    expect(result.current.errorStatuts).toBeNull()
  })

  it('un `200` SANS `kpi` est une ERREUR, pas un état vide (bloc rouge, jamais muet)', async () => {
    // Cas réel : corps tronqué, proxy/CDN interposé, route dégradée. Le hook rendait alors
    // `{loading:false, errorKpi:null, kpi:null}` — sur lequel le bloc KPI du cadre 2 ne rend NI
    // squelette, NI message, NI cartes : un conteneur vide et muet.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })))
    const { result } = renderHook(() => useEspecePanelData(999))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.errorKpi).toBeTruthy()
    expect(result.current.kpi).toBeNull()
  })
})
