// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique du contrat « zonage » (story `backlog-territoires-1-contrat-zonage`, AC7).
 *
 * Le comportement se prouve sur un vrai PostGIS (`npm run test:diffusion`, F-diff sur
 * `sensi_fixture`, modes `web` et `mdv`). Ce test-ci prouve sans base ce que `zonage.sql` doit
 * dire : les 7 types historiques égaux à `territoireConfig.ts` (D1-6), aucune source nommée (le
 * cœur du zonage ne connaît ni `ref_geo` ni `id_area`), aucune lecture de l'horloge.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import {
  TERRITOIRE_CONFIG,
  TERRITOIRE_LABELS,
  TERRITOIRE_LABELS_SINGULAR,
  TERRITOIRE_ORDER,
} from '../../territoireConfig'
import { GRILLE_MAILLE_SERVIE } from '../../grilleMailles'
import { COLONNES_ZONAGE_PART_HORS_LIENS, COLONNES_ZONAGE_ZONE, CONTRAT_ZONAGE_SOURCE, FAMILLES_ZONAGE, TYPE_EMPRISE, TYPES_CATALOGUE, TYPES_GRILLES, TYPES_HISTORIQUES } from '../contratZonage'
import { grandeursHorsFonctions } from '../../sensibilite/__tests__/grandeursSql'

const RACINE = path.resolve(__dirname, '../../../..')
const FICHIER = path.join(RACINE, 'scripts/zonage/zonage.sql')
const sql = fs.readFileSync(FICHIER, 'utf8')

/** Le code exécuté : commentaires `--` retirés, lignes gardées. */
function codeSql(texte: string): string {
  return texte
    .split('\n')
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n')
}

type Tuple = [string, string, string, string, string, string]

/** Tuples du bloc entre `-- types-historiques:debut` et `-- types-historiques:fin`. */
export function tuplesTypesHistoriques(texte: string): Tuple[] {
  const debut = texte.indexOf('-- types-historiques:debut')
  const fin = texte.indexOf('-- types-historiques:fin')
  if (debut < 0 || fin < debut) throw new Error('bloc types-historiques introuvable')
  const litteral = `'((?:[^']|'')*)'`
  const motif = new RegExp(`\\(${Array(6).fill(litteral).join(',\\s*')}\\)`, 'g')
  return [...texte.slice(debut, fin).matchAll(motif)].map((m) => m.slice(1, 7).map((v) => v.replace(/''/g, "'")) as Tuple)
}

/** Les tuples attendus, lus directement dans `territoireConfig.ts` (pas dans `TYPES_HISTORIQUES`). */
function attendus(): Array<[string, string, string, string]> {
  return TERRITOIRE_ORDER.map((id) => [id, TERRITOIRE_CONFIG[id]!.areaTypeCode, TERRITOIRE_LABELS[id], TERRITOIRE_LABELS_SINGULAR[id]])
}

/** Écarts entre le bloc SQL et `territoireConfig.ts` (identifiant, code source, deux libellés). */
export function ecartsTypesHistoriques(tuples: Tuple[]): string[] {
  const obtenus = tuples.map((t) => JSON.stringify(t.slice(0, 4)))
  const voulus = attendus().map((t) => JSON.stringify(t))
  return [
    ...voulus.filter((v) => !obtenus.includes(v)).map((v) => `manquant ${v}`),
    ...obtenus.filter((o) => !voulus.includes(o)).map((o) => `en trop ${o}`),
  ]
}

