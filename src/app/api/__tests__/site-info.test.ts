// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — `GET /api/site-info` (route PUBLIQUE, sans auth).
 *
 * Story `backlog-exposition-partage-public`, AC4.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │  POURQUOI CE FICHIER EXISTE — ET POURQUOI IL N'Y A PAS DE `catch` EN FACE │
 * └──────────────────────────────────────────────────────────────────────────┘
 * La story partait du constat « 6 routes sur 68 n'ont aucun `catch` », dont deux publiques
 * (`site-info`, `choropleth-ui`), et prescrivait d'y poser un `try/catch` + repli.
 *
 * ⚠️ **La prémisse est FAUSSE, et la mesure l'a montrée avant qu'une ligne de production ne soit
 * écrite.** L'unique appel DB de cette route passe par `getAdminConfig`, qui porte DÉJÀ son
 * `try/catch` (`src/lib/adminConfig.ts`, ~l.712) et rend `DEFAULT_ADMIN_CONFIG` sur toute erreur —
 * `42P01` compris. La route ne peut donc pas rendre 500 sur une instance non seedée. Y ajouter un
 * `catch` aurait été un geste **décoratif** : du code qui ne s'exécute jamais, sur un chemin
 * public, donnant l'impression que quelque chose a été durci.
 *
 * Ce qui manquait n'était pas la garde : c'était **la preuve**. `choropleth-ui` avait la sienne
 * (`choropleth-ui.test.ts` — « défaut permissif si la DB est indisponible ») ; `site-info` n'avait
 * AUCUN test. Sa propriété de fail-open était donc **héritée et non contractualisée** : retirer le
 * `catch` de `getAdminConfig` (ou remplacer l'appel ici) aurait cassé une route publique sans
 * qu'une seule assertion ne rougisse. C'est exactement la classe d'échec muet que ce dépôt
 * instrumente ailleurs.
 *
 * ⚠️ **Le 3ᵉ test est un contrôle ANTI-TAUTOLOGIE.** Un test écrit après coup sur un comportement
 * déjà correct passe au vert le premier jour — et personne ne saura jamais s'il *pouvait* rougir.
 * Le cas « la dépendance jette pour de bon » prouve que ces assertions mordent : si le fail-open
 * disparaissait en amont, ce fichier le dirait. Même discipline que `check-inv-mutation.ts`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// Story BAS-1 — la route lit désormais la configuration par la PORTE UNIQUE
// (`getAdminConfigForRequest`), qui appelle `headers()`. Sous Vitest il n'existe aucun
// contexte de requête : Next lève, et c'est DÉLIBÉRÉ côté production (le `DynamicServerError`
// doit remonter, cf. `adminConfigEffective.ts`). On rebranche donc la porte sur la lecture que
// cette route faisait déjà — le chemin exercé ici est identique à celui d'avant.
vi.mock('@/lib/adminConfigEffective', async () => ({
  getAdminConfigForRequest: async () =>
    (await import('@/lib/adminConfig')).getAdminConfigCached(),
}))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
// `unstable_cache` en passthrough — même stub que `choropleth-ui.test.ts`, pour que l'appel
// traverse réellement `getAdminConfig` (donc son catch) au lieu d'être servi par un cache.
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

import pool from '@/lib/db'
import { GET } from '../site-info/route'

const mockQuery = vi.mocked(pool.query)

/** Erreur PostgreSQL « relation inexistante » — la forme réelle d'une instance non seedée. */
function undefinedTableError(relation: string): Error & { code: string } {
  const err = new Error(`relation "${relation}" does not exist`) as Error & { code: string }
  err.code = '42P01' // PG_UNDEFINED
  return err
}

beforeEach(() => mockQuery.mockReset())

describe('GET /api/site-info — route publique', () => {
  it('sert les champs attendus quand la table admin_config répond', async () => {
    // ⚠️ `as never` : `vi.mocked(pool.query)` résout sur une surcharge `pg` dont le paramètre
    // est `void` — c'est la source des ~279 erreurs « fixtures dérivées » que le cliquet
    // `typecheck:tests` vient d'exposer (baseline 400, story `backlog-exposition-partage-public`
    // AC0). Cette story installe la mesure ; elle ne doit pas la dégrader en ajoutant la 401ᵉ.
    // Correctif réel = helper `qr()` typé, population B de `backlog-typage-tests-cliquet`.
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'seo', value: { title: 'Observatoire du Couesnon' }, updated_at: null }],
    } as never)

    const res = await GET()
    expect(res.status).toBe(200)

    const body = await res.json()
    expect(body.siteTitle).toBe('Observatoire du Couesnon')
    // Contrat de forme : ces six clés sont consommées par l'export PDF. Une clé absente y
    // produirait un `undefined` silencieux dans le document généré, pas une erreur.
    expect(Object.keys(body).sort()).toEqual(
      ['accentColor', 'citationAuthor', 'dataProvider', 'logo', 'siteSubtitle', 'siteTitle'].sort(),
    )
  })

  // ───────────────────────────────────────────────────────────────────────────
  //  AC4 — LE CAS QUI COMPTE : instance `mdv` non seedée (Couesnon, AuRA).
  //  `admin_config` absente ⇒ 42P01. Une 500 ici casserait l'export PDF d'un tenant
  //  payant sans qu'aucun log applicatif ne le dise (INV-005, même famille).
  // ───────────────────────────────────────────────────────────────────────────
  it('42P01 (table admin_config absente) ⇒ 200 avec les défauts, JAMAIS 500', async () => {
    mockQuery.mockRejectedValueOnce(undefinedTableError('mdv.admin_config'))

    const res = await GET()
    expect(res.status).toBe(200)

    const body = await res.json()
    // Défauts de `DEFAULT_ADMIN_CONFIG` + replis inline de la route (`||`).
    expect(body.accentColor).toBe('#a76528')
    expect(body.siteTitle).toBe('Mon Observatoire')
    expect(body.dataProvider).toBe('GeoNature')
    expect(body.logo).toBeDefined()
  })

  it('DB injoignable (pas 42P01, panne réseau / tunnel SSH coupé) ⇒ 200 avec les défauts', async () => {
    mockQuery.mockRejectedValueOnce(new Error('connect ETIMEDOUT'))

    const res = await GET()
    expect(res.status).toBe(200)
    expect((await res.json()).siteTitle).toBe('Mon Observatoire')
  })

  // ───────────────────────────────────────────────────────────────────────────
  //  ANTI-TAUTOLOGIE — ces assertions PEUVENT-ELLES rougir ?
  //
  //  Les deux cas ci-dessus passent au vert sans qu'aucune ligne de production n'ait été
  //  écrite : le fail-open est hérité de `getAdminConfig`. Un test qui n'a jamais pu
  //  échouer ne prouve rien. Celui-ci simule la disparition de ce fail-open en amont et
  //  exige que la route se comporte alors DIFFÉREMMENT — ce qui établit que les deux cas
  //  précédents mesurent bien quelque chose.
  // ───────────────────────────────────────────────────────────────────────────
  it("ANTI-TAUTOLOGIE — si le fail-open amont disparaissait, la route ne serait plus protégée", async () => {
    vi.resetModules()
    vi.doMock('@/lib/adminConfig', () => ({
      // Sosie SANS catch : c'est l'état du monde si quelqu'un retirait le `try/catch` de
      // `getAdminConfig`, ou remplaçait ici l'appel par une lecture directe du pool.
      getAdminConfigCached: async () => {
        throw undefinedTableError('mdv.admin_config')
      },
    }))

    const { GET: GET_SANS_FAILOPEN } = await import('../site-info/route')
    await expect(GET_SANS_FAILOPEN()).rejects.toThrow(/does not exist/)

    vi.doUnmock('@/lib/adminConfig')
    vi.resetModules()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
//  Story backlog-admin-16, AC6 : UN défaut pour la source des observations.
//  La route repliait sur la chaîne recopiée `'GeoNature'` : la constante du produit
//  (`GENERIC_DATA_PROVIDER`) est remplacée par un sosie, la route doit la suivre.
// ─────────────────────────────────────────────────────────────────────────────
describe('GET /api/site-info : repli de `dataProvider` (story backlog-admin-16, AC6)', () => {
  it('une source vide replie sur `GENERIC_DATA_PROVIDER`, pas sur une chaîne recopiée', async () => {
    vi.resetModules()
    vi.doMock('@/lib/productIdentity', async (importOriginal) => ({
      ...(await importOriginal<typeof import('@/lib/productIdentity')>()),
      GENERIC_DATA_PROVIDER: 'Défaut du produit',
    }))
    try {
      const { default: poolFrais } = await import('@/lib/db')
      vi.mocked(poolFrais.query).mockResolvedValueOnce({
        rows: [{ key: 'seo', value: { title: 'Observatoire', data_provider: '' }, updated_at: null }],
      } as never)
      const { GET: GET_FRAIS } = await import('../site-info/route')
      expect((await (await GET_FRAIS()).json()).dataProvider).toBe('Défaut du produit')
    } finally {
      vi.doUnmock('@/lib/productIdentity')
      vi.resetModules()
    }
  })
})
