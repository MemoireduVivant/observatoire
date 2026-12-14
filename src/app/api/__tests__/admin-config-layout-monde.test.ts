// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-5-ecriture-layout-par-monde` : l'écriture d'un monde de `layout_config`,
 * par le lot (la route des écrans), la route unitaire (qui la refuse) et le GET (jetons par monde).
 *
 * Le client du pool est un **faux à état** : il garde la valeur de la ligne, applique les feuilles
 * de l'UPSERT et calcule des jetons. ⚠️ Son jeton est un md5 de `JSON.stringify`, pas du texte
 * jsonb : il prouve le contrôle par monde et l'ORDRE des requêtes, pas la sémantique de
 * PostgreSQL. Celle-ci (jsonb_set, `#>` sur un scalaire, md5 stable, verrou) est prouvée sur une
 * base réelle (AC13).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { createHash } from 'node:crypto'

const client = { query: vi.fn(), release: vi.fn() }
vi.mock('@/lib/db', () => ({ default: { query: vi.fn(), connect: vi.fn() } }))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: () => unknown) => fn,
}))
vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/betaFeatures', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/betaFeatures')>()),
  invalidateBetaFeaturesCache: vi.fn(),
}))
vi.mock('@/lib/appMode', () => ({
  invalidateAppModeCache: vi.fn(),
  invalidateDefaultWorldCache: vi.fn(),
}))

import { auth } from '@/auth'
import pool from '@/lib/db'
import { POST as POST_LOT } from '../admin/config/batch/route'
import { GET, POST as POST_UNE } from '../admin/config/route'
import { LAYOUT_CONFIG_MONDE_API_KEY, catalogueDuMonde } from '@/lib/layoutConfig'

const mockAuth = vi.mocked(auth)
const mockConnect = vi.mocked(pool.connect)
const mockPoolQuery = vi.mocked(pool.query)

const CLE = LAYOUT_CONFIG_MONDE_API_KEY
const [T1, T2] = catalogueDuMonde('territoire')
const [E1, E2] = catalogueDuMonde('espece')
const stat = (cle: string) => ({ type: 'stat', cle })

type Valeur = Record<string, unknown>

// ─── Le faux client à état ───────────────────────────────────────────────────

/** La valeur de la ligne `layout_config` ; `undefined` : ligne absente. */
let stocke: unknown
let horloge = 0

const jeton = (v: unknown): string | null =>
  v === undefined ? null : createHash('md5').update(JSON.stringify(v)).digest('hex')

const lireChemin = (v: unknown, chemin: string[]): unknown =>
  chemin.reduce<unknown>((acc, k) => (acc && typeof acc === 'object' && !Array.isArray(acc) ? (acc as Valeur)[k] : undefined), v)

/** Le littéral PostgreSQL `{mondes,espece}` en tableau. */
const chemin = (litteral: string) => litteral.replace(/^\{|\}$/g, '').split(',')

/** Ce que l'UPSERT écrit, rejoué en JS : les feuilles posées sur la ligne existante. */
function appliquerUpsert(sql: string, params: unknown[]): Valeur {
  // L'écriture ENTIÈRE (`preparerSection`) : `[clé, valeur]`, `SET value = $2::jsonb`.
  if (/SET value = \$2::jsonb/.test(sql)) {
    stocke = JSON.parse(String(params[1]))
    return { updated_at: new Date('2026-10-18T10:00:00Z'), version: '2026-10-18 10:00:00.000001+00' }
  }
  const fragment = JSON.parse(String(params[0])) as { mondes: Record<string, Valeur> }
  if (stocke === undefined) {
    stocke = fragment
  } else {
    const base: Valeur = typeof stocke === 'object' && stocke !== null && !Array.isArray(stocke) ? { ...(stocke as Valeur) } : { version: 1 }
    const mondes: Valeur = typeof base.mondes === 'object' && base.mondes !== null ? { ...(base.mondes as Valeur) } : {}
    for (const [m, feuilles] of Object.entries(fragment.mondes)) {
      const repartDeVide = sql.includes(`'{mondes,${m}}', '{}'::jsonb`)
      const existant = mondes[m]
      const monde: Valeur = !repartDeVide && typeof existant === 'object' && existant !== null ? { ...(existant as Valeur) } : {}
      mondes[m] = { ...monde, ...feuilles }
    }
    stocke = { ...base, mondes }
  }
  horloge++
  const ligne: Valeur = { updated_at: new Date(`2026-10-18T10:00:0${horloge % 10}Z`), version: `2026-10-18 10:00:00.00000${horloge % 10}+00` }
  for (const m of Object.keys(fragment.mondes)) ligne[`jeton_${m}`] = jeton(lireChemin(stocke, ['mondes', m]))
  return ligne
}

