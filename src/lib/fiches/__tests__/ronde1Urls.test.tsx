// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * B7 — AC06 / AC07 : **une seule vérité d'URL par route de la ronde 1**.
 *
 * ⛔ **Ce fichier ne compare PAS deux littéraux, il compare l'ANNONÇABLE à l'ÉMIS.**
 * Les chaînes que ce test tient pour vraies ne sont pas recopiées ici : elles sont lues
 * dans `ronde1Urls.ts` d'un côté, et **observées dans le `fetch` du hook** de l'autre.
 * Un test qui recopierait les six chemins resterait vert le jour où un chemin change des
 * deux côtés… et aussi le jour où il ne change que d'un seul, puisqu'il ne regarderait
 * ni l'un ni l'autre. C'est la même leçon que le registre d'invariants énonce sur les
 * whitelists : « ne jamais prouver par un grep du littéral ».
 *
 * ⚠️ **Le mode d'échec que ce test existe pour tuer est MUET** : si l'annonceur vise une
 * URL qui diffère d'un caractère de celle que le hook demande, le navigateur télécharge
 * **deux fois** — l'annonce inutilisée, puis la requête réelle. Sur `territoires/`, c'est
 * 544 Ko de surcoût net, et la page reste parfaitement fonctionnelle.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { ronde1UrlsEspece, ronde1UrlsTaxon, ronde1Urls } from '../ronde1Urls'
import { useFicheEspeceData } from '@/hooks/useFicheEspeceData'
import { useFicheTaxonData } from '@/hooks/useFicheTaxonData'

const CD_REF = 4619
const RANG = 'phylum' as const

/** Réponses minimales : le test regarde les URL DEMANDÉES, jamais les payloads. */
function mockFetchCapturant(urls: string[]) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString()
    urls.push(url)
    if (url.includes('/identite/')) {
      return new Response(JSON.stringify({ cd_ref: CD_REF, nom_valide: 'X' }), { status: 200 })
    }
    if (url.includes('/territoires/')) return new Response(JSON.stringify({ rows: [] }), { status: 200 })
    if (url.includes('/especes/') && url.includes('/api/taxons/')) {
      return new Response(JSON.stringify({ especes: [], statutsAgreges: null }), { status: 200 })
    }
    if (url.includes('/stats/')) {
      return new Response(
        JSON.stringify({ kpi: { nb_obs: 1200, nb_especes: 3, an_min: 2000, an_max: 2025, nb_zones: 2 }, pheno: [] }),
        { status: 200 },
      )
    }
    return new Response('{}', { status: 200 })
  })
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('B7 / AC06 — le producteur d’URL et les hooks n’ont qu’une seule vérité', () => {
  it('ESPÈCE : les 3 URL annoncées sont EXACTEMENT celles que le hook demande', async () => {
    const vues: string[] = []
    vi.stubGlobal('fetch', mockFetchCapturant(vues))

    const { result } = renderHook(() => useFicheEspeceData(CD_REF))
    await waitFor(() => expect(result.current.loading).toBe(false))

    const attendues = ronde1Urls('espece', null, CD_REF)
    for (const url of attendues) {
      // ⛔ Égalité STRICTE de chaîne, jamais `toContain` : c'est le slash final et
      // l'absence de query string qui décident du double téléchargement.
      expect(vues, `la ronde 1 espèce doit demander exactement « ${url} »`).toContain(url)
    }
    expect(attendues).toHaveLength(3)
  })

  it('TAXON : les 3 URL annoncées sont EXACTEMENT celles que le hook demande', async () => {
    const vues: string[] = []
    vi.stubGlobal('fetch', mockFetchCapturant(vues))

    const { result } = renderHook(() => useFicheTaxonData(RANG, CD_REF))
    await waitFor(() => expect(result.current.loading).toBe(false))

    const attendues = ronde1Urls('taxon', RANG, CD_REF)
    for (const url of attendues) {
      expect(vues, `la ronde 1 taxon doit demander exactement « ${url} »`).toContain(url)
    }
    expect(attendues).toHaveLength(3)
  })
})

describe('B7 / AC07 — la forme des URL est un contrat, pas un style', () => {
  const toutes = [...ronde1Urls('espece', null, CD_REF), ...ronde1Urls('taxon', RANG, CD_REF)]

  it('toutes finissent par un slash (anti-308, `trailingSlash: true`)', () => {
    for (const u of toutes) expect(u.endsWith('/'), `sans slash final : ${u}`).toBe(true)
  })

  it('aucune ne porte de query string — surtout pas `preview`', () => {
    // ⛔ La décoration du preview appartient à `avecPreviewFetch`, au point d'ÉMISSION.
    // L'annonceur, lui, s'abstient sous preview (D5) : poser le paramètre ici mettrait la
    // décision dans le mauvais module, et produirait sous preview les DEUX téléchargements
    // que toute la story existe pour éviter.
    for (const u of toutes) expect(u.includes('?'), `porte une query string : ${u}`).toBe(false)
  })

  it('toutes visent `/api/`, et aucune n’est absolue', () => {
    for (const u of toutes) {
      expect(u.startsWith('/api/'), `hors /api/ : ${u}`).toBe(true)
      expect(/^https?:/.test(u), `URL absolue : ${u}`).toBe(false)
    }
  })

  it('les deux surfaces n’exposent aucune route en commun sur un même cd_ref', () => {
    const e = new Set(ronde1Urls('espece', null, CD_REF))
    for (const u of ronde1Urls('taxon', RANG, CD_REF)) expect(e.has(u)).toBe(false)
  })

  it('les accesseurs nommés et la liste à plat s’accordent', () => {
    const e = ronde1UrlsEspece(CD_REF)
    expect(ronde1Urls('espece', null, CD_REF)).toEqual([e.identite, e.stats, e.territoires])
    const t = ronde1UrlsTaxon(RANG, CD_REF)
    expect(ronde1Urls('taxon', RANG, CD_REF)).toEqual([t.stats, t.especes, t.territoires])
  })
})
