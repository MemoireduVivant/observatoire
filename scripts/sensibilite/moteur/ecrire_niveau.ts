// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Écrit le niveau calculé d'une source dans la couche de diffusion, et déclare la source
 * (story `backlog-sensibilite-0`, lot B, AC3 ; runbook 11, étape 9 ter, point 4).
 *
 *   npx tsx scripts/sensibilite/moteur/ecrire_niveau.ts --source 9001 --declare-par "Prénom Nom" \
 *     [--cible-env .env.fabrique.local] [--paralleles 4] [--tranche 25000] [--appliquer] \
 *     [--rapport chemin.json]
 *
 * Exige : le moteur installé (`installer_moteur.ts`) et la couche définie (`couche_diffusion.sql`,
 * story 3, qui crée `sensi.niveau_calcule` vide et `sensi.declaration_source`). Se joue avec le
 * compte de FABRICATION (`.env.fabrique.local` par défaut, runbook 13) : le compte de
 * l'application n'écrit pas dans `sensi`.
 *
 * Deux temps :
 *   1. préparation, en tranches parallèles, dans une table de travail `sensi.niveau_calcule_prepare`
 *      (le calcul est le SQL partagé de `calculNiveau.ts`, celui que prouve F-calc) ;
 *   2. UNE transaction : `sensi.niveau_calcule` réécrit pour chaque observation de la source
 *      (clé `unique_id_sinp`), et la source déclarée `niveau_calcule`. Les lecteurs voient l'état
 *      d'avant ou l'état d'après, jamais un mélange. Sans `--appliquer`, cette transaction est
 *      annulée : répétition complète.
 *
 * Le verrou consultatif des données est tenu de bout en bout : jamais pendant une construction de
 * la couche ni un refresh des VMs.
 *
 * Rien ne se voit avant la construction suivante de la couche (`construire_couche.sql`), qui écrit
 * aussi la trace (`diffusion.resume_couche`).
 *
 * ⛔ Refuse une source dont des observations partagent un `unique_id_sinp`, entre elles ou avec une
 *    autre source : la clé de la table ne saurait plus à qui est le niveau.
 * ⚠️ Une observation sans `unique_id_sinp` n'est pas écrite ; la couche la laisse non diffusée
 *    (`defaut`). Le rapport la compte.
 * ⚠️ Une ligne d'une observation qui a quitté la source reste dans la table : la couche ne la lit
 *    jamais (elle part de la source).
 */
import { writeFileSync } from 'node:fs'
import type { Client } from 'pg'
import { CLE_VERROU_DONNEES } from '../../concordance/verrou'
import { argument, connecter, lireBase } from './connexion'
import { sqlCalculNiveau } from './calculNiveau'
import { Refus, corpsInstalle } from './installer_moteur'
import { MOTEUR_PROSRC_SHA256, sha256 } from './moteurVersion'
import { decouperTranches } from './syntheseCalcul'

export const FICHIER_ENV_DEFAUT = '.env.fabrique.local'

export const SQL_PREPARER_TABLE = `
  DROP TABLE IF EXISTS sensi.niveau_calcule_prepare;
  CREATE UNLOGGED TABLE sensi.niveau_calcule_prepare (
    unique_id_sinp uuid NOT NULL PRIMARY KEY,
    cd_nomenclature text NULL,
    origine text NOT NULL
  )`

export function sqlPreparerTranche(idSource: number, plage: [number, number]): { sql: string; params: unknown[] } {
  const { sql, params } = sqlCalculNiveau({ idSource, plage })
  return {
    sql: `
      INSERT INTO sensi.niveau_calcule_prepare (unique_id_sinp, cd_nomenclature, origine)
      SELECT x.unique_id_sinp, x.niveau, x.origine
        FROM (${sql}) x
       WHERE x.unique_id_sinp IS NOT NULL`,
    params,
  }
}

/** $1 version du référentiel, $2 version du moteur. */
export const SQL_BASCULER = `
  INSERT INTO sensi.niveau_calcule (unique_id_sinp, cd_nomenclature, origine, ref_version, moteur_version, calcule_le)
  SELECT p.unique_id_sinp, p.cd_nomenclature, p.origine, $1, $2, now()
    FROM sensi.niveau_calcule_prepare p
  ON CONFLICT (unique_id_sinp) DO UPDATE SET
    cd_nomenclature = EXCLUDED.cd_nomenclature,
    origine = EXCLUDED.origine,
    ref_version = EXCLUDED.ref_version,
    moteur_version = EXCLUDED.moteur_version,
    calcule_le = EXCLUDED.calcule_le`