function fauxClient(sql: string, params: unknown[] = []) {
  const s = sql.trim()
  if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(s)) return { rows: [], rowCount: 0 }
  if (/FOR UPDATE/.test(s)) return { rows: stocke === undefined ? [] : [{ key: 'layout_config' }], rowCount: 0 }
  if (/unnest/.test(s) && /md5/.test(s)) {
    const [cles, , chemins, versions] = params as string[][]
    const enConflit = cles.filter((_c, i) => {
      const sous = stocke === undefined ? undefined : lireChemin(stocke, chemin(chemins[i]))
      return versions[i] === null ? sous !== undefined : jeton(sous) !== versions[i]
    })
    return { rows: enConflit.map((cle) => ({ cle })), rowCount: enConflit.length }
  }
  if (/^SELECT value/.test(s)) return { rows: stocke === undefined ? [] : [{ value: stocke }], rowCount: 1 }
  if (/^INSERT/.test(s)) return { rows: [appliquerUpsert(s, params)], rowCount: 1 }
  return { rows: [], rowCount: 0 }
}

/** Les requêtes passées au client, réduites à leur nature. */
const sqlPasses = () =>
  client.query.mock.calls.map(([sql]) => {
    const s = String(sql).trim()
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(s)) return s
    if (/FOR UPDATE/.test(s)) return 'LOCK'
    if (/unnest/.test(s)) return 'VERSIONS'
    if (/^INSERT/.test(s)) return 'UPSERT'
    if (/^SELECT value/.test(s)) return 'RELECTURE'
    return s.slice(0, 20)
  })

/** Le SQL de l'UPSERT émis, espaces normalisés. */
const sqlUpsert = (): string => {
  const appel = client.query.mock.calls.find(([sql]) => /^INSERT/.test(String(sql).trim()))
  return appel ? String(appel[0]).replace(/\s+/g, ' ') : ''
}

const lot = (changes: unknown) =>
  POST_LOT(
    new Request('http://localhost/api/admin/config/batch/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ changes }),
    })
  )

const une = (key: string, data: unknown) =>
  POST_UNE(
    new Request('http://localhost/api/admin/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ key, data }),
    })
  )

const REGLE = () => ({ version: 1, mondes: { territoire: { blocs: [stat(T1)] }, espece: { blocs: [stat(E1)], presentation: { titres: 'page' } } } })

beforeEach(() => {
  vi.clearAllMocks()
  delete process.env.SANDBOX_ADMIN_ENABLED
  stocke = undefined
  horloge = 0
  mockAuth.mockResolvedValue({ user: { name: 'admin' } } as never)
  mockConnect.mockResolvedValue(client as never)
  client.query.mockImplementation(async (sql: string, params?: unknown[]) => fauxClient(String(sql), params))
})

// ─── AC3 : l'écriture par chemin ─────────────────────────────────────────────