describe('D1-6 : le bloc types-historiques égale territoireConfig.ts', () => {
  const tuples = tuplesTypesHistoriques(sql)

  it('7 types, dans l’ordre de TERRITOIRE_ORDER, identifiant, code source et libellés égaux', () => {
    expect(tuples.map((t) => t[0])).toEqual(TERRITOIRE_ORDER)
    expect(ecartsTypesHistoriques(tuples)).toEqual([])
  })

  it('mailles porte la grille servie (GRILLE_MAILLE_SERVIE)', () => {
    expect(tuples.find((t) => t[0] === 'mailles')?.[1]).toBe(GRILLE_MAILLE_SERVIE)
  })

  it('familles connues, provenance source, et TYPES_HISTORIQUES égal au bloc', () => {
    for (const t of tuples) {
      expect(FAMILLES_ZONAGE as readonly string[]).toContain(t[4])
      expect(t[5]).toBe('source')
    }
    expect(tuples).toEqual(
      TYPES_HISTORIQUES.map((t) => [t.id_type, t.code_source, t.libelle, t.libelle_singulier, t.famille, t.provenance]),
    )
  })

  it('le détecteur voit une divergence injectée (libellé, code source, type retiré)', () => {
    const libelle = sql.replace("'Communes'", "'Commune s'")
    expect(ecartsTypesHistoriques(tuplesTypesHistoriques(libelle)).length).toBeGreaterThan(0)
    const code = sql.replace("'M10'", "'M5'")
    expect(ecartsTypesHistoriques(tuplesTypesHistoriques(code)).length).toBeGreaterThan(0)
    const retire = sql.replace(/^\s*\('rnn'.*\n/m, '')
    expect(tuplesTypesHistoriques(retire).length).toBe(6)
    expect(ecartsTypesHistoriques(tuplesTypesHistoriques(retire))).toEqual([
      `manquant ${JSON.stringify(['rnn', 'RNN', TERRITOIRE_LABELS.rnn, TERRITOIRE_LABELS_SINGULAR.rnn])}`,
    ])
  })

  it('le bloc s’insère sans écraser une ligne existante, et code_source est unique', () => {
    const code = codeSql(sql)
    expect(sql.slice(sql.indexOf('-- types-historiques:fin'))).toMatch(/^[^;]*ON CONFLICT DO NOTHING;/)
    expect(code).toMatch(/code_source text NOT NULL UNIQUE/)
  })
})

/** Tuples du bloc entre `-- types-grilles:debut` et `-- types-grilles:fin` (story backlog-territoires-7). */
export function tuplesTypesGrilles(texte: string): Tuple[] {
  const debut = texte.indexOf('-- types-grilles:debut')
  const fin = texte.indexOf('-- types-grilles:fin')
  if (debut < 0 || fin < debut) throw new Error('bloc types-grilles introuvable')
  const litteral = `'((?:[^']|'')*)'`
  const motif = new RegExp(`\\(${Array(6).fill(litteral).join(',\\s*')}\\)`, 'g')
  return [...texte.slice(debut, fin).matchAll(motif)].map((m) => m.slice(1, 7).map((v) => v.replace(/''/g, "'")) as Tuple)
}

const enTuples = (types: readonly typeof TYPES_GRILLES[number][]): Tuple[] =>
  types.map((t) => [t.id_type, t.code_source, t.libelle, t.libelle_singulier, t.famille, t.provenance])

describe('D7-2 : le bloc types-grilles égale TYPES_GRILLES, et ne s’inscrit que si la source porte la grille', () => {
  const tuples = tuplesTypesGrilles(sql)
  const code = codeSql(sql)
  const iFin = sql.indexOf('-- types-grilles:fin')
  // L'instruction qui porte le bloc : du dernier `INSERT INTO zonage.type` avant lui au `;` qui le clôt.
  const instruction = sql.slice(sql.lastIndexOf('INSERT INTO zonage.type', iFin), sql.indexOf(';', iFin) + 1)

  it('tuple pour tuple, dans l’ordre des côtés', () => {
    expect(tuples).toEqual(enTuples(TYPES_GRILLES))
  })

  it('le détecteur voit une divergence injectée (libellé, identifiant, grille retirée)', () => {
    expect(tuplesTypesGrilles(sql.replace("'Mailles 5×5 km'", "'Mailles 5 km'"))).not.toEqual(enTuples(TYPES_GRILLES))
    expect(tuplesTypesGrilles(sql.replace("('m20'", "('mailles20'"))).not.toEqual(enTuples(TYPES_GRILLES))
    expect(tuplesTypesGrilles(sql.replace(/^\s*\('m50'.*\n/m, '')).length).toBe(TYPES_GRILLES.length - 1)
  })

  it('après le bloc historique, avant publier() ; aucun identifiant ni code source en commun avec lui', () => {
    expect(sql.indexOf('-- types-grilles:debut')).toBeGreaterThan(sql.indexOf('-- types-historiques:fin'))
    expect(iFin).toBeLessThan(sql.indexOf('CREATE OR REPLACE FUNCTION zonage.publier()'))
    const historiques = tuplesTypesHistoriques(sql).flatMap((t) => [t[0], t[1]])
    for (const t of tuples) {
      expect(historiques).not.toContain(t[0])
      expect(historiques).not.toContain(t[1])
    }
  })

  it('inscrit seulement quand zonage.source_zone porte au moins deux zones du code, sans écraser une ligne', () => {
    const exec = codeSql(instruction)
    expect(exec).toMatch(/FROM\s+zonage\.source_zone\b/)
    expect(exec).toMatch(/LIMIT 2\)[^)]*\)\s*>=\s*2/)
    expect(exec).toMatch(/ON CONFLICT DO NOTHING;$/)
    expect(code).not.toMatch(/ref_geo/)
  })
})