/** $1 id_source, $2 auteur de la déclaration. */
export const SQL_DECLARER = `
  INSERT INTO sensi.declaration_source (id_source, traitement, declare_le, declare_par)
  VALUES ($1, 'niveau_calcule', now(), $2)
  ON CONFLICT (id_source) DO UPDATE SET
    traitement = EXCLUDED.traitement,
    declare_le = EXCLUDED.declare_le,
    declare_par = EXCLUDED.declare_par`

export interface OptionsEcriture {
  idSource: number
  declarePar: string
  appliquer: boolean
  tranche?: number
  /** Connexions supplémentaires pour la préparation ; vide : tout passe par la connexion principale. */
  ouvriers?: Client[]
  journal?: (ligne: string) => void
}

async function compter(c: Client, sql: string, params: unknown[] = []): Promise<number> {
  return Number((await c.query(sql, params)).rows[0].n)
}

export async function ecrireNiveau(c: Client, o: OptionsEcriture): Promise<Record<string, unknown>> {
  const log = o.journal ?? ((l: string) => console.log(l))
  const debut = Date.now()

  const corps = await corpsInstalle(c)
  if (corps === null || sha256(corps) !== MOTEUR_PROSRC_SHA256) throw new Refus('Moteur absent ou d’une autre version : lancer installer_moteur.ts.')
  const couche = (
    await c.query(`SELECT to_regclass('sensi.niveau_calcule') IS NOT NULL AS n, to_regclass('sensi.declaration_source') IS NOT NULL AS d`)
  ).rows[0]
  if (!couche.n || !couche.d) throw new Refus('Couche de diffusion absente (sensi.niveau_calcule, sensi.declaration_source) : jouer couche_diffusion.sql (story 3).')
  const installation = (await c.query('SELECT * FROM gn_sensitivity.mdv_installation ORDER BY installe_le DESC LIMIT 1')).rows[0]
  if (!installation) throw new Refus('gn_sensitivity.mdv_installation vide : réinstaller le moteur.')

  const stats = (
    await c.query(
      `SELECT count(*)::int AS n, count(*) FILTER (WHERE unique_id_sinp IS NULL)::int AS sans_uuid,
              (count(unique_id_sinp) - count(DISTINCT unique_id_sinp))::int AS doublons,
              min(id_synthese) AS min, max(id_synthese) AS max
         FROM gn_synthese.synthese WHERE id_source = $1`,
      [o.idSource],
    )
  ).rows[0]
  if (stats.n === 0) throw new Refus(`Aucune observation pour id_source = ${o.idSource}.`)
  if (stats.doublons > 0) throw new Refus(`${stats.doublons} unique_id_sinp en double dans la source ${o.idSource}.`)
  const collisions = await compter(
    c,
    `SELECT count(*)::int AS n FROM gn_synthese.synthese s
      WHERE s.id_source = $1 AND s.unique_id_sinp IS NOT NULL
        AND EXISTS (SELECT 1 FROM gn_synthese.synthese a WHERE a.unique_id_sinp = s.unique_id_sinp AND a.id_source IS DISTINCT FROM $1)`,
    [o.idSource],
  )
  if (collisions > 0) throw new Refus(`${collisions} unique_id_sinp de la source ${o.idSource} existent aussi dans une autre source.`)
  const avant = (await c.query('SELECT traitement, declare_le, declare_par FROM sensi.declaration_source WHERE id_source = $1', [o.idSource])).rows[0] ?? null

  log(`Source ${o.idSource} : ${stats.n} observations, ${stats.sans_uuid} sans identifiant SINP ; déclaration actuelle : ${avant?.traitement ?? 'aucune'}`)

  await c.query('SELECT pg_advisory_lock($1)', [CLE_VERROU_DONNEES])
  try {
    await c.query(SQL_PREPARER_TABLE)
    try {
      const tranches = decouperTranches(Number(stats.min), Number(stats.max), o.tranche ?? 25000)
      const pool = o.ouvriers && o.ouvriers.length ? o.ouvriers : [c]
      let suivante = 0
      let finies = 0
      const resultats = await Promise.allSettled(
        pool.map(async (cx) => {
          while (suivante < tranches.length) {
            const t = tranches[suivante++]
            const { sql, params } = sqlPreparerTranche(o.idSource, t)
            await cx.query(sql, params)
            finies++
            log(`  préparation ${finies}/${tranches.length} (${t[0]}..${t[1]}, ${Math.round((Date.now() - debut) / 1000)} s)`)
          }
        }),
      )
      const echec = resultats.find((r) => r.status === 'rejected')
      if (echec) throw (echec as PromiseRejectedResult).reason
      const prepares = await compter(c, 'SELECT count(*)::int AS n FROM sensi.niveau_calcule_prepare')
      if (prepares !== stats.n - stats.sans_uuid) {
        throw new Refus(`${prepares} niveaux préparés pour ${stats.n - stats.sans_uuid} observations à identifiant : rien n'est écrit.`)
      }
      const parOrigine = Object.fromEntries(
        (await c.query('SELECT origine, count(*)::int AS n FROM sensi.niveau_calcule_prepare GROUP BY 1 ORDER BY 1')).rows.map((r) => [r.origine, r.n]),
      )

      await c.query('BEGIN')
      try {
        const ecrits = (await c.query(SQL_BASCULER, [installation.ref_version, installation.moteur_version])).rowCount ?? 0
        await c.query(SQL_DECLARER, [o.idSource, o.declarePar])
        if (ecrits !== prepares) throw new Refus(`${ecrits} lignes écrites pour ${prepares} préparées.`)
        await c.query(o.appliquer ? 'COMMIT' : 'ROLLBACK')
        log(o.appliquer ? `✓ ${ecrits} niveaux écrits, source ${o.idSource} déclarée niveau_calcule.` : `✓ Répétition : ${ecrits} niveaux écrits puis annulés.`)
        return {
          applique: o.appliquer,
          id_source: o.idSource,
          observations: stats.n,
          sans_unique_id_sinp: stats.sans_uuid,
          ecrits,
          par_origine: parOrigine,
          declaration_avant: avant,
          declaration_apres: o.appliquer ? 'niveau_calcule' : avant?.traitement ?? null,
          declare_par: o.declarePar,
          ref_version: installation.ref_version,
          moteur_version: installation.moteur_version,
          duree_s: Math.round((Date.now() - debut) / 1000),
        }
      } catch (e) {
        await c.query('ROLLBACK')
        throw e
      }
    } finally {
      await c.query('DROP TABLE IF EXISTS sensi.niveau_calcule_prepare')
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock($1)', [CLE_VERROU_DONNEES])
  }
}

async function principal(): Promise<number> {
  const idSource = Number(argument('--source'))
  if (!Number.isInteger(idSource)) throw new Refus('--source <id_source> obligatoire.')
  const declarePar = argument('--declare-par')
  if (!declarePar) throw new Refus('--declare-par "<qui déclare>" obligatoire : la déclaration est tracée.')
  const paralleles = Number(argument('--paralleles', '4'))
  const base = lireBase(argument('--cible-env', FICHIER_ENV_DEFAUT)!, argument('--cible-prefixe', 'DB_'))

  const c = await connecter(base)
  const ouvriers: Client[] = []
  try {
    for (let i = 0; i < paralleles; i++) ouvriers.push(await connecter(base))
    const rapport = await ecrireNiveau(c, {
      idSource,
      declarePar,
      appliquer: process.argv.includes('--appliquer'),
      tranche: Number(argument('--tranche', '25000')),
      ouvriers,
    })
    const json = JSON.stringify({ script: 'scripts/sensibilite/moteur/ecrire_niveau.ts', horodatage: new Date().toISOString(), ...rapport }, null, 2)
    const chemin = argument('--rapport')
    if (chemin) writeFileSync(chemin, json + '\n')
    console.log(json)
    console.log('\nÀ suivre : reconstruire la couche (construire_couche.sql, détaché sur le serveur).')
  } finally {
    await Promise.all(ouvriers.map((x) => x.end()))
    await c.end()
  }
  return 0
}

if (process.argv[1] && /ecrire_niveau\.ts$/.test(process.argv[1])) {
  principal()
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(`✗ ${e.message}`)
      process.exit(e instanceof Refus ? 3 : 2)
    })
}
