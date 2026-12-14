// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-04a-bas-mode-monde-previsualisables` — **la racine `/` suit le monde
 * prévisualisé** (AC4) **et un tenant réel ne peut pas recevoir de preview forgé** (AC12).
 *
 * À la différence de `page.racine.test.ts`, rien n'est mocké entre la page et la base : les
 * VRAIS `getAppMode` / `getDefaultWorld`, la VRAIE porte (`getMondesPrevisualises`), le VRAI
 * `parsePreviewParam`. Seuls `pool`, `headers()` et `redirect()` sont des doublures. C'est le
 * câblage de bout en bout qu'on prouve ici, pas une règle isolée.
 *
 * AC12 enchaîne en plus le VRAI middleware : ce qu'il transmet est exactement ce que lit la page.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const etat = vi.hoisted(() => ({ auth: null as unknown, enTetes: new Headers() }))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => etat.enTetes) }))
vi.mock('next-auth', () => ({
  default: () => ({
    auth: (handler: (req: unknown) => unknown) => (req: object) => {
      const enrichi = new Proxy(req, {
        get(cible, prop) {
          if (prop === 'auth') return etat.auth
          const v = Reflect.get(cible, prop, cible)
          return typeof v === 'function' ? v.bind(cible) : v
        },
      })
      return handler(enrichi)
    },
  }),
}))

const { NextRequest } = await import('next/server')
const { default: middleware } = await import('../../proxy')
const { PREVIEW_HEADER } = await import('@/lib/previewTransport')
const { default: pool } = await import('@/lib/db')
const { redirect } = await import('next/navigation')
const { invalidateAppModeCache, invalidateDefaultWorldCache } = await import('@/lib/appMode')
const { default: RootPage } = await import('../page')

const mockQuery = vi.mocked(pool.query)
const mockRedirect = vi.mocked(redirect)

/** Charge au format historique, avec un `+` ou un `/` pour ne pas prouver le chemin jouet. */
function charge(objet: unknown): string {
  return Buffer.from(encodeURIComponent(JSON.stringify(objet))).toString('base64')
}

/** La base répond selon la clé demandée ; `undefined` = aucune ligne. */
function base(valeurs: { app_mode?: string; default_world?: string }) {
  mockQuery.mockImplementation((async (_sql: string, params: unknown[]) => {
    const cle = (params as string[])[0]
    if (cle === 'app_mode' && valeurs.app_mode) return { rows: [{ value: { mode: valeurs.app_mode } }] }
    if (cle === 'default_world' && valeurs.default_world)
      return { rows: [{ value: { world: valeurs.default_world } }] }
    return { rows: [] }
  }) as never)
}

/** Ce que le middleware transmet à la page (`x-middleware-request-*`). */
function headersTransmis(res: Response): Headers {
  const out = new Headers()
  const noms = res.headers.get('x-middleware-override-headers')
  if (!noms) return out
  for (const nom of noms.split(',').map((n) => n.trim())) {
    const v = res.headers.get(`x-middleware-request-${nom}`)
    if (v !== null) out.set(nom, v)
  }
  return out
}

/** Une requête GET `/` traverse le middleware, puis la page racine lit ce qu'il a transmis. */
async function servirRacine(query: Record<string, string>, enTetesClient: Record<string, string> = {}) {
  const url = new URL('/', 'http://localhost')
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v)
  const res = (await middleware(new NextRequest(url, { headers: enTetesClient } as never), {} as never)) as Response
  etat.enTetes = headersTransmis(res)
  // Contrôle positif : une vue vide ferait passer tous les tests négatifs à vide.
  expect(etat.enTetes.get('x-pathname')).toBe('/')
  await RootPage({ searchParams: Promise.resolve(query) })
}

beforeEach(() => {
  etat.auth = null
  etat.enTetes = new Headers()
  mockQuery.mockReset()
  mockRedirect.mockReset()
  invalidateAppModeCache()
  invalidateDefaultWorldCache()
  delete process.env.APP_MODE
  delete process.env.APP_DEFAULT_WORLD
  process.env.SANDBOX_ADMIN_ENABLED = 'true'
})

describe('AC4 — la 307 de `/` lit le monde prévisualisé et garde `?preview=`', () => {
  it('`default_world: espece` prévisualisé ⇒ /especes/?preview=…', async () => {
    base({ app_mode: 'dual', default_world: 'territoire' })
    const c = charge({ default_world: { world: 'espece' } })
    await servirRacine({ preview: c })
    expect(mockRedirect).toHaveBeenCalledWith(`/especes/?preview=${encodeURIComponent(c)}`)
  })

  it('`app_mode: territoire` dans la même charge l’emporte (landingFor : périmètre > préférence)', async () => {
    base({ app_mode: 'dual' })
    const c = charge({ app_mode: { mode: 'territoire' }, default_world: { world: 'espece' } })
    await servirRacine({ preview: c })
    expect(mockRedirect).toHaveBeenCalledWith(`/territoires/?preview=${encodeURIComponent(c)}`)
  })

  it('`app_mode: espece` prévisualisé seul, base « Territoires » ⇒ /especes/', async () => {
    base({ app_mode: 'territoire' })
    const c = charge({ app_mode: { mode: 'espece' } })
    await servirRacine({ preview: c })
    expect(mockRedirect).toHaveBeenCalledWith(`/especes/?preview=${encodeURIComponent(c)}`)
  })

  it('la query string est conservée À L’IDENTIQUE : un seul `preview`, les autres paramètres aussi', async () => {
    base({ app_mode: 'dual' })
    const c = charge({ default_world: { world: 'espece' } })
    await servirRacine({ preview: c, utm: 'demo' })
    const cible = mockRedirect.mock.calls[0][0] as string
    const sp = new URL(cible, 'http://localhost').searchParams
    expect(sp.getAll('preview')).toEqual([c])
    expect(sp.get('utm')).toBe('demo')
  })

  it('`APP_DEFAULT_WORLD` posé ⇒ le preview `default_world` est sans effet', async () => {
    process.env.APP_DEFAULT_WORLD = 'territoire'
    base({ app_mode: 'dual' })
    const c = charge({ default_world: { world: 'espece' } })
    await servirRacine({ preview: c })
    expect(mockRedirect).toHaveBeenCalledWith(`/territoires/?preview=${encodeURIComponent(c)}`)
  })
})

describe('AC12 — ⛔ anti-forge : sans `SANDBOX_ADMIN_ENABLED`, la base décide', () => {
  it('header forgé ET `?preview=` portant `app_mode` ⇒ valeur de la base', async () => {
    delete process.env.SANDBOX_ADMIN_ENABLED
    base({ app_mode: 'territoire', default_world: 'territoire' })
    const c = charge({ app_mode: { mode: 'espece' }, default_world: { world: 'espece' } })
    await servirRacine({ preview: c }, { [PREVIEW_HEADER]: c })
    // Le middleware a effacé le header forgé et n'a rien reposé.
    expect(etat.enTetes.get(PREVIEW_HEADER)).toBeNull()
    expect(mockRedirect).toHaveBeenCalledWith(`/territoires/?preview=${encodeURIComponent(c)}`)
  })

  it('contrôle positif : la même requête AVEC le flag suit le preview (le test négatif n’est pas vide)', async () => {
    base({ app_mode: 'territoire', default_world: 'territoire' })
    const c = charge({ app_mode: { mode: 'espece' }, default_world: { world: 'espece' } })
    await servirRacine({ preview: c }, { [PREVIEW_HEADER]: c })
    expect(mockRedirect).toHaveBeenCalledWith(`/especes/?preview=${encodeURIComponent(c)}`)
  })
})
