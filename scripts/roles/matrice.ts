// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Matrice des droits du compte application (story `backlog-sensibilite-6a`, AC1).
 *
 * `matrice_privileges.json` est la source unique : ce module la charge, la valide, et en tire le
 * SQL qui crée le rôle et pose ses droits. La sonde (`scripts/sonde_privileges.ts`) compare le
 * catalogue à la même matrice. Rien ici ne touche une base.
 *
 * Deux parties de SQL, parce que deux comptes différents les jouent :
 *   - `sqlSuperutilisateur` : créer le rôle, ses attributs, ses paramètres, `CONNECT` sur la base.
 *     Il faut un superutilisateur (ou un rôle `CREATEROLE`, comme `sensi_harnais` sur le harnais).
 *   - `sqlFabrique` : les `GRANT` sur les objets et les droits par défaut. Le propriétaire des
 *     objets (le compte de fabrication) les pose lui-même ; aucun `REASSIGN OWNED`, jamais.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

export const CHEMIN_MATRICE = path.join(__dirname, 'matrice_privileges.json')

/** Clé du schéma applicatif du tenant dans la matrice, résolue par `--schema` (web ou mdv). */
export const CLE_SCHEMA_APP = '${DB_SCHEMA}'

export const PRIVILEGES_TABLE = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] as const
export const PRIVILEGES_SEQUENCE = ['USAGE', 'SELECT', 'UPDATE'] as const

export interface DroitObjet {
  privileges: string[]
  source: string
}

export interface SchemaMatrice {
  usage: boolean
  droits_par_defaut_tables?: string[]
  relation_hors_matrice?: 'echec'
  relations?: Record<string, DroitObjet>
  sequences?: Record<string, DroitObjet>
  fonctions?: Record<string, DroitObjet>
  toutes_relations?: string[]
  vues?: { security_invoker: boolean; security_barrier: boolean }
}

export interface Matrice {
  version: number
  etablie_le: string
  nom_du_role: string
  role: {
    attributs: Record<string, boolean>
    membre_d_aucun_role: boolean
    parametres: Record<string, string>
  }
  base: { CONNECT: boolean; CREATE: boolean }
  schemas: Record<string, SchemaMatrice>
}

const IDENT = /^[a-z_][a-z0-9_]*$/

/** Identifiant SQL sûr à interpoler : minuscules, chiffres, souligné. Tout le reste est refusé. */
export function ident(nom: string): string {
  if (!IDENT.test(nom)) throw new Error(`Identifiant refusé : « ${nom} » (attendu ${IDENT}).`)
  return nom
}

/** Littéral SQL d'un identifiant déjà validé (pour `to_regclass('…')`, `rolname = '…'`). */
function lit(nom: string): string {
  return `'${ident(nom)}'`
}

export function validerMatrice(m: Matrice): Matrice {
  if (m.version !== 1) throw new Error(`Version de matrice inconnue : ${m.version}.`)
  if (!m.schemas[CLE_SCHEMA_APP]) throw new Error(`La matrice ne décrit pas ${CLE_SCHEMA_APP}.`)
  for (const [schema, s] of Object.entries(m.schemas)) {
    if (schema !== CLE_SCHEMA_APP) ident(schema)
    for (const [nom, d] of Object.entries(s.relations ?? {})) {
      ident(nom)
      for (const p of d.privileges) {
        if (!(PRIVILEGES_TABLE as readonly string[]).includes(p)) throw new Error(`${schema}.${nom} : privilège inconnu ${p}.`)
      }
      if (!s.usage && d.privileges.length) throw new Error(`${schema}.${nom} : droit sur une relation d'un schéma sans USAGE.`)
    }
    for (const [nom, d] of Object.entries(s.sequences ?? {})) {
      ident(nom)
      for (const p of d.privileges) {
        if (!(PRIVILEGES_SEQUENCE as readonly string[]).includes(p)) throw new Error(`${schema}.${nom} : privilège de séquence inconnu ${p}.`)
      }
    }
    for (const nom of Object.keys(s.fonctions ?? {})) ident(nom)
  }
  return m
}

