// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story A7 (`backlog-perf-budget-clients-pool`) — AC4.
 *
 * ┌────────────────────────────────────────────────────────────────────────────────────────┐
 * │  CE QUE CE FICHIER GARDE : le BUDGET DE CLIENTS d'une page de fiche.                    │
 * └────────────────────────────────────────────────────────────────────────────────────────┘
 *
 * Les deux routes `stats` des fiches sont sur le chemin nominal de TOUTE fiche. Chacune prenait
 * **cinq** clients simultanés sur un pool qui en a **cinq** — donc zéro connexion libre pendant
 * leur exécution, pour toute l'instance. Mesuré le 2026-09-13 sur `bas-biodivhdf` : à huit
 * requêtes concurrentes, `waitingCount` monte à 5 et une salve sur trois rend **2 × HTTP 500 à
 * 5,45 s**, signature exacte de `connectionTimeoutMillis: 5000`. Une famine de pool, pas une
 * requête lente : la requête n'a jamais obtenu de connexion.
 *
 * ⛔ **Ce test compte les acquisitions EN VOL, jamais le total.** Un test qui compterait les
 * appels cumulés serait vert avec cinq requêtes parfaitement sérialisées — c'est-à-dire sur le
 * comportement qu'on veut, et aussi sur celui qu'on ne veut pas. C'est le PIC de simultanéité
 * qui prend les clients, et lui seul.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

// ⚠️ `importOriginal` plutôt qu'un mock nu : `POOL_MAX` doit venir du VRAI `db.ts`, sinon le
// budget gardé ci-dessous serait comparé à une constante recopiée dans ce fichier — une seconde
// vérité qui ne suivrait pas le jour où `max` bougera, c'est-à-dire le jour que prépare A7.
// (Construire le `Pool` réel est inoffensif : `pg` n'ouvre aucune connexion avant la première
// requête, et `default` est remplacé par le mock.)
vi.mock('@/lib/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/db')>()),
  default: { query: vi.fn() },
}))

// Périmètre LIBRE — le cas nominal d'une instance sans réglage (même raison que dans
// `taxons/__tests__/stats.test.ts` : sans ce mock, le résolveur émettrait ses propres lectures
// `admin_config` et gonflerait un compteur qui prétend mesurer les agrégations).
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: async () => ({ regnes: [] }),
  getPerimetreRegnesStored: async () => null,
  estPerimetreRestreint: () => false,
  estRegneInclus: () => true,
  sqlFiltreRegne: () => ({ clause: '', params: [] }),
  sqlPerimetreRegne: () => ({ joins: '', clause: '', params: [] }),
  invalidatePerimetreRegnesCache: () => {},
  PERIMETRE_REGNES_DEFAUT: { regnes: [] },
}))

import pool, { POOL_MAX } from '@/lib/db'
import { invalidateFicheConfigCache } from '@/lib/adminConfig'
import { GET as getStatsEspece } from '../especes/[cd_ref]/stats/route'
import { GET as getStatsTaxon } from '../taxons/[rang]/[cd_ref]/stats/route'

const mockQuery = vi.mocked(pool.query)

/**
 * Ligne « universelle » — elle porte tous les champs que les deux routes peuvent lire, pour que
 * le mock n'ait pas à connaître l'ordre des requêtes. ⛔ C'est voulu : un mock ordonné
 * s'effondrerait au premier changement de forme des routes, et ce test garde un BUDGET, pas
 * une séquence.
 */
const ligne = {
  lb_nom: 'Testus testus',
  nb_obs: '1000',
  nb_communes: '10',
  nb_zones: '10',
  nb_especes: '5',
  an_min: 2000,
  an_max: 2025,
  an_obs: 2024,
  mois_obs: 6,
  cd_ref: 1,
  cd_ref_sp: 1,
  value: null,
}

/** Pic d'acquisitions simultanées observé pendant le dernier appel de route. */
let enVol = 0
let picEnVol = 0