describe('AC3 — une feuille, jamais la valeur entière', () => {
  it('écrit `mondes.espece.blocs` par `jsonb_set`, sur la clé de table `layout_config`', async () => {
    stocke = REGLE()
    const res = await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E2)] } } } }])
    expect(res.status).toBe(200)
    const sql = sqlUpsert()
    expect(sql).toContain("VALUES ('layout_config', $1::jsonb, NOW())")
    expect(sql).toContain("'{mondes,espece,blocs}', $2::jsonb, true)")
    expect(sql).not.toMatch(/SET value = \$\d+::jsonb/)
    expect(sqlPasses()).toEqual(['BEGIN', 'LOCK', 'RELECTURE', 'UPSERT', 'COMMIT'])
  })

  it('garantit `mondes` puis `mondes.<monde>` AVANT la feuille', async () => {
    await lot([{ key: CLE, data: { mondes: { espece: { presentation: { titres: 'page' } } } } }])
    const sql = sqlUpsert()
    const iMondes = sql.indexOf("'{mondes}'")
    const iMonde = sql.indexOf("'{mondes,espece}'")
    const iFeuille = sql.indexOf("'{mondes,espece,presentation}'")
    expect(iMondes).toBeGreaterThan(-1)
    expect(iMondes).toBeLessThan(iMonde)
    expect(iMonde).toBeLessThan(iFeuille)
    // Un intermédiaire illisible est remplacé par `{}`, un objet est repris.
    expect(sql).toMatch(/CASE WHEN jsonb_typeof\([^)]*value->'mondes'\) = 'object'/)
    expect(sql).toMatch(/CASE WHEN jsonb_typeof\([^)]*value #> '\{mondes,espece\}'\) = 'object'/)
  })

  it('deux mondes : quatre feuilles au plus, toutes path-scopées', async () => {
    await lot([
      {
        key: CLE,
        data: {
          mondes: {
            territoire: { blocs: [stat(T1)], presentation: { ordre: 'admin' } },
            espece: { blocs: [stat(E1)], presentation: { titres: 'page' } },
          },
        },
      },
    ])
    const sql = sqlUpsert()
    const feuilles = sql.match(/'\{mondes,(territoire|espece),(blocs|presentation)\}', \$\d+::jsonb, true\)/g) ?? []
    expect(feuilles).toHaveLength(4)
    expect(sql).not.toMatch(/SET value = \$\d+::jsonb/)
  })

  it('`version` n’est posée que sur une base qui ne porte ni `version` ni `mondes`', async () => {
    await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E1)] } } } }])
    const sql = sqlUpsert()
    // Valeur non objet : on repart de `{"version":1}` ; base sans version ni mondes : tamponnée.
    expect(sql).toMatch(/CASE WHEN jsonb_typeof\([^)]*\.value\) IS DISTINCT FROM 'object' THEN '\{"version":1\}'::jsonb/)
    expect(sql).toMatch(/WHEN [^ ]*\.value \? 'version' OR [^ ]*\.value \? 'mondes' THEN [^ ]*\.value/)
    expect(sql).toMatch(/ELSE jsonb_set\([^ ]*\.value, '\{version\}', '1'::jsonb, true\) END/)
    // ⛔ Jamais un `COALESCE(... 'version' ...)` nu : il tamponnerait une ligne qui porte `mondes` sans `version`.
    expect(sql).not.toMatch(/COALESCE\([^)]*'version'/)
  })

  it('ligne absente : la branche INSERT porte `{ version: 1, mondes }`', async () => {
    const res = await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E1)] } } } }])
    expect(res.status).toBe(200)
    const appel = client.query.mock.calls.find(([sql]) => /^INSERT/.test(String(sql).trim()))!
    expect(JSON.parse(String((appel[1] as unknown[])[0]))).toEqual({ version: 1, mondes: { espece: { blocs: [stat(E1)] } } })
    expect(stocke).toEqual({ version: 1, mondes: { espece: { blocs: [stat(E1)] } } })
  })

  it('valeur scalaire en base : repli `{}` pour la base et pour `mondes`, 200', async () => {
    stocke = 'scalaire'
    const res = await lot([{ key: CLE, data: { mondes: { territoire: { blocs: [stat(T1)] } } } }])
    expect(res.status).toBe(200)
    expect(sqlUpsert()).toContain("ELSE '{}'::jsonb END")
  })

  it('l’autre monde reste intact (faux client)', async () => {
    stocke = REGLE()
    const territoireAvant = JSON.stringify((stocke as { mondes: Valeur }).mondes.territoire)
    await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E2)] } } } }])
    const apres = stocke as { mondes: Record<string, Valeur> }
    expect(JSON.stringify(apres.mondes.territoire)).toBe(territoireAvant)
    // La feuille `presentation` du monde écrit n'est pas touchée par l'écriture de `blocs`.
    expect(apres.mondes.espece).toEqual({ blocs: [stat(E2)], presentation: { titres: 'page' } })
  })
})

