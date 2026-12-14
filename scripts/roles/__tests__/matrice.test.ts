// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Matrice des droits du compte application (story `backlog-sensibilite-6a`, AC1).
 *
 * La matrice est « établie par grep de `src/` » : ces tests le tiennent dans la durée. Toute table
 * passée à `vm('…')` dans `src/` y figure, et toute relation de `${DB_SCHEMA}` qu'elle accorde est
 * lue par `src/` (ou écrite par la fabrication, ou propre au schéma `mdv`).
 */
import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { stripComments } from '@/test/stripComments'
import { POOL_STATEMENT_TIMEOUT_MS } from '@/lib/db'
import {
  CLE_SCHEMA_APP,
  chargerMatrice,
  ident,
  nomRoleApp,
  sqlFabrique,
  sqlSuperutilisateur,
  validerMatrice,
  type Matrice,
} from '../matrice'

const RACINE = path.resolve(__dirname, '../../..')
const matrice = chargerMatrice()
const app = matrice.schemas[CLE_SCHEMA_APP]

function fichiersSrc(dir = path.join(RACINE, 'src')): string[] {
  const out: string[] = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== '__tests__') out.push(...fichiersSrc(full))
    } else if (/\.[jt]sx?$/.test(e.name) && !/\.test\./.test(e.name)) out.push(full)
  }
  return out
}

