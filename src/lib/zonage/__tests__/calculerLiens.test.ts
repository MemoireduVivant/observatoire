// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique de `scripts/zonage/calculer_liens.sql` (story
 * `backlog-territoires-2-rattachement-fabrication`, AC9).
 *
 * Le comportement se prouve sur un vrai PostGIS (`npm run test:diffusion`, F-diff sur
 * `sensi_fixture`, modes `web` et `mdv`, étapes de `scripts/zonage/verificationsRattachement.ts`).
 * Ce test-ci prouve sans base ce que le script doit dire : une passe bornée au type reçu, la règle
 * du déclencheur GeoNature sans `enable` (D2-2), un `CREATE TABLE … AS` au niveau supérieur de psql
 * (D2-6), les réglages de session qui évitent une passe tuée ou un FATAL, aucune source nommée.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { CONTRAT_ZONAGE_SOURCE } from '../contratZonage'

const RACINE = path.resolve(__dirname, '../../../..')
const sql = fs.readFileSync(path.join(RACINE, 'scripts/zonage/calculer_liens.sql'), 'utf8')

/** Le code exécuté : commentaires `--` retirés, lignes gardées. */
function codeSql(texte: string): string {
  return texte
    .split('\n')
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n')
}

/** Le code hors des blocs `$tag$ … $tag$` (corps de `DO` et de fonctions) : le niveau supérieur de psql. */
function niveauSuperieur(texte: string): string {
  return texte.replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, ' ')
}

/** Le bloc relu par le harnais, entre `-- passe:debut` et `-- passe:fin`. */
function passe(texte: string): string {
  const debut = texte.indexOf('-- passe:debut')
  const fin = texte.indexOf('-- passe:fin')
  if (debut < 0 || fin < debut) throw new Error('bloc passe:debut / passe:fin introuvable')
  return texte.slice(debut, fin)
}

