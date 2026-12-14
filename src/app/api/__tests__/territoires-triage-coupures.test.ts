// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-triage-coupures-routes-territoires` (B11) — **AC05, AC10, AC11 par le
 * COMPORTEMENT**, sur les quinze routes que la story trie.
 *
 * ## Ce que ce fichier prouve, et ce qu'il ne prouve PAS
 *
 * Il prouve qu'une coupure **sort réellement en `503` nommé** et qu'un `42P01` **reste un `500`**
 * — au bout de la route, réponse en main, et non par lecture du code.
 *
 * ⛔ Il ne prouve **pas** l'exhaustivité : une seizième route ajoutée demain ne serait pas
 * couverte par un test de rendu, et c'est exactement le mode d'échec que le dépôt a déjà payé.
 * L'exhaustivité est portée par la garde statique auto-découvrante
 * (`src/lib/__tests__/triageCoupuresRoutesCablage.test.ts`). ⚠️ Les deux dispositifs sont
 * complémentaires et ne se remplacent pas : la garde ne sait pas ce qu'une route RÉPOND, ce
 * fichier ne sait pas ce qu'on ajoutera.
 *
 * ⚠️ **Le tableau ci-dessous est néanmoins VÉRIFIÉ COMPLET** : un test compare ses clés au
 * contenu réel du répertoire. Une route ajoutée sans entrée fait rougir ce fichier aussi — ce
 * qui est le seul moyen de garder honnête un test qui porte une liste.
 *
 * ⚠️ **`importOriginal` obligatoire** : ces routes consultent le VRAI `motifCoupure` via
 * `@/lib/reponseCoupure`. Un mock nu de `@/lib/db` le remplacerait, et le classement deviendrait
 * tautologique — le piège est documenté en tête de `territoires.test.ts` et de `calendar.test.ts`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  return { ...reel, default: { query }, query, queryWithTimeout: query }
})
vi.mock('@/lib/adminConfigEffective', () => ({
  getAdminConfigForRequestFrais: vi.fn(async () => ({ seo: { data_provider: 'X' }, theme: {} })),
  getAdminConfigForRequest: vi.fn(async () => ({ seo: { data_provider: 'X' }, theme: {} })),
  requetePorteUnPreview: vi.fn(() => false),
}))
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: vi.fn(async () => ({ regnes: [] })),
  sqlFiltreRegne: () => ({ clause: '', params: [] }),
  sqlPerimetreRegne: () => ({ joins: '', clause: '', params: [] }),
}))

import pool from '@/lib/db'
const mockQuery = (pool as unknown as { query: ReturnType<typeof vi.fn> }).query

/**
 * Les quinze routes que B11 trie, avec la requête minimale qui atteint leur `try`.
 * ⛔ `points` et `calendar` en sont absentes **volontairement** : elles rendent un dégradé `200`,
 * pas un `503`, et sont couvertes par `territoires-degrade-volume.test.ts` (AC07/AC08).
 */
const ROUTES = [
  { nom: 'bbox', chemin: 'bbox', query: '?type=com&code=80001' },
  { nom: 'choropleth', chemin: 'choropleth', query: '?type=com' },
  { nom: 'funnel', chemin: 'funnel', query: '?type=com&code=80001' },
  { nom: 'geodata', chemin: 'geodata', query: '?type=com&code=80001' },
  { nom: 'pheno', chemin: 'pheno', query: '?type=com&code=80001' },
  { nom: 'pheno-annuel', chemin: 'pheno-annuel', query: '?type=com&code=80001' },
  { nom: 'stats', chemin: 'stats', query: '?type=com' },
  { nom: 'statuts', chemin: 'statuts', query: '?type=com&code=80001' },
  { nom: 'synthese', chemin: 'synthese', query: '?type=com&code=80001' },
  { nom: 'taxo-groups', chemin: 'taxo-groups', query: '?type=com' },
  { nom: 'taxonomie', chemin: 'taxonomie', query: '?type=com&code=80001' },
  // ⚠️ `badge` : son `catch` s'écrivait `catch {` SANS lier l'erreur — elle n'était même pas
  // DISPONIBLE pour être triée. Sa réponse d'erreur est du JSON alors que la route rend un PNG :
  // c'est la forme qu'elle avait déjà, B11 ne la change pas (D5).
  { nom: 'badge', chemin: 'badge', query: '?type=com&code=80001' },
  // ⚠️ `gpkg` : le `503 native-unavailable` de 14-11 reste EN TÊTE, le triage s'insère après.
  { nom: 'gpkg', chemin: 'gpkg', query: '?type=com&code=80001' },
  // ⚠️ Les tuiles de contours (backlog-contours-3) : la seule route dynamique du répertoire, appelée
  // avec ses `params` comme Next le fait. Son `42P01` n'est pas un 500 mais un 404 NOMMÉ
  // (`contours-absents`, D3-7) : le repli de la carte vers le chemin GeoJSON. Jamais un 503 non plus.
  { nom: 'tuiles', chemin: 'tuiles/[z]/[x]/[y]', query: '?type=com&v=0-1-r2', params: { z: '8', x: '129', y: '88' }, absente: 404 },
  { nom: 'tuiles/table', chemin: 'tuiles/table', query: '?type=com&v=0-1-r2', absente: 404 },
] as const satisfies ReadonlyArray<{
  nom: string
  chemin: string
  query: string
  params?: Record<string, string>
  absente?: number
}>

