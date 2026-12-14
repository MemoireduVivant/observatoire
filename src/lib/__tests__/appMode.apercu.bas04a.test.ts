// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-04a-bas-mode-monde-previsualisables` — **le type d'application et le
 * monde d'ouverture se prévisualisent.**
 *
 * Priorité, pour les deux résolveurs : **environnement > preview > base > défaut** (S3-B3).
 *
 * ⛔ La valeur prévisualisée arrive **en argument**, jamais par une lecture du header dans
 * `appMode.ts` : ce module porte deux caches de MODULE (partagés par tous les visiteurs du
 * process). Lire le preview à l'intérieur servirait le décor d'un prospect à tous les autres
 * pendant 30 s. Les tests « jamais dans le cache » ci-dessous en sont la preuve par comportement ;
 * la garde statique AC5ter de `previewCablage.test.ts` en est la preuve par lecture du source.
 */
import { vi, describe, it, expect, beforeEach, afterAll } from 'vitest'

// L'en-tête d'aperçu n'est lu que sur une instance de démonstration : ces requêtes en sont.
vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
afterAll(() => vi.unstubAllEnvs())

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

const enTetePreview = { valeur: null as string | null }
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => {
    const h = new Headers()
    if (enTetePreview.valeur) h.set('x-preview-config', enTetePreview.valeur)
    return h
  }),
}))

import pool from '@/lib/db'
import { redirect } from 'next/navigation'
import {
  getAppMode,
  getDefaultWorld,
  assertMondeActif,
  invalidateAppModeCache,
  invalidateDefaultWorldCache,
  appModeVerrouilleParEnv,
  defaultWorldVerrouilleParEnv,
} from '../appMode'
import type { AppMode, Monde } from '../appMode'
import { getMondesPrevisualises } from '../adminConfigEffective'

const mockQuery = vi.mocked(pool.query)
const mockRedirect = vi.mocked(redirect)

/** Charge au format historique (`encodeURIComponent` puis base64), celui que `parsePreviewParam` lit. */
function charge(objet: unknown): string {
  return Buffer.from(encodeURIComponent(JSON.stringify(objet))).toString('base64')
}

/** La base répond selon la clé demandée ; `undefined` = aucune ligne. */
function base(valeurs: { app_mode?: AppMode; default_world?: Monde }) {
  mockQuery.mockImplementation((async (_sql: string, params: unknown[]) => {
    const cle = (params as string[])[0]
    if (cle === 'app_mode' && valeurs.app_mode) return { rows: [{ value: { mode: valeurs.app_mode } }] }
    if (cle === 'default_world' && valeurs.default_world)
      return { rows: [{ value: { world: valeurs.default_world } }] }
    return { rows: [] }
  }) as never)
}

beforeEach(() => {
  enTetePreview.valeur = null
  mockQuery.mockReset()
  mockRedirect.mockReset()
  invalidateAppModeCache()
  invalidateDefaultWorldCache()
  delete process.env.APP_MODE
  delete process.env.APP_DEFAULT_WORLD
})

// ─── AC3 — tables de priorité ────────────────────────────────────────────────

