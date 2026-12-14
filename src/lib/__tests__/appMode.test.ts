// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires des helpers du mode d'application (story 12-1).
 *
 * Mock `pool.query` via `vi.mock('@/lib/db')` (pattern repo) ; mock `redirect`
 * via `vi.mock('next/navigation')` pour `assertMondeActif`.
 *
 * NB cache React : `cache()` est pass-through hors contexte de rendu (vitest), donc
 * c'est le cache module-level TTL qui est exercé ici — exactement ce qu'on veut tester.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

/**
 * Story BAS-1bis (D9) — `assertMondeActif` lit désormais le preview de la requête pour le
 * REPORTER sur la cible de sa redirection : sans cela, un prospect qui atteint le monde coupé
 * repartait sur la home de l'autre monde avec la configuration de la BASE, c'est-à-dire en
 * perdant son décor sans avoir cliqué sur un lien du produit.
 */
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
  getDefaultWorldStored,
  homeFor,
  landingFor,
  assertMondeActif,
  invalidateAppModeCache,
  invalidateDefaultWorldCache,
  APP_MODES,
  MONDES,
} from '../appMode'
import type { AppMode, Monde } from '../appMode'

const mockQuery = vi.mocked(pool.query)
const mockRedirect = vi.mocked(redirect)

function rows(value: unknown) {
  return { rows: value === undefined ? [] : [{ value }], rowCount: value === undefined ? 0 : 1 } as never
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

afterEach(() => {
  vi.useRealTimers()
})

describe('homeFor()', () => {
  it('mappe espece → /especes/, le reste → /territoires/ (URL canonique slash final)', () => {
    expect(homeFor('espece')).toBe('/especes/')
    expect(homeFor('territoire')).toBe('/territoires/')
    expect(homeFor('dual')).toBe('/territoires/')
  })

  // AC1.1 — signature FIGÉE. Si un jour `homeFor` acceptait un 2e paramètre `preferred`,
  // une garde de périmètre (`assertMondeActif`) pourrait le lui passer et rabattre un
  // visiteur vers un monde COUPÉ : bug silencieux (fonction toujours pure, toujours typée,
  // tests verts).
  //
  // ⚠️ **DEUX assertions, et la seconde n'est PAS une redondance de confort.**
  // `Function.prototype.length` ne compte que les paramètres AVANT le premier qui porte une
  // valeur par défaut : `homeFor(mode, preferred = null)` a donc `length === 1` et passait
  // l'ancienne assertion **au vert** (vérifié par mutation en revue). Or c'est exactement la
  // forme que le §Arbitrage D3 de la story cite comme le bug redouté
  // (« Avec `homeFor(mode, defaultWorld = FALLBACK)` … »). L'assertion d'arité seule
  // protégeait donc contre la forme que personne n'écrirait, et laissait passer celle citée
  // en exemple. La lecture de la déclaration dans la SOURCE ferme ce trou.
  it('a une arité de 1 — signature FIGÉE (runtime)', () => {
    expect(homeFor.length).toBe(1)
  })

  it('déclare UN SEUL paramètre dans la source (attrape la forme `= valeur par défaut`)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const src = readFileSync(join(process.cwd(), 'src/lib/appModeCore.ts'), 'utf8')

    const decl = src.match(/export function homeFor\(([^)]*)\)/)
    expect(decl, 'déclaration de homeFor introuvable — le scan est cassé, pas la signature').not.toBeNull()

    const params = decl![1].split(',').map((p) => p.trim()).filter(Boolean)
    expect(params).toHaveLength(1)
    // Et ce paramètre unique est bien le mode — pas une préférence déguisée.
    expect(params[0]).toMatch(/^mode\s*:\s*AppMode$/)
  })
})