/** Tuples du bloc entre `-- types-catalogue:debut` et `-- types-catalogue:fin` (story backlog-territoires-8). */
export function tuplesTypesCatalogue(texte: string): Tuple[] {
  const debut = texte.indexOf('-- types-catalogue:debut')
  const fin = texte.indexOf('-- types-catalogue:fin')
  if (debut < 0 || fin < debut) throw new Error('bloc types-catalogue introuvable')
  const litteral = `'((?:[^']|'')*)'`
  const motif = new RegExp(`\\(${Array(6).fill(litteral).join(',\\s*')}\\)`, 'g')
  return [...texte.slice(debut, fin).matchAll(motif)].map((m) => m.slice(1, 7).map((v) => v.replace(/''/g, "'")) as Tuple)
}

const catalogueEnTuples = (types: readonly typeof TYPES_CATALOGUE[number][]): Tuple[] =>
  types.map((t) => [t.id_type, t.code_source, t.libelle, t.libelle_singulier, t.famille, t.provenance])

describe('D8T-1 : le bloc types-catalogue égale TYPES_CATALOGUE, et ne s’inscrit que si la source porte au moins deux zones du code', () => {
  const tuples = tuplesTypesCatalogue(sql)
  const iFin = sql.indexOf('-- types-catalogue:fin')
  const instruction = sql.slice(sql.lastIndexOf('INSERT INTO zonage.type', iFin), sql.indexOf(';', iFin) + 1)

  it('tuple pour tuple', () => {
    expect(tuples).toEqual(catalogueEnTuples(TYPES_CATALOGUE))
    expect(TYPES_CATALOGUE.map((t) => t.id_type)).toEqual(['dep', 'reg', 'scot', 'scen'])
  })

  it('le détecteur voit une divergence injectée', () => {
    expect(tuplesTypesCatalogue(sql.replace("'Départements'", "'DEP'"))).not.toEqual(catalogueEnTuples(TYPES_CATALOGUE))
    expect(tuplesTypesCatalogue(sql.replace(/^\s*\('scen'.*\n/m, '')).length).toBe(TYPES_CATALOGUE.length - 1)
  })

  it('après le bloc historique, avant publier() ; aucun identifiant ni code source en commun avec les historiques, les grilles, l’emprise', () => {
    expect(sql.indexOf('-- types-catalogue:debut')).toBeGreaterThan(sql.indexOf('-- types-historiques:fin'))
    expect(iFin).toBeLessThan(sql.indexOf('CREATE OR REPLACE FUNCTION zonage.publier()'))
    const autres = [...TYPES_HISTORIQUES, ...TYPES_GRILLES, TYPE_EMPRISE].flatMap((t) => [t.id_type, t.code_source])
    for (const t of TYPES_CATALOGUE) {
      expect(autres).not.toContain(t.id_type)
      expect(autres).not.toContain(t.code_source)
    }
  })

  it('familles connues, jamais « instance » ; libellés sans tiret cadratin ni sigle en capitales', () => {
    for (const t of TYPES_CATALOGUE) {
      expect(FAMILLES_ZONAGE, t.id_type).toContain(t.famille)
      expect(t.famille, t.id_type).not.toBe('instance')
      for (const l of [t.libelle, t.libelle_singulier]) {
        expect(l, t.id_type).not.toMatch(/[—–]/)
        expect(l, t.id_type).not.toMatch(/\b[A-Z]{2,}\b/)
      }
    }
  })

  it('inscrit seulement quand zonage.source_zone porte au moins deux zones du code, sans écraser une ligne', () => {
    const exec = codeSql(instruction)
    expect(exec).toMatch(/FROM\s+zonage\.source_zone\b/)
    expect(exec).toMatch(/LIMIT 2\)[^)]*\)\s*>=\s*2/)
    expect(exec).toMatch(/ON CONFLICT DO NOTHING;$/)
  })

  it('D8T-5 : aucun type propre à un tenant dans le bloc, la couche ni src/', () => {
    const interdits = ['PEF', 'AE', 'SCO', 'PAT', 'BP80', 'MAR']
    const couche = fs.readFileSync(path.join(RACINE, 'scripts/sensibilite/couche_diffusion.sql'), 'utf8')
    const blocCouche = couche.slice(couche.indexOf('INSERT INTO sensi.type_zone_publie'), couche.indexOf('ON CONFLICT', couche.indexOf('INSERT INTO sensi.type_zone_publie')))
    const blocCatalogue = sql.slice(sql.indexOf('-- types-catalogue:debut'), iFin)
    for (const c of interdits) {
      const motif = new RegExp(`'${c}'`)
      expect(blocCatalogue, c).not.toMatch(motif)
      expect(blocCouche, c).not.toMatch(motif)
    }
    const parcourir = (d: string): string[] =>
      fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
        const f = path.join(d, e.name)
        if (e.isDirectory()) return e.name === '__tests__' || e.name === 'node_modules' ? [] : parcourir(f)
        return /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name) ? [f] : []
      })
    for (const f of parcourir(path.join(RACINE, 'src'))) {
      const texte = fs.readFileSync(f, 'utf8')
      for (const c of interdits) expect(texte, `${c} dans ${f}`).not.toMatch(new RegExp(`['"]${c}['"]`))
    }
  })
})