describe('AC11 — statiquement, une écriture d’un monde ne nomme jamais l’autre', () => {
  it.each([
    ['espece', 'territoire'],
    ['territoire', 'espece'],
  ])('écriture `%s` seule : `{mondes,%s}` absent de l’UPDATE comme du RETURNING', async (ecrit, autre) => {
    const monde = ecrit === 'espece' ? { blocs: [stat(E1)] } : { blocs: [stat(T1)] }
    await lot([{ key: CLE, data: { mondes: { [ecrit]: monde } } }])
    const sql = sqlUpsert()
    expect(sql).toContain(`{mondes,${ecrit}}`)
    expect(sql).not.toContain(`{mondes,${autre}`)
    expect(sql).not.toContain(`jeton_${autre}`)
    expect(sql).toMatch(new RegExp(`RETURNING .*md5\\(\\(value #> '\\{mondes,${ecrit}\\}'\\)::text\\) AS jeton_${ecrit}`))
  })
})

// ─── AC4 : refus bruyants, sans requête ──────────────────────────────────────

describe('AC4 — 422 sans `BEGIN`', () => {
  it.each([
    ['fragment hors schéma', { mondes: { espece: { blocs: [{ type: 'carrousel' }] } } }, 'mondes.espece.blocs.0.type'],
    ['payload mixte', { mondes: { territoire: { blocs: [stat(T1)] }, espece: { blocs: 'x' } } }, 'mondes.espece.blocs'],
    ['`version` dans le fragment', { version: 1, mondes: { espece: { blocs: [stat(E1)] } } }, 'version'],
    ['aucun monde', { mondes: {} }, undefined],
    ['un monde sans feuille', { mondes: { espece: {} } }, 'mondes.espece'],
    ['un monde avec feuilles, l’autre sans', { mondes: { territoire: { blocs: [stat(T1)] }, espece: {} } }, 'mondes.espece'],
    ['D-S12 : `presentation.ordre` sous espece', { mondes: { espece: { presentation: { ordre: 'admin' } } } }, 'mondes.espece.presentation.ordre'],
  ])('%s', async (_cas, data, champ) => {
    const res = await lot([{ key: CLE, data }])
    expect(res.status).toBe(422)
    const corps = await res.json()
    expect(corps.cle).toBe(CLE)
    if (champ) expect(corps.champ).toBe(champ)
    expect(mockConnect).not.toHaveBeenCalled()
    expect(client.query).not.toHaveBeenCalled()
  })

  it('400 : `layout_config` entière et `layout_config_monde` dans le même lot', async () => {
    const res = await lot([
      { key: 'layout_config', data: REGLE() },
      { key: CLE, data: { mondes: { espece: { blocs: [stat(E1)] } } } },
    ])
    expect(res.status).toBe(400)
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('400 : deux fois `layout_config_monde`', async () => {
    const res = await lot([
      { key: CLE, data: { mondes: { espece: { blocs: [stat(E1)] } } } },
      { key: CLE, data: { mondes: { territoire: { blocs: [stat(T1)] } } } },
    ])
    expect(res.status).toBe(400)
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('400 : un drapeau `ecraser_illisible` qui n’est pas un booléen', async () => {
    const res = await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E1)] } } }, ecraser_illisible: 'oui' }])
    expect(res.status).toBe(400)
    expect(mockConnect).not.toHaveBeenCalled()
  })
})

