// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-triage-coupures-routes-territoires` (B11) — AC01, AC02, AC10, AC11.
 *
 * Ce que ce fichier prouve : le helper **classe**, **journalise** et **rend le bon statut**.
 * ⛔ Ce qu'il ne prouve PAS : que les routes l'appellent — c'est la garde statique
 * `triageCoupuresRoutesCablage.test.ts` (AC06), et c'est délibérément un autre dispositif.
 */
import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

vi.mock('pg', async (importOriginal) => {
  const reel = await importOriginal<typeof import('pg')>()
  class FakePool {
    query = vi.fn()
    connect = vi.fn()
    end = vi.fn()
    on() { return this }
  }
  return { ...reel, default: { ...reel, Pool: FakePool }, Pool: FakePool }
})

import { reponseCoupure, journaliserCoupureRoute } from '../reponseCoupure'
import { DB_CONNECTION_LOST, DB_POOL_TIMEOUT, DB_QUERY_TIMEOUT, PG_STATEMENT_TIMEOUT } from '../db'

/** Les quatre motifs, dans leur forme BAPTISÉE (celle qu'une route reçoit après `db.ts`). */
const COUPURES = [
  { motif: 'client', err: { code: DB_QUERY_TIMEOUT, message: 'Query read timeout' } },
  { motif: 'pool', err: { code: DB_POOL_TIMEOUT, message: 'timeout exceeded when trying to connect' } },
  { motif: 'connexion', err: { code: DB_CONNECTION_LOST, message: 'Connection terminated unexpectedly' } },
  { motif: 'serveur', err: { code: PG_STATEMENT_TIMEOUT, message: 'canceling statement due to statement timeout' } },
] as const

function sansJournal<T>(f: () => T): T {
  const espion = vi.spyOn(console, 'error').mockImplementation(() => {})
  try { return f() } finally { espion.mockRestore() }
}

describe('AC02 — la réponse triée : 503, `no-store`, un motif machine, et rien d’autre', () => {
  it.each(COUPURES)('rend un 503 nommé `$motif`', async ({ motif, err }) => {
    const reponse = sansJournal(() => reponseCoupure(err, { route: 'territoires/stats' }))
    expect(reponse).not.toBeNull()
    expect(reponse!.status).toBe(503)
    await expect(reponse!.json()).resolves.toEqual({
      error: 'Service temporairement indisponible',
      reason: motif,
    })
  })

  it('⛔ porte `no-store` et AUCUN en-tête de cache PARTAGÉ', () => {
    // Les routes de ce répertoire servent `s-maxage=86400` en succès. Un incident transitoire
    // mis en cache fige un territoire en panne pour une JOURNÉE, sur un CDN partagé — et le
    // symptôme suivant n'a plus de cause visible du tout.
    const reponse = sansJournal(() => reponseCoupure(COUPURES[1].err, { route: 'territoires/stats' }))!
    expect(reponse.headers.get('Cache-Control')).toBe('no-store')
    expect(reponse.headers.get('Cache-Control')).not.toMatch(/s-maxage|max-age=[1-9]/)
    expect(reponse.headers.get('netlify-vary')).toBeNull()
    expect(reponse.headers.get('CDN-Cache-Control')).toBeNull()
  })

  it('⛔ AUCUN `Retry-After` (D6) : aucun client ne le lit, et une valeur inventée est pire', () => {
    const reponse = sansJournal(() => reponseCoupure(COUPURES[1].err, { route: 'territoires/stats' }))!
    expect(reponse.headers.get('Retry-After')).toBeNull()
  })

  it('rend `null` sur tout ce qui n’est PAS une coupure : l’appelant garde son 500', () => {
    for (const autre of [new Error('boom'), { code: '23505' }, null, undefined, 'texte']) {
      expect(sansJournal(() => reponseCoupure(autre, { route: 'territoires/stats' }))).toBeNull()
    }
  })
})

describe('AC10 — INV-005 est intact : le triage ne s’approprie PAS les codes du repli gracieux', () => {
  it.each(['42P01', '42703'])('`%s` rend `null`, ne journalise rien, et ne rend AUCUN 503', (code) => {
    // ⛔ C'est la classe d'erreur la plus PROCHE de celles qu'on trie : sur une instance `mdv`
    // dont une VM manque par construction, un 503 remplacerait un repli gracieux qui fonctionne.
    const erreurs: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { erreurs.push(a.join(' ')) })
    try {
      expect(reponseCoupure({ code, message: 'relation does not exist' }, { route: 'territoires/stats' })).toBeNull()
      expect(journaliserCoupureRoute({ code }, { route: 'territoires/stats' })).toBeNull()
      expect(erreurs).toHaveLength(0)
    } finally {
      espion.mockRestore()
    }
  })
})

