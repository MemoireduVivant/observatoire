// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le grand compteur de l'accueil compte des OBSERVATIONS, pas des rattachements
 * (story `backlog-comptage-obs-distinctes-2-accueil`, AC3 · AC4 · AC8).
 *
 * ⛔ CE QUE CES TESTS GARDENT, ET POURQUOI L'ÉCHEC EST MUET SANS EUX.
 *
 * `home_global_stats` porte désormais DEUX mesures du « nombre d'observations », et rien
 * ne les distingue à l'exécution :
 *   - `total_obs`          — somme de `nb_obs` sur la VM de zone. Compte des RATTACHEMENTS.
 *                            Elle FRANCHIT la frontière de zone (aucun `GROUP BY`), donc
 *                            elle sur-compte : mesuré sur une base réelle le 2026-09-21, 6 359 611
 *                            pour 5 040 485 observations réelles sur `com` (+26,2 %).
 *   - `total_obs_distinct` — `COUNT(DISTINCT id_synthese)` au périmètre du type.
 *
 * Les deux sont des `bigint`, les deux s'appellent « Observations » à l'écran, et la route
 * les sert sous la MÊME clé de payload (`totalObs`). Une route qui lirait la mauvaise ne
 * lèverait aucune erreur et n'échouerait aucun type : elle afficherait simplement, à
 * l'endroit le plus vu du site, un chiffre gonflé d'un quart.
 *
 * ⚠️ LE REPLI NE DOIT JAMAIS DESCENDRE À ZÉRO (D4). Une instance dont la VM n'a pas encore
 * la colonne doit revoir SON CHIFFRE D'AVANT LA STORY — gonflé, mais plausible. Un accueil
 * qui annonce « 0 observation » est une panne visible, là où le gonflement était invisible.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { GET as getGlobalStats } from '../data/global-stats/route'
import { attendreSeuleLaCarteDesTypes } from '@/test/carteDesTypes'

const mockQuery = vi.mocked(pool.query)
const req = (params = '') => new Request(`http://localhost/api/data/global-stats${params}`)

/** L'erreur que PostgreSQL rend quand la colonne n'existe pas (VM en retard). */
const erreurColonneAbsente = () =>
  Object.assign(new Error('column "total_obs_distinct" does not exist'), { code: '42703' })

/** L'erreur que PostgreSQL rend quand la VM entière est absente (instance mdv). */
const erreurVmAbsente = () =>
  Object.assign(new Error('relation "web.home_global_stats" does not exist'), { code: '42P01' })

/**
 * Instance sans emprise déclarée (story `backlog-territoires-3-emprise-instance`, D3-6) : la route
 * lit d'abord `home_emprise`, absente ici (42P01), puis joue le chemin que ces tests gardent,
 * inchangé. Les requêtes de ce chemin sont donc la deuxième et la troisième.
 */
const sansEmprise = () =>
  mockQuery.mockRejectedValueOnce(
    Object.assign(new Error('relation "web.home_emprise" does not exist'), { code: '42P01' }),
  )

beforeEach(() => {
  mockQuery.mockReset()
  sansEmprise()
})

describe('AC3 — le bandeau sert le comptage distinct', () => {
  it("sert `total_obs_distinct` et non le total gonflé, sur les valeurs mesurées d'une base réelle", async () => {
    // Les deux chiffres réels de cette base au 2026-09-21, type `com`.
    mockQuery.mockResolvedValue({ rows: [{ total_obs: '5040485', total_esp: '9555' }] })
    const res = await getGlobalStats(req())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.totalObs).toBe(5040485)
  })

  it('demande la colonne de comptage distinct à la base, avec repli SQL sur `total_obs`', async () => {
    // ⚠️ Le `COALESCE` côté SQL est la moitié SERVEUR du contrat D4 : il couvre le cas
    // « colonne présente mais NULL » (instance mdv dont le script adapté a oublié le
    // COALESCE de la VM), que le repli par code d'erreur ne peut pas voir — aucune erreur
    // n'est levée dans ce cas, la valeur est simplement nulle.
    mockQuery.mockResolvedValue({ rows: [{ total_obs: '5040485', total_esp: '9555' }] })
    await getGlobalStats(req('?type=com'))
    const sql = String(mockQuery.mock.calls[1][0])
    expect(sql).toContain('total_obs_distinct')
    expect(sql).toContain('COALESCE')
    expect(mockQuery.mock.calls[1][1]).toEqual(['com'])
  })
})

describe('AC4 — le nombre d’espèces ne bouge pas', () => {
  it('rend `total_esp` tel quel, sur les deux chemins de lecture', async () => {
    // ⛔ Sur la MÊME ligne de SQL, `total_esp` est un COUNT(DISTINCT cd_ref_sp) : insensible
    // au multi-rattachement, donc DÉJÀ JUSTE. Le faire bouger « par symétrie » avec son
    // voisin serait rendre faux un chiffre qui ne l'a jamais été.
    mockQuery.mockResolvedValue({ rows: [{ total_obs: '5040485', total_esp: '9555' }] })
    const chemin = await (await getGlobalStats(req('?type=com'))).json()
    expect(chemin.totalEsp).toBe(9555)

    mockQuery.mockReset()
    sansEmprise()
    mockQuery
      .mockRejectedValueOnce(erreurColonneAbsente())
      .mockResolvedValueOnce({ rows: [{ total_obs: '6359611', total_esp: '9555' }] })
    const repli = await (await getGlobalStats(req('?type=com'))).json()
    expect(repli.totalEsp).toBe(9555)
  })
})

describe('AC8 — le repli rend le chiffre d’avant la story, jamais 0, jamais 500', () => {
  it('colonne absente (42703) ⇒ `total_obs`, la valeur d’avant', async () => {
    mockQuery
      .mockRejectedValueOnce(erreurColonneAbsente())
      .mockResolvedValueOnce({ rows: [{ total_obs: '6359611', total_esp: '9555' }] })

    const res = await getGlobalStats(req('?type=com'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.totalObs).toBe(6359611)
    expect(body.totalObs).not.toBe(0)
  })

  it('VM entière absente (42P01) ⇒ le 500 d’AVANT la story, inchangé', async () => {
    // ⚠️ Ce cas n'est PAS celui que D4 protège, et la nuance compte : la story remplace un
    // chiffre par un autre, elle ne rend pas gracieuse une VM qui était déjà un prérequis
    // de déploiement à 500 bruyant (`home_global_stats`, exception nommée d'INV-005). Les
    // DEUX requêtes échouent alors en `PG_UNDEFINED`, `coldVmFirstRows` relance, et la route
    // rend le même 500 qu'avant. Ce qui devient gracieux est la COLONNE, pas la VM.
    mockQuery.mockRejectedValue(erreurVmAbsente())
    const res = await getGlobalStats(req('?type=com'))
    expect(res.status).toBe(500)
  })

  it('ligne absente pour ce type ⇒ 0/0, comme avant la story', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    const res = await getGlobalStats(req('?type=ens'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.totalObs).toBe(0)
    expect(body.totalEsp).toBe(0)
  })

  it('une erreur SQL ORDINAIRE reste un 500 — un vrai bug n’est jamais masqué', async () => {
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await getGlobalStats(req())
    expect(res.status).toBe(500)
  })

  it('un type hors whitelist reste un 400, sans toucher la base', async () => {
    const res = await getGlobalStats(req('?type=invalid'))
    expect(res.status).toBe(400)
    attendreSeuleLaCarteDesTypes(mockQuery, 'invalid')
  })
})