const nomsVm = new Set<string>()
const lusTaxonomie = new Set<string>()
for (const f of fichiersSrc()) {
  const code = stripComments(fs.readFileSync(f, 'utf8'))
  for (const m of code.matchAll(/\bvm\(\s*['"`]([\w]+)['"`]\s*\)/g)) nomsVm.add(m[1])
  // Précédé d'un point ou d'un mot, c'est une propriété JS (`donnees.taxonomie.rows`), pas le schéma.
  for (const m of code.matchAll(/(?<![\w.])taxonomie\.([a-z_][a-z0-9_]*)\b/g)) lusTaxonomie.add(m[1])
}

// Les relations propres au schéma mdv (`ref_geo`, `cor_obs_areas`, `client_perimeter`), lues en dur
// par les contours GeoJSON sans VM simplifiée de `dbSchema.ts`, sont sorties de la matrice avec leur
// seul lecteur (story `backlog-contours-7-retrait`) : toute relation accordée passe désormais par `vm()`.

/**
 * Relations construites AVANT leur lecteur, chacune avec la story qui la lira. Le droit est posé
 * dès la fabrication : la sonde des privilèges (runbook 13) échoue sur toute relation hors matrice.
 * Une entrée sort de cette liste dès que `src/` lit la relation par `vm()` (dernier test du bloc).
 */
const LECTEUR_A_VENIR: Record<string, string> = {}

describe('matrice des droits : établie par grep de src/', () => {
  it('toute table passée à vm() dans src/ figure dans la matrice', () => {
    expect(nomsVm.size).toBeGreaterThan(20) // non-vacuité du scan
    const absentes = [...nomsVm].filter((n) => !(n in (app.relations ?? {})))
    expect(absentes, `Tables lues par src/ sans ligne dans matrice_privileges.json : ${absentes.join(', ')}`).toEqual([])
  })

  it('toute relation de taxonomie nommée dans le code de src/ figure dans la matrice', () => {
    // Sous le compte de l'application, une table de taxonomie sans droit rend 42501, et les
    // lecteurs replient en silence (région de référence, noms des Listes rouges).
    expect(lusTaxonomie.has('taxref')).toBe(true) // non-vacuité du scan
    const relations = matrice.schemas.taxonomie?.relations ?? {}
    const absentes = [...lusTaxonomie].filter((n) => !relations[n]?.privileges.includes('SELECT'))
    expect(absentes, `Tables de taxonomie lues par src/ sans SELECT dans matrice_privileges.json : ${absentes.join(', ')}`).toEqual([])
  })

  it('toute relation accordée dans ${DB_SCHEMA} est lue par src/ (pas de droit sans lecteur)', () => {
    const sansLecteur = Object.entries(app.relations ?? {})
      .filter(([n, d]) => d.privileges.length && !nomsVm.has(n) && !(n in LECTEUR_A_VENIR))
      .map(([n]) => n)
    expect(sansLecteur).toEqual([])
  })

  it('une relation au lecteur à venir est dans la matrice, et sort de la liste dès que src/ la lit', () => {
    for (const n of Object.keys(LECTEUR_A_VENIR)) {
      expect(app.relations?.[n]?.privileges, n).toEqual(['SELECT'])
      expect(nomsVm.has(n), `${n} est lue par src/ : la retirer de LECTEUR_A_VENIR`).toBe(false)
    }
  })

  it('chaque source citée existe dans le dépôt', () => {
    const toutes = Object.values(matrice.schemas).flatMap((s) =>
      [s.relations, s.sequences, s.fonctions].flatMap((x) => Object.values(x ?? {})),
    )
    const manquantes = toutes
      .map((d) => d.source.match(/^(src\/[^\s,(]+)/)?.[1])
      .filter((p): p is string => !!p && !fs.existsSync(path.join(RACINE, p)))
    expect(manquantes).toEqual([])
  })

  it('aucun droit sur la source, sensi, zonage, ni les schémas GeoNature privés', () => {
    for (const s of ['gn_synthese', 'sensi', 'zonage', 'gn_sensitivity', 'utilisateurs', 'gn_meta']) {
      expect(matrice.schemas[s], s).toEqual({ usage: false })
    }
  })

  it('statement_timeout du rôle = celui du pool (POOL_STATEMENT_TIMEOUT_MS), jit coupé', () => {
    expect(matrice.role.parametres.statement_timeout).toBe(`${POOL_STATEMENT_TIMEOUT_MS / 1000}s`)
    expect(matrice.role.parametres.jit).toBe('off')
  })

  it('le rôle ne peut rien créer ni rien administrer', () => {
    expect(matrice.role.attributs).toEqual({
      rolcanlogin: true, rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolbypassrls: false,
    })
    expect(matrice.base).toEqual({ CONNECT: true, CREATE: false })
  })
})

describe('validation et noms', () => {
  it('ident refuse tout ce qui n’est pas un identifiant simple', () => {
    expect(ident('geonature2db_exemple_app')).toBe('geonature2db_exemple_app')
    for (const mauvais of ['web; DROP', 'Web', 'a-b', '', '"x"', 'x.y']) expect(() => ident(mauvais)).toThrow()
  })

  it('{base}_app', () => {
    expect(nomRoleApp('geonature2db_exemple', matrice)).toBe('geonature2db_exemple_app')
    expect(() => nomRoleApp('base; DROP ROLE x', matrice)).toThrow()
  })

  it('refuse un privilège inconnu ou un droit dans un schéma sans USAGE', () => {
    const copie = (): Matrice => JSON.parse(JSON.stringify(matrice))
    const m1 = copie()
    m1.schemas.ref_geo.relations!.l_areas.privileges = ['SELEKT']
    expect(() => validerMatrice(m1)).toThrow(/privilège inconnu/)
    const m2 = copie()
    m2.schemas.gn_synthese = { usage: false, relations: { synthese: { privileges: ['SELECT'], source: 'x' } } }
    expect(() => validerMatrice(m2)).toThrow(/sans USAGE/)
  })
})

describe('SQL généré', () => {
  const p = { matrice, base: 'geonature2db_exemple', schemaApp: 'web', roleApp: 'geonature2db_exemple_app', roleFabrique: 'geonatadmin_exemple' }

  it('superutilisateur : rôle idempotent, attributs convergents, paramètres, CONNECT', () => {
    const sql = sqlSuperutilisateur(p)
    expect(sql).toContain('CREATE ROLE geonature2db_exemple_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS')
    expect(sql).toContain("IF (SELECT rolsuper FROM pg_roles WHERE rolname = 'geonature2db_exemple_app') IS DISTINCT FROM false THEN ALTER ROLE geonature2db_exemple_app NOSUPERUSER")
    expect(sql).toContain("ALTER ROLE geonature2db_exemple_app SET statement_timeout = '45s';")
    expect(sql).toContain("ALTER ROLE geonature2db_exemple_app SET jit = 'off';")
    expect(sql).toContain('GRANT CONNECT ON DATABASE geonature2db_exemple TO geonature2db_exemple_app;')
    expect(sql).not.toContain('PASSWORD')
    expect(sqlSuperutilisateur({ ...p, variableMotDePasse: 'mdp_app' })).toContain("PASSWORD :'mdp_app';")
  })

  it('fabrication : jamais REASSIGN OWNED, jamais rien sur gn_synthese ni sensi', () => {
    const sql = sqlFabrique(p)
    expect(sql).not.toMatch(/REASSIGN|OWNER TO/i)
    expect(sql).not.toMatch(/GRANT [^']* ON (SCHEMA )?(gn_synthese|sensi)\b/)
    expect(sql).toContain("EXECUTE 'REVOKE ALL ON SCHEMA gn_synthese FROM geonature2db_exemple_app';")
  })

  it('fabrication : droits de la matrice, relation absente sautée, droits par défaut', () => {
    const sql = sqlFabrique(p)
    expect(sql).toContain("IF to_regclass('web.admin_config') IS NOT NULL THEN")
    expect(sql).toContain("EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON web.admin_config TO geonature2db_exemple_app';")
    expect(sql).toContain("EXECUTE 'GRANT SELECT, INSERT ON web.admin_audit_log TO geonature2db_exemple_app';")
    expect(sql).toContain("EXECUTE 'GRANT USAGE ON SEQUENCE web.admin_audit_log_id_seq TO geonature2db_exemple_app';")
    expect(sql).not.toContain('web.taxon_facts_id_seq TO')
    expect(sql).toContain("EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA diffusion TO geonature2db_exemple_app';")
    expect(sql).toContain(
      "EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE geonatadmin_exemple IN SCHEMA web GRANT SELECT ON TABLES TO geonature2db_exemple_app';",
    )
    expect(sql).toContain(
      "EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE geonatadmin_exemple IN SCHEMA diffusion GRANT SELECT ON TABLES TO geonature2db_exemple_app';",
    )
    // Story backlog-sensibilite-5b : plus aucune fonction accordée (get_id_nomenclature n'a plus de
    // lecteur dans src/ depuis que le calendrier lit les statuts par code dans la couche).
    expect(sql).not.toMatch(/GRANT EXECUTE ON FUNCTION/)
    expect(sql).toContain("EXECUTE 'REVOKE ALL ON SCHEMA ref_nomenclatures FROM geonature2db_exemple_app';")
  })

  it('fabrication : une fonction de la matrice reçoit EXECUTE (chemin générique, matrice forgée)', () => {
    const m = JSON.parse(JSON.stringify(matrice)) as Matrice
    m.schemas.ref_nomenclatures = {
      usage: true,
      relations: { t_nomenclatures: { privileges: ['SELECT'], source: 'x' } },
      fonctions: { get_id_nomenclature: { privileges: ['EXECUTE'], source: 'x' } },
    }
    expect(sqlFabrique({ ...p, matrice: m })).toMatch(/GRANT EXECUTE ON FUNCTION %s TO geonature2db_exemple_app/)
  })

  it('schéma mdv : la clé ${DB_SCHEMA} se résout', () => {
    expect(sqlFabrique({ ...p, schemaApp: 'mdv' })).toContain("IF to_regclass('mdv.observatoire_commune') IS NOT NULL THEN")
  })
})
