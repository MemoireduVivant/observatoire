// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Sonde de privilèges du compte application (story `backlog-sensibilite-6a`, AC2).
 *
 *   npx tsx scripts/sonde_privileges.ts                       # compte de .env.local
 *   npx tsx scripts/sonde_privileges.ts --role-app <rôle>     # un autre rôle, par SET ROLE
 *
 * Options :
 *   --env <fichier>          identifiants (défaut .env.local ; `--fabrique` : .env.fabrique.local)
 *   --schema <web|mdv>       schéma applicatif (défaut DB_SCHEMA du fichier, sinon web)
 *   --role-app <rôle>        compte évalué (défaut : le compte connecté)
 *   --role-fabrique <rôle>   propriétaire attendu des droits par défaut (défaut : propriétaire du
 *                            schéma applicatif)
 *
 * Deux preuves, une sortie :
 *   1. par le catalogue, chaque relation des schémas de la matrice est comparée aux droits
 *      attendus (`scripts/roles/matrice_privileges.json`) ;
 *   2. par de vraies requêtes jouées sous le compte application, dans une transaction annulée :
 *      lecture de `gn_synthese.synthese` et de `sensi.*` refusée (42501), lecture de
 *      `diffusion.*` acceptée, `INSERT` dans `admin_config` accepté, `INSERT` dans une VM et
 *      `CREATE TABLE` refusés.
 *
 * Sortie : le rapport JSON sur stdout, les échecs en clair sur stderr. Code de retour : 0 vert,
 * 1 rouge, 2 erreur. Aucune écriture : toute requête jouée est annulée (`ROLLBACK`).
 *
 * Rouge sur le compte unique actuel (il possède tout et lit la source) ; vert sur
 * `sensi_fixture` avec les rôles du harnais (`scripts/roles/harnais_roles.ts`).
 */
import path from 'node:path'
import { Client } from 'pg'
import { CLE_SCHEMA_APP, chargerMatrice, ident, schemaReel, type Matrice } from './roles/matrice'
import { configDepuisEnv, fichierEnv, lireEnv } from './roles/envFichier'
import {
  bilan,
  evaluerCatalogue,
  evaluerRequetes,
  requetesDeLaSonde,
  type Controle,
  type PhotoCatalogue,
  type RelationPhoto,
  type ResultatRequete,
} from './roles/sondeCore'

export interface OptionsSonde {
  schemaApp: string
  roleApp: string
  roleFabrique?: string
  matrice?: Matrice
}

export interface RapportSonde {
  base: string
  schema: string
  roleApp: string
  roleFabrique: string
  vert: boolean
  bilan: ReturnType<typeof bilan>
  controles: Controle[]
}

const KINDS_RELATION = ['r', 'v', 'm', 'p', 'f', 'S']

