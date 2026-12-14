// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de volume territoire (story `backlog-fix-pnr-points-calendar-500`, T3 / AC5→AC9).
 *
 * Ce que ces tests protègent, et qui est SILENCIEUX si on le rate : la garde décide
 * AVANT la requête coûteuse, sur un chiffre déjà calculé. Une garde qui se trompe ne
 * casse rien de visible — elle dégrade un territoire qui fonctionnait, ou elle laisse
 * passer celui qui tue la connexion.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import {
  TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD,
  getTerritoireNbObs,
  decideVolumeTerritoire,
} from '../territoireVolume'

const mockQuery = vi.mocked(pool.query)
const erreurPg = (code: string) => Object.assign(new Error(`pg ${code}`), { code })

beforeEach(() => { mockQuery.mockReset() })

describe('AC5 — la garde lit territoire_stats_summary en lecture indexée, via vm()', () => {
  it('interroge la VM sur (area_type, code) et rend le nb_obs', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ nb_obs: 509447 }] } as never)

    await expect(getTerritoireNbObs('pnr', 'FR8000057')).resolves.toBe(509447)

    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('territoire_stats_summary')
    // Lecture indexée sur l'index unique idx_territoire_stats_summary_type_code.
    expect(sql).toMatch(/area_type\s*=\s*\$1/)
    expect(sql).toMatch(/code\s*=\s*\$2/)
    expect(params).toEqual(['pnr', 'FR8000057'])
  })

  it('⛔ INV-003 — le schéma SUIT le tenant : sur DB_SCHEMA=mdv, la garde lit mdv.*', async () => {
    // ⚠️ Assertion COMPORTEMENTALE, pas un grep de `web.` : sur une instance `web`,
    // `vm()` produit légitimement `web.territoire_stats_summary`. Ce qui casserait un
    // tenant en silence, c'est que ce préfixe reste `web.` quand le tenant est `mdv` —
    // la garde lirait alors la VM d'un AUTRE observatoire, ou aucune. `DB_SCHEMA` est lu
    // au chargement du module : on recharge sous un autre schéma pour le prouver.
    const schemaInitial = process.env.DB_SCHEMA
    try {
      process.env.DB_SCHEMA = 'mdv'
      vi.resetModules()
      const { default: poolMdv } = await import('@/lib/db')
      const { getTerritoireNbObs: getMdv } = await import('../territoireVolume')
      const queryMdv = vi.mocked(poolMdv.query)
      queryMdv.mockReset()
      queryMdv.mockResolvedValueOnce({ rows: [{ nb_obs: 1 }] } as never)

      await getMdv('com', '80021')

      const sql = String(queryMdv.mock.calls[0][0])
      expect(sql).toContain('mdv.territoire_stats_summary')
      expect(sql).not.toContain('web.')
    } finally {
      if (schemaInitial === undefined) delete process.env.DB_SCHEMA
      else process.env.DB_SCHEMA = schemaInitial
      vi.resetModules()
    }
  })
})

describe('AC6 — VM absente : comportement d\'avant la story, jamais un 500', () => {
  it.each(['42P01', '42703'])('sur %s, rend null (« on ne sait pas ») sans relancer', async (code) => {
    mockQuery.mockRejectedValueOnce(erreurPg(code))
    await expect(getTerritoireNbObs('pnr', 'FR8000057')).resolves.toBeNull()
  })

  it('⛔ le sens du repli est « on ne sait pas, donc comme avant », PAS « on dégrade »', async () => {
    mockQuery.mockRejectedValueOnce(erreurPg('42P01'))
    await expect(decideVolumeTerritoire('pnr', 'FR8000057')).resolves.toEqual({
      tooLarge: false,
      nbObs: null,
    })
  })

  it('une erreur SQL qui n\'est PAS une absence de relation est RELANCÉE (un vrai bug ne se masque pas)', async () => {
    mockQuery.mockRejectedValueOnce(erreurPg('42501'))
    await expect(getTerritoireNbObs('pnr', 'FR8000057')).rejects.toThrow()
  })

  // ─── Revue adverse du 2026-09-13 ────────────────────────────────────────────

  it('⛔ une erreur SANS code PostgreSQL (pool saturé, connexion morte) ne relance PAS : pas d\'avis', async () => {
    // ⚠️ C'est le cas le PLUS probable sous la charge que la story traite : deux routes
    // tiennent chacune un client jusqu'à 20 s, `max: 5`, et la requête de garde — pourtant
    // triviale — échoue à en obtenir un. `pg` rejette alors avec une `Error` NUE, sans `code`.
    // La relancer ferait tomber en 500 deux routes qui, avant la story, ne lisaient jamais
    // cette VM : la garde fabriquerait la panne qu'elle existe pour supprimer.
    const erreurNue = new Error('timeout exceeded when trying to connect')
    mockQuery.mockRejectedValueOnce(erreurNue)
    await expect(getTerritoireNbObs('pnr', 'FR8000057')).resolves.toBeNull()
  })

  it('⚠️ … et elle est JOURNALISÉE : un avis perdu en silence est une garde morte', async () => {
    const espion = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockRejectedValueOnce(new Error('Connection terminated unexpectedly'))
    await getTerritoireNbObs('pnr', 'FR8000057')
    expect(espion).toHaveBeenCalledTimes(1)
    expect(String(espion.mock.calls[0][0])).toContain('FR8000057')
    espion.mockRestore()
  })

  it('le repli « sans code » sert bien le STATU QUO, jamais un dégradé par défaut', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockRejectedValueOnce(new Error('socket hang up'))
    await expect(decideVolumeTerritoire('pnr', 'FR8000057')).resolves.toEqual({
      tooLarge: false,
      nbObs: null,
    })
    vi.mocked(console.error).mockRestore()
  })
})