describe('AC3 — getAppMode(apercu) : env > preview > base > `dual`', () => {
  it.each<[string, AppMode | null, AppMode | null, AppMode | null, AppMode]>([
    // [cas, env, preview, base, attendu]
    ['rien', null, null, null, 'dual'],
    ['base seule', null, null, 'territoire', 'territoire'],
    ['preview seul', null, 'espece', null, 'espece'],
    ['env seul', 'territoire', null, null, 'territoire'],
    ['preview > base', null, 'espece', 'territoire', 'espece'],
    ['env > base', 'espece', null, 'territoire', 'espece'],
    ['env > preview', 'territoire', 'espece', null, 'territoire'],
    ['env > preview > base', 'dual', 'espece', 'territoire', 'dual'],
  ])('%s', async (_cas, env, apercu, enBase, attendu) => {
    if (env) process.env.APP_MODE = env
    base({ app_mode: enBase ?? undefined })
    expect(await getAppMode(apercu)).toBe(attendu)
  })

  it('`APP_MODE` posé ⇒ un preview `app_mode` est SANS EFFET', async () => {
    process.env.APP_MODE = 'territoire'
    expect(await getAppMode('espece')).toBe('territoire')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('une valeur prévisualisée hors whitelist est ignorée (repli base)', async () => {
    base({ app_mode: 'territoire' })
    expect(await getAppMode('n_importe_quoi' as AppMode)).toBe('territoire')
  })
})

describe('AC3 — getDefaultWorld(apercu) : env > preview > base > `territoire`', () => {
  it.each<[string, Monde | null, Monde | null, Monde | null, Monde]>([
    ['rien', null, null, null, 'territoire'],
    ['base seule', null, null, 'espece', 'espece'],
    ['preview seul', null, 'espece', null, 'espece'],
    ['env seul', 'espece', null, null, 'espece'],
    ['preview > base', null, 'territoire', 'espece', 'territoire'],
    ['env > base', 'territoire', null, 'espece', 'territoire'],
    ['env > preview', 'territoire', 'espece', null, 'territoire'],
    ['env > preview > base', 'espece', 'territoire', 'territoire', 'espece'],
  ])('%s', async (_cas, env, apercu, enBase, attendu) => {
    if (env) process.env.APP_DEFAULT_WORLD = env
    base({ default_world: enBase ?? undefined })
    expect(await getDefaultWorld(apercu)).toBe(attendu)
  })

  it('`APP_DEFAULT_WORLD` posé ⇒ un preview `default_world` est SANS EFFET', async () => {
    process.env.APP_DEFAULT_WORLD = 'territoire'
    expect(await getDefaultWorld('espece')).toBe('territoire')
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

// ─── AC2 — la valeur prévisualisée n'entre JAMAIS dans un cache de module ────

describe('AC2 — ⛔ le preview ne contamine pas le visiteur suivant', () => {
  it('getAppMode : un appel prévisualisé ne remplit pas le cache, le suivant lit la base', async () => {
    base({ app_mode: 'territoire' })
    expect(await getAppMode('espece')).toBe('espece')
    // Le visiteur suivant, sans preview, dans le même process :
    expect(await getAppMode()).toBe('territoire')
  })

  it('getAppMode : un cache déjà rempli par la base ne masque pas le preview', async () => {
    base({ app_mode: 'territoire' })
    expect(await getAppMode()).toBe('territoire')
    expect(await getAppMode('espece')).toBe('espece')
    expect(await getAppMode()).toBe('territoire')
  })

  it('getAppMode : le chemin prévisualisé ne coûte AUCUNE requête base', async () => {
    base({ app_mode: 'territoire' })
    await getAppMode('espece')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('getDefaultWorld : même propriété dans les deux sens', async () => {
    base({ default_world: 'territoire' })
    expect(await getDefaultWorld('espece')).toBe('espece')
    expect(await getDefaultWorld()).toBe('territoire')
    expect(await getDefaultWorld('espece')).toBe('espece')
    expect(await getDefaultWorld()).toBe('territoire')
  })
})

// ─── AC5 — la garde des mondes lit la valeur prévisualisée ───────────────────

describe('AC5 — assertMondeActif(monde, apercu)', () => {
  it('`app_mode: espece` prévisualisé ⇒ la page Territoires redirige vers /especes/ en gardant le preview', async () => {
    base({ app_mode: 'dual' })
    const c = charge({ app_mode: { mode: 'espece' } })
    enTetePreview.valeur = c
    await assertMondeActif('territoire', 'espece')
    expect(mockRedirect).toHaveBeenCalledWith(`/especes/?preview=${encodeURIComponent(c)}`)
  })

  it('sans valeur prévisualisée, la base décide (statu quo)', async () => {
    base({ app_mode: 'dual' })
    await assertMondeActif('territoire', null)
    expect(mockRedirect).not.toHaveBeenCalled()
  })

  it('`APP_MODE` posé l’emporte sur le preview', async () => {
    process.env.APP_MODE = 'territoire'
    await assertMondeActif('territoire', 'espece')
    expect(mockRedirect).not.toHaveBeenCalled()
  })
})

// ─── AC9 — les deux prédicats de verrou d'environnement ──────────────────────

describe('AC9 — verrou d’environnement', () => {
  it('appModeVerrouilleParEnv : vrai seulement pour une valeur VALIDE', () => {
    expect(appModeVerrouilleParEnv()).toBe(false)
    process.env.APP_MODE = 'espece'
    expect(appModeVerrouilleParEnv()).toBe(true)
    process.env.APP_MODE = 'n_importe_quoi'
    expect(appModeVerrouilleParEnv()).toBe(false)
  })

  it('defaultWorldVerrouilleParEnv : vrai seulement pour une valeur VALIDE', () => {
    expect(defaultWorldVerrouilleParEnv()).toBe(false)
    process.env.APP_DEFAULT_WORLD = 'espece'
    expect(defaultWorldVerrouilleParEnv()).toBe(true)
    // `dual` est un mode, jamais un monde : il ne verrouille rien (il est ignoré par le résolveur).
    process.env.APP_DEFAULT_WORLD = 'dual'
    expect(defaultWorldVerrouilleParEnv()).toBe(false)
  })
})

// ─── AC2 — l'accesseur de la porte ───────────────────────────────────────────

describe('AC2 — getMondesPrevisualises() lit la charge de la requête', () => {
  it('sans header : rien de prévisualisé', async () => {
    expect(await getMondesPrevisualises()).toEqual({ appMode: null, defaultWorld: null })
  })

  it('charge portant les deux clés : les deux valeurs', async () => {
    enTetePreview.valeur = charge({ app_mode: { mode: 'territoire' }, default_world: { world: 'espece' } })
    expect(await getMondesPrevisualises()).toEqual({ appMode: 'territoire', defaultWorld: 'espece' })
  })

  it('charge portant une autre clé seulement : rien de prévisualisé pour les mondes', async () => {
    enTetePreview.valeur = charge({ theme: undefined, beta_features: { pdf: true } })
    expect(await getMondesPrevisualises()).toEqual({ appMode: null, defaultWorld: null })
  })

  it('charge rejetée par le schéma : rien (jamais une valeur partielle)', async () => {
    enTetePreview.valeur = charge({ default_world: { world: 'dual' } })
    expect(await getMondesPrevisualises()).toEqual({ appMode: null, defaultWorld: null })
  })
})