async function appeler(route: { chemin: string; query: string; params?: Record<string, string> }) {
  const mod = await import(`../territoires/${route.chemin}/route`)
  const p = route.params
  if (!p) return mod.GET(new Request(`http://localhost/api/territoires/${route.chemin}${route.query}`))
  const chemin = route.chemin.replace(/\[(\w+)\]/g, (_m: string, k: string) => p[k])
  return mod.GET(new Request(`http://localhost/api/territoires/${chemin}/${route.query}`), { params: Promise.resolve(p) })
}

/** Les quatre motifs, dans leur forme BRUTE (celle que `pg` lève avant tout baptême). */
const COUPURES = [
  { motif: 'pool', err: { message: 'timeout exceeded when trying to connect', code: undefined } },
  { motif: 'pool', err: { message: 'Connection terminated due to connection timeout', code: undefined } },
  { motif: 'client', err: { message: 'Query read timeout', code: undefined } },
  { motif: 'connexion', err: { message: 'Connection terminated unexpectedly', code: undefined } },
  { motif: 'serveur', err: { message: 'canceling statement due to statement timeout', code: '57014' } },
] as const

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('AC05 + AC02 — les 15 routes rendent un 503 NOMMÉ sur une coupure', () => {
  for (const route of ROUTES) {
    for (const { motif, err } of COUPURES) {
      it(`${route.nom} — « ${err.message} » ⇒ 503 reason=${motif}`, async () => {
        mockQuery.mockRejectedValue(Object.assign(new Error(err.message), { code: err.code }))
        const res = await appeler(route)
        expect(res.status).toBe(503)
        const body = await res.json()
        expect(body.reason).toBe(motif)
        // ⛔ `no-store` : un incident transitoire mis en cache fige un territoire en panne pour
        // une JOURNÉE, sur un CDN partagé — ces routes servent `s-maxage=86400` en succès.
        expect(res.headers.get('Cache-Control')).toBe('no-store')
        // ⛔ Et aucun `Retry-After` inventé (D6).
        expect(res.headers.get('Retry-After')).toBeNull()
      })
    }
  }
})

describe('AC10 — INV-005 est intact : un `42P01` reste un 500 sur les 15 routes (404 nommé pour les tuiles)', () => {
  // ⛔ C'est la classe d'erreur la plus PROCHE de celles qu'on trie. Sur une instance `mdv` dont
  // une VM manque par construction, rendre un 503 remplacerait un repli gracieux qui fonctionne
  // par une panne d'infrastructure inventée — et le tenant ne verrait plus jamais ses données.
  for (const route of ROUTES) {
    const attendu = 'absente' in route ? route.absente : 500
    it.each(['42P01', '42703'])(`${route.nom} — %s ⇒ ${attendu}, jamais 503`, async (code) => {
      mockQuery.mockRejectedValue(Object.assign(new Error('relation does not exist'), { code }))
      const res = await appeler(route)
      expect(res.status).toBe(attendu)
    })
  }
})

describe('AC11 — le journal nomme le motif ET la route', () => {
  it.each(ROUTES)('$nom écrit son propre nom et « FAMINE DU POOL »', async (route) => {
    const journal: string[] = []
    ;(console.error as unknown as ReturnType<typeof vi.fn>).mockImplementation((...a: unknown[]) => {
      journal.push(a.join(' '))
    })
    mockQuery.mockRejectedValue(
      Object.assign(new Error('timeout exceeded when trying to connect'), { code: undefined }),
    )
    await appeler(route)
    const tout = journal.join('\n')
    expect(tout).toContain('FAMINE DU POOL')
    expect(tout).toContain(`[territoires/${route.nom}]`)
  })
})

describe('⛔ le tableau de ce fichier est VÉRIFIÉ COMPLET contre le répertoire réel', () => {
  it('toute route de `src/app/api/territoires/` est soit testée ici, soit nommément exclue', () => {
    // Sans ce test, une seizième route serait ajoutée et ce fichier resterait vert en ne
    // prouvant rien à son sujet. Un test qui porte une LISTE doit prouver que sa liste est à jour.
    const racine = path.resolve(__dirname, '..', 'territoires')
    const trouvees: string[] = []
    const marche = (dir: string, prefixe = '') => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) marche(path.join(dir, e.name), prefixe ? `${prefixe}/${e.name}` : e.name)
        else if (e.name === 'route.ts' && prefixe) trouvees.push(prefixe)
      }
    }
    marche(racine)
    // Les routes à réponse DÉGRADÉE, couvertes ailleurs — exclusion NOMMÉE, pas un oubli.
    // ⚠️ `mailles` (story B12b) les rejoint pour la MÊME raison que `points`, et c'est un choix
    // de produit, pas une commodité : une carte qui disparaît sans un mot est le pire des trois
    // états de dégradation (A5). Elle rend donc la même `FeatureCollection` vide mais NOMMÉE,
    // avec son marqueur `degrade`, que le même encart explique à l'écran. Son triage de coupure
    // est vérifié par `src/app/api/__tests__/territoires-mailles.test.ts`.
    const HORS_PERIMETRE = ['points', 'calendar', 'mailles']
    const attendues = trouvees.filter((r) => !HORS_PERIMETRE.includes(r)).sort()
    expect(attendues).toEqual(ROUTES.map((r) => r.chemin).sort())
  })
})
