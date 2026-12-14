// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-2-routes-api` (BAS-2) — **AC9 : les caches module.**
 *
 * Ils étaient trois : `statutsCache` (`csvLoader`) est parti avec la route `/api/data/statuts`,
 * sans appelant (story `backlog-revue-demo`, AC5).
 *
 * ## Le cas qui rend ce fichier nécessaire n'est PAS la première visite
 *
 * Au premier rendu, le provider publie avant le premier `fetch` (D3) : les caches se
 * remplissent déjà avec la bonne valeur. Le cas dangereux est le **changement de preview au sein
 * d'un même onglet**, que le producteur de liens de BAS-4 rendra ordinaire — et `orgName` y est
 * le plus exposé, son cache n'étant **jamais** invalidé.
 *
 * ## Deux régimes, et l'asymétrie est délibérée (D7)
 *
 * | Cache | Nature | Traitement |
 * |---|---|---|
 * | `orgName` | résultat, **jamais invalidé** | CONTOURNÉ sous preview |
 * | dédup catalogue (`useCatalogueEspeces`) | promesse **en vol**, libérée à la résolution | partage borné au preview d'émission |
 *
 * Le second n'est pas un cache de résultats : ses trois adhérents sont montés dans le même
 * rendu de la même page, donc sous la même valeur. Le contourner rendrait 3 × 398 Ko au lieu
 * d'un, sur `/especes`, pour fermer un cas que la frontière ferme déjà.
 *
 * ⚠️ **Chaque bloc vérifie AUSSI le comportement SANS preview** : le contournement ne doit rien
 * coûter aux 100 % de visiteurs qui n'en ont pas (AC10).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

/**
 * ⚠️ **La porte est importée DYNAMIQUEMENT, après `vi.resetModules()`.** Chaque bloc isole les
 * caches module en réinitialisant le graphe ; un import statique de `previewFetch` pointerait
 * alors sur une **autre instance** que celle que voient `orgName` et `csvLoader`, et la
 * publication n'atteindrait jamais le code sous test — la garde serait verte sans rien prouver.
 */
async function publier(valeur: string | null): Promise<void> {
  const { publierPreviewCourant } = await import('@/lib/previewFetch')
  publierPreviewCourant(valeur)
}

const A = 'eyJzZW8iOnsic2l0ZV90aXRsZSI6IkEifX0='
const B = 'eyJzZW8iOnsic2l0ZV90aXRsZSI6IkIifX0='

/**
 * ⚠️ Les attentes passent par `encodeURIComponent`, jamais par la charge brute : l'alphabet
 * base64 **standard** contient `+`, `/` et `=`, et dans une query string lue en
 * `application/x-www-form-urlencoded`, **`+` signifie ESPACE**. Une attente écrite sur la chaîne
 * nue passerait sur des charges jouets et mentirait sur les vraies.
 */
const enc = encodeURIComponent

const urls: string[] = []
let fetch0: typeof globalThis.fetch
let n = 0

beforeEach(() => {
  urls.length = 0
  n = 0
  fetch0 = globalThis.fetch
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    urls.push(String(input))
    n++
    return {
      ok: true,
      status: 200,
      json: async () => ({ siteTitle: `Observatoire ${n}`, listesRouges: [], statuts: [] }),
      text: async () => '',
      headers: new Headers(),
    } as unknown as Response
  }) as unknown as typeof globalThis.fetch
  vi.resetModules()
})

afterEach(async () => {
  globalThis.fetch = fetch0
  await publier(null)
})

