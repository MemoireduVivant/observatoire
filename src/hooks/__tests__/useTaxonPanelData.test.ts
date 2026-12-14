// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `useTaxonPanelData(rang, cdRef)` (story 26-12, T1 / AC-12e, AC-12f).
 *
 * Le hook du **cadre 2** (fiche taxon inline en mode Tableau). Il n'existe QUE parce que
 * `useFicheTaxonData` n'est **pas paramétrable** (D10) : y ajouter un `options.skip` créerait
 * dans un hook servant `/taxon/[rang]/[id]` en production un chemin dont l'échec est MUET
 * (un bloc privé de données rend **vide**, pas rouge).
 *
 * Ce qui est verrouillé ici, et pourquoi :
 *  - les **URLs exactes** (AC-12f) — un jour quelqu'un voudra « juste passer les filtres »
 *    aux routes taxon ; l'assertion porte sur l'argument de `fetch`, query string comprise ;
 *  - le **slash final** (anti-308, INV-C) — un 308 en vol double le coût et casse l'abort ;
 *  - l'**abort au démontage** — c'est ce qui rend gratuite la bascule Tableau → autre repr
 *    (le cadre est démonté, les requêtes en vol tombent) ;
 *  - `cdRef === null` ⇒ **zéro fetch** (nœud d'un tenant sans colonnes `cd_ref_*`) ;
 *  - **aucun import de store** (preuve statique, comme `useFicheTaxonData`).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { useEffect } from 'react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useTaxonPanelData } from '../useTaxonPanelData'
import type { TaxonRangSupra } from '@/lib/taxonRang'

const statsPayload = {
  kpi: { nb_obs: 1200, nb_especes: 24, an_min: 1998, an_max: 2025, nb_zones: 87 },
  pheno: [],
  annuel: [],
  decouvertes: [],
  anMois: [],
  donneesVolumineuses: false,
}

const especesPayload = {
  especes: [
    { cd_ref: '999', nom_vern: 'Mésange charbonnière', nom_valide: 'Parus major', group2_inpn: 'Oiseaux', nb_obs: 42, lrCode: 'LC', protege: true, znieff: false },
  ],
  statutsAgreges: { nbTotal: 24, nbLR: 4, parCategorie: { LC: 18 }, nbProtegees: 6, nbZnieff: 3 },
}

/**
 * Cube statuts servi par `/statuts/` (story `backlog-cadre-statuts-b`) — le hook le transporte
 * BRUT, sans jamais appeler `construireRepartitionLr` : la composition vit au site de rendu.
 */
const statutsPayload = {
  especes: [
    { cd_ref: '999', cd_ref_sp: '999', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: true, znieff: false, annees: [{ an_obs: 2024, nb_obs: 3 }] },
  ],
}

function makeFetchMock() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString()
    // ⚠️ `/statuts` en tête : `s-t-a-t-u-t-s` ne contient PAS `/stats`, mais l'ordre est déjà
    // bon le jour où l'un des deux fragments bouge — le stub qui ment est le piège récurrent
    // de ce fichier (cf. `/stats` avant `/especes` ci-dessous).
    if (url.includes('/statuts')) return new Response(JSON.stringify(statutsPayload), { status: 200 })
    if (url.includes('/especes')) return new Response(JSON.stringify(especesPayload), { status: 200 })
    if (url.includes('/stats')) return new Response(JSON.stringify(statsPayload), { status: 200 })
    return new Response('not found', { status: 404 })
  })
}

