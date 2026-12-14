// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-04b` — AC7 : **une route qui lit le périmètre de règnes ne dépose jamais une
 * réponse prévisualisée dans un cache partagé.** Un test par route.
 *
 * Le périmètre de règnes est prévisualisable : sous un lien qui retire un règne, un taxon de ce
 * règne devient INTROUVABLE et la route rend un payload VIDE. Avec `s-maxage=86400` et un
 * `netlify-vary` qui ne liste pas `preview`, ce vide partirait au CDN pour tous les visiteurs
 * pendant 24 h. Le chemin exercé ici pour les routes taxon est donc précisément celui-là :
 * `getTaxonLbNom` rend `null` (taxon hors périmètre), la route sort par sa réponse vide.
 *
 * Pour chaque route : sous preview ⇒ `private, no-store` ; sans preview ⇒ l'en-tête habituel
 * (`s-maxage`). Pour les routes à ETag : sous preview, un `If-None-Match` qui correspond ne rend
 * jamais 304 (le navigateur garderait sinon la réponse d'un autre périmètre).
 *
 * La garde statique `previewCacheCablage.test.ts` vérifie que le gate est ÉCRIT ; ce fichier
 * vérifie qu'il est PRIS sur le chemin qui fuit.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const etat = { preview: false, perimetreDuLien: true, lbNom: null as string | null }

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => etat.preview,
  getPerimetrePrevisualise: async () => (etat.preview && etat.perimetreDuLien ? { regnes: ['Plantae'] } : null),
}))
vi.mock('@/lib/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/db')>()),
  default: { query: vi.fn(async () => ({ rows: [] })) },
  queryWithTimeout: vi.fn(async () => ({ rows: [] })),
}))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: vi.fn() }))
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn(async () => []) }))
vi.mock('@/lib/statutsConfigServer', () => ({ getListeLrPreferee: vi.fn(async () => null) }))
vi.mock('@/lib/especeServerData', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/especeServerData')>()),
  // Par défaut, taxon hors du périmètre prévisualisé : le chemin qui fuit.
  getTaxonLbNom: vi.fn(async () => etat.lbNom),
}))
vi.mock('@/lib/perimetreRegnes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/perimetreRegnes')>()),
  getPerimetreRegnes: async (apercu?: { regnes: string[] } | null) => apercu ?? { regnes: [] },
}))

import { GET as taxonEnfants } from '../taxons/[rang]/[cd_ref]/enfants/route'
import { GET as taxonJournalier, POST as taxonJournalierSet } from '../taxons/[rang]/[cd_ref]/journalier/route'
import { GET as taxonMailles } from '../taxons/[rang]/[cd_ref]/mailles/route'
import { GET as taxonPoints } from '../taxons/[rang]/[cd_ref]/points/route'
import { GET as taxonStructure } from '../taxons/[rang]/[cd_ref]/structure/route'
import { GET as taxonTerritoires } from '../taxons/[rang]/[cd_ref]/territoires/route'
import { GET as taxonEspeces } from '../taxons/[rang]/[cd_ref]/especes/route'
import { GET as taxonObsFiltrables } from '../taxons/[rang]/[cd_ref]/observations-filtrables/route'
import { GET as taxonStats } from '../taxons/[rang]/[cd_ref]/stats/route'
import { GET as taxonStatuts } from '../taxons/[rang]/[cd_ref]/statuts/route'
import { GET as taxonObsDistinctes } from '../taxons/[rang]/[cd_ref]/obs-distinctes/route'
import { GET as especeJournalier } from '../especes/[cd_ref]/journalier/route'
import { GET as especeObservations } from '../especes/[cd_ref]/observations/route'
import { GET as especePoints } from '../especes/[cd_ref]/points/route'
import { GET as especeTerritoires } from '../especes/[cd_ref]/territoires/route'
import { GET as especeMailles } from '../especes/[cd_ref]/mailles/route'
import { GET as territoireCalendar } from '../territoires/calendar/route'
import { GET as territoirePoints } from '../territoires/points/route'
import { GET as territoireMailles } from '../territoires/mailles/route'

const PRIVE = 'private, no-store, max-age=0, must-revalidate'

type Appel = (req: Request) => Promise<Response>

const taxon = (h: (r: Request, c: { params: Promise<{ rang: string; cd_ref: string }> }) => Promise<Response>): Appel =>
  (req) => h(req, { params: Promise.resolve({ rang: 'famille', cd_ref: '186233' }) })
const espece = (h: (r: Request, c: { params: Promise<{ cd_ref: string }> }) => Promise<Response>): Appel =>
  (req) => h(req, { params: Promise.resolve({ cd_ref: '60630' }) })
const territoire = (h: (r: Request) => Promise<Response>): Appel => (req) => h(req)

