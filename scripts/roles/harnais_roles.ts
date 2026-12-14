// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Harnais des rôles (story `backlog-sensibilite-6a`, AC2, AC3 et AC4), sur `sensi_fixture`.
 *
 *   npx tsx scripts/roles/harnais_roles.ts
 *
 * Mêmes options que le harnais de la fixture (`--connexion`, `--base`, `--env`). `sensi_harnais`
 * tient le rôle du compte de fabrication : il possède les objets et pose les droits. Il crée le
 * compte application `{base}_app` (il a `CREATEROLE`), sans mot de passe : le rôle a `LOGIN`
 * comme la matrice l'exige, mais personne ne peut s'y connecter ; la sonde le joue par
 * `SET ROLE`.
 *
 * Étapes, chacune doit sortir comme annoncé :
 *   1. fixture F-diff, objets applicatifs témoins, rôle et droits générés depuis la matrice ;
 *   2. sonde sur le compte application : VERTE ;
 *   2b. requête `barriere_source` de `/api/health` : `ok` sous le compte application, `rompue`
 *       sous `sensi_harnais` (AC6) ;
 *   3. sonde sur `sensi_harnais` lui-même (propriétaire de tout) : ROUGE, sinon la sonde ne prouve rien ;
 *   4. `DROP` puis `CREATE` de `web.observatoire_commune` : sonde VERTE (droits par défaut) ;
 *   5. bascule `observatoire_commune_new` puis `RENAME` : sonde VERTE ;
 *   6. assertion de fin de `refresh_all_web_mv.sql` : passe ; puis, droit retiré sur une VM : lève.
 *
 * Nettoyage dans `finally` : schémas de la fixture, puis le rôle. Les fichiers du dépôt sont lus
 * sur place, jamais copiés.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'
import {
  connecterHarnais,
  construireCouche,
  jouerCouche,
  jouerFichier,
  nettoyer,
  verifierTerrainVierge,
} from '../sensibilite/harnais_fixture'
import { chargerMatrice, ident, nomRoleApp, sansMetaPsql, sqlFabrique, sqlSuperutilisateur } from './matrice'
import { RACINE } from './envFichier'
import { resumer, sonder, type RapportSonde } from '../sonde_privileges'
import { PARAMS_BARRIERE_SOURCE, SQL_BARRIERE_SOURCE, etatBarriere } from '../../src/lib/barriereSource'
import { sqlListeBascule } from '../vms/bascule'

const SCHEMA_APP = 'web'
const FICHIER_OBJETS = path.join(RACINE, 'scripts', 'roles', 'fixture', 'objets_applicatifs.sql')
const FICHIER_REFRESH = path.join(RACINE, 'scripts', 'refresh_all_web_mv.sql')

const sqlVmCommune = (nom: string) => `CREATE MATERIALIZED VIEW web.${ident(nom)} AS
  SELECT s.id_synthese, t.cd_ref FROM gn_synthese.synthese s JOIN taxonomie.taxref t ON t.cd_nom = s.cd_nom`

/** Le bloc `$droits_app$` de `refresh_all_web_mv.sql`, tel qu'écrit. */
export function blocDroitsApp(sqlRefresh = readFileSync(FICHIER_REFRESH, 'utf8')): string {
  const debut = sqlRefresh.indexOf('DO $droits_app$')
  const fin = sqlRefresh.indexOf('$droits_app$;', debut + 1)
  if (debut < 0 || fin < 0) throw new Error('Bloc $droits_app$ introuvable dans refresh_all_web_mv.sql.')
  return sqlRefresh.slice(debut, fin + '$droits_app$;'.length)
}

async function supprimerRole(client: Client, role: string): Promise<void> {
  const existe = (await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])).rowCount
  if (!existe) return
  const base = (await client.query('SELECT current_database() AS b')).rows[0].b as string
  await client.query(`REVOKE ALL ON DATABASE ${ident(base)} FROM ${ident(role)}`)
  await client.query(`DROP ROLE ${ident(role)}`)
}