/** URLs passées à `fetch` (1ᵉʳ argument), dans l'ordre d'appel. */
function calledUrls(mock: ReturnType<typeof makeFetchMock>): string[] {
  return mock.mock.calls.map((c) => (typeof c[0] === 'string' ? c[0] : String(c[0])))
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('useTaxonPanelData — identité nulle ⇒ état de repos', () => {
  it('ne fetch pas quand `rang` est null', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useTaxonPanelData(null, 10000))
    expect(result.current.loading).toBe(false)
    expect(result.current.kpi).toBeNull()
    expect(result.current.especes).toEqual([])
    expect(result.current.total).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ne fetch pas quand `cdRef` est null (tenant sans colonnes cd_ref_* au catalogue)', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useTaxonPanelData('classe', null))
    expect(result.current.loading).toBe(false)
    expect(result.current.errorKpi).toBeNull()
    expect(result.current.errorEspeces).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useTaxonPanelData — le PREMIER rendu ne ment pas (correctif de revue)', () => {
  it('`loading` est vrai DÈS le TOUT PREMIER rendu (celui qui précède l’effet)', () => {
    // ⚠️ Sans initialiseur paresseux, le paint qui précède l'effet rend
    // `{loading:false, especes:[], total:0}` ⇒ « Espèces de ce taxon (0) — aucune espèce
    // identifiée » pendant une frame. L'état vide est un MENSONGE, pas un délai : c'est
    // exactement ce que les squelettes existent pour éviter.
    //
    // ⚠️⚠️ On capture les états RENDU PAR RENDU, et on assert le PREMIER. Assert er
    // `result.current` après `renderHook` ne mordrait PAS : RTL enveloppe le montage dans un
    // `act()`, donc l'effet a déjà tourné et `loading` y vaut `true` même avec un
    // `useState(REPOS)`. Vérifié par mutation — l'assertion naïve restait verte.
    vi.stubGlobal('fetch', makeFetchMock())
    const rendus: boolean[] = []
    renderHook(() => {
      const s = useTaxonPanelData('classe', 12345)
      rendus.push(s.loading)
      return s
    })
    expect(rendus[0]).toBe(true)
  })

  it('un changement d’identité PURGE l’état SYNCHRONEMENT (pas d’Aves sous le titre Insecta)', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    type Props = { r: TaxonRangSupra; c: number }
    // ⚠️ On enregistre les **COMMITS**, pas les rendus. Un rendu dont l'état est ajusté pendant
    // le rendu est JETÉ par React avant d'atteindre le DOM — le compter ferait rougir la bonne
    // implémentation. Un `useEffect` sans deps ne s'exécute, lui, qu'après un commit réel :
    // c'est exactement « ce que l'utilisateur a pu voir ».
    const commits: Array<{ kpi: unknown; nbEspeces: number }> = []
    const { result, rerender } = renderHook(
      ({ r, c }: Props) => {
        const s = useTaxonPanelData(r, c)
        useEffect(() => { commits.push({ kpi: s.kpi, nbEspeces: s.especes.length }) })
        return s
      },
      { initialProps: { r: 'classe', c: 12345 } as Props }
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.kpi).toEqual(statsPayload.kpi)
    expect(result.current.especes).toHaveLength(1)

    // Ici l'identité change à CHAQUE clic de nœud (contrairement à `useFicheTaxonData`, dont
    // la page ne change pas d'identité sans remontage). Le rendu qui SUIT immédiatement le
    // changement porte déjà le nouveau nom à l'écran : s'il portait encore les anciens
    // chiffres et l'ancienne liste, le cadre afficherait « Insectes » au-dessus de 604 oiseaux.
    //
    // ⚠️ Assert er `result.current` après `rerender` ne mordrait PAS : RTL wrappe `rerender` dans
    // `act()`, donc l'effet a déjà purgé l'état quand la main revient — un reset relégué au seul
    // `useEffect` y paraîtrait identique. La différence est un COMMIT INTERMÉDIAIRE : sans reset
    // synchrone, React commit d'abord la nouvelle identité par-dessus les anciennes données
    // (c'est la frame que l'utilisateur voit), puis l'effet corrige. Vérifié par mutation.
    commits.length = 0
    rerender({ r: 'classe', c: 999 })
    expect(commits.every((c) => c.kpi === null && c.nbEspeces === 0)).toBe(true)
    expect(result.current.loading).toBe(true)
  })
})

