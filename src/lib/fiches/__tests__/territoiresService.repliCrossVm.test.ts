// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-concurrence-bornee-pool` (A4) — **le chemin que personne n'a jamais
 * mesuré** (AC16, AC12).
 *
 * ## Pourquoi ce fichier existe
 *
 * `fetchTerritoiresBreakdown` a **deux profils entièrement différents**, et seul le premier a
 * jamais été observé :
 *
 * | Instance | Chemin | Requêtes |
 * |---|---|---|
 * | `DB_SCHEMA=web` : 7 VMs présentes | `try`, UNION d'un bloc | **2, séquentielles** |
 * | `DB_SCHEMA=mdv` sans ZNIEFF/ENS/PNR/RNN (`HEALTH_EXPECTED_VMS=com,epci,mailles`) | `catch 42P01`, repli par type | **jusqu'à 14, par salves de 7** |
 *
 * La colonne de droite est le chemin **NOMINAL** de ces tenants — pas un chemin dégradé : la
 * requête d'ensemble y échoue à *chaque* appel, puisque quatre des sept VMs n'existent pas. Et il
 * vit dans un `catch`, c'est-à-dire l'endroit du code que personne ne regarde.
 *
 * ⛔ **C'est la seule preuve possible du chemin `mdv` sans instance `mdv` sous la main**, et c'est
 * pour cela qu'elle est écrite ici plutôt que reportée à une mesure terrain.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// ⚠️ `POOL_MAX` DOIT figurer dans le mock : `territoiresService` le lit pour borner son repli.
// Sa valeur est vérifiée contre `db.ts` par `poolConcurrenceCablage.test.ts` (AC5).
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() }, POOL_MAX: 5 }))

// Périmètre de règnes LIBRE — le cas d'une instance qui n'a jamais rien réglé. Mocké ici pour la
// même raison que dans `territoires-breakdown.test.ts` : le vrai résolveur lit `admin_config` VIA
// `pool.query` et consommerait les appels que ce fichier compte.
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

import pool from '@/lib/db'
import { fetchTerritoiresBreakdown } from '../territoiresService'
import { resolveBreakdownEntries } from '../territoiresQuery'

const mockQuery = vi.mocked(pool.query)

/** L'erreur d'une relation absente, telle que la lève PostgreSQL sur une instance `mdv`. */
const vmAbsente = () => Object.assign(new Error('relation does not exist'), { code: '42P01' })

/** La requête d'ENSEMBLE se reconnaît à son `UNION ALL` — les mono-types n'en ont pas. */
const estEnsemble = (sql: string) => sql.includes('UNION ALL')

/** Un différé qu'on résout à la main : aucun temps, aucune horloge (AC10). */
function differe<T>() {
  let resoudre!: (v: T) => void
  const promesse = new Promise<T>((res) => {
    resoudre = res
  })
  return { promesse, resoudre }
}

