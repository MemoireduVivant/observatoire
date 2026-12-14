// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Conservation de la couche de diffusion (story `backlog-sensibilite-4`, AC6).
 *
 *   npm run concordance:conservation                    # compte de fabrication, .env.fabrique.local
 *   npm run concordance:conservation -- --env <fichier> # autre fichier d'identifiants
 *
 * Ce que la couche publie se retrouve, ni plus ni moins, dans ce qu'elle a calculé et dans ce que
 * la source contient :
 *   1. observations diffusées = observations de la source − observations non diffusées ;
 *   2. chaque observation diffusée une seule fois ;
 *   3. répartition par grain de `obs_diffusion` = celle du calcul (`sensi.obs_sensibilite`) ;
 *   4. liens exacts de `obs_zone_publique` = `sensi.obs_zone_exacte` ;
 *   5. aucun lien exact hors des rattachements du contrat zonage (`sensi.source_obs_zone`, c'est-à-dire
 *      `zonage.lien` : les liens de la source, `cor_area_synthese` pour l'adaptateur `web`, plus les
 *      liens calculés par la fabrication pour les types que la source ne rattache pas, story
 *      `backlog-territoires-2`).
 * La source se lit par les vues de contrat de l'adaptateur (`sensi.source_obs`,
 * `sensi.source_obs_zone`), jamais par ses tables : le même script vaudra pour l'adaptateur `mdv`.
 *
 * Compte de FABRICATION (il lit `sensi` et la source), connexion en lecture seule
 * (`default_transaction_read_only`), `jit = off`. ⚠️ `statement_timeout` à 15 min et non à 30 s
 * comme la sonde de concordance : les contrôles 4 et 5 parcourent tous les liens exacts.
 *
 * Verrou des données (`CLE_VERROU_DONNEES`) pris en `try`, comme la sonde : pendant une
 * construction de couche ou une bascule, le verdict est INDÉTERMINÉ, jamais une attente.
 *
 * Codes de sortie, comme `npm run concordance` : 0 vert ; 1 au moins un contrôle rouge ;
 * 2 indéterminé (verrou pris : relancer) ; 3 arrêt avant verdict (couche absente, identifiants,
 * exception).
 */
import path from 'node:path'
import { Pool } from 'pg'
import { configDepuisEnv, fichierEnv, lireEnv } from '../roles/envFichier'
import { exigerLecture } from './infra'
import { CLE_VERROU_DONNEES } from './verrou'

export const CONSERVATION_STATEMENT_TIMEOUT_MS = 15 * 60_000

export interface MesuresConservation {
  sourceObservations: number
  calculees: number
  nonDiffusees: number
  diffusees: number
  diffuseesDistinctes: number
  parGrainCouche: Record<string, number>
  parGrainCalcul: Record<string, number>
  liensExactsPublies: number
  liensExactsCalcules: number
  liensExactsEcart: number
  liensExactsHorsSource: number
}

export interface ControleConservation {
  id: string
  vert: boolean
  detail: string
}

/** Les cinq contrôles d'AC6, depuis des mesures déjà lues. Pur. */
export function evaluerConservation(m: MesuresConservation): ControleConservation[] {
  const grains = [...new Set([...Object.keys(m.parGrainCouche), ...Object.keys(m.parGrainCalcul)])].sort()
  const grainsEcart = grains.filter((g) => (m.parGrainCouche[g] ?? 0) !== (m.parGrainCalcul[g] ?? 0))
  return [
    {
      id: 'diffusees = source − non diffusées',
      vert: m.diffusees === m.sourceObservations - m.nonDiffusees,
      detail: `${m.diffusees} diffusées, ${m.sourceObservations} en source, ${m.nonDiffusees} non diffusées` +
        (m.calculees !== m.sourceObservations ? ` ; ${m.calculees} calculées : la source a changé depuis la construction, reconstruire la couche` : ''),
    },
    {
      id: 'chaque observation diffusée une seule fois',
      vert: m.diffusees === m.diffuseesDistinctes,
      detail: `${m.diffusees} lignes, ${m.diffuseesDistinctes} identifiants`,
    },
    {
      id: 'répartition par grain = calcul',
      vert: grainsEcart.length === 0,
      detail: grains.map((g) => `${g} ${m.parGrainCouche[g] ?? 0}/${m.parGrainCalcul[g] ?? 0}`).join(', '),
    },
    {
      id: 'liens exacts publiés = liens exacts calculés',
      vert: m.liensExactsEcart === 0 && m.liensExactsPublies === m.liensExactsCalcules,
      detail: `${m.liensExactsPublies} publiés, ${m.liensExactsCalcules} calculés, ${m.liensExactsEcart} en écart`,
    },
    {
      id: 'aucun lien exact hors des rattachements de la source',
      vert: m.liensExactsHorsSource === 0,
      detail: `${m.liensExactsHorsSource} lien(s) sans rattachement en source`,
    },
  ]
}

export function codeConservation(controles: readonly ControleConservation[]): 0 | 1 {
  return controles.every((c) => c.vert) ? 0 : 1
}

