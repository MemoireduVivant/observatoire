// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique des fichiers de la couche de diffusion (stories `backlog-sensibilite-3` et -8) :
 * le cœur et ses deux adaptateurs.
 *
 * Le comportement se prouve sur un vrai PostGIS (`npm run test:diffusion`, F-diff sur
 * `sensi_fixture`). Ce test-ci prouve sans base ce que le fichier doit dire, et rougit sur une
 * édition qui le défait : la correspondance égale au TS (AC2), aucune lecture de l'horloge hors de
 * `calcule_le` (AC7), un point testé sans buffer (AC8), la bascule gardée (AC9), la source lue par
 * l'adaptateur seul (D-R10), chaque adaptateur posant ses vues de contrat et rien d'autre
 * (story 8, AC1 ; story backlog-territoires-1 : deux vues de plus, celles du contrat zonage).
 */
import { createHash } from 'node:crypto'
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { CORRESPONDANCE_SINP } from '../correspondance'
import { empreinteCorrespondance, lignesCanoniques } from '../correspondanceEmpreinte'
import { CLE_VERROU_DONNEES } from '../../../../scripts/concordance/verrou'
import { CONTRAT_ADAPTATEUR } from '../coucheDiffusion'
import { CONTRAT_ZONAGE_SOURCE } from '../../zonage/contratZonage'
import { FONCTIONS_GRANDEUR, grandeursHorsFonctions, horsFonctionsDeGrandeur } from './grandeursSql'

const RACINE = path.resolve(__dirname, '../../../..')
const FICHIER = path.join(RACINE, 'scripts/sensibilite/couche_diffusion.sql')
const sql = fs.readFileSync(FICHIER, 'utf8')
const adaptateurWeb = fs.readFileSync(path.join(RACINE, 'scripts/sensibilite/adaptateur_web.sql'), 'utf8')
const adaptateurMdv = fs.readFileSync(path.join(RACINE, 'scripts/sensibilite/adaptateur_mdv.sql'), 'utf8')
const ADAPTATEURS = { web: adaptateurWeb, mdv: adaptateurMdv }

/** Le code exécuté : commentaires `--` retirés, lignes gardées (numéros stables). */
export function codeSql(texte: string): string {
  return texte
    .split('\n')
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n')
}

/** Tuples `(code, grain, mode)` du bloc entre `-- correspondance:debut` et `-- correspondance:fin`. */
export function tuplesCorrespondance(texte: string): Array<[string, string, string]> {
  const debut = texte.indexOf('-- correspondance:debut')
  const fin = texte.indexOf('-- correspondance:fin')
  if (debut < 0 || fin < debut) throw new Error('bloc de correspondance introuvable')
  return [...texte.slice(debut, fin).matchAll(/\(\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*\)/g)].map(
    (m) => [m[1], m[2], m[3]] as [string, string, string],
  )
}

