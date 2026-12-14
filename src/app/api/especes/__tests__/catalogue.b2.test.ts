// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — story B2 (`backlog-perf-catalogue-poids-mort-et-barre-oblique`).
 *
 * Trois sujets, et le deuxième est celui qui demande un moteur SQL :
 *
 *  1. **AC01/AC02** — `nom_complet` a quitté le payload sur les TROIS chemins de
 *     lecture (VM nominale, VM sans `lr_statuts` → `42703`, live `GROUP BY` → `42P01`).
 *     Le troisième est une COPIE MANUELLE du SQL de la VM : l'oublier ne casse rien sur
 *     une instance qui a la VM et sert un nom vide à tout tenant mdv (R5).
 *
 *  2. **AC03** — le repli n'a pas disparu, il a REMONTÉ dans le SQL :
 *     `COALESCE(NULLIF(btrim(nom_valide), ''), nom_complet) AS nom_valide`. ⚠️ Un pool
 *     mocké n'exécute aucun SQL : une assertion sur la chaîne prouverait que l'expression
 *     est ÉCRITE, jamais qu'elle fait ce qu'on croit. La preuve de comportement passe donc
 *     par un vrai moteur (`better-sqlite3`, précédent `gpkgBuilder.native.test.ts`), sur
 *     une expression **dérivée mécaniquement** de celle de production (`exprNomValide`,
 *     seul `btrim` → `trim` est transposé) et non recopiée — plus un **contrôle
 *     anti-tautologie** qui rejoue la projection nue et exige qu'elle échoue.
 *
 *  3. **AC06** — ⛔ POINT D'ARRÊT : `regne` est TOUJOURS émis et le filtre de périmètre
 *     est inchangé. `estRegneInclus(undefined, …)` rend `false` : un retrait de la clé
 *     VIDERAIT le catalogue de tout tenant à périmètre restreint, et avec lui l'arbre du
 *     vivant, sur une page par ailleurs normale (F6/R2 de la story).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn(async () => []) }))
vi.mock('@/lib/statutsConfigServer', () => ({ getListeLrPreferee: vi.fn(async () => null) }))

// Périmètre de règnes PILOTABLE par test (AC06) : le vrai résolveur lit `admin_config`
// et replie fail-open sur « périmètre libre », ce qui ne permettrait d'exercer qu'UN
// des deux états.
const perimetreCourant = { regnes: [] as string[] }
vi.mock('@/lib/perimetreRegnes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/perimetreRegnes')>()),
  getPerimetreRegnes: async () => perimetreCourant,
}))

import pool from '@/lib/db'
import { exprNomValide } from '@/lib/especes/catalogueSql'
import { GET } from '../catalogue/route'
// B4 — la route sert la forme compacte : les tests lisent par le décodeur réel.
import { corpsCatalogue, introspectionCatalogue } from '@/test/catalogueReponse'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
  perimetreCourant.regnes = []
})

/**
 * Ligne VM minimale.
 *
 * ⚠️ Elle porte DÉLIBÉRÉMENT `nom_complet`, que le SQL de production ne sélectionne plus :
 * sans lui, `not.toHaveProperty('nom_complet')` passerait **trivialement** (une clé absente
 * de l'entrée est absente de la sortie) et n'attraperait pas la seule faute qu'il existe
 * pour attraper — un `mapRow` qui recopierait le champ. La fixture est donc **plus riche
 * que le réel**, exprès : c'est ce qui rend l'assertion mordante.
 */
const vmRow = (over: Record<string, unknown> = {}) => ({
  cd_ref: 60630,
  nom_valide: 'Lutra lutra',
  nom_complet: 'Lutra lutra (Linnaeus, 1758)',
  nom_vern: "Loutre d'Europe",
  group1_inpn: 'Vertébrés',
  group2_inpn: 'Mammifères',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Carnivora',
  famille: 'Mustelidae',
  cd_ref_regne: 1,
  cd_ref_phylum: 2,
  cd_ref_classe: 3,
  cd_ref_ordre: 4,
  cd_ref_famille: 5,
  nb_obs: 1234,
  nb_communes: 42,
  ...over,
})