const ROUTES: Array<[string, string, Appel, RequestInit?]> = [
  ['taxons/enfants', '/api/taxons/famille/186233/enfants', taxon(taxonEnfants)],
  ['taxons/journalier (GET)', '/api/taxons/famille/186233/journalier', taxon(taxonJournalier)],
  [
    'taxons/journalier (POST)',
    '/api/taxons/famille/186233/journalier',
    taxon(taxonJournalierSet),
    { method: 'POST', body: JSON.stringify({ cdRefs: [1, 2] }), headers: { 'content-type': 'application/json' } },
  ],
  ['taxons/mailles', '/api/taxons/famille/186233/mailles', taxon(taxonMailles)],
  ['taxons/points', '/api/taxons/famille/186233/points', taxon(taxonPoints)],
  ['taxons/structure', '/api/taxons/famille/186233/structure', taxon(taxonStructure)],
  ['taxons/territoires', '/api/taxons/famille/186233/territoires', taxon(taxonTerritoires)],
  ['taxons/especes', '/api/taxons/famille/186233/especes', taxon(taxonEspeces)],
  ['taxons/observations-filtrables', '/api/taxons/famille/186233/observations-filtrables', taxon(taxonObsFiltrables)],
  ['taxons/stats', '/api/taxons/famille/186233/stats', taxon(taxonStats)],
  ['taxons/statuts', '/api/taxons/famille/186233/statuts', taxon(taxonStatuts)],
  ['taxons/obs-distinctes', '/api/taxons/famille/186233/obs-distinctes', taxon(taxonObsDistinctes)],
  ['especes/journalier', '/api/especes/60630/journalier', espece(especeJournalier)],
  ['especes/observations', '/api/especes/60630/observations', espece(especeObservations)],
  ['especes/points', '/api/especes/60630/points', espece(especePoints)],
  ['especes/territoires', '/api/especes/60630/territoires', espece(especeTerritoires)],
  ['especes/mailles', '/api/especes/60630/mailles', espece(especeMailles)],
  ['territoires/calendar', '/api/territoires/calendar?type=com&code=80021', territoire(territoireCalendar)],
  ['territoires/points', '/api/territoires/points?type=com&code=80021', territoire(territoirePoints)],
  ['territoires/mailles', '/api/territoires/mailles?type=com&code=80021', territoire(territoireMailles)],
]

const requete = (chemin: string, init?: RequestInit, extra?: Record<string, string>) =>
  new Request(`http://localhost${chemin}`, {
    ...init,
    headers: { ...(init?.headers as Record<string, string> | undefined), ...extra },
  })

beforeEach(() => {
  etat.preview = false
  etat.perimetreDuLien = true
  etat.lbNom = null
})

describe('backlog-admin-04b / AC7 — en-têtes de cache sous preview, route par route', () => {
  it.each(ROUTES)('%s : en-tête habituel sans preview, `private, no-store` sous preview', async (_nom, chemin, appel, init) => {
    etat.preview = false
    const sans = await appel(requete(chemin, init))
    expect(sans.status).toBe(200)
    expect(sans.headers.get('Cache-Control')).toMatch(/s-maxage/)

    etat.preview = true
    const sous = await appel(requete(chemin, init))
    expect(sous.status).toBe(200)
    expect(sous.headers.get('Cache-Control')).toBe(PRIVE)
    expect(sous.headers.get('ETag')).toBeNull()
  })
})

describe('backlog-admin-04b / AC7 — le 304 est neutralisé sous preview (routes de mailles)', () => {
  // ⚠️ Le lien porte un preview SANS périmètre : l'ETag calculé est alors le même avec et sans
  // preview, et seul le gate empêche le 304. C'est le cas qui mord : un `If-None-Match` obtenu hors
  // preview, rejoué sous preview, ne doit pas faire resservir au navigateur sa réponse d'avant.
  const MAILLES: Array<[string, string, Appel]> = [
    ['territoires/mailles', '/api/territoires/mailles?type=com&code=80021', territoire(territoireMailles)],
    ['taxons/mailles', '/api/taxons/famille/186233/mailles', taxon(taxonMailles)],
    ['especes/mailles', '/api/especes/60630/mailles', espece(especeMailles)],
  ]

  it.each(MAILLES)('%s : `If-None-Match` correspondant ⇒ 304 sans preview, 200 privé sous preview', async (_nom, chemin, appel) => {
    etat.lbNom = 'Mustelidae'
    etat.perimetreDuLien = false
    const premiere = await appel(requete(chemin))
    const etag = premiere.headers.get('ETag')
    expect(etag).toBeTruthy()

    expect((await appel(requete(chemin, undefined, { 'if-none-match': etag! }))).status).toBe(304)

    etat.preview = true
    const sous = await appel(requete(chemin, undefined, { 'if-none-match': etag! }))
    expect(sous.status).toBe(200)
    expect(sous.headers.get('Cache-Control')).toBe(PRIVE)
    expect(sous.headers.get('ETag')).toBeNull()
  })
})