function instrumenterPool(): void {
  enVol = 0
  picEnVol = 0
  mockQuery.mockImplementation((async () => {
    enVol += 1
    if (enVol > picEnVol) picEnVol = enVol
    // Deux tours de micro-tâches : laisse aux requêtes parties dans le même `Promise.all` le
    // temps d'être comptées avant que celle-ci ne rende la main. Sans cette attente, les
    // appels se résoudraient l'un après l'autre et le pic mesuré vaudrait toujours 1.
    await Promise.resolve()
    await Promise.resolve()
    enVol -= 1
    return { rows: [ligne], rowCount: 1 }
  }) as never)
}

beforeEach(() => {
  mockQuery.mockReset()
  // ⚠️ Le seuil tenant est CACHÉ depuis A7/D3 : sans cette remise à zéro, le premier cas
  // exécuté paierait sa lecture et les suivants non — le budget mesuré dépendrait alors de
  // l'ordre des cas, c'est-à-dire du hasard.
  invalidateFicheConfigCache()
  instrumenterPool()
})

/**
 * Budget de clients d'UNE route de fiche.
 *
 * ⛔ `POOL_MAX - 1`, jamais `4` en dur : le jour où `max` bougera — et c'est précisément ce que
 * cette story prépare —, un `4` recopié ici deviendrait une seconde vérité qui ne suivrait pas.
 */
const BUDGET_CLIENTS_FICHE = POOL_MAX - 1

describe('AC4 — le budget de clients des deux routes `stats` de fiche', () => {
  it('espèce : au plus 4 acquisitions simultanées sur le chemin nominal', async () => {
    const res = await getStatsEspece(
      new Request('http://localhost/api/especes/60585/stats'),
      { params: Promise.resolve({ cd_ref: '60585' }) },
    )
    expect(res.status).toBe(200)
    // ⛔ **Borne INFÉRIEURE, et sans elle l'AC entier était vert sur `picEnVol === 0`.** Le
    // plafond seul passe aussi quand la route n'émet AUCUNE requête : un routage de mock cassé,
    // un court-circuit futur, et `kpiResult.rows[0]` vaut `undefined` — `toNumber` rend 0, la
    // route rend quand même 200, et l'AC certifie un budget tenu sur une route qui ne mesure
    // plus rien. Le contrôle anti-tautologie plus bas n'y suffit pas : il exerce `mockQuery`
    // DIRECTEMENT, dans un `it` distinct, après le `beforeEach` qui remet `picEnVol` à zéro —
    // il prouve l'instrumentation, jamais que CETTE route l'a fait bouger.
    expect(picEnVol).toBeGreaterThan(1)
    expect(picEnVol).toBeLessThanOrEqual(BUDGET_CLIENTS_FICHE)
  })

  it('taxon supra : au plus 4 acquisitions simultanées sur le chemin nominal', async () => {
    const res = await getStatsTaxon(
      new Request('http://localhost/api/taxons/famille/186320/stats'),
      { params: Promise.resolve({ rang: 'famille', cd_ref: '186320' }) },
    )
    expect(res.status).toBe(200)
    // Borne inférieure — même raison que sur la route espèce ci-dessus.
    expect(picEnVol).toBeGreaterThan(1)
    expect(picEnVol).toBeLessThanOrEqual(BUDGET_CLIENTS_FICHE)
  })

  it('⛔ le compteur MESURE quelque chose — une salve de 5 non bornée serait vue', async () => {
    // Contrôle anti-tautologie. Sans lui, un `picEnVol` resté à 0 (mock jamais appelé, route
    // partie en 400, instrumentation cassée) rendrait les deux cas ci-dessus verts pour
    // toujours, sur une route qui prendrait le pool entier.
    await Promise.all([
      mockQuery('a' as never),
      mockQuery('b' as never),
      mockQuery('c' as never),
      mockQuery('d' as never),
      mockQuery('e' as never),
    ])
    expect(picEnVol).toBe(5)
  })
})
