// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau pur de la sonde de privilèges (story `backlog-sensibilite-6a`, AC2).
 *
 * `evaluerCatalogue` compare une photo du catalogue (lue par `scripts/sonde_privileges.ts`) à la
 * matrice ; `evaluerRequetes` juge les vraies requêtes jouées sous le compte application. Aucun
 * accès à une base ici : tout se teste sur des photos écrites à la main.
 *
 * Un contrôle dont l'objet n'existe pas dans la base (schéma `diffusion` avant la story 3, VM
 * d'un type que l'instance n'a pas) est `sans_objet` : rapporté, jamais compté en échec. Une
 * relation de `${DB_SCHEMA}` que la matrice ne connaît pas est un échec : la matrice doit tout
 * nommer, sinon un objet neuf échapperait à la revue des droits.
 */
import { CLE_SCHEMA_APP, schemaReel, type Matrice } from './matrice'

export type Verdict = 'ok' | 'echec' | 'sans_objet'

export interface Controle {
  id: string
  verdict: Verdict
  detail: string
}

export interface RelationPhoto {
  schema: string
  nom: string
  /** `pg_class.relkind` : r table, v vue, m vue matérialisée, p partitionnée, f étrangère, S séquence. */
  kind: string
  /** Droits effectifs du compte application (`PUBLIC` et appartenances compris). */
  privileges: string[]
  possedeeParApp: boolean
  reloptions: string[]
}

export interface PhotoCatalogue {
  base: string
  roleApp: string
  roleFabrique: string
  roleExiste: boolean
  attributs: Record<string, boolean>
  membreDe: string[]
  /** Paramètres posés par `ALTER ROLE … SET` (pour toutes les bases ou pour celle-ci). */
  parametres: Record<string, string>
  privilegesBase: { CONNECT: boolean; CREATE: boolean }
  possedeLaBase: boolean
  /** Schémas, fonctions et relations possédés par le compte application dans cette base. */
  objetsPossedes: number
  schemas: Array<{ nom: string; usage: boolean; create: boolean }>
  relations: RelationPhoto[]
  fonctions: Array<{ schema: string; nom: string; execute: boolean }>
  /** `pg_default_acl` du compte de fabrication vers le compte application, tables seulement. */
  droitsParDefaut: Array<{ schema: string; privileges: string[] }>
  /** Droits accordés à `PUBLIC` sur `gn_synthese` (schéma ou relations), lus par `aclexplode`. */
  droitsPublicGnSynthese: string[]
}

const trie = (xs: string[]) => [...new Set(xs)].sort()
const egaux = (a: string[], b: string[]) => trie(a).join(',') === trie(b).join(',')
const fmt = (xs: string[]) => (xs.length ? trie(xs).join(', ') : 'aucun')

/** Le schéma `public` n'est pas dans la matrice, mais personne n'y crée rien. */
export const SCHEMAS_SANS_CREATE_HORS_MATRICE = ['public']

export function evaluerCatalogue(photo: PhotoCatalogue, m: Matrice, schemaApp: string): Controle[] {
  const c: Controle[] = []
  const push = (id: string, ok: boolean, detail: string) => c.push({ id, verdict: ok ? 'ok' : 'echec', detail })

  if (!photo.roleExiste) {
    push('role.existe', false, `le rôle ${photo.roleApp} n'existe pas`)
    return c
  }

  // Le rôle lui-même.
  for (const [attr, attendu] of Object.entries(m.role.attributs)) {
    const reel = photo.attributs[attr]
    push(`role.${attr}`, reel === attendu, `${attr} = ${reel} (attendu ${attendu})`)
  }
  if (m.role.membre_d_aucun_role) {
    push('role.membre_de', photo.membreDe.length === 0, `membre de : ${fmt(photo.membreDe)}`)
  }
  for (const [cle, attendu] of Object.entries(m.role.parametres)) {
    const reel = photo.parametres[cle]
    push(`role.parametre.${cle}`, reel === attendu, `${cle} = ${reel ?? 'non posé'} (attendu ${attendu})`)
  }

  // La base.
  push('base.connect', photo.privilegesBase.CONNECT === m.base.CONNECT, `CONNECT = ${photo.privilegesBase.CONNECT}`)
  push('base.create', photo.privilegesBase.CREATE === m.base.CREATE, `CREATE = ${photo.privilegesBase.CREATE}`)
  push('base.proprietaire', !photo.possedeLaBase, photo.possedeLaBase ? `${photo.roleApp} possède la base` : 'ne possède pas la base')
  push(
    'objets.possedes',
    photo.objetsPossedes === 0,
    `${photo.objetsPossedes} objet(s) possédé(s) par ${photo.roleApp} : un propriétaire passe outre tous les GRANT`,
  )

  // Les schémas de la matrice.
  const schemasPhoto = new Map(photo.schemas.map((s) => [s.nom, s]))
  for (const [cle, s] of Object.entries(m.schemas)) {
    const nom = schemaReel(cle, schemaApp)
    const sp = schemasPhoto.get(nom)
    if (!sp) {
      c.push({ id: `schema.${nom}`, verdict: 'sans_objet', detail: 'schéma absent de la base' })
      continue
    }
    push(`schema.${nom}.usage`, sp.usage === s.usage, `USAGE = ${sp.usage} (attendu ${s.usage})`)
    push(`schema.${nom}.create`, !sp.create, `CREATE = ${sp.create} (attendu false)`)

    const rels = photo.relations.filter((r) => r.schema === nom)
    for (const r of rels) {
      const estSequence = r.kind === 'S'
      const attendu = droitsAttendus(s, r.nom, estSequence)
      const id = `relation.${nom}.${r.nom}`
      if (attendu === 'hors_matrice') {
        push(id, false, `relation absente de la matrice (${r.kind}) ; droits actuels : ${fmt(r.privileges)}`)
        continue
      }
      push(id, egaux(r.privileges, attendu), `droits ${fmt(r.privileges)} (attendus ${fmt(attendu)})`)
      if (r.possedeeParApp) push(`${id}.proprietaire`, false, `possédée par ${photo.roleApp}`)
      if (s.vues && r.kind === 'v') {
        const opts = new Set(r.reloptions)
        push(
          `${id}.security_invoker`,
          opts.has(`security_invoker=${s.vues.security_invoker}`),
          `reloptions : ${fmt(r.reloptions)} (attendu security_invoker=${s.vues.security_invoker}, explicite)`,
        )
        push(
          `${id}.security_barrier`,
          opts.has(`security_barrier=${s.vues.security_barrier}`),
          `reloptions : ${fmt(r.reloptions)} (attendu security_barrier=${s.vues.security_barrier})`,
        )
      }
    }
    for (const [fn, d] of Object.entries(s.fonctions ?? {})) {
      const f = photo.fonctions.filter((x) => x.schema === nom && x.nom === fn)
      if (!f.length) {
        c.push({ id: `fonction.${nom}.${fn}`, verdict: 'sans_objet', detail: 'fonction absente' })
        continue
      }
      const veut = d.privileges.includes('EXECUTE')
      push(`fonction.${nom}.${fn}`, f.every((x) => x.execute === veut), `EXECUTE = ${f.map((x) => x.execute).join(', ')}`)
    }
    if (s.droits_par_defaut_tables) {
      const dp = photo.droitsParDefaut.find((d) => d.schema === nom)
      push(
        `defaut.${nom}`,
        !!dp && egaux(dp.privileges, s.droits_par_defaut_tables),
        `droits par défaut de ${photo.roleFabrique} vers ${photo.roleApp} : ${dp ? fmt(dp.privileges) : 'aucun'} (attendus ${fmt(s.droits_par_defaut_tables)})`,
      )
    }
  }
  for (const nom of SCHEMAS_SANS_CREATE_HORS_MATRICE) {
    const sp = schemasPhoto.get(nom)
    if (sp) push(`schema.${nom}.create`, !sp.create, `CREATE = ${sp.create} (attendu false)`)
  }

  push(
    'gn_synthese.public',
    photo.droitsPublicGnSynthese.length === 0,
    photo.droitsPublicGnSynthese.length
      ? `droits accordés à PUBLIC : ${photo.droitsPublicGnSynthese.join(' ; ')}`
      : 'aucun droit accordé à PUBLIC',
  )
  return c
}

/** Droits attendus d'une relation, ou `hors_matrice` pour une relation de `${DB_SCHEMA}` inconnue. */
export function droitsAttendus(
  s: Matrice['schemas'][string],
  nom: string,
  estSequence: boolean,
): string[] | 'hors_matrice' {
  const liste = estSequence ? s.sequences : s.relations
  const d = liste?.[nom]
  if (d) return d.privileges
  if (s.relation_hors_matrice === 'echec') return 'hors_matrice'
  if (!estSequence && s.toutes_relations) return s.toutes_relations
  return []
}

// ─── Vraies requêtes ───────────────────────────────────────────────────────────────────────

export type AttenteRequete = 'acceptee' | 'refusee_42501'

export interface Requete {
  id: string
  sql: string
  attente: AttenteRequete
}

export interface ResultatRequete {
  id: string
  attente: AttenteRequete
  /** `null` : la requête est passée ; sinon le SQLSTATE rendu. */
  sqlstate: string | null
  message?: string
}

/**
 * Les requêtes que la sonde joue sous le compte application, chacune dans un `SAVEPOINT`
 * d'une transaction finalement annulée. Les noms viennent du catalogue et de la matrice
 * (identifiants validés), jamais d'une entrée utilisateur.
 */
export function requetesDeLaSonde(p: {
  schemaApp: string
  relationsSensi: string[]
  /** Relations de `zonage`, la fabrication du zonage (story backlog-territoires-1) : jamais lues. */
  relationsZonage: string[]
  relationsDiffusion: string[]
  vmTemoin: string | null
  gnSyntheseExiste: boolean
  adminConfigExiste: boolean
  diffusionExiste: boolean
}): Requete[] {
  const q: Requete[] = []
  // `WHERE false` : le droit se vérifie au démarrage de l'exécution, sans lire une ligne (refus
  // `42501` intact, vérifié sur la démo le 2026-10-12). Un `LIMIT 1` nu sur
  // `diffusion.obs_zone_publique` (68,8 M liens exacts) prenait une jointure par hachage en lots
  // et dépassait le `statement_timeout` de 45 s du compte application : faux échec.
  if (p.gnSyntheseExiste) {
    q.push({ id: 'lecture.gn_synthese.synthese', sql: 'SELECT 1 FROM gn_synthese.synthese WHERE false', attente: 'refusee_42501' })
  }
  for (const r of p.relationsSensi) {
    q.push({ id: `lecture.sensi.${r}`, sql: `SELECT 1 FROM sensi.${r} WHERE false`, attente: 'refusee_42501' })
  }
  for (const r of p.relationsZonage) {
    q.push({ id: `lecture.zonage.${r}`, sql: `SELECT 1 FROM zonage.${r} WHERE false`, attente: 'refusee_42501' })
  }
  for (const r of p.relationsDiffusion) {
    q.push({ id: `lecture.diffusion.${r}`, sql: `SELECT 1 FROM diffusion.${r} WHERE false`, attente: 'acceptee' })
  }
  if (p.adminConfigExiste) {
    q.push({
      id: `ecriture.${p.schemaApp}.admin_config`,
      sql: `INSERT INTO ${p.schemaApp}.admin_config (key, value) VALUES ('__sonde_privileges__', '{}'::jsonb)`,
      attente: 'acceptee',
    })
  }
  if (p.vmTemoin) {
    q.push({
      id: `ecriture.${p.schemaApp}.${p.vmTemoin}`,
      sql: `INSERT INTO ${p.schemaApp}.${p.vmTemoin} DEFAULT VALUES`,
      attente: 'refusee_42501',
    })
  }
  q.push({
    id: `creation.${p.schemaApp}`,
    sql: `CREATE TABLE ${p.schemaApp}.__sonde_privileges (x int)`,
    attente: 'refusee_42501',
  })
  if (p.diffusionExiste) {
    q.push({ id: 'creation.diffusion', sql: 'CREATE TABLE diffusion.__sonde_privileges (x int)', attente: 'refusee_42501' })
  }
  q.push({ id: 'creation.public', sql: 'CREATE TABLE public.__sonde_privileges (x int)', attente: 'refusee_42501' })
  return q
}

export function evaluerRequetes(resultats: ResultatRequete[]): Controle[] {
  return resultats.map((r) => {
    const ok = r.attente === 'acceptee' ? r.sqlstate === null : r.sqlstate === '42501'
    const rendu = r.sqlstate === null ? 'acceptée' : `refusée ${r.sqlstate}${r.message ? ` (${r.message})` : ''}`
    const attendu = r.attente === 'acceptee' ? 'acceptée' : 'refusée 42501'
    return { id: `requete.${r.id}`, verdict: ok ? 'ok' : 'echec', detail: `${rendu} (attendu ${attendu})` }
  })
}

export function bilan(controles: Controle[]): { vert: boolean; ok: number; echecs: number; sansObjet: number } {
  const echecs = controles.filter((x) => x.verdict === 'echec').length
  return {
    vert: echecs === 0 && controles.length > 0,
    ok: controles.filter((x) => x.verdict === 'ok').length,
    echecs,
    sansObjet: controles.filter((x) => x.verdict === 'sans_objet').length,
  }
}

export { CLE_SCHEMA_APP }