// ─── AC4 bis : refus d'écraser un réglage illisible ──────────────────────────

describe('AC4 bis — 409 `layout_illisible`, sous le verrou, par le même client', () => {
  const ILLISIBLE = () => ({
    version: 1,
    mondes: { territoire: { blocs: [{ type: 'carrousel' }, stat(T2)] }, espece: { blocs: [stat(E1)] } },
  })

  it('un monde écrit illisible : 409 qui nomme le monde et les chemins, ROLLBACK, aucun UPSERT', async () => {
    stocke = ILLISIBLE()
    const res = await lot([{ key: CLE, data: { mondes: { territoire: { blocs: [stat(T1)] } } } }])
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({
      error: 'layout_illisible',
      cle: CLE,
      raison: expect.any(String),
      champ: 'mondes.territoire',
      inconnus: ['mondes.territoire.blocs[0]'],
    })
    expect(sqlPasses()).toEqual(['BEGIN', 'LOCK', 'RELECTURE', 'ROLLBACK'])
    expect(mockPoolQuery).not.toHaveBeenCalled()
  })

  it.each([
    ['une `version` inconnue', { version: 2, mondes: { espece: { blocs: [stat(E1)] } } }],
    ['`mondes` sans `version`', { mondes: { espece: { blocs: [stat(E1)] } } }],
  ])('%s : 409 sans champ, aucun UPSERT', async (_cas, valeur) => {
    stocke = valeur
    const res = await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E2)] } } } }])
    expect(res.status).toBe(409)
    const corps = await res.json()
    expect(corps.error).toBe('layout_illisible')
    expect(corps).not.toHaveProperty('champ')
    expect(sqlPasses()).toEqual(['BEGIN', 'LOCK', 'RELECTURE', 'ROLLBACK'])
  })

  it('un monde illisible que le fragment n’écrit pas ne bloque rien : 200, il reste tel quel', async () => {
    stocke = ILLISIBLE()
    const territoireAvant = JSON.stringify((stocke as { mondes: Valeur }).mondes.territoire)
    const res = await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E2)] } } } }])
    expect(res.status).toBe(200)
    expect(JSON.stringify((stocke as { mondes: Valeur }).mondes.territoire)).toBe(territoireAvant)
  })

  it('R5-14 : avec `ecraser_illisible`, 200 ; le monde écrit repart de `{}`, l’autre est intact', async () => {
    stocke = { ...ILLISIBLE(), mondes: { ...ILLISIBLE().mondes, territoire: { blocs: [stat(T2)], carrousel: true } } }
    const especeAvant = JSON.stringify((stocke as { mondes: Valeur }).mondes.espece)
    const res = await lot([
      { key: CLE, data: { mondes: { territoire: { blocs: [stat(T2)], presentation: {} } } }, ecraser_illisible: true },
    ])
    expect(res.status).toBe(200)
    expect(sqlUpsert()).toContain("'{mondes,territoire}', '{}'::jsonb, true)")
    const apres = stocke as { mondes: Record<string, Valeur> }
    expect(apres.mondes.territoire).toEqual({ blocs: [stat(T2)], presentation: {} })
    expect(JSON.stringify(apres.mondes.espece)).toBe(especeAvant)
  })

  it('sans le drapeau, le monde écrit est repris (jamais repart de `{}`)', async () => {
    stocke = REGLE()
    await lot([{ key: CLE, data: { mondes: { territoire: { blocs: [stat(T2)] } } } }])
    expect(sqlUpsert()).not.toContain("'{mondes,territoire}', '{}'::jsonb, true)")
  })
})

