// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Comptes de fabrication et d'application (story `backlog-sensibilite-6a`, AC7 et AC9).
 *
 *   npx tsx scripts/roles/appliquer_roles.ts --superutilisateur [--avec-mot-de-passe]
 *       imprime le SQL de création du rôle `{base}_app`, à passer par l'entrée standard d'un
 *       `psql` superutilisateur (runbook 13). N'ouvre aucune connexion.
 *   npx tsx scripts/roles/appliquer_roles.ts --fabrique --imprimer
 *       imprime le SQL des droits, sans connexion.
 *   npx tsx scripts/roles/appliquer_roles.ts --fabrique --appliquer
 *       se connecte avec le compte de fabrication et pose les droits (transaction unique).
 *
 * Les identifiants viennent de `.env.fabrique.local` (ou `--env <fichier>`), jamais de
 * `.env.local` : le compte de fabrication possède les objets et lit la source, l'application ne
 * doit jamais connaître ses identifiants. Base (`DB_NAME`), schéma (`DB_SCHEMA`) et compte de
 * fabrication (`DB_USER`) sont lus dans ce fichier ; le compte application est `{base}_app`.
 *
 * ⚠️ Écrire dans une base d'instance demande l'accord du mainteneur de l'instance.
 * Sur la base de démo : pas avant le 5/11 (D-R2), et le `DB_USER` de l'application ne change pas
 * (bascule : story 5b).
 */
import path from 'node:path'
import { Client } from 'pg'
import { chargerMatrice, ident, nomRoleApp, sansMetaPsql, sqlFabrique, sqlSuperutilisateur } from './matrice'
import { ENV_APPLICATION, RACINE, configDepuisEnv, lireEnv, ENV_FABRIQUE } from './envFichier'

function argument(nom: string): string | undefined {
  const i = process.argv.indexOf(nom)
  return i > 0 ? process.argv[i + 1] : undefined
}

/** Le fichier des identifiants de fabrication ; `.env.local` est refusé quel que soit son chemin. */
export function fichierFabrique(argv: string[]): string {
  const i = argv.indexOf('--env')
  const fichier = i > 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : path.join(RACINE, ENV_FABRIQUE)
  if (path.basename(fichier) === ENV_APPLICATION) {
    throw new Error(`Les identifiants de fabrication ne vivent jamais dans ${ENV_APPLICATION} : utiliser ${ENV_FABRIQUE}.`)
  }
  return fichier
}

async function principal(): Promise<number> {
  const env = lireEnv(fichierFabrique(process.argv))
  const { schema, ...config } = configDepuisEnv(env)
  const matrice = chargerMatrice()
  const base = ident(String(config.database))
  const roleApp = nomRoleApp(base, matrice)
  const roleFabrique = ident(String(config.user))
  if (roleFabrique === roleApp) throw new Error(`${ENV_FABRIQUE} désigne le compte application ${roleApp}, pas la fabrication.`)
  const params = {
    matrice, base, schemaApp: argument('--schema') ?? schema, roleApp, roleFabrique,
    variableMotDePasse: process.argv.includes('--avec-mot-de-passe') ? 'mdp_app' : undefined,
  }

  if (process.argv.includes('--superutilisateur')) {
    process.stdout.write(sqlSuperutilisateur(params))
    return 0
  }
  if (!process.argv.includes('--fabrique')) throw new Error('Préciser --superutilisateur ou --fabrique.')
  if (process.argv.includes('--imprimer')) {
    process.stdout.write(sqlFabrique(params))
    return 0
  }
  if (!process.argv.includes('--appliquer')) throw new Error('Préciser --imprimer ou --appliquer.')

  const client = new Client(config)
  await client.connect()
  try {
    await client.query('SET jit = off')
    const u = (await client.query('SELECT current_user AS u, current_database() AS b')).rows[0]
    if (u.u !== roleFabrique || u.b !== base) throw new Error(`Connecté en ${u.u} sur ${u.b}, attendu ${roleFabrique} sur ${base}.`)
    await client.query(sansMetaPsql(sqlFabrique(params)))
    console.error(`✓ droits de ${roleApp} posés par ${roleFabrique} sur ${base} (schéma ${params.schemaApp}).`)
    console.error(`Vérifier : npx tsx scripts/sonde_privileges.ts --env <identifiants de ${roleApp}>`)
    return 0
  } finally {
    await client.end()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  principal()
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(`✗ ${e.message}`)
      process.exit(2)
    })
}