/**
 * Garantie « périmètre > préférence », versant STRUCTUREL.
 *
 * ⚠️ *Un import est un token stable, une arité ne l'est pas.* C'est pourquoi la garantie est
 * portée ici par un **import-site check** plutôt que par un grep d'appel : `landingFor`
 * connaît la préférence du tenant, `homeFor` non — si un second module se mettait à
 * l'importer (typiquement une garde de périmètre « factorisée »), la distinction se
 * dissoudrait sans qu'aucun test fonctionnel ne rougisse.
 *
 * Candidat `INV-006` examiné et ÉCARTÉ du registre (violation non silencieuse : la garde
 * rebondit, le visiteur atterrit quand même sur un monde ouvert). La garantie vit donc ici,
 * en test ordinaire — mais mordant.
 */
describe('landingFor() — call-sites whitelistés (garantie structurelle)', () => {
  /**
   * Liste BLANCHE explicite. Les deux entrées sont des call-sites de **rendu de la cible** :
   *   - `src/app/page.tsx`         : émet la redirection de la racine `/` ;
   *   - `AdminHomeClient.tsx`      : AFFICHE cette même cible (« État des lieux »), et doit
   *                                  la DÉRIVER plutôt que recopier la règle (AC5.6).
   *   - `PerimetreAccueilClient.tsx` : la section « Type d'application », déplacée de l'Accueil
   *                                  vers « Périmètre et accueil » (story backlog-admin-14a) ;
   *                                  même besoin, même code : elle affiche le monde d'arrivée et
   *                                  résout la PRÉFÉRENCE stockée pour savoir si elle a changé.
   *
   * Ce que la liste interdit : qu'une **garde de périmètre** (`assertMondeActif` et tout
   * futur équivalent) apprenne la préférence tenant. Une garde doit rabattre avec `homeFor`.
   * Ajouter une entrée ici est une décision, pas un ajustement : justifier pourquoi ce
   * nouveau site a besoin de la *préférence* et non du simple *repli de périmètre*.
   */
  const CALL_SITES_AUTORISES = [
    'src/app/page.tsx',
    'src/components/admin/AdminHomeClient.tsx',
    'src/components/admin/PerimetreAccueilClient.tsx',
  ]

  /**
   * ⚠️ Le scan porte sur la source **COMMENTAIRES RETIRÉS**, et sur le simple token
   * `landingFor` — pas sur la forme `import { … }`.
   *
   * Deux raisons, toutes deux issues de la revue adverse : (1) une regex d'import nommé ne
   * voit ni `import * as core from '@/lib/appModeCore'` puis `core.landingFor(…)`, ni un
   * `const { landingFor } = await import(…)` ; (2) sans retrait des commentaires, on ne peut
   * pas scanner les fichiers qui *mentionnent* légitimement la fonction en prose.
   */
  const sansCommentaires = (src: string): string =>
    src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1')

  const listerSources = async (): Promise<string[]> => {
    const { readdirSync, statSync } = await import('node:fs')
    const { join } = await import('node:path')
    const fichiers: string[] = []
    const parcourir = (dir: string) => {
      for (const e of readdirSync(dir)) {
        const p = join(dir, e)
        if (statSync(p).isDirectory()) {
          if (e !== '__tests__') parcourir(p)
        } else if (/\.(ts|tsx)$/.test(e)) {
          fichiers.push(p)
        }
      }
    }
    parcourir(join(process.cwd(), 'src'))
    return fichiers
  }

  it('n’est référencée que par les call-sites de rendu whitelistés', async () => {
    const { readFileSync } = await import('node:fs')
    const { relative } = await import('node:path')

    const fichiers = await listerSources()
    const referents = fichiers
      .filter((f) => /\blandingFor\b/.test(sansCommentaires(readFileSync(f, 'utf8'))))
      .map((f) => relative(process.cwd(), f).replace(/\\/g, '/'))
      // Le module qui la DÉFINIT n'est pas un call-site. `src/lib/appMode.ts` n'est PAS
      // exclu ici : son ré-export est en `export * from` (aucune mention du symbole), donc
      // toute occurrence de `landingFor` dans son code est une violation — c'est
      // précisément l'angle mort qu'exploitait la mutation « garde ajoutée avant
      // assertMondeActif » (revue adverse).
      .filter((f) => f !== 'src/lib/appModeCore.ts')

    expect(referents.sort()).toEqual([...CALL_SITES_AUTORISES].sort())
  })

  it('AUCUNE garde de périmètre n’importe landingFor', async () => {
    // Le cœur de la garantie : `assertMondeActif` — et `appMode.ts` TOUT ENTIER, pas
    // seulement ce qui suit la garde — ne doit rabattre qu'avec `homeFor`. Assertion
    // distincte de la liste blanche ci-dessus, pour qu'élargir la whitelist ne puisse
    // jamais, par inadvertance, autoriser une garde.
    //
    // ⚠️ Le scan portait auparavant sur `src.slice(indexOf('assertMondeActif'))` : une garde
    // insérée AVANT la fonction passait au vert (démontré par mutation en revue). Le trou
    // était positionnel, donc silencieux. On scanne désormais le fichier entier.
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const src = sansCommentaires(readFileSync(join(process.cwd(), 'src/lib/appMode.ts'), 'utf8'))
    expect(src).not.toMatch(/\blandingFor\b/)
  })

  // Garde-fou du garde-fou : si le scan ne trouvait AUCUN fichier (mauvaise racine,
  // regex cassée, retrait de commentaires trop gourmand), les tests ci-dessus rougiraient —
  // mais un futur « fix » consistant à relâcher l'assertion les rendrait verts À VIDE. On
  // prouve donc que le scan traverse bien un volume réaliste ET qu'il voit le call-site
  // émetteur APRÈS retrait des commentaires.
  it('le scan n’est pas vide (anti-test-tautologique)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')

    const fichiers = await listerSources()
    expect(fichiers.length).toBeGreaterThan(100)

    const page = sansCommentaires(readFileSync(join(process.cwd(), 'src/app/page.tsx'), 'utf8'))
    expect(page).toMatch(/\blandingFor\s*\(/)

    // Et le retrait de commentaires ne doit pas être un `return ''` déguisé.
    expect(sansCommentaires('const a = 1 // x\n/* y */ const b = landingFor(m)')).toMatch(/\blandingFor\b/)
    expect(sansCommentaires('// landingFor(m)\n/* landingFor(m) */')).not.toMatch(/\blandingFor\b/)
  })
})