describe('BAS-2 / AC9 · `orgName` — le cache le plus exposé (jamais invalidé)', () => {
  it('sans preview : le cache module se comporte EXACTEMENT comme avant (1 seul appel)', async () => {
    const { resolveOrgName } = await import('@/utils/orgName')
    const un = await resolveOrgName()
    const deux = await resolveOrgName()
    expect(urls).toEqual(['/api/site-info/'])
    expect(un).toBe(deux)
  })

  it('⛔ deux previews différents rendent DEUX résultats, et deux appels', async () => {
    const { resolveOrgName } = await import('@/utils/orgName')
    await publier(A)
    const sousA = await resolveOrgName()
    await publier(B)
    const sousB = await resolveOrgName()
    expect(urls).toEqual([`/api/site-info/?preview=${enc(A)}`, `/api/site-info/?preview=${enc(B)}`])
    expect(
      sousA,
      '⛔ Le prospect renomme son observatoire et le nom d’AVANT reste peint dans tous les ' +
        'exports de la session : le cache module a servi la réponse d’un autre preview.'
    ).not.toBe(sousB)
  })

  it('⚠️ un cache déjà CHAUD sans preview n’est jamais servi à une requête prévisualisée', async () => {
    const { resolveOrgName } = await import('@/utils/orgName')
    const froid = await resolveOrgName()
    await publier(A)
    const chaud = await resolveOrgName()
    expect(chaud).not.toBe(froid)
    expect(urls[1]).toBe(`/api/site-info/?preview=${enc(A)}`)
  })

  it('…et le cache sans preview n’est pas POLLUÉ par le passage sous preview', async () => {
    const { resolveOrgName } = await import('@/utils/orgName')
    const froid = await resolveOrgName()
    await publier(A)
    await resolveOrgName()
    await publier(null)
    expect(await resolveOrgName()).toBe(froid)
    expect(urls).toHaveLength(2) // le 3ᵉ appel a bien été servi par le cache d'origine
  })
})

describe('BAS-2 / AC9 · dédup catalogue — le partage s’arrête à la frontière du preview', () => {
  /**
   * ⚠️ Testé **par le hook**, pas par un export ouvert pour l'occasion : la propriété qui compte
   * est « deux montages concurrents de `/especes` », et c'est le montage qui la produit.
   *
   * ⛔ **Les deux montages doivent être SYNCHRONES l'un après l'autre.** La dédup ne porte que
   * sur la fenêtre où la requête est **en vol** (`sharedCatalogueRequest` est libéré dès que la
   * promesse se résout). Un `await` entre les deux laisse passer une microtâche, le `fetch`
   * mocké se résout, et le second montage repart de zéro : le test mesurerait alors l'absence
   * de dédup au lieu de sa présence, et rougirait sur du code correct.
   */
  async function harnais() {
    const { renderHook } = await import('@testing-library/react')
    const { useCatalogueEspeces } = await import('@/hooks/useCatalogueEspeces')
    return () => renderHook(() => useCatalogueEspeces())
  }

  it('sans preview : deux montages CONCURRENTS partagent une seule requête (dédup intacte)', async () => {
    const monter = await harnais()
    monter()
    monter()
    expect(urls).toEqual(['/api/especes/catalogue/'])
  })

  it('sous UN MÊME preview : la dédup vaut toujours (sinon 3 × 398 Ko sur `/especes`)', async () => {
    await publier(A)
    const monter = await harnais()
    monter()
    monter()
    expect(urls).toEqual([`/api/especes/catalogue/?preview=${enc(A)}`])
  })

  it('⛔ un changement de preview EN VOL n’adhère jamais à la requête en cours', async () => {
    const monter = await harnais()
    // ⛔ **La publication est SYNCHRONE ici, et c'est ce qui rend le test discriminant.** Le
    // helper `publier()` fait un `await import(...)` : placé ENTRE les deux montages, il laisse
    // passer assez de microtâches pour que le `fetch` mocké se résolve et que le `.finally()`
    // libère `sharedCatalogueRequest`. Le second montage repartait alors de zéro et produisait
    // deux URL **même sans la frontière** — sonde de mutation du 2026-09-04 : retirer les trois
    // lignes de `acquireCatalogueRequest` laissait ce fichier VERT. La porte est donc importée
    // AVANT, et les deux montages s'enchaînent sans une seule suspension.
    const { publierPreviewCourant } = await import('@/lib/previewFetch')
    publierPreviewCourant(A)
    monter()
    publierPreviewCourant(B)
    monter()
    expect(
      urls,
      '⛔ Le second montage a rejoint une requête émise sous UN AUTRE preview : il affichera le ' +
        'catalogue d’un réglage que le visiteur vient de quitter.'
    ).toEqual([
      `/api/especes/catalogue/?preview=${enc(A)}`,
      `/api/especes/catalogue/?preview=${enc(B)}`,
    ])
  })
})