describe('normaliseDegrade — le client ne fait jamais confiance à la FORME du payload', () => {
  it('⛔ un marqueur SANS `nbObs` ne doit pas passer pour un nombre affichable', async () => {
    // ⚠️ Le piège exact : `undefined !== null` est VRAI, donc le test de rendu
    // `degrade.nbObs !== null` laissait passer, puis `undefined.toLocaleString('fr-FR')`
    // levait un `TypeError` AU RENDU. Sur la carte, l'encart n'est sous aucun
    // `DashboardErrorBoundary` : la page entière tombait, pendant une bascule de déploiement.
    const { normaliseDegrade } = await import('@/lib/territoireVolumeCore')
    expect(normaliseDegrade({ raison: 'volume', seuil: 300_000 })).toEqual({
      raison: 'volume', nbObs: null, seuil: 300_000,
    })
  })

  it('substitue le seuil courant quand il manque — il ne sert qu\'à être affiché', async () => {
    const { normaliseDegrade } = await import('@/lib/territoireVolumeCore')
    expect(normaliseDegrade({ raison: 'coupure' })).toEqual({
      raison: 'coupure', nbObs: null, seuil: TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD,
    })
  })

  it.each([null, undefined, 'volume', 42, {}, { raison: 'autre' }, { raison: 'VOLUME' }])(
    'rend null sur une forme non reconnue (%s) : un marqueur illisible ne devient pas un encart deviné',
    async (brut) => {
      const { normaliseDegrade } = await import('@/lib/territoireVolumeCore')
      expect(normaliseDegrade(brut)).toBeNull()
    },
  )

  it('⚠️ un `nbObs` non fini (NaN, chaîne) retombe sur null, jamais sur « NaN observations »', async () => {
    const { normaliseDegrade } = await import('@/lib/territoireVolumeCore')
    expect(normaliseDegrade({ raison: 'volume', nbObs: NaN, seuil: 1 })?.nbObs).toBeNull()
    expect(normaliseDegrade({ raison: 'volume', nbObs: '509447', seuil: 1 })?.nbObs).toBeNull()
  })
})

describe('entetesDegrade — un état dégradé ne se fige pas dans le CDN', () => {
  it('⛔ `volume` n\'est PAS caché 24 h : le seuil vit dans le CODE, pas dans la VM', async () => {
    // Le raisonnement d'origine (« état stable, il ne change qu'au REFRESH de la VM ») oubliait
    // la seconde moitié du prédicat. Un déploiement qui relève le seuil laissait le CDN servir
    // « au-delà du seuil » jusqu'à 24 h après le correctif, et 7 jours en stale-while-revalidate.
    const { entetesDegrade } = await import('@/lib/territoireVolumeCore')
    const cc = entetesDegrade('volume')['Cache-Control']
    expect(cc).not.toContain('stale-while-revalidate')
    expect(cc).not.toContain('86400')
    const maxAge = Number(/max-age=(\d+)/.exec(cc ?? '')?.[1])
    expect(maxAge).toBeGreaterThan(0)
    expect(maxAge).toBeLessThanOrEqual(600)
  })

  it('`coupure` reste en no-store : un incident transitoire ne se cache jamais', async () => {
    const { entetesDegrade } = await import('@/lib/territoireVolumeCore')
    expect(entetesDegrade('coupure')['Cache-Control']).toBe('no-store')
  })
})