describe('landingFor() — atterrissage de la racine (AC1)', () => {
  it('AC1.2 — en mode dual, honore la préférence tenant', () => {
    expect(landingFor('dual', 'espece')).toBe('/especes/')
    expect(landingFor('dual', 'territoire')).toBe('/territoires/')
  })

  it('AC1.3 — PÉRIMÈTRE > PRÉFÉRENCE : hors dual, la préférence est ignorée', () => {
    expect(landingFor('territoire', 'espece')).toBe('/territoires/')
    expect(landingFor('espece', 'territoire')).toBe('/especes/')
  })

  it('AC1.4 — entrée illisible en mode dual → repli périmètre /territoires/', () => {
    const illisibles: unknown[] = [undefined, null, '', 'ESPECE', 'espece ', 'dual', 0, {}]
    for (const v of illisibles) {
      expect(landingFor('dual', v as Monde | null)).toBe('/territoires/')
    }
  })

  it('AC1.5 — canonicité : toute sortie est slash-finale (anti double-hop 307→308)', () => {
    const canoniques = ['/territoires/', '/especes/']
    const preferences: unknown[] = ['territoire', 'espece', undefined, null, 'nope']
    for (const mode of APP_MODES) {
      for (const p of preferences) {
        expect(canoniques).toContain(landingFor(mode, p as Monde | null))
      }
    }
  })

  // Table de vérité complète (3 modes × 4 préférences).
  it('table de vérité exhaustive', () => {
    const attendu: Record<AppMode, Record<string, string>> = {
      dual: { territoire: '/territoires/', espece: '/especes/', null: '/territoires/', undefined: '/territoires/' },
      territoire: { territoire: '/territoires/', espece: '/territoires/', null: '/territoires/', undefined: '/territoires/' },
      espece: { territoire: '/especes/', espece: '/especes/', null: '/especes/', undefined: '/especes/' },
    }
    const prefs: Array<[string, Monde | null | undefined]> = [
      ['territoire', 'territoire'],
      ['espece', 'espece'],
      ['null', null],
      ['undefined', undefined],
    ]
    for (const mode of APP_MODES) {
      for (const [label, p] of prefs) {
        expect(landingFor(mode, p)).toBe(attendu[mode][label])
      }
    }
  })
})