// ─── Story backlog-bandeau-1, AC8 : le pointeur de section, sous le verrou ───

describe('backlog-bandeau-1, AC8 : `section_initiale` d’une présentation postée seule', () => {
  const S1 = 'sec-aaaaaa'
  const S2 = 'sec-bbbbbb'
  const AVEC_SECTIONS = () => ({
    version: 1,
    mondes: {
      territoire: {
        blocs: [{ type: 'section', id: S1, titre: 'Un', blocs: [stat(T1)] }, { type: 'section', id: S2, titre: 'Deux', blocs: [stat(T2)] }],
        presentation: { section_initiale: S1 },
      },
    },
  })

  it('pointeur vers une section des blocs stockés : 200', async () => {
    stocke = AVEC_SECTIONS()
    const res = await lot([{ key: CLE, data: { mondes: { territoire: { presentation: { section_initiale: S2 } } } } }])
    expect(res.status).toBe(200)
    expect((stocke as { mondes: Record<string, Valeur> }).mondes.territoire.presentation).toEqual({ section_initiale: S2 })
  })

  it('pointeur vers une section absente des blocs stockés : 422 qui nomme le champ, ROLLBACK, aucun UPSERT', async () => {
    stocke = AVEC_SECTIONS()
    const res = await lot([{ key: CLE, data: { mondes: { territoire: { presentation: { section_initiale: 'sec-zzzzzz' } } } } }])
    expect(res.status).toBe(422)
    const corps = await res.json()
    expect(corps.champ).toBe('mondes.territoire.presentation.section_initiale')
    expect(JSON.stringify(corps)).toContain('sec-zzzzzz')
    expect(sqlPasses()).toEqual(['BEGIN', 'LOCK', 'RELECTURE', 'ROLLBACK'])
  })

  it('monde stocké illisible et pointeur invalide : 409 `layout_illisible` d’abord', async () => {
    stocke = { version: 1, mondes: { territoire: { blocs: [{ type: 'carrousel' }], presentation: {} } } }
    const res = await lot([{ key: CLE, data: { mondes: { territoire: { presentation: { section_initiale: 'sec-zzzzzz' } } } } }])
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('layout_illisible')
  })

  it('blocs seuls qui retirent la section pointée par la présentation stockée : 200, aucun contrôle', async () => {
    stocke = AVEC_SECTIONS()
    const res = await lot([{ key: CLE, data: { mondes: { territoire: { blocs: [stat(T1), stat(T2)] } } } }])
    expect(res.status).toBe(200)
  })

  it('les deux feuilles avec `ecraser_illisible` et un pointeur valide : 200', async () => {
    stocke = { version: 1, mondes: { territoire: { blocs: [stat(T1)], carrousel: true } } }
    const blocs = [{ type: 'section', id: S1, titre: 'Un', blocs: [stat(T1)] }]
    const res = await lot([
      { key: CLE, data: { mondes: { territoire: { blocs, presentation: { section_initiale: S1 } } } }, ecraser_illisible: true },
    ])
    expect(res.status).toBe(200)
  })

  // Story `backlog-bandeau-5` (AC1) : `lateral` est écrivable ; la disposition suivante reste refusée.
  it('`lateral` postée : 200, la présentation est écrite', async () => {
    stocke = AVEC_SECTIONS()
    const res = await lot([{ key: CLE, data: { mondes: { territoire: { presentation: { disposition: 'lateral' } } } } }])
    expect(res.status).toBe(200)
    expect(sqlPasses()).toEqual(['BEGIN', 'LOCK', 'RELECTURE', 'UPSERT', 'COMMIT'])
  })

  it('une disposition inconnue postée : 422 qui nomme `disposition`, sans `BEGIN`', async () => {
    stocke = AVEC_SECTIONS()
    const res = await lot([{ key: CLE, data: { mondes: { territoire: { presentation: { disposition: 'mosaique' } } } } }])
    expect(res.status).toBe(422)
    expect(JSON.stringify(await res.json())).toContain('disposition')
    expect(sqlPasses()).not.toContain('BEGIN')
  })
})

