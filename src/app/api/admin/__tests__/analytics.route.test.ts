// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC4/AC7 (story analytics-3) — `GET /api/admin/analytics`.
 *
 * Patron `stat-info.test.ts` : `vi.mock('@/lib/db')` + `auth` mockée, aucune DB.
 *
 * L'assertion structurante de ce fichier est la **négative** : la route de LECTURE ne
 * touche JAMAIS `analytics_events`. C'est la raison d'être du rollup (le brut croît sans
 * borne, décision PO « pas de purge ») — un `SELECT` sur la table brute « juste pour le
 * détail technique » ramènerait le problème que la story existe pour éviter.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/dbSchema', () => ({ vm: (name: string) => `tenant_sentinelle.${name}` }))

import { auth } from '@/auth'
import pool from '@/lib/db'
import { resetRollupMemo } from '@/lib/analytics/rollupRunner'
import { buildRollupUpsertSql } from '@/lib/analytics/rollup'
import { GET } from '../analytics/route'

const mockAuth = vi.mocked(auth)
const mockQuery = vi.mocked(pool.query)

/** Toutes les requêtes SQL réellement émises, dans l'ordre. */
function sqlEmis(): string[] {
  return mockQuery.mock.calls.map((c) => String(c[0]))
}

/** Routeur de mock : répond selon la forme du SQL reçu. */
function brancherDb(options: {
  dernierJour?: string | null
  lignes?: Record<string, unknown>[]
  serie?: Record<string, unknown>[]
  taxref?: Record<string, unknown>[]
} = {}) {
  mockQuery.mockImplementation((async (sql: string) => {
    const s = String(sql)
    if (s.includes('MAX(jour)')) return { rows: [{ m: options.dernierJour ?? null }] }
    if (s.includes('INSERT INTO')) return { rows: [] }
    if (s.includes('taxref')) return { rows: options.taxref ?? [] }
    if (s.includes("target = '*'")) return { rows: options.serie ?? [] }
    return { rows: options.lignes ?? [] }
  }) as never)
}

function get(url = 'http://localhost/api/admin/analytics') {
  return GET(new Request(url))
}

const SESSION = { user: { name: 'admin' } } as never

beforeEach(() => {
  mockAuth.mockReset()
  mockQuery.mockReset()
  resetRollupMemo()
  mockAuth.mockResolvedValue(SESSION)
  brancherDb()
})