describe('useTaxonPanelData — trois fetch parallèles, URLs exactes (AC-12e/AC-12f)', () => {
  it('appelle EXACTEMENT /stats/, /especes/ et /statuts/ (slash final, aucune query string)', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useTaxonPanelData('classe', 12345))

    await waitFor(() => expect(result.current.loading).toBe(false))
    await waitFor(() => expect(result.current.loadingStatuts).toBe(false))

    const urls = calledUrls(fetchMock)
    expect(urls).toHaveLength(3)
    expect(new Set(urls)).toEqual(
      new Set([
        '/api/taxons/classe/12345/stats/',
        '/api/taxons/classe/12345/especes/',
        '/api/taxons/classe/12345/statuts/',
      ])
    )
    // AC-12f — aucune query string, jamais : les routes taxon sont ABSOLUES.
    // ⛔ **AC8 de `backlog-cadre-statuts-b` pour `/statuts/` en particulier** : la route ACCEPTE
    // des paramètres géo/temporels (17-7), et c'est l'URL NUE qui la garde sur le chemin FROID
    // VM-first (`observatoire_taxon_especes`, ~70 ms sur Aves contre 739 ms en live). Un
    // paramètre ajouté « juste pour filtrer » change le plan d'exécution sans qu'aucun test de
    // rendu ne bronche — et dément la pastille « Non filtré » que le bloc affiche.
    for (const u of urls) expect(u).not.toContain('?')
  })

  /**
   * ⛔ **AC-12h vaut pour la LATENCE autant que pour l'erreur** (correctif de revue adverse,
   * 2026-08-06). La première version glissait `/statuts/` dans le `Promise.allSettled` des deux
   * routes préexistantes : les KPI **et** la liste d'espèces se mettaient donc à attendre la
   * route du bloc neuf — ~70 ms sur le chemin froid VM-first, mais **739 ms sur `Aves`** pour un
   * tenant sans `observatoire_taxon_especes`, c'est-à-dire précisément celui dont le bloc de
   * statuts ne rendra de toute façon rien (cube vide, INV-005). Aucun test ne pouvait le voir :
   * ils attendent tous la fin de TOUT.
   */
  it('AC-12h — KPI et liste d’espèces n’attendent PAS `/statuts/` (un `loading` par groupe)', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String(input)
      // `/statuts/` ne répond JAMAIS — la route lente, celle du bloc neuf.
      if (url.includes('/statuts')) return await new Promise<Response>(() => {})
      if (url.includes('/especes')) return new Response(JSON.stringify(especesPayload), { status: 200 })
      return new Response(JSON.stringify(statsPayload), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useTaxonPanelData('classe', 12345))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.kpi).toEqual(statsPayload.kpi)
    expect(result.current.especes).toEqual(especesPayload.especes)
    // …et le bloc de statuts, lui, est TOUJOURS en chargement : il est le seul à attendre.
    expect(result.current.loadingStatuts).toBe(true)
    expect(result.current.errorStatuts).toBeNull()
  })

  it('expose kpi / especes / total / cube statuts après résolution', async () => {
    vi.stubGlobal('fetch', makeFetchMock())
    const { result } = renderHook(() => useTaxonPanelData('classe', 12345))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.kpi).toEqual(statsPayload.kpi)
    expect(result.current.especes).toHaveLength(1)
    // `total` = `statutsAgreges.nbTotal` (le compteur du titre de la table), pas `especes.length`.
    expect(result.current.total).toBe(24)
    // ⛔ Le cube est transporté BRUT : `construireRepartitionLr` est une fonction de composition,
    // elle vit au site de rendu. L'appeler ici la rendrait invisible au site du bug.
    expect(result.current.statutsCube).toEqual(statutsPayload.especes)
    expect(result.current.errorKpi).toBeNull()
    expect(result.current.errorEspeces).toBeNull()
    expect(result.current.errorStatuts).toBeNull()
  })

  it('les trois fetch partent EN PARALLÈLE (les suivants sans attendre le premier)', async () => {
    let resolveStats: (r: Response) => void = () => {}
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/stats')) return new Promise<Response>((res) => { resolveStats = res })
      if (url.includes('/statuts')) return new Response(JSON.stringify(statutsPayload), { status: 200 })
      return new Response(JSON.stringify(especesPayload), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    renderHook(() => useTaxonPanelData('ordre', 777))

    // Les deux autres sont parties alors que `/stats` est toujours en vol ⇒ un seul
    // `allSettled`, pas une séquence.
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    resolveStats(new Response(JSON.stringify(statsPayload), { status: 200 }))
  })

  it('refetch quand l’identité (rang, cdRef) change, et PAS sur un re-render inerte', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    type Props = { r: TaxonRangSupra; c: number }
    const { result, rerender } = renderHook(
      ({ r, c }: Props) => useTaxonPanelData(r, c),
      { initialProps: { r: 'classe', c: 12345 } as Props }
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    // Trois routes par identité depuis `backlog-cadre-statuts-b` : le compte va par TRIPLETS.
    expect(fetchMock).toHaveBeenCalledTimes(3)

    rerender({ r: 'classe', c: 12345 })
    expect(fetchMock).toHaveBeenCalledTimes(3)

    rerender({ r: 'ordre', c: 999 })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(6))
    expect(calledUrls(fetchMock)).toContain('/api/taxons/ordre/999/stats/')
    expect(calledUrls(fetchMock)).toContain('/api/taxons/ordre/999/statuts/')
  })
})