// ─── AC4 ter : une version par monde ─────────────────────────────────────────

describe('AC4 ter — une version par monde', () => {
  const jetonDe = (m: string) => jeton(lireChemin(stocke, ['mondes', m]))

  it('le 200 rend `versions[<clé>.<monde>]` des mondes écrits, jamais `versions[<clé>]`', async () => {
    stocke = REGLE()
    const res = await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E2)] } } }, version: jetonDe('espece') }])
    expect(res.status).toBe(200)
    const corps = await res.json()
    expect(corps.updated_at[CLE]).toEqual(expect.any(String))
    expect(corps.versions).toEqual({ [`${CLE}.espece`]: jetonDe('espece') })
  })

  it('brouillon Espèces gardé, Territoires enregistré, puis Espèces : aucun faux 409', async () => {
    stocke = REGLE()
    const jetonEspeceLu = jetonDe('espece')
    const t = await lot([{ key: CLE, data: { mondes: { territoire: { blocs: [stat(T2)] } } }, version: jetonDe('territoire') }])
    expect(t.status).toBe(200)
    const e = await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E2)] } } }, version: jetonEspeceLu }])
    expect(e.status).toBe(200)
  })

  it('un vrai conflit dans le même monde : 409 `conflit_version`, aucun UPSERT', async () => {
    stocke = REGLE()
    const jetonEspeceLu = jetonDe('espece')
    // Un autre onglet enregistre le monde Espèces entre la lecture et l'enregistrement.
    expect((await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E2)] } } }, version: jetonEspeceLu }])).status).toBe(200)
    client.query.mockClear()
    const res = await lot([{ key: CLE, data: { mondes: { espece: { presentation: { titres: 'sommaire' } } } }, version: jetonEspeceLu }])
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflit_version', cles: [CLE] })
    expect(sqlPasses()).toEqual(['BEGIN', 'LOCK', 'VERSIONS', 'ROLLBACK'])
  })

  it('le contrôle de version passe AVANT la relecture d’illisibilité, sous le même verrou', async () => {
    stocke = REGLE()
    const jetonLu = jetonDe('espece')
    await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E2)] } } }, version: jetonLu }])
    expect(sqlPasses()).toEqual(['BEGIN', 'LOCK', 'VERSIONS', 'RELECTURE', 'UPSERT', 'COMMIT'])
    const versions = client.query.mock.calls.find(([sql]) => /unnest/.test(String(sql)))!
    expect(String(versions[0])).toMatch(/md5\(\(a\.value #> v\.chemin::text\[\]\)::text\)/)
    expect(versions[1]).toEqual([[CLE], ['layout_config'], ['{mondes,espece}'], [jetonLu]])
  })

  it('jeton `null` : le monde doit être absent', async () => {
    stocke = { version: 1, mondes: { territoire: { blocs: [stat(T1)] } } }
    expect((await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E1)] } } }, version: null }])).status).toBe(200)
    expect((await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E2)] } } }, version: null }])).status).toBe(409)
  })

  it('400 « Version illisible » : un horodatage sur `layout_config_monde`', async () => {
    const res = await lot([{ key: CLE, data: { mondes: { espece: { blocs: [stat(E1)] } } }, version: '2026-10-18 10:00:00.000001+00' }])
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Version illisible', cle: CLE })
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('400 : deux mondes et une `version` (une version ne couvre qu’une portée)', async () => {
    const res = await lot([
      { key: CLE, data: { mondes: { territoire: { blocs: [stat(T1)] }, espece: { blocs: [stat(E1)] } } }, version: 'a'.repeat(32) },
    ])
    expect(res.status).toBe(400)
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('deux mondes sans `version` restent admis (opérateur, story 16)', async () => {
    const res = await lot([{ key: CLE, data: { mondes: { territoire: { blocs: [stat(T1)] }, espece: { blocs: [stat(E1)] } } } }])
    expect(res.status).toBe(200)
    expect(Object.keys((await res.json()).versions).sort()).toEqual([`${CLE}.espece`, `${CLE}.territoire`])
  })

  it('la clé entière `layout_config` garde son jeton horodatage (AC5)', async () => {
    const res = await lot([{ key: 'layout_config', data: REGLE() }])
    expect(res.status).toBe(200)
    expect(sqlUpsert()).toMatch(/SET value = \$2::jsonb/)
    expect((await res.json()).versions).toEqual({ layout_config: expect.stringMatching(/^2026-10-18/) })
  })
})

// ─── AC4 quater : la route unitaire refuse ───────────────────────────────────

describe('AC4 quater — la route unitaire refuse toute clé logique à portées', () => {
  it('400 « écriture par lot seulement », sans aucune requête', async () => {
    const res = await une(CLE, { mondes: { espece: { blocs: [stat(E1)] } } })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Écriture par lot seulement', cle: CLE })
    expect(mockPoolQuery).not.toHaveBeenCalled()
    expect(mockConnect).not.toHaveBeenCalled()
  })

  it('la clé entière `layout_config` reste écrivable par la route unitaire (AC5)', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date(), version: 'v' }], rowCount: 1 } as never)
    const res = await une('layout_config', REGLE())
    expect(res.status).toBe(200)
  })
})