describe('le cœur du zonage ne nomme aucune source', () => {
  const code = codeSql(sql)

  it('ni gn_synthese, ni cor_area_synthese, ni ref_geo, ni mdv, ni taxonomie, ni ref_nomenclatures', () => {
    expect(code).not.toMatch(/gn_synthese|cor_area_synthese|\bref_geo\.|\bmdv\.|\btaxonomie\.|ref_nomenclatures/)
  })

  it('id_area n’apparaît que dans l’alias de sensi.source_obs_zone', () => {
    const occurrences = [...code.matchAll(/(.{0,4})\bid_area\b/g)].map((m) => m[0])
    expect(occurrences).toEqual([' AS id_area'])
    const vue = code.slice(code.indexOf('CREATE OR REPLACE VIEW sensi.source_obs_zone AS'))
    expect(vue.slice(0, vue.indexOf(';'))).toContain('AS id_area')
  })

  it('aucune lecture de l’horloge', () => {
    expect(code).not.toMatch(/\b(now\s*\(|current_date\b|current_timestamp\b|clock_timestamp\s*\(|localtimestamp\b)/i)
  })

  it('ne lit la source que par les deux vues de l’adaptateur', () => {
    const lues = new Set([...code.matchAll(/\bzonage\.(source_\w+)/g)].map((m) => m[1]))
    expect([...lues].sort()).toEqual(Object.keys(CONTRAT_ZONAGE_SOURCE).sort())
  })
})

describe('D1-7 : publication en _new, assertions, bascule, sous le verrou des données', () => {
  const code = codeSql(sql)
  const fonction = code.slice(code.indexOf('CREATE OR REPLACE FUNCTION zonage.publier()'))

  it('jit coupé sur la fonction, verrou consultatif en attente', () => {
    expect(fonction).toMatch(/^\s*SET jit = off$/m)
    expect(fonction).toMatch(/PERFORM pg_advisory_xact_lock\(\d+\)/)
  })

  it('construction en _new, assertions, puis RENAME', () => {
    // Story backlog-territoires-4 (D4-12) : les tables publiées vivent dans `zonage.publie_*`.
    const iCreation = fonction.indexOf('CREATE TABLE zonage.publie_zone_new')
    const iAssertion = fonction.indexOf("RAISE EXCEPTION 'publication du zonage refusée")
    const iRename = fonction.indexOf('ALTER TABLE zonage.publie_zone_new RENAME TO publie_zone')
    expect(iCreation).toBeGreaterThan(0)
    expect(iAssertion).toBeGreaterThan(0)
    expect(iRename).toBeGreaterThan(iCreation)
    expect(iRename).toBeGreaterThan(fonction.lastIndexOf("RAISE EXCEPTION 'publication du zonage refusée"))
    expect(fonction.match(/RAISE EXCEPTION 'publication du zonage refusée/g)!.length).toBeGreaterThanOrEqual(4)
  })

  it('D4-12 : les vues de diffusion redéfinies au même OID sur les tables basculées, jamais une table lue supprimée', () => {
    const iRename = fonction.indexOf('ALTER TABLE zonage.publie_zone_new RENAME TO publie_zone')
    for (const objet of ['zonage_type', 'zonage_zone', 'zonage_couverture', 'zonage_part_hors_liens']) {
      const iVue = fonction.indexOf(`CREATE OR REPLACE VIEW diffusion.${objet}\n    WITH (security_barrier = false, security_invoker = false) AS`)
      expect(iVue, objet).toBeGreaterThan(iRename)
      // Une VM lit ces vues : jamais `DROP … diffusion.zonage_*` hors du passage depuis les tables de la story 1.
      expect(fonction, objet).not.toMatch(new RegExp(`DROP TABLE IF EXISTS[^;]*diffusion\\.${objet}`))
    }
    expect(fonction).toMatch(/DROP TABLE IF EXISTS zonage\.publie_type_old, zonage\.publie_zone_old, zonage\.publie_couverture_old,\s+zonage\.publie_part_hors_liens_old;/)
    expect(fonction.indexOf('DROP TABLE IF EXISTS zonage.publie_type_old')).toBeGreaterThan(fonction.indexOf('CREATE OR REPLACE VIEW diffusion.zonage_part_hors_liens'))
  })

  it('D1-5 : les zones publiées viennent des liens publics, jamais des liens de la source', () => {
    expect(fonction).toMatch(/sensi\.obs_zone_exacte\b/)
    expect(fonction).toMatch(/diffusion\.unite_zone\b/)
    expect(fonction).not.toMatch(/zonage\.(source_lien|lien)\b/)
  })

  it('D1-9 : geom_cadrage égale geom', () => {
    expect(fonction).toMatch(/z\.geom AS geom_cadrage/)
  })
})

describe('rattachement par la fabrication (story backlog-territoires-2)', () => {
  const code = codeSql(sql)
  const vueLien = code.slice(code.indexOf('CREATE OR REPLACE VIEW zonage.lien AS'))
  const lien = vueLien.slice(0, vueLien.indexOf(';'))
  const construire = codeSql(fs.readFileSync(path.join(RACINE, 'scripts/sensibilite/construire_couche.sql'), 'utf8'))

  it('D2-1, D2-4 : zonage.lien sert la source sauf pour un type calculé, et les liens calculés de ces types seuls', () => {
    const [source, calcule] = lien.split('UNION ALL')
    expect(calcule).toBeDefined()
    expect(source).toMatch(/FROM zonage\.source_lien l\s+WHERE NOT EXISTS/)
    expect(source).toMatch(/r\.provenance = 'fabrication'/)
    expect(calcule).toMatch(/FROM zonage\.lien_calcule c\s+WHERE EXISTS/)
    expect(calcule).toMatch(/r\.provenance = 'fabrication'/)
  })

  it('D2-1 : zonage.lien_calcule est partitionnée par liste sur code_source', () => {
    expect(code).toMatch(/CREATE TABLE IF NOT EXISTS zonage\.lien_calcule \([\s\S]*?\) PARTITION BY LIST \(code_source\);/)
  })

  it('D2-3 : le profil référence le registre, la couverture suit le profil', () => {
    expect(code).toMatch(/code_source text NOT NULL PRIMARY KEY REFERENCES zonage\.type \(code_source\)/)
    expect(code).toMatch(/REFERENCES zonage\.profil_rattachement \(code_source\) ON DELETE CASCADE/)
  })

  it('D2-4, D2-7 : la garde est définie avant publier(), attend le verrou, et ouvre la transaction de construire_couche.sql', () => {
    const iGarde = code.indexOf('CREATE OR REPLACE FUNCTION zonage.verifier_rattachement()')
    const iPublier = code.indexOf('CREATE OR REPLACE FUNCTION zonage.publier()')
    expect(iGarde).toBeGreaterThan(0)
    expect(iGarde).toBeLessThan(iPublier)
    const garde = code.slice(iGarde, iPublier)
    expect(garde).toMatch(/PERFORM pg_advisory_xact_lock\(\d+\)/)
    expect(garde).toMatch(/zonage\.empreinte_obs\(\)/)
    expect(garde.match(/RAISE EXCEPTION 'construction refusée/g)!.length).toBe(6)
    expect(garde).toMatch(/zonage\.empreinte_zones\(r\.code_source\)/)
    expect(garde).toMatch(/FROM zonage\.lien_calcule c WHERE c\.code_source = v_r\.code_source/)
    const iBegin = construire.indexOf('BEGIN;')
    const iVerifier = construire.indexOf('zonage.verifier_rattachement()')
    expect(iVerifier).toBeGreaterThan(iBegin)
    expect(iVerifier).toBeLessThan(construire.indexOf('sensi.construire_couche('))
  })

  it('publier() rejoue la garde du rattachement : un appel direct ne la contourne pas', () => {
    const fonction = code.slice(code.indexOf('CREATE OR REPLACE FUNCTION zonage.publier()'))
    const iGarde = fonction.indexOf('zonage.verifier_rattachement()')
    expect(iGarde).toBeGreaterThan(0)
    expect(iGarde).toBeLessThan(fonction.indexOf('CREATE TEMP TABLE zonage_publiees'))
  })

  it('D2-5 : publier() publie la couverture depuis zonage.rattachement, sans les empreintes, avec a_jour, en _new puis RENAME', () => {
    const fonction = code.slice(code.indexOf('CREATE OR REPLACE FUNCTION zonage.publier()'))
    const creation = fonction.slice(fonction.indexOf('CREATE TABLE zonage.publie_couverture_new AS'))
    const select = creation.slice(0, creation.indexOf(';'))
    expect(select).toMatch(/FROM zonage\.rattachement r/)
    expect(select).toMatch(/AS a_jour/)
    const colonnes = select.slice(0, select.indexOf('(r.empreinte_obs ='))
    expect(colonnes).not.toMatch(/empreinte/)
    expect(fonction).toMatch(/ALTER TABLE zonage\.publie_couverture_new RENAME TO publie_couverture/)
  })
})

describe('emprise de l’instance (story backlog-territoires-3) : la zone déclarée dans le contrat', () => {
  const adaptateurs = ['adaptateur_web.sql', 'adaptateur_mdv.sql'].map((f) =>
    fs.readFileSync(path.join(RACINE, 'scripts/sensibilite', f), 'utf8'),
  )
  const bloc = (texte: string) => {
    const debut = texte.indexOf('-- zone-declaree:debut')
    const fin = texte.indexOf('-- zone-declaree:fin')
    expect(debut, 'bloc zone-declaree introuvable').toBeGreaterThan(-1)
    expect(fin).toBeGreaterThan(debut)
    return texte.slice(debut, fin)
  }
  const branche = (texte: string) => {
    const code = codeSql(texte)
    const vue = code.slice(code.indexOf('CREATE OR REPLACE VIEW zonage.source_zone AS'))
    const corps = vue.slice(0, vue.indexOf(';'))
    return corps.slice(corps.indexOf('UNION ALL'))
  }

  it('D3-2 : la table des zones déclarées est écrite à l’identique dans les deux adaptateurs', () => {
    const [web, mdv] = adaptateurs.map(bloc)
    expect(web).toBe(mdv)
    expect(web).toContain('CREATE TABLE IF NOT EXISTS zonage.zone_declaree (')
    expect(web).toContain('id_zone integer NOT NULL PRIMARY KEY CHECK (id_zone < 0)')
    // Story backlog-territoires-9 : `geom` dans le SRID de la source, lu par `zonage.srid_source()`,
    // que chaque adaptateur définit avant le bloc ; un SRID écrit en dur refusait l'emprise d'une
    // base d'outre-mer à l'insertion.
    expect(web).toContain('geom geometry(MultiPolygon, %s) NOT NULL')
    expect(web).toMatch(/\$ddl\$, zonage\.srid_source\(\)\);/)
    expect(web).toMatch(/IF Find_SRID\('zonage', 'zone_declaree', 'geom'\) <> zonage\.srid_source\(\) THEN\s+RAISE EXCEPTION/)
    expect(codeSql(web)).not.toMatch(/\b2154\b/)
  })

  it('story 9 : chaque adaptateur dit le SRID de sa source avant le bloc (web : ref_geo.l_areas ; mdv : le 2154 de ses vues, D8-5)', () => {
    const [web, mdv] = adaptateurs.map(codeSql)
    const definition = (code: string) => {
      const debut = code.indexOf('CREATE OR REPLACE FUNCTION zonage.srid_source()')
      expect(debut, 'zonage.srid_source() absente').toBeGreaterThan(-1)
      expect(debut).toBeLessThan(code.indexOf('CREATE TABLE IF NOT EXISTS zonage.zone_declaree'))
      return code.slice(debut, code.indexOf('$$;', debut) + 3)
    }
    expect(definition(web)).toMatch(/\$\$ SELECT Find_SRID\('ref_geo', 'l_areas', 'geom'\) \$\$;$/)
    expect(definition(mdv)).toMatch(/\$\$ SELECT 2154 \$\$;$/)
  })

  it('D3-2 : chaque adaptateur réunit les zones déclarées à zonage.source_zone, même branche, provenance declaree', () => {
    const [web, mdv] = adaptateurs.map(branche)
    expect(web).toBe(mdv)
    expect(web).toMatch(/^UNION ALL\s+SELECT d\.id_zone, d\.code_source, d\.code, d\.libelle, d\.geom, 'declaree'::text AS provenance\s+FROM zonage\.zone_declaree d\s*$/)
  })

  it('D3-2 : en web, sensi.source_unites garde les zones déclarées (jointure externe sur l_areas)', () => {
    const code = codeSql(adaptateurs[0])
    const vue = code.slice(code.indexOf('CREATE OR REPLACE VIEW sensi.source_unites AS'))
    const corps = vue.slice(0, vue.indexOf(';'))
    expect(corps).toContain('COALESCE(a.enable, true) AS enable')
    expect(corps).toMatch(/LEFT JOIN ref_geo\.l_areas a ON a\.id_area = z\.id_zone$/)
  })

  it('D3-1 : le registre admet la provenance declaree, la zone déclarée y est liée par clé étrangère', () => {
    const code = codeSql(sql)
    expect(code).toContain("CHECK (provenance IN ('source', 'declaree'))")
    expect(code).toMatch(/ADD CONSTRAINT zone_declaree_code_source_fkey\s+FOREIGN KEY \(code_source\) REFERENCES zonage\.type \(code_source\)/)
  })
})

describe('part dans l’emprise (story backlog-territoires-6, D6-8, D6-9)', () => {
  const code = codeSql(sql)
  const iPublier = code.indexOf('CREATE OR REPLACE FUNCTION zonage.publier()')
  const fonction = code.slice(iPublier)
  const vue = fonction.slice(fonction.indexOf('CREATE OR REPLACE VIEW diffusion.zonage_zone'))
  const corpsVue = vue.slice(0, vue.indexOf(';'))

  it('part_emprise est la dernière colonne de la vue et de COLONNES_ZONAGE_ZONE ; surface_m2 reste réservée', () => {
    expect(corpsVue).toMatch(/z\.generation,\s+z\.part_emprise\s+FROM zonage\.publie_zone z$/)
    expect(COLONNES_ZONAGE_ZONE.at(-1)).toEqual(['part_emprise', 'float8'])
    expect(code).not.toMatch(/\bsurface_m2\b/)
  })

  it('la fonction de la part est définie avant publier(), jit coupé, sans lire la source ni l’horloge', () => {
    const iPart = code.indexOf('CREATE OR REPLACE FUNCTION zonage.part_emprise_zone(p_geom geometry)')
    expect(iPart).toBeGreaterThan(0)
    expect(iPart).toBeLessThan(iPublier)
    const part = code.slice(iPart, iPublier)
    expect(part).toMatch(/^\s*SET jit = off$/m)
    expect(part).toMatch(/pg_temp\.zonage_emprise_morceaux/)
    expect(part).toMatch(/ST_MakeValid/)
    expect(part).not.toMatch(/zonage\.source_/)
  })

  it('publier() pose la part depuis l’emprise publiée, subdivisée, avant de créer publie_zone_new', () => {
    const iParts = fonction.indexOf('CREATE TEMP TABLE zonage_parts')
    expect(fonction).toMatch(/WHERE z\.code_source = 'EMPRISE' AND z\.code = 'INSTANCE'/)
    expect(fonction).toMatch(/ST_Subdivide\(v_emprise, \d+\)/)
    expect(fonction).toMatch(/CASE WHEN NOT \(z\.geom && v_emprise\) THEN 0 ELSE zonage\.part_emprise_zone\(z\.geom\) END/)
    expect(iParts).toBeGreaterThan(0)
    expect(iParts).toBeLessThan(fonction.indexOf('CREATE TABLE zonage.publie_zone_new'))
    expect(fonction).toMatch(/LEFT JOIN zonage_parts pa ON pa\.id_zone = p\.id_zone/)
  })
})

describe('part des zones sans lien public (story backlog-zones-vides-2-communes, DZV-1)', () => {
  const code = codeSql(sql)
  const fonction = code.slice(code.indexOf('CREATE OR REPLACE FUNCTION zonage.publier()'))
  const vue = fonction.slice(fonction.indexOf('CREATE OR REPLACE VIEW diffusion.zonage_part_hors_liens'))
  const corpsVue = vue.slice(0, vue.indexOf(';'))

  it('la vue rend COLONNES_ZONAGE_PART_HORS_LIENS, sans barrière, depuis la table publiée', () => {
    expect(corpsVue).toMatch(/WITH \(security_barrier = false, security_invoker = false\) AS\s+SELECT p\.code_source, p\.code, p\.part_emprise\s+FROM zonage\.publie_part_hors_liens p$/)
    expect(COLONNES_ZONAGE_PART_HORS_LIENS.map(([c]) => c)).toEqual(['code_source', 'code', 'part_emprise'])
  })

  it('les parts ne portent que les zones de la source sans lien public, dans la boîte de l’emprise, hors emprise', () => {
    const insert = fonction.slice(fonction.indexOf('INSERT INTO zonage.publie_part_hors_liens_new'))
    const corps = insert.slice(0, insert.indexOf(';'))
    expect(corps).toMatch(/zonage\.part_emprise_zone\(z\.geom\)/)
    expect(corps).toMatch(/FROM zonage\.source_zone z/)
    expect(corps).toMatch(/z\.code_source <> 'EMPRISE'/)
    expect(corps).toMatch(/z\.geom && v_emprise/)
    expect(corps).toMatch(/NOT EXISTS \(SELECT 1 FROM zonage_publiees p WHERE p\.id_zone = z\.id_zone\)/)
    // Sans emprise, la table naît vide : l'INSERT est sous la garde de l'emprise.
    const garde = fonction.lastIndexOf('IF v_emprise IS NOT NULL THEN', fonction.indexOf('INSERT INTO zonage.publie_part_hors_liens_new'))
    expect(garde).toBeGreaterThan(fonction.indexOf('CREATE TABLE zonage.publie_part_hors_liens_new'))
  })

  it('la table se bascule avec les trois autres, et ses restes sont nettoyés', () => {
    expect(fonction).toMatch(/ALTER TABLE zonage\.publie_part_hors_liens_new RENAME TO publie_part_hors_liens;/)
    expect(fonction).toMatch(/zonage\.publie_couverture_new,\s+zonage\.publie_part_hors_liens_new;/)
    // La vue est créée APRÈS la bascule (elle lit la table au nom final).
    expect(fonction.indexOf('CREATE OR REPLACE VIEW diffusion.zonage_part_hors_liens'))
      .toBeGreaterThan(fonction.indexOf('RENAME TO publie_part_hors_liens;'))
  })
})

describe('story backlog-territoires-9 (D9-2, AC1, AC6) : le zonage mesure sur l’ellipsoïde', () => {
  const fichiers = ['zonage.sql', 'declarer_emprise.sql', 'calculer_liens.sql'].map((f) => [f, fs.readFileSync(path.join(RACINE, 'scripts/zonage', f), 'utf8')] as const)

  it.each(fichiers)('%s : aucun ST_Area, ST_DWithin, ST_Buffer ni ST_Expand ; les grandeurs passent par les fonctions du cœur', (_f, texte) => {
    expect(grandeursHorsFonctions(texte)).toEqual([])
  })

  it('le détecteur voit un appel injecté dans le zonage', () => {
    const mute = sql.replace('sum(sensi.aire_m2(ST_Intersection(v_geom, m.geom)))', 'sum(ST_Area(ST_Intersection(v_geom, m.geom)))')
    expect(mute).not.toBe(sql)
    expect(grandeursHorsFonctions(mute)).toHaveLength(1)
  })

  it('AC6 : la part, l’union et la déclaration de l’emprise mesurent par sensi.aire_m2 ; subdivision, boîte, arrondi et repli restent', () => {
    const code = codeSql(sql)
    const part = code.slice(code.indexOf('CREATE OR REPLACE FUNCTION zonage.part_emprise_zone('), code.indexOf('CREATE OR REPLACE FUNCTION zonage.publier()'))
    expect(part).toContain('SELECT coalesce(sum(sensi.aire_m2(ST_Intersection(v_geom, m.geom))), 0), ST_Union(m.geom)')
    expect(part).toContain('INTO v_commune, v_morceaux')
    expect(part).toContain('WHERE m.geom && v_geom;')
    // La surface de la zone se mesure sur la même découpe que sa part commune : sur l'ellipsoïde,
    // l'aire d'un polygone dépend de ses sommets alignés (une zone contenue sortait à 0,99999938).
    expect(part).toContain('v_surface := v_commune + coalesce(sensi.aire_m2(ST_Difference(v_geom, v_morceaux)), sensi.aire_m2(v_geom));')
    expect(part.indexOf('INTO v_commune, v_morceaux')).toBeLessThan(part.indexOf('v_surface := v_commune'))
    expect(part).toMatch(/WHEN v_part >= 1 - 1e-9 THEN 1 WHEN v_part <= 1e-9 THEN 0/)
    expect(part).toMatch(/ST_CollectionExtract\(ST_MakeValid\(p_geom\), 3\)/)
    expect(code).toContain('OR sensi.aire_m2(v_geom) <= 0 THEN')
    expect(code).toContain("'surface_km2', round((sensi.aire_m2(v_geom) / 1e6)::numeric, 1)")
    const declarer = fs.readFileSync(path.join(RACINE, 'scripts/zonage/declarer_emprise.sql'), 'utf8')
    expect(codeSql(declarer)).toContain('round((sensi.aire_m2(e.geom) / 1e6)::numeric, 1) AS surface_km2')
  })
})