describe('GET /api/admin/analytics — auth en profondeur', () => {
  it('retourne 401 sans session (second rideau derrière le middleware)', async () => {
    mockAuth.mockResolvedValue(null)
    const res = await get()
    expect(res.status).toBe(401)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('ne déclenche AUCUN rollup pour un visiteur non authentifié', async () => {
    mockAuth.mockResolvedValue(null)
    await get()
    expect(sqlEmis()).toHaveLength(0)
  })
})

describe('GET /api/admin/analytics — lecture rollup-only (régression de conception)', () => {
  it('ne SELECT jamais analytics_events dans le chemin de lecture', async () => {
    brancherDb({
      lignes: [
        { jour: '2026-07-10', event_type: 'page_view', target: '*', device: 'mobile', nb_events: 10, nb_visitors: 4 },
      ],
    })
    await get('http://localhost/api/admin/analytics?mois=2026-07')

    // ⚠️ **Ne PAS filtrer sur `startsWith('SELECT')`.** L'unique requête que cette règle existe
    // pour interdire — l'upsert du rollup — commence par `WITH e AS (SELECT … FROM
    // analytics_events)`, et serait donc exemptée par un détail d'implémentation de
    // l'assertion. Pire : la forme la plus NATURELLE d'une régression (« j'enrichis juste le
    // détail technique ») est précisément une CTE. On qualifie donc les requêtes par ce
    // qu'elles FONT, pas par leur premier mot-clé.
    const lectures = sqlEmis().filter((s) => !/INSERT\s+INTO/i.test(s))
    expect(lectures.length).toBeGreaterThan(0)
    for (const s of lectures) {
      // Seule exception admise : le SELECT MAX(jour) du rollup (sur la table de rollup) et la
      // résolution d'identité dans `taxonomie.taxref`.
      expect(s).not.toContain('analytics_events')
    }
  })

  it('la CTE de rollup ne passerait PAS pour une lecture (garde-fou de l’assertion ci-dessus)', () => {
    // Ancre du raisonnement : si un jour l'upsert cessait d'être un `INSERT INTO`, le filtre
    // ci-dessus le classerait en « lecture » et le test rougirait — bruyamment, comme voulu.
    const upsert = buildRollupUpsertSql('t.analytics_events', 't.analytics_daily')
    expect(upsert.trimStart().toUpperCase().startsWith('SELECT')).toBe(false)
    expect(/INSERT\s+INTO/i.test(upsert)).toBe(true)
    expect(upsert).toContain('analytics_events')
  })

  it('lit bien la table de rollup, résolue par vm() (multi-tenant)', async () => {
    await get()
    expect(sqlEmis().some((s) => s.includes('tenant_sentinelle.analytics_daily'))).toBe(true)
  })
})

describe('GET /api/admin/analytics — fallback gracieux (INV-005)', () => {
  it('table absente (42P01, instance mdv non seedée) ⇒ 200 vide, jamais 500', async () => {
    mockQuery.mockImplementation((async (sql: string) => {
      if (String(sql).includes('MAX(jour)')) return { rows: [{ m: null }] }
      throw Object.assign(new Error('relation "analytics_daily" does not exist'), { code: '42P01' })
    }) as never)

    const res = await get()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.vide).toBe(true)
    expect(body.visites).toBe(0)
  })

  it('colonne absente (42703) ⇒ 200 vide', async () => {
    mockQuery.mockImplementation((async () => {
      throw Object.assign(new Error('column does not exist'), { code: '42703' })
    }) as never)

    const res = await get()
    expect(res.status).toBe(200)
    expect((await res.json()).vide).toBe(true)
  })

  it('0 ligne ⇒ 200 avec la charge utile vide (carte d’attente, pas une grille de zéros)', async () => {
    const res = await get()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.vide).toBe(true)
    expect(body.vedette).toBeNull()
    expect(body.pctMobile).toBeNull()
    expect(body.serie).toHaveLength(6)
  })

  it('un rollup en échec ne fait PAS échouer la lecture', async () => {
    mockQuery.mockImplementation((async (sql: string) => {
      const s = String(sql)
      if (s.includes('MAX(jour)')) throw new Error('sorry, too many clients already')
      return { rows: [] }
    }) as never)

    const res = await get()
    expect(res.status).toBe(200)
  })

  it('une erreur DB inattendue (hors PG_UNDEFINED) ne rend pas 500 non plus — l’écran est une vitrine', async () => {
    mockQuery.mockImplementation((async (sql: string) => {
      if (String(sql).includes('MAX(jour)')) return { rows: [{ m: null }] }
      if (String(sql).includes('INSERT INTO')) return { rows: [] }
      throw new Error('connection terminated unexpectedly')
    }) as never)

    const res = await get()
    expect(res.status).toBe(200)
    expect((await res.json()).vide).toBe(true)
  })
})

describe('GET /api/admin/analytics — paramètre ?mois=', () => {
  it('format invalide ⇒ mois courant, jamais 400', async () => {
    const res = await get('http://localhost/api/admin/analytics?mois=juillet-dernier')
    expect(res.status).toBe(200)
    expect((await res.json()).mois).toMatch(/^\d{4}-\d{2}$/)
  })

  it('mois valide ⇒ honoré tel quel', async () => {
    const res = await get('http://localhost/api/admin/analytics?mois=2026-03')
    expect((await res.json()).mois).toBe('2026-03')
  })

  it('mois hors bornes (2026-13) ⇒ mois courant', async () => {
    const res = await get('http://localhost/api/admin/analytics?mois=2026-13')
    expect((await res.json()).mois).not.toBe('2026-13')
  })

  it('sans paramètre ⇒ mois courant marqué « en cours »', async () => {
    const res = await get()
    const body = await res.json()
    expect(body.enCours).toBe(true)
  })
})