const REGLE = /ST_GeometryType\(([^)]*)\)\s*=\s*'ST_Point'\s+OR\s+NOT\s+ST_Touches\(/

/** Les écarts du script à la règle D2-2 (pour éprouver le détecteur sur un texte altéré). */
export function ecartsRegle(texte: string): string[] {
  const code = codeSql(texte)
  const bloc = passe(texte)
  const ecarts: string[] = []
  if (!REGLE.test(bloc)) ecarts.push('prédicat du simple contact absent de la passe')
  if (!/ST_Intersects\(/.test(bloc)) ecarts.push('intersection absente de la passe')
  if (!/:'code_source'/.test(bloc)) ecarts.push('passe non bornée par :\'code_source\'')
  if (/\benable\b/i.test(code)) ecarts.push('enable nommé')
  return ecarts
}

describe('D2-2 : la règle du déclencheur GeoNature, bornée au type, sans enable', () => {
  it('la passe intersecte, exclut le simple contact d’une géométrie non ponctuelle, et lit le type par :\'code_source\'', () => {
    expect(ecartsRegle(sql)).toEqual([])
    expect(passe(sql)).toMatch(/z\.code_source = :'code_source'/)
  })

  it('les observations manquantes se comptent avec la même règle', () => {
    const code = codeSql(sql)
    const manquantes = code.slice(code.indexOf('AS nb_obs_sans_lien'), code.indexOf('AS nb_obs_manquantes'))
    expect(manquantes).toMatch(REGLE)
    expect(manquantes).toMatch(/ST_Intersects\(/)
  })

  it('le détecteur voit une règle altérée (enable ajouté, contact admis, type non borné)', () => {
    expect(ecartsRegle(sql.replace("z.code_source = :'code_source'", "z.code_source = :'code_source' AND z.enable"))).toContain('enable nommé')
    expect(ecartsRegle(sql.replace(/ OR NOT ST_Touches\(o\.geom, z\.geom\)/, ''))).toContain('prédicat du simple contact absent de la passe')
    expect(ecartsRegle(sql.replace("WHERE z.code_source = :'code_source'\n", 'WHERE true\n'))).toContain('passe non bornée par :\'code_source\'')
  })

  it('aucune reprojection à la volée : la géométrie du contrat est déjà métrique', () => {
    expect(codeSql(sql)).not.toMatch(/ST_Transform/i)
  })
})

describe('D2-6 : CREATE TABLE … AS au niveau supérieur de psql, bascule de partition', () => {
  const code = codeSql(sql)
  const haut = niveauSuperieur(code)

  it('la partition neuve se crée par CREATE TABLE … AS, hors de tout bloc DO ou fonction', () => {
    expect(passe(sql)).toMatch(/CREATE TABLE zonage\.:"partition_new" AS\s*\n\s*SELECT/)
    expect(haut).toMatch(/CREATE TABLE zonage\.:"partition_new" AS/)
    expect(code).not.toMatch(/CREATE (OR REPLACE )?FUNCTION/i)
  })

  it('jamais INSERT INTO zonage.lien_calcule ni dans une partition', () => {
    expect(code).not.toMatch(/INSERT\s+INTO\s+zonage\.(lien_calcule|:)/i)
  })

  it('la contrainte CHECK de la borne est posée avant ATTACH, dans une transaction courte', () => {
    const iCheck = haut.indexOf('ADD CONSTRAINT :"partition_check" CHECK (code_source = :\'code_source\')')
    const iBegin = haut.indexOf('BEGIN;')
    const iAttach = haut.indexOf('ATTACH PARTITION zonage.:"partition" FOR VALUES IN (:\'code_source\')')
    const iCommit = haut.indexOf('COMMIT;')
    expect(iCheck).toBeGreaterThan(0)
    expect(iBegin).toBeGreaterThan(iCheck)
    expect(iAttach).toBeGreaterThan(iBegin)
    expect(iCommit).toBeGreaterThan(iAttach)
    expect(haut.slice(iBegin, iCommit)).toMatch(/DETACH PARTITION zonage\.:"partition"/)
  })

  it('le nom de partition est validé avant d’être interpolé : caractères, longueur, casse', () => {
    expect(code).toMatch(/nom_partition !~ '\^\[a-z0-9_\]\+\$' OR length\(c\.nom_partition\) > 45/)
    expect(code).toMatch(/lower\(t\.code_source\) = lower\(c\.code_source\) AND t\.code_source <> c\.code_source/)
    expect(haut).toMatch(/\\gset/)
  })

  it('une table _new orpheline est supprimée quelle que soit la provenance, avant le calcul', () => {
    const iDrop = haut.indexOf('DROP TABLE IF EXISTS zonage.:"partition_new";')
    expect(iDrop).toBeGreaterThan(0)
    expect(iDrop).toBeLessThan(haut.indexOf('\\if :fabrication'))
  })
})

describe('réglages de session et verrou', () => {
  const haut = niveauSuperieur(codeSql(sql))
  const iPasse = haut.indexOf('CREATE TABLE zonage.:"partition_new" AS')

  it.each([
    ['SET jit = off;', 'sinon FATAL sur un serveur au bitcode PostGIS cassé'],
    ['SET statement_timeout = 0;', 'sinon la passe est tuée et le rattachement reste partiel sans bruit'],
    ["SET work_mem = '256MB';", 'sinon le tri spatial passe sur disque'],
    ['\\set ON_ERROR_STOP on', 'sinon une garde en échec laisse la suite s’exécuter'],
  ])('%s au niveau supérieur, avant la passe (%s)', (ligne) => {
    const i = haut.indexOf(ligne)
    expect(i).toBeGreaterThanOrEqual(0)
    expect(i).toBeLessThan(iPasse)
  })

  it('le verrou des données est pris en attente, avant toute lecture', () => {
    const iVerrou = haut.indexOf('SELECT pg_advisory_lock(')
    expect(iVerrou).toBeGreaterThan(0)
    expect(iVerrou).toBeLessThan(haut.indexOf('CREATE TEMP TABLE zonage_ctx'))
  })

  it('un code_source absent arrête le script en le disant', () => {
    expect(sql).toMatch(/\\if :\{\?code_source\}/)
    expect(sql).toMatch(/-v code_source=<type> obligatoire/)
  })
})

describe('la passe ne nomme aucune source', () => {
  const code = codeSql(sql)

  it('ni gn_synthese, ni cor_area_synthese, ni ref_geo, ni mdv', () => {
    expect(code).not.toMatch(/gn_synthese|cor_area_synthese|\bref_geo\.|\bmdv\./)
  })

  it('ne lit la source que par les trois vues du contrat zonage', () => {
    const lues = new Set([...code.matchAll(/\bzonage\.(source_\w+)/g)].map((m) => m[1]))
    expect([...lues].sort()).toEqual(Object.keys(CONTRAT_ZONAGE_SOURCE).sort())
  })
})
