// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Replis honnêtes et ceinture des deux routes territoire lourdes — story A5
 * (`backlog-fix-pnr-points-calendar-500`), AC10 → AC15 et AC19.
 *
 * Ce que ces tests protègent : la panne mesurée le 2026-09-12 sur `/territoire/pnr/FR8000057`
 * (deux `500` après 60 s) et, tout autant, son remède mal posé — une garde qui dégraderait
 * un territoire ordinaire ne casserait rien de visible, elle retirerait seulement une carte
 * et un calendrier à tout le parc.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

// ⚠️ A7 — `importOriginal`, et les quatre constantes ne sont plus RECOPIÉES ici. Le mock nu
// d'origine faisait que les assertions d'ordre des plafonds **comparaient le mock à lui-même**
// (relevé dans `db.poolHygiene.test.ts`, AC14 : porter la vraie ceinture à 50 s laissait cette
// suite entièrement verte). `motifCoupure` doit en outre être le VRAI : c'est lui que les
// routes consultent pour classer un rejet sans `code`, et un faux le rendrait tautologique.
vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  const queryWithTimeout = vi.fn((sql: unknown, params: unknown) => query(sql, params))
  return { ...reel, default: { query }, queryWithTimeout }
})
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: vi.fn(async () => ({ regnes: [] })),
  sqlFiltreRegne: () => ({ clause: '', params: [] }),
  sqlPerimetreRegne: () => ({ joins: '', clause: '', params: [] }),
}))
vi.mock('@/lib/territoireVolume', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/territoireVolume')>()),
  decideVolumeTerritoire: vi.fn(),
}))

import pool, {
  queryWithTimeout,
  TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS,
} from '@/lib/db'
import { decideVolumeTerritoire, TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD } from '@/lib/territoireVolume'
import { GET as getPoints } from '../territoires/points/route'
import { GET as getCalendar } from '../territoires/calendar/route'

const mockQuery = vi.mocked(pool.query)
const mockTimeout = vi.mocked(queryWithTimeout)
const mockDecide = vi.mocked(decideVolumeTerritoire)

const reqPoints = (q: string) => new Request(`http://localhost/api/territoires/points${q}`)
const reqCal = (q: string) => new Request(`http://localhost/api/territoires/calendar${q}`)
const PNR = '?type=pnr&code=FR8000057'
const COMMUNE = '?type=com&code=80021'

const pointRow = {
  id_synthese: 1, lon: 1.5, lat: 50.1, an_obs: 2024, mois_obs: 6, cd_ref: '4001',
  groupe: 'Oiseaux', group2: 'Oiseaux', ordre: 'O', famille: 'F',
  nom_scientifique: 'Turdus merula', nom_vulgaire: 'Merle noir',
}