// ─── GET : jetons par monde ──────────────────────────────────────────────────

describe('AC4 ter — le GET sert un jeton par monde, calculé dans la base', () => {
  const versionsDuGet = async (lignes: Valeur[]) => {
    mockPoolQuery.mockImplementation(async (sql: unknown) => {
      if (/updated_at::text/.test(String(sql))) return { rows: lignes } as never
      return { rows: [] } as never
    })
    return (await (await GET()).json()).versions as Record<string, string | null>
  }

  it('la requête calcule le md5 de chaque monde par `#>` sur la valeur, noms et chemins en paramètres', async () => {
    await versionsDuGet([])
    const [sql, params] = mockPoolQuery.mock.calls.find(([s]) => /updated_at::text/.test(String(s)))!
    expect(String(sql)).toMatch(/md5\(\(value #> \$\d+::text\[\]\)::text\)/)
    expect(params).toEqual(['layout_config', `${CLE}.territoire`, '{mondes,territoire}', `${CLE}.espece`, '{mondes,espece}'])
  })

  it('ligne présente : `versions[<clé>.<monde>]` pour chaque monde, `null` pour un monde absent', async () => {
    const versions = await versionsDuGet([
      {
        key: 'layout_config',
        updated_at: new Date(),
        version: '2026-10-18 10:00:00+00',
        jetons: { [`${CLE}.territoire`]: 'f'.repeat(32), [`${CLE}.espece`]: null },
      },
    ])
    expect(versions[`${CLE}.territoire`]).toBe('f'.repeat(32))
    expect(versions[`${CLE}.espece`]).toBeNull()
    expect(versions.layout_config).toBe('2026-10-18 10:00:00+00')
  })

  it('ligne absente : un jeton `null` explicite par monde (jamais `undefined`, qui désactiverait le contrôle)', async () => {
    const versions = await versionsDuGet([{ key: 'theme', updated_at: new Date(), version: '2026-10-18 10:00:00+00', jetons: null }])
    expect(versions['layout_config_monde.territoire']).toBeNull()
    expect(versions['layout_config_monde.espece']).toBeNull()
    expect(Object.keys(versions)).toContain('theme')
  })
})