export function chargerMatrice(chemin = CHEMIN_MATRICE): Matrice {
  return validerMatrice(JSON.parse(readFileSync(chemin, 'utf8')) as Matrice)
}

/** `{base}_app` : les rôles valent pour tout le cluster, le préfixe de la base les distingue. */
export function nomRoleApp(base: string, m: Matrice): string {
  return ident(m.nom_du_role.replace('{base}', base))
}

/** Le schéma réel d'une clé de la matrice (`${DB_SCHEMA}` → `web` ou `mdv`). */
export function schemaReel(cle: string, schemaApp: string): string {
  return cle === CLE_SCHEMA_APP ? ident(schemaApp) : ident(cle)
}

/** Colonne de `pg_roles` → mots de `CREATE ROLE` (oui, non). */
const MOTS_ATTRIBUTS: Record<string, [string, string]> = {
  rolcanlogin: ['LOGIN', 'NOLOGIN'],
  rolsuper: ['SUPERUSER', 'NOSUPERUSER'],
  rolcreatedb: ['CREATEDB', 'NOCREATEDB'],
  rolcreaterole: ['CREATEROLE', 'NOCREATEROLE'],
  rolreplication: ['REPLICATION', 'NOREPLICATION'],
  rolbypassrls: ['BYPASSRLS', 'NOBYPASSRLS'],
}

export interface ParamsSql {
  matrice: Matrice
  base: string
  schemaApp: string
  roleApp: string
  /** Propriétaire des objets, qui pose les droits par défaut pour lui-même. */
  roleFabrique: string
  /** Variable psql du mot de passe (`\set mdp_app '…'`), jamais le mot de passe lui-même. */
  variableMotDePasse?: string
}

/**
 * Création du rôle, à jouer par un superutilisateur. Idempotent : rejouable sans erreur, il
 * remet les attributs et les paramètres à la valeur de la matrice.
 */
export function sqlSuperutilisateur(p: ParamsSql): string {
  const r = ident(p.roleApp)
  const a = p.matrice.role.attributs
  const attr = Object.entries(MOTS_ATTRIBUTS)
    .map(([col, [oui, non]]) => (a[col] ? oui : non))
    .join(' ')
  // Un attribut n'est modifié que s'il diffère : `ALTER ROLE … NOSUPERUSER` exige un
  // superutilisateur même quand rien ne change, et le harnais n'a que `CREATEROLE`.
  const correctifs = Object.entries(MOTS_ATTRIBUTS).map(([col, [oui, non]]) => {
    const veut = !!a[col]
    return `  IF (SELECT ${col} FROM pg_roles WHERE rolname = ${lit(r)}) IS DISTINCT FROM ${veut} THEN ALTER ROLE ${r} ${veut ? oui : non}; END IF;`
  })
  const lignes = [
    `-- Compte application ${r} (story backlog-sensibilite-6a), généré depuis scripts/roles/matrice_privileges.json.`,
    `-- À jouer par un superutilisateur. Idempotent.`,
    `\\set ON_ERROR_STOP on`,
    `DO $role$ BEGIN`,
    `  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${lit(r)}) THEN`,
    `    CREATE ROLE ${r} ${attr};`,
    `  END IF;`,
    ...correctifs,
    `END $role$;`,
  ]
  if (p.variableMotDePasse) lignes.push(`ALTER ROLE ${r} PASSWORD :'${ident(p.variableMotDePasse)}';`)
  for (const [cle, valeur] of Object.entries(p.matrice.role.parametres)) {
    if (!/^[a-z0-9_ ]+$/i.test(valeur)) throw new Error(`Valeur de paramètre refusée : ${cle} = ${valeur}.`)
    lignes.push(`ALTER ROLE ${r} SET ${ident(cle)} = '${valeur}';`)
  }
  lignes.push(
    `GRANT CONNECT ON DATABASE ${ident(p.base)} TO ${r};`,
    `REVOKE CREATE ON DATABASE ${ident(p.base)} FROM ${r};`,
  )
  return lignes.join('\n') + '\n'
}