describe('MONDES', () => {
  it('contient exactement les 2 mondes publics', () => {
    expect([...MONDES].sort()).toEqual(['espece', 'territoire'])
  })
})

describe('getAppMode() — lecture DB', () => {
  it('retourne le mode stocké', async () => {
    mockQuery.mockResolvedValueOnce(rows({ mode: 'espece' }))
    expect(await getAppMode()).toBe('espece')
  })

  it('clé absente → dual (INV-E)', async () => {
    mockQuery.mockResolvedValueOnce(rows(undefined))
    expect(await getAppMode()).toBe('dual')
  })

  it('valeur inconnue en base → dual', async () => {
    mockQuery.mockResolvedValueOnce(rows({ mode: 'galaxie' }))
    expect(await getAppMode()).toBe('dual')
  })

  it('valeur illisible (mode non-string) → dual', async () => {
    mockQuery.mockResolvedValueOnce(rows({ mode: 42 }))
    expect(await getAppMode()).toBe('dual')
  })
})

describe('getAppMode() — FAIL-OPEN dual (AC2)', () => {
  it('erreur pool → dual sans throw', async () => {
    mockQuery.mockRejectedValueOnce(new Error('pool down'))
    await expect(getAppMode()).resolves.toBe('dual')
  })

  it('42P01 (table absente) → dual', async () => {
    const err = Object.assign(new Error('relation does not exist'), { code: '42P01' })
    mockQuery.mockRejectedValueOnce(err)
    expect(await getAppMode()).toBe('dual')
  })
})