describe('useTaxonPanelData — annulation et erreurs', () => {
  it('abort les requêtes en vol au démontage (bascule Tableau → autre repr)', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    const { unmount } = renderHook(() => useTaxonPanelData('classe', 12345))

    // ⚠️ On assert le SIGNAL RÉELLEMENT PASSÉ à `fetch`, pas un spy sur
    // `AbortController.prototype.abort`. Un spy de prototype est satisfait par n'importe quel
    // contrôleur du process (RTL, jsdom, un hook voisin) : remplacer `fetch(url, {signal})`
    // par `fetch(url)` tout en gardant `controller.abort()` au cleanup rendrait les requêtes
    // NON annulables et le test resterait vert. Ici, il rougit.
    const signaux = fetchMock.mock.calls.map(
      (c: unknown[]) => (c[1] as { signal?: AbortSignal } | undefined)?.signal
    )
    // ⚠️ **LES TROIS routes** (AC9) : un `fetch` ajouté sans son `signal` reste parfaitement
    // fonctionnel à l'écran et n'est simplement plus annulable — le cadre peindrait alors les
    // statuts du nœud précédent après un changement rapide de sélection.
    expect(signaux).toHaveLength(3)
    for (const s of signaux) {
      expect(s).toBeInstanceOf(AbortSignal)
      expect(s!.aborted).toBe(false)
    }

    unmount()
    for (const s of signaux) expect(s!.aborted).toBe(true)
  })

  it('les TROIS routes en panne ⇒ les trois drapeaux d’erreur, sans throw', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })))
    const { result } = renderHook(() => useTaxonPanelData('classe', 12345))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.errorKpi).toBeTruthy()
    expect(result.current.errorEspeces).toBeTruthy()
    expect(result.current.errorStatuts).toBeTruthy()
    expect(result.current.kpi).toBeNull()
    expect(result.current.especes).toEqual([])
    expect(result.current.total).toBe(0)
    expect(result.current.statutsCube).toEqual([])
  })

  // ⭐ Les deux tests ci-dessous sont les SEULS qui distinguent un `Promise.all` d'un
  // `allSettled` — c'est-à-dire le seul filet d'AC-12h (« message d'erreur BORNÉ au bloc
  // concerné »). Faire tomber les deux routes ensemble, comme le faisait le test unique
  // précédent, reste vert quel que soit le degré de granularité, y compris NUL.
  it('AC-12h — `/especes` en panne SEULE : les KPI arrivés sont CONSERVÉS', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/especes')) return new Response('boom', { status: 500 })
      return new Response(JSON.stringify(statsPayload), { status: 200 })
    }))
    const { result } = renderHook(() => useTaxonPanelData('classe', 12345))
    await waitFor(() => expect(result.current.loading).toBe(false))

    // Le cas RÉEL : `/especes/` retombe sur son fallback live et expire pendant que `/stats/`
    // a déjà répondu. Avec un `error` unique, le cadre affichait « Chiffres momentanément
    // indisponibles » AU-DESSUS de chiffres intacts — il mentait là où il prétend borner.
    expect(result.current.kpi).toEqual(statsPayload.kpi)
    expect(result.current.errorKpi).toBeNull()
    expect(result.current.errorEspeces).toBeTruthy()
    expect(result.current.especes).toEqual([])
  })

  it('AC-12h — `/stats` en panne SEULE : la liste d’espèces arrivée est CONSERVÉE', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/stats')) return new Response('boom', { status: 500 })
      return new Response(JSON.stringify(especesPayload), { status: 200 })
    }))
    const { result } = renderHook(() => useTaxonPanelData('classe', 12345))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.especes).toHaveLength(1)
    expect(result.current.total).toBe(24)
    expect(result.current.errorEspeces).toBeNull()
    expect(result.current.errorKpi).toBeTruthy()
    expect(result.current.kpi).toBeNull()
  })

  it('AC-12h — `/statuts` en panne SEULE : KPI et liste d’espèces INTACTS', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/statuts')) return new Response('boom', { status: 500 })
      if (url.includes('/especes')) return new Response(JSON.stringify(especesPayload), { status: 200 })
      return new Response(JSON.stringify(statsPayload), { status: 200 })
    }))
    const { result } = renderHook(() => useTaxonPanelData('classe', 12345))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.errorStatuts).toBeTruthy()
    expect(result.current.statutsCube).toEqual([])
    // Le bornage, dans l'autre sens : la panne du bloc statuts ne doit rien emporter.
    expect(result.current.kpi).toEqual(statsPayload.kpi)
    expect(result.current.errorKpi).toBeNull()
    expect(result.current.especes).toHaveLength(1)
    expect(result.current.errorEspeces).toBeNull()
  })

  it('AC11 — cube VIDE (instance mdv sans `v_bdc_status`) : `[]` et AUCUNE erreur', async () => {
    // ⚠️ La route rend `STATUTS_CUBE_VIDE` en **200** sur `42P01` (fallback gracieux
    // `PG_UNDEFINED`, INV-005) : c'est un état NOMINAL, pas une panne. L'allumer en rouge
    // afficherait « Statuts momentanément indisponibles » en permanence sur tout un tenant.
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/statuts')) return new Response(JSON.stringify({ especes: [] }), { status: 200 })
      if (url.includes('/especes')) return new Response(JSON.stringify(especesPayload), { status: 200 })
      return new Response(JSON.stringify(statsPayload), { status: 200 })
    }))
    const { result } = renderHook(() => useTaxonPanelData('classe', 12345))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.statutsCube).toEqual([])
    expect(result.current.errorStatuts).toBeNull()
  })

  it('un `statutsAgreges` absent du payload ne fait pas planter `total` (repli 0)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/especes')) return new Response(JSON.stringify({ especes: [] }), { status: 200 })
      return new Response(JSON.stringify(statsPayload), { status: 200 })
    }))
    const { result } = renderHook(() => useTaxonPanelData('classe', 12345))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.total).toBe(0)
    expect(result.current.especes).toEqual([])
  })
})

describe('useTaxonPanelData — garde statique : aucun store, aucun filtre (AC-12e/AC-12f)', () => {
  it('le module ne référence NI `useAppStore` NI `filters` NI `searchParams`', () => {
    const src = readFileSync(join(process.cwd(), 'src/hooks/useTaxonPanelData.ts'), 'utf8')
    // Strip des commentaires : le fichier DOIT documenter pourquoi il existe (D10) et cette
    // documentation nomme forcément le store et les filtres. Une garde qui punit sa propre
    // justification finit contournée — le grep porte sur le CODE seul.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
    // Témoins d'efficacité du strip (anti-tautologie) : le fichier EST commenté, et le code
    // garde son identifiant exporté.
    expect(src).toMatch(/\/\*|\/\//)
    expect(code).toContain('export function useTaxonPanelData')
    expect(code).not.toMatch(/useAppStore/)
    expect(code).not.toMatch(/filters/)
    expect(code).not.toMatch(/searchParams/)
  })
})