const tour = () => new Promise((r) => setImmediate(r))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('A4 / AC16 — le repli cross-VM est BORNÉ à 4 appels en vol', () => {
  it('7 types : les 7 requêtes partent, jamais plus de 4 simultanément', async () => {
    const nbTypes = resolveBreakdownEntries().length
    // Verrou de prémisse : si le dépôt passait un jour à 4 types, la borne cesserait de mordre
    // et ce test deviendrait vert sans rien prouver.
    expect(nbTypes, 'la prémisse du test est qu’il y a plus de types que la borne').toBe(7)

    let enVol = 0
    let maxEnVol = 0
    const demarrees: string[] = []
    const portes: ReturnType<typeof differe<{ rows: unknown[] }>>[] = []

    mockQuery.mockImplementation(((sql: string) => {
      if (estEnsemble(sql)) return Promise.reject(vmAbsente())
      const porte = differe<{ rows: unknown[] }>()
      portes.push(porte)
      demarrees.push(sql)
      enVol++
      maxEnVol = Math.max(maxEnVol, enVol)
      return porte.promesse.then((v) => {
        enVol--
        return v
      })
    }) as never)

    const p = fetchTerritoiresBreakdown('cd_ref', 60586)

    await tour()
    // ⛔ Le cœur de l'AC : quatre partis, trois en attente d'une place. Avant cette story,
    // `demarrees.length` valait 7 ici, sur un pool qui n'en sert que 5.
    expect(demarrees.length).toBe(4)
    expect(maxEnVol).toBe(4)

    // On libère une place : un SEUL appel de plus doit démarrer.
    portes[0].resoudre({ rows: [] })
    await tour()
    expect(demarrees.length).toBe(5)

    // Drainage. ⚠️ Le curseur est OBLIGATOIRE : la phase 2 crée SEPT nouvelles portes *après*
    // que la phase 1 se soit résolue, et une boucle qui ne verrait que l'instantané de `portes`
    // laisserait le service attendre pour toujours (mesuré : le test expirait à 5 s).
    let curseur = 0
    for (let ronde = 0; ronde < 12; ronde++) {
      while (curseur < portes.length) portes[curseur++].resoudre({ rows: [] })
      await tour()
    }

    // `count = 0` ne dépasse pas le seuil → la phase 2 a bien eu lieu, et son propre repli est
    // borné de la même façon : DEUX salves de 7, aucune ne dépassant 4 en vol.
    await expect(p).resolves.toEqual({ rows: [] })
    expect(demarrees.length).toBe(nbTypes * 2)
    expect(maxEnVol).toBe(4)
  })
})

describe('A4 / AC12 — la SÉMANTIQUE du repli est inchangée', () => {
  it('une VM absente contribue 0/[] ; les types présents sont servis', async () => {
    mockQuery.mockImplementation(((sql: string) => {
      if (estEnsemble(sql)) return Promise.reject(vmAbsente())
      if (sql.includes('observatoire_znieff')) return Promise.reject(vmAbsente())
      if (sql.includes('count')) return Promise.resolve({ rows: [{ count: '2' }] })
      return Promise.resolve({
        rows: [
          { type_territoire: 'com', code_zone: '80001', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 5, nb_obs: '3' },
        ],
      })
    }) as never)

    const out = await fetchTerritoiresBreakdown('cd_ref', 60586)
    expect(out.tooLarge).toBeUndefined()
    // 6 types présents × 1 ligne ; ZNIEFF absente n'apporte rien et ne lève rien.
    expect(out.rows).toHaveLength(6)
  })

  it('toutes les VMs absentes → count 0 puis `{ rows: [] }`, jamais un 500', async () => {
    mockQuery.mockImplementation((() => Promise.reject(vmAbsente())) as never)
    await expect(fetchTerritoiresBreakdown('cd_ref', 60586)).resolves.toEqual({ rows: [] })
  })

  it('⛔ une erreur NON `42P01`/`42703` n’est PAS avalée par le repli', async () => {
    // ⚠️ Le piège que D1 interdit : si `mapAvecConcurrence` avait été écrit en `allSettled`,
    // cette panne de base deviendrait une fiche à moitié vide, avec un 200 et aucun bruit.
    const panne = Object.assign(new Error('connection terminated'), { code: '08006' })
    mockQuery.mockImplementation(((sql: string) => {
      if (estEnsemble(sql)) return Promise.reject(vmAbsente())
      return Promise.reject(panne)
    }) as never)
    await expect(fetchTerritoiresBreakdown('cd_ref', 60586)).rejects.toBe(panne)
  })

  it('au-delà du seuil, la phase 2 n’a PAS lieu — le repli n’est payé qu’une fois', async () => {
    mockQuery.mockImplementation(((sql: string) => {
      if (estEnsemble(sql)) return Promise.reject(vmAbsente())
      return Promise.resolve({ rows: [{ count: '999999' }] })
    }) as never)
    const out = await fetchTerritoiresBreakdown('cd_ref', 60586)
    expect(out.tooLarge).toBe(true)
    // 1 requête d'ensemble + 7 mono-types, et rien de plus : le seuil économise le SECOND
    // `Promise.all`, jamais le premier (§F2 de la story).
    expect(mockQuery.mock.calls.length).toBe(8)
  })
})