describe('getAppMode() — cache module-level TTL', () => {
  it('2 appels < TTL = 1 seule query', async () => {
    vi.useFakeTimers()
    mockQuery.mockResolvedValue(rows({ mode: 'territoire' }))
    expect(await getAppMode()).toBe('territoire')
    vi.advanceTimersByTime(10_000) // < 30 s
    expect(await getAppMode()).toBe('territoire')
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('expiration TTL → re-query', async () => {
    vi.useFakeTimers()
    mockQuery.mockResolvedValue(rows({ mode: 'territoire' }))
    await getAppMode()
    vi.advanceTimersByTime(31_000) // > 30 s
    await getAppMode()
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('invalidation explicite → re-query immédiate', async () => {
    mockQuery.mockResolvedValue(rows({ mode: 'territoire' }))
    await getAppMode()
    invalidateAppModeCache()
    await getAppMode()
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })
})

describe('getAppMode() — override env APP_MODE', () => {
  it('court-circuite la DB', async () => {
    process.env.APP_MODE = 'espece'
    expect(await getAppMode()).toBe('espece')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('valeur env invalide → ignorée (fallback DB)', async () => {
    process.env.APP_MODE = 'nope'
    mockQuery.mockResolvedValueOnce(rows({ mode: 'territoire' }))
    expect(await getAppMode()).toBe('territoire')
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

describe('assertMondeActif() — garde des mondes (AC3)', () => {
  it('mode territoire + page espece → redirect /territoires/', async () => {
    process.env.APP_MODE = 'territoire'
    await assertMondeActif('espece')
    expect(mockRedirect).toHaveBeenCalledWith('/territoires/')
  })

  it('mode espece + page territoire → redirect /especes/', async () => {
    process.env.APP_MODE = 'espece'
    await assertMondeActif('territoire')
    expect(mockRedirect).toHaveBeenCalledWith('/especes/')
  })

  it('BAS-1bis / D9 — la redirection REPORTE le preview de la requête courante', async () => {
    // ⚠️ Charge RÉALISTE (`+`, `/`, `=`), jamais le base64 jouet `eyJ0aGVtZSI6e319` : celui-ci
    // reste VERT sur un producteur qui concatène au lieu d'encoder, c'est-à-dire sur la panne
    // muette exacte que BAS-0 a mesurée. Corrigé en revue adverse.
    const charge = Buffer.from(
      JSON.stringify({ theme: { accent_color: '#a76528' }, editorial: { footer: 'Et demain? Vraiment..> oui' } })
    ).toString('base64')
    expect(charge).toMatch(/[+/=]/)
    process.env.APP_MODE = 'territoire'
    enTetePreview.valeur = charge
    // L'en-tête d'aperçu n'est lu que sur une instance de démonstration.
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
    try {
      await assertMondeActif('espece')
    } finally {
      vi.unstubAllEnvs()
    }
    expect(mockRedirect).toHaveBeenCalledWith(
      `/territoires/?preview=${encodeURIComponent(charge)}`
    )
  })

  it('BAS-1bis / AC10 — sans header (donc sans le flag), la cible est INCHANGÉE', async () => {
    // C'est la propriété qui rend toute la story inerte sur un tenant payant : le middleware ne
    // pose le header que sous `SANDBOX_ADMIN_ENABLED`.
    process.env.APP_MODE = 'territoire'
    await assertMondeActif('espece')
    expect(mockRedirect).toHaveBeenCalledWith('/territoires/')
  })

  it('mode territoire + page territoire → aucune redirection', async () => {
    process.env.APP_MODE = 'territoire'
    await assertMondeActif('territoire')
    expect(mockRedirect).not.toHaveBeenCalled()
  })

  it('mode dual → aucune redirection quel que soit le monde', async () => {
    process.env.APP_MODE = 'dual'
    await assertMondeActif('espece')
    await assertMondeActif('territoire')
    expect(mockRedirect).not.toHaveBeenCalled()
  })
})

describe('getDefaultWorld() — résolveur DB (AC2)', () => {
  it('AC2.1 — ligne { world: espece } → espece ; ligne absente → territoire', async () => {
    mockQuery.mockResolvedValueOnce(rows({ world: 'espece' }))
    expect(await getDefaultWorld()).toBe('espece')

    invalidateDefaultWorldCache()
    mockQuery.mockResolvedValueOnce(rows(undefined))
    expect(await getDefaultWorld()).toBe('territoire')
  })

  it('AC2.2 — valeur illisible → territoire', async () => {
    for (const v of [{ world: 'poisson' }, null, {}, { world: 42 }, { world: 'dual' }]) {
      invalidateDefaultWorldCache()
      mockQuery.mockResolvedValueOnce(rows(v))
      expect(await getDefaultWorld()).toBe('territoire')
    }
  })

  // ⚠️ D6 — fail-open ici veut dire « ne throw JAMAIS », et le repli est le STATU QUO
  // 'territoire'. Sens INVERSE de getAppMode (repli 'dual', le permissif) : copier son
  // réflexe ferait basculer l'accueil d'un tenant sur un hoquet DB.
  it('AC2.3 — FAIL-OPEN D6 : erreur DB → territoire, aucun throw', async () => {
    invalidateDefaultWorldCache()
    mockQuery.mockRejectedValueOnce(new Error('pool down'))
    await expect(getDefaultWorld()).resolves.toBe('territoire')

    invalidateDefaultWorldCache()
    const err = Object.assign(new Error('relation does not exist'), { code: '42P01' })
    mockQuery.mockRejectedValueOnce(err)
    await expect(getDefaultWorld()).resolves.toBe('territoire')
  })

  // ⚠️ Le fail-open ne doit PAS être mémorisé. Sans cette assertion, un hoquet DB de
  // 200 ms fige l'accueil d'un tenant `default_world='espece'` sur Territoires pendant
  // tout le TTL (30 s), DB déjà revenue et personne pour le savoir. Le test AC2.3
  // ci-dessus n'assert que la valeur de retour — il restait vert avec le bug.
  it('AC2.3 bis — une erreur DB n’est jamais MISE EN CACHE (retry à la requête suivante)', async () => {
    mockQuery.mockRejectedValueOnce(new Error('hoquet'))
    expect(await getDefaultWorld()).toBe('territoire')

    // Aucune invalidation entre les deux : la DB revenue doit reprendre la main tout de suite.
    mockQuery.mockResolvedValueOnce(rows({ world: 'espece' }))
    expect(await getDefaultWorld()).toBe('espece')
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('AC2.4 — override env APP_DEFAULT_WORLD court-circuite la DB', async () => {
    process.env.APP_DEFAULT_WORLD = 'espece'
    expect(await getDefaultWorld()).toBe('espece')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('AC2.4 — valeur env invalide → ignorée (fallback DB, pas de crash)', async () => {
    process.env.APP_DEFAULT_WORLD = 'nope'
    mockQuery.mockResolvedValueOnce(rows({ world: 'espece' }))
    expect(await getDefaultWorld()).toBe('espece')
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('AC2.5 — cache TTL : 2 appels rapprochés = 1 query ; invalidation → 2e query', async () => {
    mockQuery.mockResolvedValue(rows({ world: 'espece' }))
    await getDefaultWorld()
    await getDefaultWorld()
    expect(mockQuery).toHaveBeenCalledTimes(1)

    invalidateDefaultWorldCache()
    await getDefaultWorld()
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  // Le cache de `default_world` est PROPRE — jamais partagé avec `appModeCache`
  // (deux clés DB, deux invalidations, deux TTL). Invalider l'un ne doit pas vider l'autre.
  it('cache propre : invalidateAppModeCache() ne vide pas le cache default_world', async () => {
    mockQuery.mockResolvedValue(rows({ world: 'espece' }))
    await getDefaultWorld()
    invalidateAppModeCache()
    await getDefaultWorld()
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

describe('getDefaultWorldStored() — valeur STOCKÉE brute (écran admin)', () => {
  it('rend la valeur telle quelle, et null quand aucune ligne n’existe', async () => {
    mockQuery.mockResolvedValueOnce(rows({ world: 'espece' }))
    expect(await getDefaultWorldStored()).toBe('espece')

    mockQuery.mockResolvedValueOnce(rows(undefined))
    expect(await getDefaultWorldStored()).toBeNull()
  })

  // ⚠️ L'override env répond à « que voit le visiteur ? », pas à « qu'a stocké le tenant ? ».
  // L'honorer ici ferait afficher « Votre choix d'ouverture (Espèces) est conservé… » à un
  // admin qui n'a jamais rien choisi — le « Territoires fantôme » de D10, retourné.
  it('IGNORE l’override env APP_DEFAULT_WORLD (il ne stocke rien)', async () => {
    process.env.APP_DEFAULT_WORLD = 'espece'
    mockQuery.mockResolvedValueOnce(rows(undefined))
    expect(await getDefaultWorldStored()).toBeNull()
    expect(mockQuery).toHaveBeenCalledTimes(1) // la DB est bien interrogée, pas court-circuitée
  })

  it('valeur illisible ou erreur DB → null (jamais un « territoire » fantôme)', async () => {
    mockQuery.mockResolvedValueOnce(rows({ world: 'poisson' }))
    expect(await getDefaultWorldStored()).toBeNull()

    mockQuery.mockRejectedValueOnce(new Error('boom'))
    await expect(getDefaultWorldStored()).resolves.toBeNull()
  })
})

describe('APP_MODES', () => {
  it('contient exactement les 3 valeurs whitelistées', () => {
    expect([...APP_MODES].sort()).toEqual(['dual', 'espece', 'territoire'])
  })
})