/** Les requêtes, chacune une lecture. */
export const REQUETES_CONSERVATION = {
  couche: `SELECT to_regclass('diffusion.obs_diffusion') IS NOT NULL AND to_regclass('sensi.obs_sensibilite') IS NOT NULL
                 AND to_regclass('sensi.source_obs') IS NOT NULL AS presente`,
  source: `SELECT count(*)::bigint AS n FROM sensi.source_obs`,
  calcul: `SELECT sensi_grain AS grain, count(*)::bigint AS n FROM sensi.obs_sensibilite GROUP BY sensi_grain`,
  couchePublique: `SELECT sensi_grain AS grain, count(*)::bigint AS n, count(DISTINCT id_synthese)::bigint AS d
                     FROM diffusion.obs_diffusion GROUP BY ROLLUP (sensi_grain)`,
  liensPublies: `SELECT count(*)::bigint AS n FROM diffusion.obs_zone_publique WHERE appartenance = 'exacte'`,
  liensCalcules: `SELECT count(*)::bigint AS n FROM sensi.obs_zone_exacte`,
  liensEcart: `SELECT count(*)::bigint AS n FROM (
                 (SELECT id_synthese, zone_id_area FROM diffusion.obs_zone_publique WHERE appartenance = 'exacte'
                  EXCEPT SELECT id_synthese, zone_id_area FROM sensi.obs_zone_exacte)
                 UNION ALL
                 (SELECT id_synthese, zone_id_area FROM sensi.obs_zone_exacte
                  EXCEPT SELECT id_synthese, zone_id_area FROM diffusion.obs_zone_publique WHERE appartenance = 'exacte')
               ) x`,
  liensHorsSource: `SELECT count(*)::bigint AS n FROM sensi.obs_zone_exacte e
                     WHERE NOT EXISTS (SELECT 1 FROM sensi.source_obs_zone s
                                        WHERE s.id_synthese = e.id_synthese AND s.id_area = e.zone_id_area)`,
} as const

type Lire = (sql: string) => Promise<Record<string, unknown>[]>

/** Lit les mesures. `lire` reçoit chaque requête, déjà vérifiée en lecture. */
export async function mesurerConservation(lire: Lire): Promise<MesuresConservation> {
  const q = (sql: string) => {
    exigerLecture(sql)
    return lire(sql)
  }
  const n = async (sql: string) => Number((await q(sql))[0].n)
  const calcul = await q(REQUETES_CONSERVATION.calcul)
  const publique = await q(REQUETES_CONSERVATION.couchePublique)
  const parGrainCalcul: Record<string, number> = {}
  let calculees = 0
  let nonDiffusees = 0
  for (const r of calcul) {
    const v = Number(r.n)
    calculees += v
    if (r.grain === 'non_diffuse') nonDiffusees = v
    else parGrainCalcul[String(r.grain)] = v
  }
  const parGrainCouche: Record<string, number> = {}
  let diffusees = 0
  let diffuseesDistinctes = 0
  for (const r of publique) {
    if (r.grain === null) {
      diffusees = Number(r.n)
      diffuseesDistinctes = Number(r.d)
    } else parGrainCouche[String(r.grain)] = Number(r.n)
  }
  return {
    sourceObservations: await n(REQUETES_CONSERVATION.source),
    calculees,
    nonDiffusees,
    diffusees,
    diffuseesDistinctes,
    parGrainCouche,
    parGrainCalcul,
    liensExactsPublies: await n(REQUETES_CONSERVATION.liensPublies),
    liensExactsCalcules: await n(REQUETES_CONSERVATION.liensCalcules),
    liensExactsEcart: await n(REQUETES_CONSERVATION.liensEcart),
    liensExactsHorsSource: await n(REQUETES_CONSERVATION.liensHorsSource),
  }
}

export function rendre(controles: readonly ControleConservation[]): string {
  return controles.map((c) => `${c.vert ? '✓' : '✗'} ${c.id} : ${c.detail}`).join('\n')
}

async function principal(): Promise<0 | 1 | 2 | 3> {
  const argv = process.argv.slice(2)
  const fichier = fichierEnv(argv.includes('--env') ? argv : ['--fabrique', ...argv])
  const config = configDepuisEnv(lireEnv(fichier))
  const pool = new Pool({
    ...config,
    max: 2,
    application_name: 'obs-conservation',
    connectionTimeoutMillis: 10_000,
    options: `-c jit=off -c statement_timeout=${CONSERVATION_STATEMENT_TIMEOUT_MS} -c default_transaction_read_only=on`,
  })
  pool.on('error', (err) => console.error('[conservation] client du pool en erreur :', err.message))
  const verrou = await pool.connect()
  try {
    console.log(`Base ${config.database}, compte ${config.user} (${path.basename(fichier)}), lecture seule\n`)
    const libre = (await verrou.query('SELECT pg_try_advisory_lock($1) AS ok', [CLE_VERROU_DONNEES])).rows[0].ok
    if (!libre) {
      console.log('INDÉTERMINÉ : le verrou des données est pris (construction de couche ou bascule en cours). Relancer.')
      return 2
    }
    const presente = (await verrou.query(REQUETES_CONSERVATION.couche)).rows[0].presente
    if (!presente) {
      console.error('Couche de diffusion absente (ou compte sans accès à sensi) : rien à mesurer. Runbook 12.')
      return 3
    }
    const mesures = await mesurerConservation(async (sql) => (await pool.query(sql)).rows)
    const controles = evaluerConservation(mesures)
    console.log(rendre(controles))
    const code = codeConservation(controles)
    console.log(`\n${code === 0 ? 'VERT' : 'ROUGE'} : ${controles.filter((c) => !c.vert).length} contrôle(s) en échec.`)
    return code
  } finally {
    verrou.release()
    await pool.end()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  principal()
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(`✗ ${e.message}`)
      process.exit(3)
    })
}
