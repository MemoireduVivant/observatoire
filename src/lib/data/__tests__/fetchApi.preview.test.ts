// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-2-routes-api` (BAS-2) — **AC4 + AC10 : les URL réellement
 * passées à `fetch`, mesurées, pas raisonnées.**
 *
 * ⚠️ **AC10 est le critère qui protège 100 % des visiteurs de TOUS les tenants**, et il ne se
 * démontre pas par lecture : un tenant payant ne pose pas `SANDBOX_ADMIN_ENABLED`, donc le
 * provider publie `null`, donc **aucune URL d'appel ne doit bouger d'un caractère**. Ce fichier
 * espionne le `fetch` global et compare les chaînes.
 *
 * Il couvre les **trois familles** de l'inventaire (G1) en un seul harnais, parce que c'est la
 * combinaison qui a du sens : le contrat est « la porte est unique », pas « chaque appelant a
 * pensé à décorer ».
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
// B4 — le catalogue est encodé par la fonction RÉELLE du serveur (cf. `reponseVide`).
import { encoderCatalogue } from '@/lib/especes/catalogueCompact'
import { publierPreviewCourant } from '@/lib/previewFetch'

const CHARGE = 'eyJ0aGVtZSI6e319'

const urls: string[] = []
let fetch0: typeof globalThis.fetch

/**
 * ⚠️ **Le corps dépend de la ROUTE depuis la story B4.** Ce test ne mesure que la FORME DES
 * URL, mais `loadCatalogueEspeces` décode désormais la réponse du catalogue (forme compacte
 * `{ v, sp, l, e }`) et **échoue bruyamment** sur un corps inconnu — délibérément : un
 * décodeur qui rendrait `[]` en silence viderait `/especes` sans rien dire. On sert donc au
 * catalogue le résultat de l'encodeur RÉEL, jamais une forme littérale (même discipline D6
 * que la fixture E2E). ⛔ Ne PAS « réparer » ce test en avalant l'exception : le corps servi
 * deviendrait faux sans que rien ne le dise.
 */
function reponseVide(url: string): Response {
  const corps = url.includes('/api/especes/catalogue') ? encoderCatalogue([]) : {}
  return {
    ok: true,
    status: 200,
    json: async () => corps,
    text: async () => '',
    headers: new Headers(),
  } as unknown as Response
}

beforeEach(() => {
  urls.length = 0
  fetch0 = globalThis.fetch
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    urls.push(String(input))
    return reponseVide(String(input))
  }) as unknown as typeof globalThis.fetch
  publierPreviewCourant(null)
})

afterEach(() => {
  globalThis.fetch = fetch0
  publierPreviewCourant(null)
})

/**
 * Un échantillon des 3 familles : F1 (les deux hubs), F2 (un hook), F3 (un utilitaire). Le chargeur
 * GeoJSON des communes qui représentait F3 est retiré (story `backlog-contours-7-retrait`) : le
 * contour d'une zone (`chargerContourZone`, lu par la page territoire et par `mapCapture`) le remplace.
 */
async function appelsDesTroisFamilles(): Promise<void> {
  const { fetchApi, fetchSilent } = await import('@/lib/data/_fetchApi')
  const { loadCatalogueEspeces, loadCommunesStats } = await import('@/utils/csvLoader')
  const { chargerContourZone } = await import('@/lib/data/tableContours')

  await fetchApi('/api/site-info/')
  await fetchSilent('/api/territoires/gpkg/?type=com&code=80021')
  await loadCatalogueEspeces()
  await loadCommunesStats()
  // Le corps servi par le mock n'est pas une table : le chargeur le dit une fois, et rend `null`.
  const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
  await chargerContourZone('com', '80021')
  erreur.mockRestore()
}

describe('BAS-2 / AC10 — sans preview, les URL sont INCHANGÉES, caractère pour caractère', () => {
  it('les 5 appels des 3 familles sortent exactement comme avant la story', async () => {
    await appelsDesTroisFamilles()
    expect(urls).toEqual([
      '/api/site-info/',
      '/api/territoires/gpkg/?type=com&code=80021',
      '/api/especes/catalogue/',
      '/api/communes/stats/',
      '/api/territoires/tuiles/table/?type=com&code=80021',
    ])
    expect(
      urls.some((u) => u.includes('preview')),
      '⛔ Une URL d’API décorée sur un tenant qui n’a pas posé le flag fragmente son cache ' +
        'navigateur, pour un paramètre que le serveur ignore.'
    ).toBe(false)
  })
})

describe('BAS-2 / AC4 — avec un preview publié, les 3 familles le portent', () => {
  it('chaque URL reçoit le paramètre, en `?` ou en `&` selon sa query', async () => {
    publierPreviewCourant(CHARGE)
    await appelsDesTroisFamilles()
    expect(urls).toEqual([
      `/api/site-info/?preview=${CHARGE}`,
      `/api/territoires/gpkg/?type=com&code=80021&preview=${CHARGE}`,
      `/api/especes/catalogue/?preview=${CHARGE}`,
      `/api/communes/stats/?preview=${CHARGE}`,
      `/api/territoires/tuiles/table/?type=com&code=80021&preview=${CHARGE}`,
    ])
  })

  it('⛔ la branche `/api/admin/` reste NUE, même avec un preview publié (D13)', async () => {
    publierPreviewCourant(CHARGE)
    const { fetchApi } = await import('@/lib/data/_fetchApi')
    // Le hub est commun : c'est `avecPreview` qui refuse le préfixe, pas l'appelant. La raison
    // qui compte n'est pas « le header est effacé » mais `redirectToLoginOn401`, qui ferait
    // voyager le paramètre dans un `callbackUrl` construit depuis l'URL courante.
    await fetchApi('/api/admin/config/')
    expect(urls).toEqual(['/api/admin/config/'])
  })
})