describe('GET /api/admin/analytics — espèce vedette', () => {
  const lignesAvecVedette = [
    { jour: '2026-07-10', event_type: 'page_view', target: '*', device: 'mobile', nb_events: 40, nb_visitors: 25 },
    { jour: '2026-07-10', event_type: 'fiche_view', target: '60585', device: 'mobile', nb_events: 12, nb_visitors: 9 },
  ]

  const CHEVREUIL = { cd_nom: 60585, nom_vern: 'Chevreuil', lb_nom: 'Capreolus capreolus' }

  it('résout le nom par taxonomie.taxref (présent sur TOUTE instance)', async () => {
    brancherDb({ lignes: lignesAvecVedette, taxref: [CHEVREUIL] })
    const res = await get('http://localhost/api/admin/analytics?mois=2026-07')
    const body = await res.json()
    expect(body.vedette).toEqual({
      cdRef: 60585,
      nomVern: 'Chevreuil',
      nomValide: 'Capreolus capreolus',
      nbVues: 9,
    })
  })

  it('ne requête PAS observatoire_especes_catalogue (absent de certaines instances mdv)', async () => {
    brancherDb({ lignes: lignesAvecVedette, taxref: [CHEVREUIL] })
    await get('http://localhost/api/admin/analytics?mois=2026-07')
    expect(sqlEmis().some((s) => s.includes('especes_catalogue'))).toBe(false)
  })

  it('ÉCARTE les rangs supra : la requête filtre id_rang (une classe n’est pas une espèce)', async () => {
    // `fiche_view` est émis aussi bien par /espece/[cd_ref] que par /taxon/[rang]/[cd_ref], et
    // `analytics_daily` ne porte pas `meta.rang` : sans ce filtre, la carte « Espèce vedette »
    // annoncerait « Oiseaux » — jusque dans la phrase copiable envoyée à un élu.
    brancherDb({ lignes: lignesAvecVedette, taxref: [CHEVREUIL] })
    await get('http://localhost/api/admin/analytics?mois=2026-07')
    const sqlTaxref = sqlEmis().find((s) => s.includes('taxref'))
    expect(sqlTaxref).toContain('id_rang')
  })

  it('candidat non résolu (rang supra ou taxon absent) ⇒ on passe au SUIVANT', async () => {
    brancherDb({
      lignes: [
        ...lignesAvecVedette,
        // Plus consulté, mais écarté par le filtre `id_rang` (absent des lignes taxref rendues).
        { jour: '2026-07-10', event_type: 'fiche_view', target: '212', device: 'desktop', nb_events: 99, nb_visitors: 50 },
      ],
      taxref: [CHEVREUIL],
    })
    const body = await (await get('http://localhost/api/admin/analytics?mois=2026-07')).json()
    expect(body.vedette.cdRef).toBe(60585)
    expect(body.vedette.nomVern).toBe('Chevreuil')
  })

  it('identité irrésolvable ⇒ vedette null (JAMAIS un cd_ref nu ni des noms null servis)', async () => {
    // Contrat durci : servir `{cdRef, nomVern: null, nomValide: null}` obligeait l'UI à décider
    // quoi en faire — et elle affichait « aucune fiche consultée », une affirmation fausse.
    brancherDb({ lignes: lignesAvecVedette, taxref: [] })
    const body = await (await get('http://localhost/api/admin/analytics?mois=2026-07')).json()
    expect(body.vedette).toBeNull()
  })

  it('échec de la résolution d’identité ⇒ vedette null, jamais 500', async () => {
    mockQuery.mockImplementation((async (sql: string) => {
      const s = String(sql)
      if (s.includes('MAX(jour)')) return { rows: [{ m: null }] }
      if (s.includes('INSERT INTO')) return { rows: [] }
      if (s.includes('taxref')) throw new Error('boom')
      if (s.includes("target = '*'")) return { rows: [] }
      return { rows: lignesAvecVedette }
    }) as never)

    const res = await get('http://localhost/api/admin/analytics?mois=2026-07')
    expect(res.status).toBe(200)
    expect((await res.json()).vedette).toBeNull()
  })

  it('aucune fiche consultée ⇒ aucune requête taxref (pas de round-trip inutile)', async () => {
    await get()
    expect(sqlEmis().some((s) => s.includes('taxref'))).toBe(false)
  })
})

describe('GET /api/admin/analytics — aucun en-tête de cache (route admin, multi-tenant)', () => {
  it('ne pose PAS d’en-tête Cache-Control public', async () => {
    // Copier `CACHE_AGGREGATES` de la route `media` servirait à un tenant les chiffres figés
    // d'un autre chargement — voire, derrière un CDN mutualisé, ceux d'une autre instance.
    const res = await get()
    const cc = res.headers.get('cache-control') ?? ''
    expect(cc).not.toContain('public')
    expect(cc).not.toContain('s-maxage')
  })
})