describe('AC11 — le journal nomme le motif, la route, et le contexte déjà journalisé', () => {
  it('écrit le motif EN CLAIR, la route, et les champs de contexte', () => {
    const erreurs: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { erreurs.push(a.join(' ')) })
    try {
      const motif = journaliserCoupureRoute(COUPURES[1].err, {
        route: 'territoires/calendar', type: 'com', code: '80001', metric: 'obs',
      })
      expect(motif).toBe('pool')
      expect(erreurs).toHaveLength(1)
      expect(erreurs[0]).toContain('[territoires/calendar]')
      expect(erreurs[0]).toContain('FAMINE DU POOL')
      expect(erreurs[0]).toContain('type=com')
      expect(erreurs[0]).toContain('code=80001')
      expect(erreurs[0]).toContain('metric=obs')
    } finally {
      espion.mockRestore()
    }
  })

  it('⛔ le motif `serveur` nomme l’EFFET constaté, jamais « statement_timeout » comme cause', () => {
    // `57014` est `query_canceled` : un `pg_cancel_backend()` d'un DBA porte le MÊME code.
    // Nommer la cause enverrait l'opérateur chercher un réglage qui n'a rien fait (D7).
    const erreurs: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { erreurs.push(a.join(' ')) })
    try {
      journaliserCoupureRoute(COUPURES[3].err, { route: 'territoires/points' })
      expect(erreurs[0]).toContain('coupure SERVEUR')
      expect(erreurs[0]).not.toMatch(/statement_timeout/)
    } finally {
      espion.mockRestore()
    }
  })

  it('n’écrit jamais un champ vide sous la forme `x=undefined`', () => {
    const erreurs: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { erreurs.push(a.join(' ')) })
    try {
      journaliserCoupureRoute(COUPURES[0].err, { route: 'territoires/bbox', type: undefined, code: null })
      expect(erreurs[0]).not.toContain('undefined')
      expect(erreurs[0]).not.toContain('null')
    } finally {
      espion.mockRestore()
    }
  })

  it('⛔ `reponseCoupure` est écrit SUR `journaliserCoupureRoute` : UNE seule ligne de journal', () => {
    // Deux chemins de journalisation divergeraient au premier changement de format (D2).
    const erreurs: string[] = []
    const espion = vi.spyOn(console, 'error').mockImplementation((...a) => { erreurs.push(a.join(' ')) })
    try {
      reponseCoupure(COUPURES[2].err, { route: 'territoires/bbox' })
      expect(erreurs).toHaveLength(1)
      expect(erreurs[0]).toContain('CONNEXION PERDUE')
    } finally {
      espion.mockRestore()
    }
  })
})

describe('AC01 — le module est NEUF, et `db.ts` reste importable hors runtime Next', () => {
  const LIB = path.resolve(__dirname, '..')

  it('⛔ `src/lib/db.ts` n’importe PAS `next/server`', () => {
    // La régression est MUETTE pour la suite unitaire (vitest a un runtime Next), et casse
    // TROIS scripts `npx tsx` qui importent `db.ts` sans en avoir un. Le message d'erreur ne
    // nommerait pas la cause. D'où une assertion, et pas une lecture.
    const src = fs.readFileSync(path.join(LIB, 'db.ts'), 'utf8')
    expect(src).not.toMatch(/from\s+['"]next\/server['"]/)
    expect(src).not.toMatch(/require\(\s*['"]next\/server['"]\s*\)/)
  })

  it('les scripts `npx tsx` qui importent `db.ts` existent toujours (la raison de l’AC)', () => {
    // Si ces trois-là disparaissaient, l'assertion ci-dessus perdrait sa raison d'être et
    // deviendrait une règle sans motif — le genre qu'on « simplifie » à la première gêne.
    const racine = path.resolve(LIB, '..', '..')
    const scripts = ['check-tenant.ts', 'mesure_perf_sidebar.ts', 'spike_pool_socket_coupee.ts']
      .map((f) => path.join(racine, 'scripts', f))
      .filter((f) => fs.existsSync(f))
    expect(scripts.length, 'aucun script `npx tsx` ne lit `db.ts` — AC01 est devenu sans objet').toBeGreaterThan(0)
    for (const s of scripts) {
      expect(fs.readFileSync(s, 'utf8')).toMatch(/['"](?:@\/lib\/db|\.\.\/src\/lib\/db)['"]/)
    }
  })

  it('⛔ `reponseCoupure.ts` n’importe jamais `pool` (il n’exécute aucune requête)', () => {
    const src = fs.readFileSync(path.join(LIB, 'reponseCoupure.ts'), 'utf8')
    expect(src).not.toMatch(/^\s*import\s+pool\b/m)
    expect(src).toMatch(/import\s*\{[^}]*motifCoupure[^}]*\}\s*from\s*['"]@\/lib\/db['"]/)
  })
})