export async function photographier(client: Client, o: Required<Omit<OptionsSonde, 'roleFabrique'>> & { roleFabrique?: string }): Promise<PhotoCatalogue> {
  const m = o.matrice
  const q = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await client.query(sql, p)).rows as T[]
  const roleApp = o.roleApp
  const base = (await q<{ b: string }>('SELECT current_database() AS b'))[0].b
  const schemaApp = ident(o.schemaApp)
  const roleFabrique =
    o.roleFabrique ??
    (await q<{ o: string }>('SELECT pg_get_userbyid(nspowner) AS o FROM pg_namespace WHERE nspname = $1', [schemaApp]))[0]?.o ??
    '(schéma applicatif absent)'

  const attr = await q<Record<string, boolean>>(
    `SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
       FROM pg_roles WHERE rolname = $1`,
    [roleApp],
  )
  const vide: PhotoCatalogue = {
    base, roleApp, roleFabrique, roleExiste: false, attributs: {}, membreDe: [], parametres: {},
    privilegesBase: { CONNECT: false, CREATE: false }, possedeLaBase: false, objetsPossedes: 0,
    schemas: [], relations: [], fonctions: [], droitsParDefaut: [], droitsPublicGnSynthese: [],
  }
  if (!attr.length) return vide

  const membreDe = (
    await q<{ r: string }>(
      `SELECT b.rolname AS r FROM pg_auth_members am
         JOIN pg_roles a ON a.oid = am.member JOIN pg_roles b ON b.oid = am.roleid
        WHERE a.rolname = $1 ORDER BY 1`,
      [roleApp],
    )
  ).map((r) => r.r)

  const parametres: Record<string, string> = {}
  const reglages = await q<{ s: string }>(
    `SELECT unnest(s.setconfig) AS s FROM pg_db_role_setting s JOIN pg_roles r ON r.oid = s.setrole
      WHERE r.rolname = $1
        AND s.setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))
      ORDER BY s.setdatabase`,
    [roleApp],
  )
  for (const { s } of reglages) {
    const i = s.indexOf('=')
    parametres[s.slice(0, i)] = s.slice(i + 1)
  }

  const [b] = await q<{ connect: boolean; create: boolean; possede: boolean; objets: string }>(
    `SELECT has_database_privilege($1, current_database(), 'CONNECT') AS connect,
            has_database_privilege($1, current_database(), 'CREATE') AS create,
            (SELECT datdba FROM pg_database WHERE datname = current_database()) = r.oid AS possede,
            (SELECT count(*) FROM pg_class WHERE relowner = r.oid)
              + (SELECT count(*) FROM pg_namespace WHERE nspowner = r.oid)
              + (SELECT count(*) FROM pg_proc WHERE proowner = r.oid) AS objets
       FROM pg_roles r WHERE r.rolname = $1`,
    [roleApp],
  )

  const nomsSchemas = [...Object.keys(m.schemas).map((k) => schemaReel(k, schemaApp)), 'public']
  const schemas = await q<{ nom: string; usage: boolean; create: boolean }>(
    `SELECT nspname AS nom, has_schema_privilege($1, oid, 'USAGE') AS usage, has_schema_privilege($1, oid, 'CREATE') AS create
       FROM pg_namespace WHERE nspname = ANY($2)`,
    [roleApp, nomsSchemas],
  )

  // `has_any_column_privilege` : un droit sur une seule colonne de `gn_synthese.synthese`
  // suffirait à fuir, il compte comme un droit sur la relation.
  const relations = (
    await q<{ schema: string; nom: string; kind: string; privileges: string[]; possede: boolean; reloptions: string[] | null }>(
      `SELECT n.nspname AS schema, c.relname AS nom, c.relkind::text AS kind, c.relowner = r.oid AS possede,
              c.reloptions,
              ARRAY(
                SELECT p FROM unnest(CASE WHEN c.relkind = 'S' THEN ARRAY['USAGE','SELECT','UPDATE']
                                          ELSE ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] END) p
                 WHERE CASE
                         WHEN c.relkind = 'S' THEN has_sequence_privilege(r.oid, c.oid, p)
                         WHEN p IN ('SELECT','INSERT','UPDATE','REFERENCES') THEN has_any_column_privilege(r.oid, c.oid, p)
                         ELSE has_table_privilege(r.oid, c.oid, p)
                       END
              ) AS privileges
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace CROSS JOIN pg_roles r
        WHERE r.rolname = $1 AND n.nspname = ANY($2) AND c.relkind::text = ANY($3)
        ORDER BY 1, 2`,
      [roleApp, nomsSchemas.filter((s) => s !== 'public'), KINDS_RELATION],
    )
  ).map<RelationPhoto>((r) => ({
    schema: r.schema, nom: r.nom, kind: r.kind, privileges: r.privileges, possedeeParApp: r.possede, reloptions: r.reloptions ?? [],
  }))

  const paires = Object.entries(m.schemas).flatMap(([k, s]) =>
    Object.keys(s.fonctions ?? {}).map((f) => [schemaReel(k, schemaApp), f]),
  )
  const fonctions = paires.length
    ? await q<{ schema: string; nom: string; execute: boolean }>(
        `SELECT n.nspname AS schema, p.proname AS nom, has_function_privilege($1, p.oid, 'EXECUTE') AS execute
           FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE (n.nspname || '.' || p.proname) = ANY($2)`,
        [roleApp, paires.map(([s, f]) => `${s}.${f}`)],
      )
    : []

  const defauts = await q<{ schema: string; p: string }>(
    `SELECT n.nspname AS schema, a.privilege_type AS p
       FROM pg_default_acl d JOIN pg_namespace n ON n.oid = d.defaclnamespace,
            aclexplode(d.defaclacl) a
      WHERE d.defaclrole = (SELECT oid FROM pg_roles WHERE rolname = $1)
        AND d.defaclobjtype = 'r'
        AND a.grantee = (SELECT oid FROM pg_roles WHERE rolname = $2)`,
    [roleFabrique, roleApp],
  )
  const parSchema = new Map<string, string[]>()
  for (const d of defauts) parSchema.set(d.schema, [...(parSchema.get(d.schema) ?? []), d.p])

  const publics = await q<{ d: string }>(
    `SELECT 'schéma gn_synthese : ' || a.privilege_type AS d
       FROM pg_namespace n, aclexplode(n.nspacl) a WHERE n.nspname = 'gn_synthese' AND a.grantee = 0
     UNION ALL
     SELECT 'gn_synthese.' || c.relname || ' : ' || a.privilege_type
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(c.relacl) a
      WHERE n.nspname = 'gn_synthese' AND a.grantee = 0
     UNION ALL
     SELECT 'gn_synthese.' || c.relname || '.' || at.attname || ' : ' || a.privilege_type
       FROM pg_attribute at JOIN pg_class c ON c.oid = at.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace,
            aclexplode(at.attacl) a
      WHERE n.nspname = 'gn_synthese' AND a.grantee = 0`,
  )

  return {
    base, roleApp, roleFabrique, roleExiste: true, attributs: attr[0], membreDe, parametres,
    privilegesBase: { CONNECT: b.connect, CREATE: b.create }, possedeLaBase: b.possede,
    objetsPossedes: Number(b.objets), schemas, relations, fonctions,
    droitsParDefaut: [...parSchema].map(([schema, privileges]) => ({ schema, privileges })),
    droitsPublicGnSynthese: publics.map((p) => p.d),
  }
}