/** Lignes de code qui lisent l'horloge sans parler de `calcule_le`. */
export function horlogeHorsCalculeLe(texte: string): string[] {
  return codeSql(texte)
    .split('\n')
    .filter((l) => /\b(now\s*\(|current_date\b|current_timestamp\b|clock_timestamp\s*\(|localtimestamp\b)/i.test(l))
    .filter((l) => !/calcule_le/.test(l))
}

describe('AC2 : la correspondance SQL égale la table TS', () => {
  const tuples = tuplesCorrespondance(sql)

  it('tuple pour tuple, dans l’ordre de la table', () => {
    expect(tuples).toEqual([...CORRESPONDANCE_SINP.entries()].map(([code, e]) => [code, e.grain, e.mode]))
  })

  it('le sha256 normalisé du bloc égale l’empreinte TS (même règle que sensi.version_regles)', () => {
    const lignes = tuples.map((t) => t.join('\t')).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    expect(lignes).toEqual(lignesCanoniques())
    expect(createHash('sha256').update(lignes.join('\n') + '\n', 'utf8').digest('hex')).toBe(empreinteCorrespondance())
  })

  it('sensi.version_regles trie en ordre binaire (COLLATE "C"), comme le TS', () => {
    expect(sql).toMatch(/string_agg\([^;]*ORDER BY c\.code COLLATE "C"\)/)
  })

  it('le détecteur voit une divergence', () => {
    const mute = sql.replace("('1b', 'maille5', 'dilution')", "('1b', 'commune', 'dilution')")
    expect(tuplesCorrespondance(mute)).not.toEqual(tuples)
  })
})

describe('AC7 : aucune lecture de l’horloge hors de calcule_le', () => {
  it('le fichier n’en a aucune', () => {
    expect(horlogeHorsCalculeLe(sql)).toEqual([])
  })

  it('le détecteur en voit une injectée', () => {
    expect(horlogeHorsCalculeLe(`${sql}\nSELECT current_date AS jour;`)).toHaveLength(1)
    expect(horlogeHorsCalculeLe('  v := now();')).toHaveLength(1)
    expect(horlogeHorsCalculeLe('-- now() en commentaire\n  now() AS calcule_le')).toEqual([])
  })

  it('la date de référence est un paramètre obligatoire', () => {
    expect(sql).toMatch(/sensi\.construire_couche\(p_date_reference date/)
    expect(sql).toMatch(/IF p_date_reference IS NULL THEN\s+RAISE EXCEPTION/)
  })
})

describe('combinaison : une composante vide n’est jamais avalée', () => {
  it('aucun GREATEST ni LEAST dans le code de la couche', () => {
    expect(codeSql(sql)).not.toMatch(/\b(GREATEST|LEAST)\s*\(/i)
  })

  it('le dernier recours du grain est non_diffuse, celui de l’origine est defaut', () => {
    expect(codeSql(sql)).toMatch(/ELSE 'non_diffuse'\s+END AS grain_niveau/)
    expect(codeSql(sql)).toMatch(/ELSE 'defaut'\s+END AS origine_niveau/)
  })
})

describe('AC8 : un point se teste sans buffer', () => {
  it('branche ponctuelle : ST_Contains et distance au bord ; le tampon réservé au non ponctuel', () => {
    // Story backlog-territoires-9 (D9-4) : la distance au bord se mesure sur l'ellipsoïde, contre le
    // bord précalculé de la table de passe ; le tampon est calculé une fois par observation, dans
    // la CTE `g`, pour une observation non ponctuelle seulement.
    const code = horsFonctionsDeGrandeur(sql)
    const branche = code.slice(code.indexOf('WHEN g.ponctuel THEN'), code.indexOf('ELSE ST_Covers('))
    expect(branche).toMatch(/ST_Contains\(cu\.geom, g\.geom\)/)
    expect(branche).toMatch(/sensi\.a_moins_de_m\(g\.point_geog, cu\.bord, g\.prec\)/)
    expect(branche).not.toMatch(/tampon_m|ST_Buffer/)
    expect(code.match(/sensi\.tampon_m\(/g)).toHaveLength(1)
    const tampon = code.slice(code.indexOf('AS point_geog'), code.indexOf('AS geom_elargie'))
    expect(tampon).toMatch(/AND NOT p\.ponctuel\s+THEN CASE WHEN p\.prec > 0 THEN sensi\.tampon_m\(p\.geom, p\.prec\)/)
    expect(code.slice(code.indexOf('ELSE ST_Covers('))).toMatch(/^ELSE ST_Covers\(cu\.geom, g\.geom_elargie\)/)
  })

  it('index spatiaux sur la table publiée, vues sans barrière (sinon aucun index pour une bbox)', () => {
    expect(sql).toMatch(/obs_publique_new_geom_idx ON sensi\.obs_publique_new USING gist \(geom\)/)
    expect(sql).toMatch(/obs_publique_new_geom_point_idx ON sensi\.obs_publique_new USING gist \(geom_point\)/)
    const options = [...sql.matchAll(/VIEW diffusion\.\w+\s+WITH \(([^)]*)\)/g)].map((m) => m[1])
    expect(options).toHaveLength(2)
    for (const o of options) expect(o).toBe('security_barrier = false, security_invoker = false')
  })
})

describe('story backlog-territoires-9 (D9-2 à D9-4, AC1) : surfaces et distances sur l’ellipsoïde', () => {
  const code = codeSql(sql)

  it('aucun ST_Area, ST_DWithin, ST_Buffer ni ST_Expand hors des fonctions de grandeur', () => {
    expect(grandeursHorsFonctions(sql)).toEqual([])
  })

  it('le détecteur voit un appel injecté, et ignore un commentaire', () => {
    expect(grandeursHorsFonctions(`${sql}\nSELECT ST_Area(geom) FROM t;`)).toEqual(['SELECT ST_Area(geom) FROM t;'])
    expect(grandeursHorsFonctions(sql.replace('cu.geom ~ g.geom', 'cu.geom ~ ST_Expand(g.geom, g.prec)'))).toHaveLength(1)
    expect(grandeursHorsFonctions(sql.replace('sensi.aire_m2(ST_Intersection(z.geom, u.geom))', 'ST_Area(ST_Intersection(z.geom, u.geom))'))).toHaveLength(1)
    expect(grandeursHorsFonctions('-- ST_Buffer(geom, 10) en commentaire')).toEqual([])
  })

  it('chaque fonction de grandeur est SQL, IMMUTABLE, PARALLEL SAFE, sans SET ni STRICT (inlinée), définie avant la construction', () => {
    const iConstruire = code.indexOf('CREATE OR REPLACE FUNCTION sensi.construire_couche(')
    for (const f of FONCTIONS_GRANDEUR) {
      const defs = [...code.matchAll(new RegExp(`CREATE OR REPLACE FUNCTION ${f.replace('.', '\\.')}\\([^)]*\\)\\s+RETURNS [^\\n]+\\n([^$]*)AS \\$\\$`, 'g'))]
      expect(defs.length, f).toBeGreaterThan(0)
      for (const d of defs) {
        expect(d[1].trim(), f).toBe('LANGUAGE sql IMMUTABLE PARALLEL SAFE')
        expect(d.index!, f).toBeLessThan(iConstruire)
      }
    }
  })

  it('l’ellipsoïde : ST_Area et ST_DWithin de la geography gardent le sphéroïde (aucun false)', () => {
    // Arêtes découpées à 1 000 unités du SRID : droites dans le SRID de la source, pas des géodésiques.
    expect(code).toMatch(/SELECT ST_Transform\(ST_Segmentize\(g, 1000\), 4326\)::geography \$\$/)
    expect(code).toMatch(/SELECT ST_Area\(sensi\.geographie\(g\)\) \$\$/)
    expect(code).toMatch(/SELECT ST_DWithin\(a, b, d\) \$\$/)
    expect(code).not.toMatch(/\bfalse\s*\)\s*\$\$/i)
  })

  it('le seuil de 1 ha est inchangé : 10 000 m², sur l’ellipsoïde', () => {
    expect(code).toMatch(/FUNCTION sensi\.seuil_unite_zone_m2\(\)[\s\S]*?\$\$ SELECT 10000::double precision \$\$;/)
  })

  it('D9-4 : table de passe temporaire de transaction, indexée, supprimée en tête de construction ; préfiltre ~ sans unité', () => {
    const fonction = code.slice(code.indexOf('CREATE OR REPLACE FUNCTION sensi.construire_couche('))
    expect(fonction).toMatch(/DROP TABLE IF EXISTS pg_temp\.couche_unites;/)
    expect(fonction).toMatch(/CREATE TEMP TABLE couche_unites ON COMMIT DROP AS/)
    expect(fonction).toMatch(/sensi\.geographie\(ST_Boundary\(su\.geom\)\) AS bord, sensi\.aire_m2\(su\.geom\) AS aire_m2/)
    expect(fonction).toMatch(/CREATE INDEX couche_unites_geom_idx ON couche_unites USING gist \(geom\)/)
    expect(fonction.indexOf('CREATE TEMP TABLE couche_unites')).toBeLessThan(fonction.indexOf('CREATE TEMP TABLE couche_calcul'))
    expect(fonction).toMatch(/FROM pg_temp\.couche_unites cu/)
    expect(fonction).toMatch(/AND cu\.geom ~ g\.geom\n/)
    expect(fonction).toMatch(/ORDER BY cu\.rang, cu\.aire_m2, cu\.area_code/)
    // La CTE du calcul par observation n'est pas remontée dans la recherche (sinon le tampon serait
    // recalculé pour chaque unité candidate).
    expect(fonction).toMatch(/g AS \([\s\S]*?FROM p\s+OFFSET 0\s+\)/)
  })

  it('D9-3 : la vue unite_zone mesure l’intersection en geometry, puis son aire, et relit sensi.source_unites', () => {
    const bloc = blocUniteZone(sql)
    expect(bloc).toContain('sensi.aire_m2(ST_Intersection(z.geom, u.geom)) END AS surface_commune_m2')
    expect(bloc).not.toMatch(/couche_unites|pg_temp/)
  })
})

describe('AC9 : la bascule est gardée', () => {
  const code = codeSql(sql)

  it('jit coupé sur la fonction, verrou des données en attente', () => {
    expect(code).toMatch(/LANGUAGE plpgsql\s+SET jit = off/)
    const cles = [...code.matchAll(/pg_advisory(?:_xact)?_lock\s*\(\s*(\d+)\s*\)/g)].map((m) => Number(m[1]))
    expect(cles).toEqual([CLE_VERROU_DONNEES])
    expect(code).not.toMatch(/pg_try_advisory/)
  })

  it('construction en _new, assertions, puis RENAME', () => {
    const iCreation = code.indexOf('CREATE TABLE sensi.obs_sensibilite_new')
    const iAssertion = code.indexOf("RAISE EXCEPTION 'bascule refusée")
    const iRename = code.indexOf('ALTER TABLE sensi.obs_sensibilite_new RENAME TO obs_sensibilite')
    expect(iCreation).toBeGreaterThan(0)
    expect(iAssertion).toBeGreaterThan(iCreation)
    expect(iRename).toBeGreaterThan(iAssertion)
    expect(code.match(/RAISE EXCEPTION 'bascule refusée/g)!.length).toBeGreaterThanOrEqual(5)
  })

  it('le lanceur psql pose jit = off et statement_timeout = 0', () => {
    const lanceur = fs.readFileSync(path.join(RACINE, 'scripts/sensibilite/construire_couche.sql'), 'utf8')
    expect(lanceur).toMatch(/^SET jit = off;$/m)
    expect(lanceur).toMatch(/^SET statement_timeout = 0;$/m)
    expect(lanceur).toMatch(/sensi\.construire_couche\(:'date_reference'::date\)/)
  })
})

/** Le code de la vue `diffusion.unite_zone_new`, de son `CREATE` au premier `;`. */
export function blocUniteZone(texte: string): string {
  const code = codeSql(texte)
  const debut = code.indexOf('CREATE MATERIALIZED VIEW diffusion.unite_zone_new AS')
  if (debut < 0) throw new Error('bloc unite_zone_new introuvable')
  return code.slice(debut, code.indexOf(';', debut) + 1)
}

/** Vrai si le bloc ne croise que les unités portées par une observation publiée. */
export function uniteZoneRestreinte(bloc: string): boolean {
  const unites = bloc.slice(bloc.indexOf('WITH unites AS ('), bloc.indexOf('zones AS ('))
  return /\bsu\.id_area IN \(SELECT p\.unite_id_area FROM sensi\.obs_publique_new p\b/.test(unites)
}

describe('story 10 : unite_zone ne croise que les unités utilisées (bilan n° 28)', () => {
  // `npm run test:diffusion` ne tourne pas en CI (bilan n° 4) : le défaut, revenu une fois du
  // prototype au code, rougit ici sans base.
  it('le CTE unites lit sensi.obs_publique_new', () => {
    expect(uniteZoneRestreinte(blocUniteZone(sql))).toBe(true)
  })

  it('la vue, qui dépend de la table publiée, est supprimée avant elle (_new et _old)', () => {
    const code = codeSql(sql)
    for (const suffixe of ['_new', '_old']) {
      const iVue = code.indexOf(`DROP MATERIALIZED VIEW IF EXISTS diffusion.unite_zone${suffixe};`)
      const iTable = code.search(new RegExp(`DROP TABLE IF EXISTS [^;]*sensi\\.obs_publique${suffixe}\\b`))
      expect(iVue).toBeGreaterThan(0)
      expect(iTable).toBeGreaterThan(iVue)
    }
  })

  it('le détecteur voit une version sans restriction, ou restreinte sur les zones et non sur les unités', () => {
    const bloc = blocUniteZone(sql)
    const restriction = bloc.match(/\n\s*WHERE su\.id_area IN \([^\n]*\)\n/)![0]
    const sansRestriction = bloc.replace(restriction, '\n')
    expect(uniteZoneRestreinte(sansRestriction)).toBe(false)
    const surLesZones = sansRestriction.replace(/(zones AS \([\s\S]*?LEFT JOIN sensi\.grille g ON g\.type_code = su\.type_code)/, `$1\n ${restriction.trim()}`)
    expect(surLesZones).toContain('sensi.obs_publique_new')
    expect(uniteZoneRestreinte(surLesZones)).toBe(false)
  })
})

describe('enable borne l’emprise servie, jamais la diffusion (mise en base du 2026-10-11)', () => {
  // Avec le filtre, une observation sensible hors de l'emprise n'avait aucune unité et montait jusqu'à
  // `non_diffuse` : 90 % des sensibles SiRF de la démo. La preuve sur PostGIS est l'étape « unités
  // inactives » du harnais F-diff ; `npm run test:diffusion` ne tourne pas en CI (bilan n° 4).
  it('le cœur de la couche ne lit enable nulle part', () => {
    expect(codeSql(sql)).not.toMatch(/\benable\b/)
  })
})

describe('D-R10 : seul l’adaptateur lit la source (story 8 : un cœur, deux fichiers d’adaptateur)', () => {
  it('le cœur ne nomme aucune source : ni gn_synthese, ni cor_area_synthese, ni le schéma mdv', () => {
    expect(codeSql(sql)).not.toMatch(/gn_synthese|cor_area_synthese|\bmdv\./)
    expect(codeSql(sql)).not.toMatch(/\b(ref_geo|taxonomie|ref_nomenclatures)\./)
    expect(codeSql(sql)).not.toMatch(/CREATE (OR REPLACE )?VIEW sensi\./)
  })

  it('l’adaptateur web lit gn_synthese dans les vues sensi.source_obs, zonage.source_lien et zonage.source_obs_geom seulement', () => {
    const code = codeSql(adaptateurWeb)
    const vue = (nom: string) => {
      const debut = code.indexOf(`CREATE OR REPLACE VIEW ${nom} AS`)
      expect(debut, nom).toBeGreaterThanOrEqual(0)
      return code.slice(debut, code.indexOf(';', debut) + 1)
    }
    const lectrices = [vue('sensi.source_obs'), vue('zonage.source_lien'), vue('zonage.source_obs_geom')]
    expect(lectrices.map((v) => v.match(/gn_synthese\./g)?.length ?? 0)).toEqual([1, 1, 1])
    expect(lectrices.reduce((reste, v) => reste.replace(v, ''), code)).not.toMatch(/gn_synthese|cor_area_synthese/)
    expect(code).not.toMatch(/\bmdv\./)
  })

  it('l’adaptateur mdv ne nomme rien de GeoNature', () => {
    expect(codeSql(adaptateurMdv)).not.toMatch(/gn_synthese|ref_nomenclatures|\bref_geo\.|\btaxonomie\.|cor_area_synthese/)
  })

  it.each(Object.entries(ADAPTATEURS))('l’adaptateur %s pose ses vues de contrat, et aucune vue de diffusion', (_nom, texte) => {
    const vues = [...codeSql(texte).matchAll(/CREATE OR REPLACE VIEW (\S+) AS/g)].map((m) => m[1])
    // `sensi.source_obs_zone` est posée par `scripts/zonage/zonage.sql`, sur `zonage.lien`.
    const attendues = [
      ...Object.keys(CONTRAT_ADAPTATEUR).filter((v) => v !== 'source_obs_zone').map((v) => `sensi.${v}`),
      ...Object.keys(CONTRAT_ZONAGE_SOURCE).map((v) => `zonage.${v}`),
    ]
    expect([...vues].sort()).toEqual(attendues.sort())
    // L'ordre de jeu : la vue des unités relit `zonage.source_zone`, posée avant elle.
    expect(vues.indexOf('zonage.source_zone')).toBeLessThan(vues.indexOf('sensi.source_unites'))
    expect(codeSql(texte)).toMatch(/^CREATE SCHEMA IF NOT EXISTS zonage;$/m)
    expect(codeSql(texte)).not.toMatch(/\bdiffusion\./)
  })

  it.each(Object.entries(ADAPTATEURS))('l’adaptateur %s ne crée qu’une table du contrat, celle des zones déclarées (story backlog-territoires-3)', (nom, texte) => {
    const tables = [...codeSql(texte).matchAll(/CREATE TABLE IF NOT EXISTS (\S+) \(/g)].map((m) => m[1])
    // `sensi.source_mdv` : registre des sources de l'adaptateur `mdv` (story 8, D8-2).
    expect(tables.sort()).toEqual(nom === 'mdv' ? ['sensi.source_mdv', 'zonage.zone_declaree'] : ['zonage.zone_declaree'])
    const code = codeSql(texte)
    expect(code.indexOf('CREATE TABLE IF NOT EXISTS zonage.zone_declaree')).toBeLessThan(code.indexOf('CREATE OR REPLACE VIEW zonage.source_zone AS'))
  })

  it.each(Object.entries(ADAPTATEURS))('l’adaptateur %s ne lit l’horloge que pour inscrire une source au registre', (nom, texte) => {
    const lignes = codeSql(texte)
      .split('\n')
      .filter((l) => /\b(now\s*\(|current_date\b|current_timestamp\b|clock_timestamp\s*\(|localtimestamp\b)/i.test(l))
    // Seule exception nommée : `inscrite_le`, date d'inscription d'une source au registre `mdv`.
    expect(lignes.filter((l) => !/AS inscrite_le\b/.test(l))).toEqual([])
    expect(lignes.length).toBe(nom === 'mdv' ? 1 : 0)
  })

  it('le niveau se lit par le mnémonique de son type, jamais par un identifiant', () => {
    expect(adaptateurWeb).toMatch(/bt\.mnemonique IN \('SENSIBILITE', 'STATUT_OBS', 'STATUT_VALID'\)/)
    for (const texte of [sql, adaptateurWeb, adaptateurMdv]) expect(codeSql(texte)).not.toMatch(/id_nomenclature\w*\s*=\s*\d/)
  })
})

describe('story 8 : l’adaptateur mdv tient ses décisions', () => {
  const code = codeSql(adaptateurMdv)

  it('chaque colonne du contrat de source_obs est nommée, dans l’ordre', () => {
    const vue = code.slice(code.indexOf('CREATE OR REPLACE VIEW sensi.source_obs AS'), code.indexOf('FROM mdv.observation o\n  LEFT JOIN'))
    // Nom d'une colonne : son alias, sinon la colonne qualifiée (`r.id_source`).
    const noms = [...vue.matchAll(/(?: AS |^\s*(?:SELECT )?\w+\.)(\w+),?\s*$/gm)].map((m) => m[1])
    expect(noms).toEqual(CONTRAT_ADAPTATEUR.source_obs.map(([c]) => c))
  })

  it('D8-2 et D8-3 : registre par source, jamais renuméroté, jointure externe', () => {
    expect(code).toMatch(/CREATE TABLE IF NOT EXISTS sensi\.source_mdv/)
    expect(code).toMatch(/ON CONFLICT \(source\) DO NOTHING/)
    expect(code).toMatch(/LEFT JOIN sensi\.source_mdv r ON r\.source = o\.source/)
    expect(code).not.toMatch(/dense_rank|row_number/i)
  })

  it('D8-5 : la vue écrit exactement l’expression de l’index (sinon il ne sert pas)', () => {
    expect(code).toContain('ON mdv.ref_geo USING gist (ST_Transform(geom, 2154))')
    // `zonage.source_zone` porte l'expression ; `sensi.source_unites` la relit sans la recalculer.
    const debut = code.indexOf('CREATE OR REPLACE VIEW zonage.source_zone AS')
    expect(code.slice(debut, code.indexOf(';', debut))).toContain('ST_Transform(a.geom, 2154) AS geom')
    const unites = code.slice(code.indexOf('CREATE OR REPLACE VIEW sensi.source_unites AS'))
    expect(unites.slice(0, unites.indexOf(';'))).toMatch(/FROM zonage\.source_zone z\s*$/)
    expect(code.match(/ST_Transform\(\w*\.?geom, (\d+)\)/g)!.every((m) => m.endsWith('2154)'))).toBe(true)
  })

  it('D8-6 : is_sensitive renseigne un niveau sans code ; D8-7 : aucun identifiant SINP fabriqué', () => {
    expect(code).toMatch(/COALESCE\(o\.is_sensitive, false\) AS niveau_source_renseigne/)
    expect(code).toMatch(/NULL::text AS niveau_source/)
    expect(code).toMatch(/NULL::uuid AS unique_id_sinp/)
  })
})