/**
 * Les droits sur les objets, à jouer par le compte de fabrication (propriétaire des objets).
 * Converge : retire d'abord ce que ce compte a accordé, puis accorde la matrice. Une relation
 * absente de la base (une VM d'un type que l'instance n'a pas, une table `mdv` sur une base `web`)
 * est sautée sans erreur.
 */
export function sqlFabrique(p: ParamsSql): string {
  const r = ident(p.roleApp)
  const fab = ident(p.roleFabrique)
  const l: string[] = [
    `-- Droits du compte application ${r}, posés par le compte de fabrication ${fab}.`,
    `-- Généré depuis scripts/roles/matrice_privileges.json (story backlog-sensibilite-6a). Idempotent.`,
    `\\set ON_ERROR_STOP on`,
    `BEGIN;`,
    `DO $droits$`,
    `DECLARE`,
    `  rel record;`,
    `BEGIN`,
    `  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${lit(r)}) THEN`,
    `    RAISE EXCEPTION 'Rôle ${r} absent : le superutilisateur le crée d''abord (sqlSuperutilisateur).';`,
    `  END IF;`,
  ]
  for (const [cle, s] of Object.entries(p.matrice.schemas)) {
    const schema = schemaReel(cle, p.schemaApp)
    l.push(`  -- ${schema}`)
    l.push(`  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = ${lit(schema)}) THEN`)
    l.push(`    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA ${schema} FROM ${r}';`)
    l.push(`    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA ${schema} FROM ${r}';`)
    l.push(`    EXECUTE 'REVOKE ALL ON SCHEMA ${schema} FROM ${r}';`)
    if (s.usage) l.push(`    EXECUTE 'GRANT USAGE ON SCHEMA ${schema} TO ${r}';`)
    for (const [nom, d] of Object.entries(s.relations ?? {})) {
      if (!d.privileges.length) continue
      l.push(`    IF to_regclass('${schema}.${ident(nom)}') IS NOT NULL THEN`)
      l.push(`      EXECUTE 'GRANT ${d.privileges.join(', ')} ON ${schema}.${nom} TO ${r}';`)
      l.push(`    END IF;`)
    }
    for (const [nom, d] of Object.entries(s.sequences ?? {})) {
      if (!d.privileges.length) continue
      l.push(`    IF to_regclass('${schema}.${ident(nom)}') IS NOT NULL THEN`)
      l.push(`      EXECUTE 'GRANT ${d.privileges.join(', ')} ON SEQUENCE ${schema}.${nom} TO ${r}';`)
      l.push(`    END IF;`)
    }
    for (const [nom, d] of Object.entries(s.fonctions ?? {})) {
      if (!d.privileges.length) continue
      l.push(`    FOR rel IN SELECT p.oid::regprocedure AS f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace`)
      l.push(`                WHERE n.nspname = ${lit(schema)} AND p.proname = ${lit(nom)} LOOP`)
      l.push(`      EXECUTE format('GRANT ${d.privileges.join(', ')} ON FUNCTION %s TO ${r}', rel.f);`)
      l.push(`    END LOOP;`)
    }
    if (s.toutes_relations?.length) {
      l.push(`    EXECUTE 'GRANT ${s.toutes_relations.join(', ')} ON ALL TABLES IN SCHEMA ${schema} TO ${r}';`)
    }
    if (s.droits_par_defaut_tables?.length) {
      l.push(`    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ${fab} IN SCHEMA ${schema} REVOKE ALL ON TABLES FROM ${r}';`)
      l.push(
        `    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ${fab} IN SCHEMA ${schema} GRANT ${s.droits_par_defaut_tables.join(', ')} ON TABLES TO ${r}';`,
      )
    }
    l.push(`  END IF;`)
  }
  l.push(`END`, `$droits$;`, `COMMIT;`)
  return l.join('\n') + '\n'
}

/** Les lignes `\set` et les variables psql n'ont pas de sens hors de psql. */
export function sansMetaPsql(sql: string): string {
  return sql
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('\\'))
    .join('\n')
}