/** Joue les requêtes sous le compte application, chacune dans un SAVEPOINT, puis annule tout. */
export async function jouerRequetes(client: Client, photo: PhotoCatalogue, schemaApp: string, m: Matrice): Promise<Controle[]> {
  const rels = (schema: string) =>
    photo.relations.filter((r) => r.schema === schema && r.kind !== 'S').map((r) => ident(r.nom))
  const relsApp = new Set(rels(schemaApp))
  const vmsMatrice = Object.keys(m.schemas[CLE_SCHEMA_APP].relations ?? {})
  const vmTemoin =
    photo.relations.find((r) => r.schema === schemaApp && r.kind === 'm' && r.nom === 'observatoire_commune')?.nom ??
    photo.relations.find((r) => r.schema === schemaApp && r.kind === 'm' && vmsMatrice.includes(r.nom))?.nom ??
    null
  const requetes = requetesDeLaSonde({
    schemaApp,
    relationsSensi: rels('sensi'),
    relationsZonage: rels('zonage'),
    relationsDiffusion: rels('diffusion'),
    vmTemoin,
    gnSyntheseExiste: rels('gn_synthese').includes('synthese'),
    adminConfigExiste: relsApp.has('admin_config'),
    diffusionExiste: photo.schemas.some((s) => s.nom === 'diffusion'),
  })

  const resultats: ResultatRequete[] = []
  await client.query('BEGIN')
  try {
    await client.query("SET LOCAL statement_timeout = '15s'")
    await client.query("SET LOCAL lock_timeout = '5s'")
    const courant = (await client.query('SELECT current_user AS u')).rows[0].u as string
    if (courant !== photo.roleApp) {
      try {
        await client.query(`SET LOCAL ROLE ${ident(photo.roleApp)}`)
      } catch (e) {
        return [{
          id: 'requete.set_role',
          verdict: 'echec',
          detail: `impossible de jouer les requêtes sous ${photo.roleApp} depuis ${courant} : ${(e as Error).message}`,
        }]
      }
    }
    for (const r of requetes) {
      await client.query('SAVEPOINT sonde')
      try {
        await client.query(r.sql)
        resultats.push({ id: r.id, attente: r.attente, sqlstate: null })
        await client.query('ROLLBACK TO SAVEPOINT sonde')
      } catch (e) {
        const err = e as { code?: string; message: string }
        resultats.push({ id: r.id, attente: r.attente, sqlstate: err.code ?? '?', message: err.code === '42501' ? undefined : err.message })
        await client.query('ROLLBACK TO SAVEPOINT sonde')
      }
    }
  } finally {
    await client.query('ROLLBACK')
  }
  return evaluerRequetes(resultats)
}

export async function sonder(client: Client, o: OptionsSonde): Promise<RapportSonde> {
  const matrice = o.matrice ?? chargerMatrice()
  await client.query('SET jit = off')
  const photo = await photographier(client, { ...o, matrice })
  const controles = evaluerCatalogue(photo, matrice, o.schemaApp)
  if (photo.roleExiste) controles.push(...(await jouerRequetes(client, photo, o.schemaApp, matrice)))
  const b = bilan(controles)
  return {
    base: photo.base, schema: o.schemaApp, roleApp: photo.roleApp, roleFabrique: photo.roleFabrique,
    vert: b.vert, bilan: b, controles,
  }
}

export function resumer(r: RapportSonde): string {
  const l = [
    `Sonde de privilèges : base ${r.base}, schéma ${r.schema}, compte application ${r.roleApp}, fabrication ${r.roleFabrique}`,
  ]
  for (const c of r.controles.filter((x) => x.verdict === 'echec')) l.push(`✗ ${c.id} : ${c.detail}`)
  l.push(
    `${r.vert ? 'VERT' : 'ROUGE'} : ${r.bilan.ok} ok, ${r.bilan.echecs} échec(s), ${r.bilan.sansObjet} sans objet`,
  )
  return l.join('\n')
}

function argument(nom: string): string | undefined {
  const i = process.argv.indexOf(nom)
  return i > 0 ? process.argv[i + 1] : undefined
}

async function principal(): Promise<number> {
  const env = lireEnv(fichierEnv(process.argv))
  const { schema, ...config } = configDepuisEnv(env)
  const client = new Client(config)
  await client.connect()
  try {
    const rapport = await sonder(client, {
      schemaApp: argument('--schema') ?? schema,
      roleApp: argument('--role-app') ?? (config.user as string),
      roleFabrique: argument('--role-fabrique'),
    })
    process.stdout.write(JSON.stringify(rapport, null, 2) + '\n')
    process.stderr.write(resumer(rapport) + '\n')
    return rapport.vert ? 0 : 1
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