describe('AC7 — zone absente de la VM : aucune ligne ⇒ PAS de décision', () => {
  it('rend null quand la VM ne porte aucune ligne pour la zone', async () => {
    // « Aucune ligne » ne veut pas dire « zéro observation ». Cas réel : les mailles étaient
    // exclues de territoire_stats_summary jusqu'à la story backlog-choropleth-mailles-sans-filtre
    // (2026-10-11), et une instance pas encore rebasculée ne les porte toujours pas.
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await expect(getTerritoireNbObs('mailles', 'E080N250')).resolves.toBeNull()
  })

  it('⛔ une zone absente de la VM n\'est JAMAIS dégradée par la garde, quel que soit son volume réel', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await expect(decideVolumeTerritoire('mailles', 'E080N250')).resolves.toEqual({
      tooLarge: false,
      nbObs: null,
    })
  })
})

describe('AC8 — la VM de la garde n\'entre PAS dans HEALTH_EXPECTED_VMS (INV-005)', () => {
  it('⛔ `territoire_stats_summary` est absente du health-check, et ne peut pas y entrer', async () => {
    // INV-005 (énoncé canonique: docs/invariants/README.md)
    // @invariant-unchanged:INV-005
    // Une VM aggregate ajoutée au health-check ferait boucler Coolify en redémarrage toutes
    // les 90 s sur tout tenant qui ne la porte pas. Ici la garde est STRUCTURELLE :
    // `getExpectedVms` filtre sur `TERRITOIRE_ORDER`, qui ne contient que les 7 types de
    // territoire — un nom de VM ne peut pas y figurer, même posé dans l'environnement.
    const source = await import('node:fs').then(fs =>
      fs.readFileSync('src/app/api/health/route.ts', 'utf8'))
    expect(source).not.toContain('territoire_stats_summary')

    const { TERRITOIRE_ORDER } = await import('@/lib/territoireConfig')
    expect(TERRITOIRE_ORDER as readonly string[]).not.toContain('territoire_stats_summary')
  })
})

describe('AC9 — le seuil, et de quel côté tombe chaque territoire mesuré', () => {
  it('vaut 300 000', () => {
    expect(TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD).toBe(300_000)
  })

  it.each([
    ['pnr',  'FR8000057', 509_447, true,  'PNR Baie de Somme — 94,9 s à froid, deux 500 en production'],
    ['pnr',  'FR8000037', 333_027, true,  'PNR Scarpe-Escaut — à un vol d\'oiseau de la même panne'],
    ['pnr',  'FR8000036', 273_783, false, 'PNR Avesnois — mesuré à 3,9 s'],
    ['epci', '200070936', 275_457, false, 'EPCI le plus lourd servi sans incident, 3,0 s'],
    ['com',  '80021',      10_000, false, 'commune ordinaire'],
  ])('%s/%s (%i obs) → tooLarge=%s (%s)', async (type, code, nbObs, attendu) => {
    mockQuery.mockResolvedValueOnce({ rows: [{ nb_obs: nbObs }] } as never)
    await expect(decideVolumeTerritoire(type, code)).resolves.toEqual({ tooLarge: attendu, nbObs })
  })

  it('le seuil est une BORNE BASSE STRICTE : pile au seuil, on sert encore', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ nb_obs: 300_000 }] } as never)
    await expect(decideVolumeTerritoire('epci', 'X')).resolves.toEqual({ tooLarge: false, nbObs: 300_000 })
  })

  it('un nb_obs rendu en TEXTE par pg (bigint) est compris comme un nombre, pas comparé en chaîne', async () => {
    // ⚠️ `count(*)` remonte en `string` avec node-pg. Une comparaison de chaînes
    // rendrait '509447' < '300000' FAUX par accident et vrai pour d'autres valeurs :
    // la garde deviendrait aléatoire selon le premier caractère.
    mockQuery.mockResolvedValueOnce({ rows: [{ nb_obs: '509447' }] } as never)
    await expect(decideVolumeTerritoire('pnr', 'FR8000057')).resolves.toEqual({
      tooLarge: true, nbObs: 509_447,
    })
  })

  it('un nb_obs illisible (null, NaN) ⇒ PAS de décision', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ nb_obs: null }] } as never)
    await expect(decideVolumeTerritoire('pnr', 'FR8000057')).resolves.toEqual({
      tooLarge: false, nbObs: null,
    })
  })
})