beforeEach(() => {
  mockQuery.mockReset()
  mockTimeout.mockClear()
  mockDecide.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

// ─── AC10 / AC11 / AC12 — au-dessus du seuil, un état NOMMÉ ──────────────────────────

describe('AC10-AC12 — au-dessus du seuil, les deux routes rendent un état dégradé nommé', () => {
  beforeEach(() => {
    mockDecide.mockResolvedValue({ tooLarge: true, nbObs: 509_447 })
  })

  it('points : 200, aucune feature, marqueur `degrade` complet — jamais un 500', async () => {
    const res = await getPoints(reqPoints(PNR))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toEqual([])
    expect(body.meta.degrade).toEqual({
      raison: 'volume', nbObs: 509_447, seuil: TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD,
    })
  })

  it('⛔ points : la requête coûteuse n\'est PAS exécutée — c\'est TOUT l\'intérêt de la garde', async () => {
    await getPoints(reqPoints(PNR))
    // Une garde posée APRÈS la requête ne protégerait de rien : la page attendrait
    // toujours ses 60 s, elle afficherait seulement un plus joli message à l'arrivée.
    expect(mockTimeout).not.toHaveBeenCalled()
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('calendar : 200, `days` vide MAIS accompagné du marqueur — jamais un tableau nu', async () => {
    const res = await getCalendar(reqCal(PNR))
    expect(res.status).toBe(200)
    const body = await res.json()
    // ⛔ Un `[]` nu dirait « aucune observation » sur une zone qui en porte 509 447.
    expect(body).toEqual({
      days: [],
      degrade: { raison: 'volume', nbObs: 509_447, seuil: TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD },
    })
  })

  it('calendar : la requête coûteuse n\'est pas exécutée non plus', async () => {
    await getCalendar(reqCal(PNR))
    expect(mockTimeout).not.toHaveBeenCalled()
  })

  it('l\'état `volume` est STABLE ⇒ il se cache comme un agrégat', async () => {
    const res = await getPoints(reqPoints(PNR))
    expect(res.headers.get('Cache-Control')).toMatch(/s-maxage/)
  })
})

// ─── AC13 — aucun échantillonnage, nulle part ────────────────────────────────────────

describe('AC13 — aucun échantillonnage n\'est introduit', () => {
  it('la réponse dégradée sert ZÉRO point, jamais un sous-ensemble', async () => {
    mockDecide.mockResolvedValue({ tooLarge: true, nbObs: 509_447 })
    const body = await (await getPoints(reqPoints(PNR))).json()
    expect(body.features).toHaveLength(0)
    expect(body.meta.returned).toBe(0)
  })

  it('⛔ le SQL des deux routes ne porte aucune primitive d\'échantillonnage', async () => {
    // Une carte au dixième aurait l'air complète et mentirait sur la répartition :
    // même famille de faute que le sur-comptage d'espèces d'INV-004.
    mockDecide.mockResolvedValue({ tooLarge: false, nbObs: 1_000 })
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await getPoints(reqPoints(COMMUNE))
    await getCalendar(reqCal(COMMUNE))
    const sqls = mockQuery.mock.calls.map(c => String(c[0]))
    // points : les points puis le compteur des non ponctuelles (story backlog-sensibilite-5a).
    expect(sqls).toHaveLength(3)
    for (const sql of sqls) {
      expect(sql).not.toMatch(/TABLESAMPLE/i)
      expect(sql).not.toMatch(/\brandom\s*\(/i)
      expect(sql).not.toMatch(/id_synthese\s*%/)
    }
  })
})

// ─── AC14 / AC15 — la ceinture, et lequel des quatre plafonds mord ───────────────────

describe('AC14 — la ceinture de route est le plus bas des quatre plafonds', () => {
  it('les deux routes passent leur plafond de route à queryWithTimeout', async () => {
    mockDecide.mockResolvedValue({ tooLarge: false, nbObs: 1_000 })
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await getPoints(reqPoints(COMMUNE))
    await getCalendar(reqCal(COMMUNE))
    // points : ses deux lectures passent par la ceinture (story backlog-sensibilite-5a).
    expect(mockTimeout).toHaveBeenCalledTimes(3)
    for (const call of mockTimeout.mock.calls) {
      expect(call[2]).toBe(TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS)
    }
  })

  // ⛔ **L'ORDRE des quatre plafonds n'est PAS gardé ici, et il ne peut pas l'être.** Les trois
  // constantes de ce fichier viennent du `vi.mock('@/lib/db')` déclaré en tête : une assertion
  // `30_000 < 35_000 < 45_000` écrite ici **compare le mock à lui-même** et reste verte quand la
  // VRAIE ceinture passe à 50 s — mutation exécutée en revue adverse le 2026-09-13, suite
  // entièrement verte. La garde vit donc là où les valeurs sont réelles :
  // `src/lib/__tests__/db.poolHygiene.test.ts` → « A5/AC14 — ORDRE des QUATRE plafonds ».
  // ⚠️ Ne pas la réécrire ici : elle y redeviendrait tautologique sans que rien ne le dise.
})

describe('AC15 — une requête coupée (57014) rend un dégradé gracieux, jamais un 500', () => {
  const coupure = Object.assign(new Error('canceling statement due to statement timeout'), {
    code: '57014',
  })

  beforeEach(() => { mockDecide.mockResolvedValue({ tooLarge: false, nbObs: null }) })

  it('points : 200 + raison `coupure`, et nbObs NULL (on ne l\'a pas mesuré)', async () => {
    mockQuery.mockRejectedValue(coupure)
    const res = await getPoints(reqPoints('?type=mailles&code=E080N250'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.features).toEqual([])
    expect(body.meta.degrade.raison).toBe('coupure')
    expect(body.meta.degrade.nbObs).toBeNull()
  })

  it('calendar : 200 + raison `coupure`', async () => {
    mockQuery.mockRejectedValue(coupure)
    const res = await getCalendar(reqCal('?type=mailles&code=E080N250'))
    expect(res.status).toBe(200)
    expect((await res.json()).degrade.raison).toBe('coupure')
  })

  it('⛔ une coupure est TRANSITOIRE ⇒ `no-store`, jamais 24 h de cache', async () => {
    // Cacher un incident figerait l'état dégradé d'un territoire qui fonctionne, pour un
    // jour entier, à cause d'une seule requête malchanceuse.
    mockQuery.mockRejectedValue(coupure)
    const res = await getPoints(reqPoints(COMMUNE))
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('une erreur qui n\'est PAS une coupure reste un 500 (un vrai bug ne se déguise pas)', async () => {
    mockQuery.mockRejectedValue(new Error('boom'))
    expect((await getPoints(reqPoints(COMMUNE))).status).toBe(500)
    expect((await getCalendar(reqCal(COMMUNE))).status).toBe(500)
  })
})

// ─── A7/AC5 + AC6 — les DEUX rejets SANS `code`, ceux qui rendaient encore un 500 ─────
//
// ⛔ **Ce que ce bloc garde, et pourquoi il n'existait pas.** Le tableau des quatre plafonds
// d'A5 affirmait « c'est la ceinture de route qui mord, TOUJOURS ». Vrai du temps d'EXÉCUTION,
// faux du temps d'ATTENTE : deux rejets sortent sans `code` et le test `=== '57014'` les
// laissait filer jusqu'au `500` — c'est-à-dire exactement ce qu'A5 existe pour supprimer.
//
//   · **famine du pool** — `connectionTimeoutMillis` (5 s). Aucune connexion obtenue, la
//     requête n'a JAMAIS atteint Postgres. Mesuré le 2026-09-13 sur `bas-biodivhdf` : à huit
//     requêtes concurrentes, une salve sur trois rend 2 × 500 à 5,45 s ;
//   · **`query_timeout` client** — `pg` renonce à 35 s, le serveur continue.
//
// ⚠️ C'est la branche la PLUS PROBABLE depuis A5, qui fait tenir les clients 20 s au lieu de
// les voir mourir à 60 : la file s'allonge d'autant.

describe('A7/AC5 — un rejet SANS `code` rend le dégradé, jamais un 500', () => {
  beforeEach(() => { mockDecide.mockResolvedValue({ tooLarge: false, nbObs: null }) })

  /**
   * Les deux formes que chaque rejet peut prendre, et les deux comptent.
   *
   * ⛔ La forme BRUTE est celle qui arrive quand l'erreur n'est pas passée par
   * `journaliserCoupure` — c'est le cas de l'échec d'acquisition avant A7, et ce sera encore
   * le cas de tout chemin futur qui appellerait `pool.connect()` sans garde. La forme BAPTISÉE
   * est celle que `db.ts` produit désormais. Ne tester que la seconde reviendrait à supposer
   * résolu le problème même que ce bloc surveille.
   */
  const rejets = [
    { nom: 'famine du pool, forme BRUTE (message interne de pg-pool)',
      err: Object.assign(new Error('timeout exceeded when trying to connect'), { code: undefined }) },
    { nom: 'famine du pool, forme BAPTISÉE par db.ts',
      err: Object.assign(new Error('timeout exceeded when trying to connect'), { code: 'DB_POOL_TIMEOUT' }) },
    { nom: 'query_timeout client, forme BRUTE (message interne de pg)',
      err: Object.assign(new Error('Query read timeout'), { code: undefined }) },
    { nom: 'query_timeout client, forme BAPTISÉE par db.ts',
      err: Object.assign(new Error('Query read timeout'), { code: 'DB_QUERY_TIMEOUT' }) },
    // ── B11/AC08 — LE QUATRIÈME MOTIF, et les deux routes le rataient en SILENCE ──────────
    //
    // ⛔ C'est l'AC que l'oubli de D3 fait échouer, et le seul qui distingue un triage COMPLET
    // d'un triage RECOPIÉ. Le test historique `motif === 'pool' || motif === 'client'`
    // compilait, restait vert, et faisait tomber `'connexion'` dans la branche générique —
    // c'est-à-dire dans le 500 que ces deux routes existent pour ne plus rendre. TypeScript ne
    // peut pas le voir : un `||` de deux littéraux d'une union de quatre est parfaitement légal.
    { nom: 'B11 — connexion perdue (socket morte), forme BRUTE (message interne de pg)',
      err: Object.assign(new Error('Connection terminated unexpectedly'), { code: undefined }) },
    { nom: 'B11 — connexion perdue, forme BAPTISÉE par db.ts',
      err: Object.assign(new Error('Connection terminated unexpectedly'), { code: 'DB_CONNECTION_LOST' }) },
    // ⛔ La SECONDE forme de famine, trouvée par B11 et absente d'`A8-revue-5` : `pg-pool` a
    // DEUX chemins de dépassement de `connectionTimeoutMillis`, et celui-ci (`index.js:276`,
    // création d'un client neuf dont la connexion TCP/TLS expire) n'était reconnu par personne.
    // ⚠️ C'est le chemin qu'emprunte un tunnel SSH qui vient de redémarrer, c'est-à-dire
    // l'infrastructure RÉELLE de ce projet : ces deux routes, qui se croyaient gardées depuis
    // A7, rendaient donc un 500 sur le mode de panne le plus probable de l'application.
    { nom: 'B11 — famine du pool par connexion neuve (pg-pool:276), forme BRUTE',
      err: Object.assign(new Error('Connection terminated due to connection timeout'), { code: undefined }) },
  ]

  it.each(rejets)('points — $nom ⇒ 200 dégradé', async ({ err }) => {
    mockQuery.mockRejectedValue(err)
    const res = await getPoints(reqPoints(COMMUNE))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.features).toEqual([])
    expect(body.meta.degrade.raison).toBe('coupure')
    expect(body.meta.degrade.nbObs).toBeNull()
    // ⚠️ Transitoire par nature : cacher 24 h l'incident figerait l'état dégradé d'un
    // territoire qui fonctionne.
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it.each(rejets)('calendar — $nom ⇒ 200 dégradé', async ({ err }) => {
    mockQuery.mockRejectedValue(err)
    const res = await getCalendar(reqCal(COMMUNE))
    expect(res.status).toBe(200)
    expect((await res.json()).degrade.raison).toBe('coupure')
  })

  it('⛔ contre-épreuve : un rejet sans `code` au message INCONNU reste un 500', async () => {
    // Sans elle, « rend le dégradé » pourrait être obtenu en avalant toute erreur sans code,
    // c'est-à-dire en déguisant les vraies pannes — le risque nommé par la story (D4).
    //
    // ⚠️ **B11 — ce cas portait `'connection terminated unexpectedly'` (minuscule).** Il était
    // devenu à UNE MAJUSCULE d'être reconnu comme le motif `'connexion'` : il ne prouvait donc
    // plus « message inconnu », il prouvait accidentellement la sensibilité à la casse. Un
    // message franchement étranger est ce qu'il faut ici.
    mockQuery.mockRejectedValue(Object.assign(new Error('ECONNRESET during handshake'), { code: undefined }))
    expect((await getPoints(reqPoints(COMMUNE))).status).toBe(500)
    expect((await getCalendar(reqCal(COMMUNE))).status).toBe(500)
  })

  it('⛔ B11/D4 — `Connection terminated` NU reste un 500 : c’est notre propre `pool.end()`', async () => {
    // Même ligne de `pg` que la socket morte, branche `_ending === true`. Le trier rendrait un
    // dégradé de PRODUCTION pendant un arrêt VOLONTAIRE. La distinction tient à UN MOT : ce
    // test existe pour qu'un `startsWith('Connection terminated')` « simplificateur » rougisse.
    mockQuery.mockRejectedValue(Object.assign(new Error('Connection terminated'), { code: undefined }))
    expect((await getPoints(reqPoints(COMMUNE))).status).toBe(500)
    expect((await getCalendar(reqCal(COMMUNE))).status).toBe(500)
  })

  it('⛔ B11/AC10 — INV-005 : un `42P01` reste un 500, jamais un dégradé ni un 503', async () => {
    // La classe d'erreur la PLUS PROCHE de celles qu'on trie. Sur une instance `mdv` dont une
    // VM manque par construction, l'avaler remplacerait un repli gracieux qui fonctionne par
    // une panne d'infrastructure inventée.
    for (const code of ['42P01', '42703']) {
      mockQuery.mockRejectedValue(Object.assign(new Error('relation does not exist'), { code }))
      expect((await getCalendar(reqCal(COMMUNE))).status).toBe(500)
    }
    // `points` lit la couche de diffusion depuis `backlog-sensibilite-5a` : une couche absente
    // (`42P01`) rend le 503 NOMMÉ `diffusion_indisponible` de B7, distinct du dégradé de coupure ;
    // une colonne absente (`42703`) reste un 500.
    mockQuery.mockRejectedValue(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    const couche = await getPoints(reqPoints(COMMUNE))
    expect(couche.status).toBe(503)
    const corps = await couche.json()
    expect(corps).toEqual({ error: 'diffusion_indisponible' })
    expect(corps.meta?.degrade).toBeUndefined()
    mockQuery.mockRejectedValue(Object.assign(new Error('column does not exist'), { code: '42703' }))
    expect((await getPoints(reqPoints(COMMUNE))).status).toBe(500)
  })
})

describe('A7/AC6 — les DEUX motifs sont journalisés, et ils sont DISTINCTS', () => {
  // ⛔ « C'était trop long » et « il n'y avait plus de connexion » appellent deux remèdes
  // OPPOSÉS : on optimise la requête dans un cas, on dimensionne le pool dans l'autre. Les
  // confondre a déjà coûté une story — d'où l'exigence, ici, que les deux journaux diffèrent.
  beforeEach(() => { mockDecide.mockResolvedValue({ tooLarge: false, nbObs: null }) })

  /** Rend la ligne `console.error` émise par la route pour ce rejet. */
  async function journalPour(err: unknown): Promise<string> {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockQuery.mockRejectedValue(err)
      await getPoints(reqPoints(COMMUNE))
      return spy.mock.calls.map((c) => c.join(' ')).join('\n')
    } finally {
      spy.mockRestore()
    }
  }

  it('la famine du pool et le query_timeout ne produisent PAS le même journal', async () => {
    const famine = await journalPour(
      Object.assign(new Error('timeout exceeded when trying to connect'), { code: 'DB_POOL_TIMEOUT' }),
    )
    const lent = await journalPour(
      Object.assign(new Error('Query read timeout'), { code: 'DB_QUERY_TIMEOUT' }),
    )

    expect(famine).toContain('DB_POOL_TIMEOUT')
    expect(lent).toContain('DB_QUERY_TIMEOUT')
    expect(famine).not.toContain('DB_QUERY_TIMEOUT')
    expect(lent).not.toContain('DB_POOL_TIMEOUT')
    expect(famine).not.toBe(lent)
  })

  it('B11 — la CONNEXION PERDUE n’est confondue avec AUCUN des trois autres motifs', async () => {
    // ⛔ Trois remèdes, trois journaux : optimiser une requête (`client`), dimensionner le pool
    // (`pool`), réparer le lien (`connexion`). Un journal qui les confond envoie l'opérateur
    // sur le mauvais, et c'est la seule chose que cette story livre réellement (§F4).
    const morte = await journalPour(
      Object.assign(new Error('Connection terminated unexpectedly'), { code: 'DB_CONNECTION_LOST' }),
    )
    expect(morte).toContain('CONNEXION PERDUE')
    expect(morte).toContain('DB_CONNECTION_LOST')
    expect(morte).not.toContain('FAMINE DU POOL')
    expect(morte).not.toContain('DB_POOL_TIMEOUT')
    expect(morte).not.toContain('DB_QUERY_TIMEOUT')
  })

  it('B11 — la SECONDE forme de famine (`pg-pool:276`) journalise FAMINE, pas CONNEXION PERDUE', async () => {
    // ⛔ Son message commence par `'Connection terminated'`, comme la socket morte — et le
    // remède est l'OPPOSÉ : le pool est à sec, le lien n'a rien à réparer.
    const famineNeuve = await journalPour(
      Object.assign(new Error('Connection terminated due to connection timeout'), { code: undefined }),
    )
    expect(famineNeuve).toContain('FAMINE DU POOL')
    expect(famineNeuve).not.toContain('CONNEXION PERDUE')
  })

  it('et aucun des deux n\'est confondu avec la coupure de ceinture `57014`', async () => {
    const ceinture = await journalPour(
      Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' }),
    )
    expect(ceinture).toContain('57014')
    expect(ceinture).not.toContain('DB_POOL_TIMEOUT')
    expect(ceinture).not.toContain('DB_QUERY_TIMEOUT')
  })
})

// ─── AC19 — non-régression sur un territoire ordinaire ───────────────────────────────

describe('AC19 — sous le seuil, le corps servi est celui d\'avant la story', () => {
  beforeEach(() => { mockDecide.mockResolvedValue({ tooLarge: false, nbObs: 10_000 }) })

  it('points : mêmes features, même meta, AUCUN marqueur de dégradation', async () => {
    mockQuery.mockResolvedValue({ rows: [pointRow] } as never)
    const body = await (await getPoints(reqPoints(COMMUNE))).json()
    expect(body.features).toHaveLength(1)
    expect(body.features[0].properties.n).toBe('Merle noir')
    // Story `backlog-sensibilite-5a` : le compteur des non ponctuelles, vide ici (la ventilation
    // lit le même mock que les points, qui ne porte aucune ligne `[an, mois, cd_ref, n]` valide).
    expect(Object.keys(body.meta).sort()).toEqual(['limit', 'nb_non_ponctuelles', 'non_ponctuelles', 'returned', 'truncated'])
    expect(body.meta).toMatchObject({ truncated: false, returned: 1, limit: 25000 })
    expect(body.meta.degrade).toBeUndefined()
  })

  it('calendar : mêmes jours, aucun marqueur', async () => {
    mockQuery.mockResolvedValue({ rows: [{ day: '2024-03-15', value: 42 }] } as never)
    const body = await (await getCalendar(reqCal(COMMUNE))).json()
    expect(body.days).toEqual([{ day: '2024-03-15', value: 42 }])
    expect(body.degrade).toBeUndefined()
  })

  it('⛔ une zone SANS chiffre (VM absente, `mailles`) est servie normalement, pas dégradée', async () => {
    mockDecide.mockResolvedValue({ tooLarge: false, nbObs: null })
    mockQuery.mockResolvedValue({ rows: [pointRow] } as never)
    const body = await (await getPoints(reqPoints('?type=mailles&code=E080N250'))).json()
    expect(body.features).toHaveLength(1)
    expect(body.meta.degrade).toBeUndefined()
  })
})

// ─── Revue adverse du 2026-09-13 — la garde elle-même ne doit pas devenir un 500 muet ──

describe('⛔ une garde qui ÉCHOUE ne fabrique pas la panne qu\'elle existe pour supprimer', () => {
  // Le défaut relevé : `decideVolumeTerritoire` était appelé AU-DESSUS du `try` des deux
  // routes. Toute erreur qu'il relance remontait donc HORS du handler — 500 nu, sans même le
  // `console.error` de la route, et sans jamais pouvoir devenir le dégradé gracieux d'AC15.
  // Deux routes qui ne lisaient aucune VM avant la story en prenaient une dépendance dure.

  it('points : une garde coupée par la ceinture (57014) rend le dégradé `coupure`, pas un 500', async () => {
    mockDecide.mockRejectedValue(Object.assign(new Error('canceling statement'), { code: '57014' }))
    const res = await getPoints(reqPoints(PNR))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.meta.degrade.raison).toBe('coupure')
  })

  it('calendar : idem — 200 et raison `coupure`', async () => {
    mockDecide.mockRejectedValue(Object.assign(new Error('canceling statement'), { code: '57014' }))
    const res = await getCalendar(reqCal(PNR))
    expect(res.status).toBe(200)
    expect((await res.json()).degrade.raison).toBe('coupure')
  })

  it.each([
    ['points', getPoints, reqPoints],
    ['calendar', getCalendar, reqCal],
  ])('%s : un vrai bug relancé par la garde reste un 500, mais JOURNALISÉ par la route', async (_nom, handler, req) => {
    // ⚠️ Ce qui change n'est pas le code HTTP, c'est qu'il passe désormais par le `catch` de
    // la route : sans journal, un 500 sur ce chemin n'était rattachable à rien.
    mockDecide.mockRejectedValue(Object.assign(new Error('boom'), { code: '42501' }))
    const res = await handler(req(PNR))
    expect(res.status).toBe(500)
    expect(vi.mocked(console.error)).toHaveBeenCalled()
  })
})