async function principal(): Promise<number> {
  const { client, base } = await connecterHarnais()
  const matrice = chargerMatrice()
  const roleApp = nomRoleApp(base, matrice)
  let echecs = 0
  let terrainAuHarnais = false
  const etape = (ok: boolean, texte: string) => {
    if (!ok) echecs++
    console.log(`${ok ? '✓' : '✗'} ${texte}`)
  }
  let fabrique = ''
  const sonde = (roleEvalue: string): Promise<RapportSonde> =>
    sonder(client, { schemaApp: SCHEMA_APP, roleApp: roleEvalue, roleFabrique: fabrique, matrice })
  try {
    await client.query('SET jit = off')
    fabrique = (await client.query('SELECT current_user AS u')).rows[0].u as string
    console.log(`Base ${base}, fabrication ${fabrique}, compte application ${roleApp}\n`)

    await verifierTerrainVierge(client)
    terrainAuHarnais = true
    await supprimerRole(client, roleApp)
    await jouerFichier(client, 'schema_min.sql')
    await jouerFichier(client, 'donnees.sql')
    await client.query(readFileSync(FICHIER_OBJETS, 'utf8'))
    await client.query(sqlVmCommune('observatoire_commune'))
    console.log(`✓ ${path.relative(RACINE, FICHIER_OBJETS)} joué, web.observatoire_commune créée`)
    // La vraie couche de diffusion (story 3), construite par le compte de fabrication.
    await jouerCouche(client)
    await construireCouche(client, 'roles-1')
    console.log('✓ couche de diffusion construite (story 3)')

    const params = { matrice, base, schemaApp: SCHEMA_APP, roleApp, roleFabrique: fabrique }
    await client.query(sansMetaPsql(sqlSuperutilisateur(params)))
    // Le harnais n'est pas un superutilisateur : il joue le compte application par SET ROLE.
    await client.query(`GRANT ${ident(roleApp)} TO ${ident(fabrique)} WITH INHERIT FALSE, SET TRUE`)
    await client.query(sansMetaPsql(sqlFabrique(params)))
    console.log(`✓ rôle ${roleApp} créé, droits posés depuis la matrice\n`)

    const r1 = await sonde(roleApp)
    console.log(resumer(r1))
    etape(r1.vert, 'étape 2 : sonde VERTE sur le compte application')
    const barriere = r1.controles.find((c) => c.id === 'requete.lecture.gn_synthese.synthese')
    const diffusion = r1.controles.find((c) => c.id === 'requete.lecture.diffusion.obs_temoin')
    etape(barriere?.verdict === 'ok' && diffusion?.verdict === 'ok', 'source refusée, diffusion lue, par de vraies requêtes')

    // AC6 : la requête de /api/health et de l'admin, jouée sous chacun des deux comptes.
    const barriereSous = async (role: string) => {
      await client.query('BEGIN')
      try {
        await client.query(`SET LOCAL ROLE ${ident(role)}`)
        return etatBarriere(await client.query(SQL_BARRIERE_SOURCE, [...PARAMS_BARRIERE_SOURCE]))
      } finally {
        await client.query('ROLLBACK')
      }
    }
    const bApp = await barriereSous(roleApp)
    const bFab = await barriereSous(fabrique)
    etape(bApp === 'ok' && bFab === 'rompue', `barriere_source : ${bApp} sous ${roleApp}, ${bFab} sous ${fabrique}`)

    const r2 = await sonde(fabrique)
    etape(!r2.vert && r2.bilan.echecs > 0, `étape 3 : sonde ROUGE sur ${fabrique} (${r2.bilan.echecs} échecs), elle sait échouer`)

    await client.query('DROP MATERIALIZED VIEW web.observatoire_commune')
    await client.query(sqlVmCommune('observatoire_commune'))
    const r3 = await sonde(roleApp)
    etape(r3.vert, 'étape 4 : DROP puis CREATE de la VM, sonde VERTE')

    await client.query(sqlVmCommune('observatoire_commune_new'))
    await client.query('BEGIN')
    await client.query('DROP MATERIALIZED VIEW web.observatoire_commune')
    await client.query('ALTER MATERIALIZED VIEW web.observatoire_commune_new RENAME TO observatoire_commune')
    await client.query('COMMIT')
    const r4 = await sonde(roleApp)
    etape(r4.vert, 'étape 5 : bascule _new puis RENAME, sonde VERTE')

    // Story 3, AC10 : la couche appartient au compte de fabrication et reste lisible par le compte
    // application après sa propre bascule (`_new` puis `RENAME`, droits par défaut).
    await construireCouche(client, 'roles-2')
    const etrangers = (await client.query(`SELECT n.nspname || '.' || c.relname AS objet
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname IN ('sensi', 'diffusion', 'zonage') AND c.relkind IN ('r', 'v', 'm', 'i', 'S')
         AND pg_get_userbyid(c.relowner) <> $1`, [fabrique])).rows.map((r) => r.objet as string)
    etape(etrangers.length === 0, `étape 5b : objets de sensi, diffusion et zonage possédés par ${fabrique}${etrangers.length ? ` (sauf ${etrangers.join(', ')})` : ''}`)
    const r5 = await sonde(roleApp)
    const lectures = r5.controles.filter((c) => /^requete\.lecture\.(diffusion|sensi|zonage)\./.test(c.id))
    console.log(lectures.map((c) => `    ${c.verdict === 'ok' ? '✓' : '✗'} ${c.id}`).join('\n'))
    // Story backlog-territoires-1, AC8 : le zonage publié se lit, sa fabrication est refusée.
    const lu = (id: string) => lectures.some((c) => c.id === id && c.verdict === 'ok')
    etape(r5.vert && lu('requete.lecture.diffusion.obs_diffusion') && lu('requete.lecture.diffusion.zonage_type') &&
        lu('requete.lecture.diffusion.zonage_zone') && lu('requete.lecture.zonage.type') && lu('requete.lecture.zonage.source_zone'),
      'étape 5c : couche reconstruite, sonde VERTE, obs_diffusion et zonage publié lus, sensi et zonage refusés sous le compte application')

    // Le bloc lit la liste des VMs basculées dans une table temporaire que la bascule pose avant
    // lui (story backlog-sensibilite-4) : la même, posée ici dans la session.
    await client.query(sqlListeBascule())
    const bloc = blocDroitsApp()
    let leve: string | null = null
    try {
      await client.query(bloc)
    } catch (e) {
      leve = (e as Error).message
    }
    etape(leve === null, `étape 6a : assertion de refresh, droits intacts : passe${leve ? ` (levée : ${leve})` : ''}`)
    await client.query(`REVOKE SELECT ON web.geom_simplified FROM ${ident(roleApp)}`)
    leve = null
    try {
      await client.query(bloc)
    } catch (e) {
      leve = (e as Error).message
    }
    etape(!!leve && leve.includes('geom_simplified'), `étape 6b : droit retiré sur geom_simplified, l'assertion lève : ${leve ?? 'rien'}`)
  } finally {
    try {
      if (terrainAuHarnais) {
        await nettoyer(client)
        await supprimerRole(client, roleApp)
        console.log(`\nSchémas de la fixture et rôle ${roleApp} supprimés.`)
      }
    } finally {
      await client.end()
    }
  }
  console.log(`\n${echecs === 0 ? 'VERT' : 'ROUGE'} : ${echecs} étape(s) en échec.`)
  return echecs === 0 ? 0 : 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  principal()
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(`✗ ${e.message}`)
      process.exit(2)
    })
}