const pgError = (code: string) => Object.assign(new Error(`pg ${code}`), { code })

describe('B2 / AC01 — `nom_complet` a quitté le payload, sur les TROIS chemins', () => {
  it('chemin 1 — VM nominale', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: null })] } as never)
    const body = await corpsCatalogue(await GET())
    expect(body).toHaveLength(1)
    expect(body[0]).not.toHaveProperty('nom_complet')
    expect(body[0].nom_valide).toBe('Lutra lutra')
  })

  it('chemin 2 — VM sans `lr_statuts` (42703 → introspection → relecture dégradée)', async () => {
    mockQuery
      .mockRejectedValueOnce(pgError('42703'))
      .mockResolvedValueOnce(introspectionCatalogue() as never)
      .mockResolvedValueOnce({ rows: [vmRow()] } as never)
    const body = await corpsCatalogue(await GET())
    expect(body).toHaveLength(1)
    expect(body[0]).not.toHaveProperty('nom_complet')
    expect(body[0].nom_valide).toBe('Lutra lutra')
  })

  it('chemin 3 — live GROUP BY (42P01, tenant mdv sans VM). ⛔ Copie MANUELLE du SQL', async () => {
    mockQuery
      .mockRejectedValueOnce(pgError('42P01'))
      .mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: null })] } as never)
    const body = await corpsCatalogue(await GET())
    expect(body).toHaveLength(1)
    expect(body[0]).not.toHaveProperty('nom_complet')
    expect(body[0].nom_valide).toBe('Lutra lutra')
  })
})

describe('B2 / AC03 — le repli a REMONTÉ dans le SQL, il n’a pas disparu', () => {
  /**
   * ⚠️ Le SQL est relevé **tel qu'exécuté** (`pool.query.mock.calls`), jamais importé :
   * un `route.ts` Next.js ne peut rien exporter d'autre que ses handlers, et une assertion
   * sur une constante recopiée prouverait de toute façon moins que sur la requête partie.
   */
  const sqlExecutes = async (amorce: (m: typeof mockQuery) => void) => {
    mockQuery.mockReset()
    amorce(mockQuery)
    await GET()
    return mockQuery.mock.calls.map((c) => String(c[0]))
  }

  it('les TROIS lectures projettent le repli, et aucune ne projette `nom_complet` nu', async () => {
    const [vmNominale] = await sqlExecutes((m) => m.mockResolvedValueOnce({ rows: [] } as never))
    // Lot comptage (AC20) : sur `42703`, la 2ᵉ requête est l'introspection, la relecture est la 3ᵉ.
    const [, , vmNoLr] = await sqlExecutes((m) =>
      m.mockRejectedValueOnce(pgError('42703'))
        .mockResolvedValueOnce(introspectionCatalogue() as never)
        .mockResolvedValueOnce({ rows: [] } as never)
    )
    const [, live] = await sqlExecutes((m) =>
      m.mockRejectedValueOnce(pgError('42P01')).mockResolvedValueOnce({ rows: [] } as never)
    )

    for (const [nom, sql] of [
      ['VM nominale', vmNominale],
      ['VM NO_LR', vmNoLr],
      ['live GROUP BY', live],
    ] as const) {
      expect(sql, nom).toContain('NULLIF(btrim(')
      expect(sql, nom).toContain('AS nom_valide')
      // ⛔ La colonne reste LUE (elle est l'argument du COALESCE), jamais projetée seule.
      expect(sql, nom).not.toMatch(/(?:^|[\s,])(?:b\.)?nom_complet\s*(?:,|$)/m)
    }
    // Les trois sont bien TROIS requêtes distinctes, pas la même relue trois fois.
    expect(new Set([vmNominale, vmNoLr, live]).size).toBe(3)
  })

  // ⚠️ Un pool mocké n'exécute pas de SQL. On fait donc évaluer l'expression RÉELLE par un
  // vrai moteur, en ne transposant que `btrim` → `trim` (même sémantique, autre dialecte).
  const evalue = (expr: string, nomValide: string | null, nomComplet: string | null) => {
    const sql = expr.replace(/btrim\(/g, 'trim(')
    // L'expression nue du contrôle anti-tautologie ne porte qu'un `?` : on ne binde que
    // ce qu'elle consomme, sinon SQLite refuse le surplus.
    const args = [nomValide, nomComplet].slice(0, (sql.match(/\?/g) ?? []).length)
    const db = new Database(':memory:')
    try {
      return db.prepare(`SELECT ${sql} AS nom_valide`).get(...args) as { nom_valide: string | null }
    } finally {
      db.close()
    }
  }

  const CAS: Array<[string, string | null, string | null, string | null]> = [
    ['ligne normale — le repli ne se déclenche pas', 'Lutra lutra', 'Lutra lutra (L., 1758)', 'Lutra lutra'],
    ['nom_valide NULL — repli sur nom_complet', null, 'Lutra lutra (L., 1758)', 'Lutra lutra (L., 1758)'],
    ["nom_valide '   ' — repli sur nom_complet", '   ', 'Lutra lutra (L., 1758)', 'Lutra lutra (L., 1758)'],
    ['les deux vides — NULL, jamais une chaîne vide déguisée', '  ', null, null],
  ]

  it.each(CAS)('comportement : %s', (_titre, nomValide, nomComplet, attendu) => {
    expect(evalue(exprNomValide('?', '?'), nomValide, nomComplet).nom_valide).toBe(attendu)
  })

  it('⛔ anti-tautologie : la projection NUE échoue sur les deux cas de repli', () => {
    // Si ce contrôle passait, c'est que le test ci-dessus ne mesure pas le COALESCE.
    expect(evalue('?', null, 'Lutra lutra (L., 1758)').nom_valide).toBeNull()
    expect(evalue('?', '   ', 'Lutra lutra (L., 1758)').nom_valide).toBe('   ')
  })

  it("⭐ ferme la divergence `||` / `??` : une ligne à `''` ne rend plus une chaîne vide", () => {
    // `CardEspece` repliait avec `||` (traite `''` comme absent), `Zone5Especes` avec `??`
    // (ne le traite pas) — la card affichait le nom, `activeNode.nom` valait `''`.
    expect(evalue(exprNomValide('?', '?'), '', 'Parus major L.').nom_valide).toBe('Parus major L.')
  })
})

describe('B2 / AC06 — ⛔ POINT D’ARRÊT : `regne` est toujours émis, le périmètre inchangé', () => {
  const lignes = [
    vmRow({ cd_ref: 1, regne: 'Animalia', lr_statuts: null }),
    vmRow({ cd_ref: 2, regne: 'Plantae', lr_statuts: null }),
    vmRow({ cd_ref: 3, regne: 'Fungi', lr_statuts: null }),
  ]

  it('périmètre LIBRE : les trois règnes sont servis, et la clé `regne` est présente', async () => {
    perimetreCourant.regnes = []
    mockQuery.mockResolvedValueOnce({ rows: lignes } as never)
    const body = await corpsCatalogue(await GET())
    expect(body.map((e: { cd_ref: number }) => e.cd_ref)).toEqual([1, 2, 3])
    expect(body.every((e: { regne: unknown }) => typeof e.regne === 'string')).toBe(true)
  })

  it('périmètre ["Animalia"] : Plantae et Fungi sont ABSENTS du payload', async () => {
    perimetreCourant.regnes = ['Animalia']
    mockQuery.mockResolvedValueOnce({ rows: lignes } as never)
    const body = await corpsCatalogue(await GET())
    expect(body.map((e: { cd_ref: number }) => e.cd_ref)).toEqual([1])
    expect(body[0].regne).toBe('Animalia')
  })

  it('⛔ le filtre LIT LE PAYLOAD : sans la clé `regne`, le catalogue se VIDERAIT', async () => {
    // Ce test ne défend pas un comportement souhaitable, il MESURE le coût du retrait que
    // D1 refuse — pour que personne ne le redécouvre en production (F6).
    perimetreCourant.regnes = ['Animalia']
    const sansRegne = lignes.map(({ regne: _regne, ...reste }) => reste)
    mockQuery.mockResolvedValueOnce({ rows: sansRegne } as never)
    const body = await corpsCatalogue(await GET())
    expect(body).toHaveLength(0)
  })
})
