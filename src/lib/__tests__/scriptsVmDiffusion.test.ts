// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE G3 DU CADRAGE : les scripts de VM lisent la couche de diffusion, jamais la source
 * (story `backlog-sensibilite-4`, AC10 ; cadrage `backlog-diffusion-especes-sensibles.md` §11).
 *
 * Une VM qui relirait `gn_synthese` publierait une observation sensible au grain de sa zone, et
 * une observation non diffusée dans ses totaux : rien ne casserait, les chiffres seraient
 * simplement faux, et une espèce protégée serait localisée. Seule la couche
 * (`scripts/sensibilite/couche_diffusion.sql`) lit la source.
 *
 * ⛔ Pas de garde creuse (D-R16) : la liste des scripts vérifiés est découverte dans `scripts/`,
 * non vide, et égale à l'ensemble de la bascule (`ENSEMBLE_BASCULE`). Un script de VM ajouté
 * demain entre dans la garde, ou la fait rougir.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { TERRITOIRE_CONFIG, TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import { TYPES_CATALOGUE } from '@/lib/zonage/contratZonage'
import { ENSEMBLE_BASCULE } from '../../../scripts/vms/bascule'

const SCRIPTS = path.join(__dirname, '..', '..', '..', 'scripts')

/** SQL exécutable : commentaires `--` et méta-commandes `psql` retirés (même règle que comptageSqlCablage). */
function sqlExecutable(sql: string): string {
  return sql
    .split('\n')
    .filter((l) => !/^\s*\\/.test(l))
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n')
}

/** Les scripts de VM présents : `create_web_mv*.sql` et le repli espèce. */
function scriptsDeVm(): string[] {
  return fs
    .readdirSync(SCRIPTS)
    .filter((f) => /^create_web_mv.*\.sql$/.test(f) || f === 'create_web_taxref_species_map.sql')
    .sort()
}
const executable = (f: string) => sqlExecutable(fs.readFileSync(path.join(SCRIPTS, f), 'utf8'))

/**
 * Ce qu'aucun script de VM ne nomme, hors commentaires. `zonage.` : une VM lira le zonage publié
 * (`diffusion.zonage_*`), jamais la fabrication (story `backlog-territoires-1`, D1-1).
 */
export const INTERDITS_VM = [
  /\bgn_synthese\b/i,
  /\bcor_area_synthese\b/i,
  /\bref_nomenclatures\b/i,
  /\bsensi\./i,
  /\bdiffusion\.unite_zone\b/i,
  /\bzonage\./i,
]

/** Les scripts qui lisent des observations : les six zonales et les deux temporelles, plus le calendrier et l'accueil. */
const LECTEURS_DE_LA_COUCHE = [
  'create_web_mv.sql',
  'create_web_mv_znieff.sql',
  'create_web_mv_ens.sql',
  'create_web_mv_protection.sql',
  'create_web_mv_epci.sql',
  'create_web_mv_mailles.sql',
  'create_web_mv_zonage.sql',
  'create_web_mv_espece_temporel.sql',
  'create_web_mv_taxon_temporel_distinct.sql',
  'create_web_mv_calendrier_densite.sql',
  'create_web_mv_home_aggregates.sql',
]

describe('G3 : les scripts de VM lisent la couche, jamais la source', () => {
  const presents = scriptsDeVm()

  it('la liste vérifiée est non vide et égale aux scripts présents (pas de garde creuse)', () => {
    expect(presents.length).toBeGreaterThanOrEqual(16)
    expect(presents).toEqual(ENSEMBLE_BASCULE.map((e) => e.script).sort())
  })

  it.each(scriptsDeVm())('%s ne nomme ni gn_synthese, ni cor_area_synthese, ni ref_nomenclatures, ni sensi, ni zonage', (f) => {
    const sql = executable(f)
    for (const motif of INTERDITS_VM) expect(sql, `${f} : ${motif}`).not.toMatch(motif)
  })

  it.each(LECTEURS_DE_LA_COUCHE)('%s lit obs_zone_publique ou obs_diffusion', (f) => {
    expect(executable(f)).toMatch(/\bdiffusion\.(obs_zone_publique|obs_diffusion)\b/)
  })

  it('chaque type de TERRITOIRE_ORDER : sa VM lit obs_zone_publique et filtre son type de zone', () => {
    const scriptDe = (vm: string) => ENSEMBLE_BASCULE.find((e) => e.vms.some((v) => vm.endsWith(`.${v}`)))?.script
    for (const type of TERRITOIRE_ORDER) {
      const config = TERRITOIRE_CONFIG[type]!
      const script = scriptDe(config.vm)
      expect(script, type).toBeDefined()
      const sql = executable(script!)
      expect(sql, type).toMatch(/FROM diffusion\.obs_zone_publique z/)
      expect(sql, type).toMatch(new RegExp(`z\\.zone_type_code (=|IN \\([^)]*)\\s*'${config.areaTypeCode}'`))
      // Contenance : le grain `departement` n'entre dans aucune VM zonale.
      expect(sql, type).toMatch(/z\.sensi_grain <> 'departement'/)
    }
  })

  it('chaque type de TERRITOIRE_ORDER est publié par la couche (`sensi.type_zone_publie`)', () => {
    // Un type absent de cette liste : la couche ne publie aucun rattachement vers lui, sa VM sort
    // VIDE, la sonde de bascule passe (zéro couple, zéro somme) et /api/health aussi (joignabilité).
    // Rien ne le dirait : ce test le dit.
    const couche = fs.readFileSync(path.join(SCRIPTS, 'sensibilite', 'couche_diffusion.sql'), 'utf8')
    const bloc = couche.slice(couche.indexOf('INSERT INTO sensi.type_zone_publie'), couche.indexOf('ON CONFLICT', couche.indexOf('INSERT INTO sensi.type_zone_publie')))
    const publies = [...bloc.matchAll(/\('(\w+)'\)/g)].map((m) => m[1])
    expect(publies.length).toBeGreaterThanOrEqual(7)
    for (const type of TERRITOIRE_ORDER) expect(publies, type).toContain(TERRITOIRE_CONFIG[type]!.areaTypeCode)
  })

  it('chaque type du catalogue est publié par la couche (`sensi.type_zone_publie`), sinon publier() refuse la construction', () => {
    const couche = fs.readFileSync(path.join(SCRIPTS, 'sensibilite', 'couche_diffusion.sql'), 'utf8')
    const bloc = couche.slice(couche.indexOf('INSERT INTO sensi.type_zone_publie'), couche.indexOf('ON CONFLICT', couche.indexOf('INSERT INTO sensi.type_zone_publie')))
    const publies = [...bloc.matchAll(/\('(\w+)'\)/g)].map((m) => m[1])
    for (const t of TYPES_CATALOGUE) expect(publies, t.code_source).toContain(t.code_source)
  })

  it('les statuts se lisent par leur code et tolèrent le NULL (un `<>` nu viderait la VM)', () => {
    for (const f of LECTEURS_DE_LA_COUCHE.filter((x) => x !== 'create_web_mv_calendrier_densite.sql')) {
      const sql = executable(f)
      expect(sql, f).toMatch(/\(\w\.statut_observation IS NULL OR \w\.statut_observation <> 'No'\)/)
      expect(sql, f).toMatch(/\(\w\.statut_validation IS NULL OR \w\.statut_validation NOT IN \('3', '4', '5'\)\)/)
    }
  })

  it('anti-tautologie : chaque interdit voit la faute qu’il interdit, et pas un commentaire', () => {
    expect(sqlExecutable('SELECT 1 FROM gn_synthese.synthese s')).toMatch(INTERDITS_VM[0])
    expect(sqlExecutable('-- lit gn_synthese\nSELECT 1')).not.toMatch(INTERDITS_VM[0])
    expect(sqlExecutable('SELECT 1 FROM sensi.obs_sensibilite')).toMatch(INTERDITS_VM[3])
    expect(sqlExecutable('JOIN diffusion.unite_zone u')).toMatch(INTERDITS_VM[4])
  })
})

describe('AC8 : `SET jit = off` en tête de chaque script de VM, aucun statement_timeout ajouté', () => {
  it.each(scriptsDeVm())('%s', (f) => {
    expect(executable(f)).toMatch(/^SET jit = off;$/m)
  })

  it('statement_timeout reste un réglage des seuls scripts qui l’avaient déjà (D-A4-2)', () => {
    const avec = scriptsDeVm().filter((f) => /^SET statement_timeout/m.test(executable(f)))
    expect(avec).toEqual([
      'create_web_mv_espece_temporel.sql',
      'create_web_mv_especes_catalogue.sql',
      'create_web_mv_home_aggregates.sql',
      'create_web_mv_taxon_especes.sql',
      'create_web_mv_taxon_rangs.sql',
      'create_web_mv_taxon_temporel_distinct.sql',
      // Story backlog-territoires-4 : se joue aussi seul, et construit une grille fine (M5).
      'create_web_mv_zonage.sql',
    ])
  })
})

describe('geom_simplified ne publie que les zones qui portent des données (2026-10-12)', () => {
  // Pur ref_geo, elle a fait afficher sur biodivhdf (code d'avant la story 4) toutes les communes
  // du référentiel, hors du territoire compris. Chaque type lit sa VM zonale, construite avant elle.
  it('chaque type de TERRITOIRE_ORDER est filtré par sa VM zonale', () => {
    const sql = executable('create_web_mv_geom_simplified.sql')
    for (const type of TERRITOIRE_ORDER) {
      const config = TERRITOIRE_CONFIG[type]
      expect(sql, `${type} : ${config.vm}`).toMatch(new RegExp(`FROM ${config.vm.replace('.', '\\.')}\\b[^)]*\\.${config.codeCol} = a\\.area_code`))
    }
  })
})

/**
 * La VM générique (story `backlog-territoires-4-vm-generique`, AC1, D4-1 à D4-4) : elle lit la
 * couche et le zonage publié, jamais la fabrication ni le référentiel de la source.
 */
describe('la VM générique observatoire_zonage', () => {
  const sql = executable('create_web_mv_zonage.sql')

  it('ne nomme pas ref_geo : le libellé vient du contrat (D4-4)', () => {
    expect(sql).not.toMatch(/\bref_geo\b/i)
    // Par la clé seule (mesure herpéto du 2026-10-15) : par (code_source, code), le plan devient
    // quadratique sur une grille fine.
    expect(sql).toMatch(/JOIN diffusion\.zonage_zone zz\s+ON\s+zz\.id_zone = z\.zone_id_area\s*\n\s*\n/)
    expect(sql).not.toMatch(/zz\.code_source = z\.zone_type_code/)
  })

  it('ne lit de diffusion que obs_zone_publique et les trois objets du zonage publié', () => {
    const lus = new Set([...sql.matchAll(/\bdiffusion\.(\w+)/g)].map((m) => m[1]))
    expect([...lus].sort()).toEqual(['obs_zone_publique', 'zonage_couverture', 'zonage_type', 'zonage_zone'])
  })

  it('discriminant = id_type, jamais le code source ; emprise exclue ; cd_ref_sp sans COALESCE', () => {
    expect(sql).toMatch(/tc\.id_type\s+AS type_zone/)
    expect(sql).toMatch(/t\.famille <> 'instance'/)
    expect(sql).toMatch(/m\.cd_ref_sp\s+AS cd_ref_sp/)
    expect(sql).not.toMatch(/COALESCE\([^)]*cd_ref_sp/)
    expect(sql).toMatch(/z\.sensi_grain <> 'departement'/)
  })

  it('les colonnes de la VM, dans l’ordre de D4-1', () => {
    const corps = sql.slice(sql.indexOf('\nSELECT\n', sql.indexOf('types_construits AS')), sql.indexOf('FROM diffusion.obs_zone_publique z'))
    const alias = [...corps.matchAll(/\bAS (\w+)\s*(?:,|$)/gm)].map((m) => m[1])
    expect(alias).toEqual([
      'type_zone', 'code_zone', 'nom_zone', 'an_obs', 'mois_obs', 'cd_ref', 'cd_ref_sp', 'nom_valide', 'nom_complet',
      'nom_vern', 'group1_inpn', 'group2_inpn', 'ordre', 'famille', 'classe', 'phylum', 'regne', 'nb_obs',
      'nb_obs_diluees', 'nb_obs_signalees', 'grain_dilue', 'grains_signales',
    ])
  })

  it('index préfixés idx_ozg_ (idx_oz_ est celui des ZNIEFF), ANALYZE final', () => {
    const index = [...sql.matchAll(/CREATE (?:UNIQUE )?INDEX (\w+)/g)].map((m) => m[1])
    expect(index).toEqual(['idx_ozg_pk', 'idx_ozg_type_cd_ref', 'idx_ozg_type_group1'])
    expect(executable('create_web_mv_znieff.sql')).toMatch(/CREATE UNIQUE INDEX idx_oz_pk\b/)
    expect(sql.trim()).toMatch(/ANALYZE web\.observatoire_zonage;$/)
  })
})

/**
 * Le bloc `zonage-historiques` (D4-2) : la liste des types que la VM générique ne construit pas.
 * Recopié dans chaque lecteur des types construits (la VM, l'accueil, la sonde), il doit égaler
 * `TERRITOIRE_ORDER` partout : un type historique qui en sortirait serait servi deux fois, un type
 * générique qui y entrerait ne serait jamais construit. Les fichiers qui le portent sont découverts.
 */
describe('le bloc zonage-historiques égale TERRITOIRE_ORDER', () => {
  const DEBUT = '-- zonage-historiques:debut'
  const FIN = '-- zonage-historiques:fin'
  const blocs = (texte: string) => {
    const out: string[][] = []
    let i = texte.indexOf(DEBUT)
    while (i >= 0) {
      const j = texte.indexOf(FIN, i)
      out.push([...texte.slice(i + DEBUT.length, j).matchAll(/'([^']+)'/g)].map((m) => m[1]))
      i = texte.indexOf(DEBUT, j)
    }
    return out
  }
  const porteurs = [...fs.readdirSync(SCRIPTS).filter((f) => f.endsWith('.sql'))]
    .filter((f) => fs.readFileSync(path.join(SCRIPTS, f), 'utf8').includes(DEBUT))
    .sort()

  it('les fichiers qui le portent : la VM, l’accueil, la sonde de bascule', () => {
    expect(porteurs).toEqual(['create_web_mv_home_aggregates.sql', 'create_web_mv_zonage.sql', 'refresh_all_web_mv.sql'])
  })

  it.each(porteurs)('%s : chaque bloc égale TERRITOIRE_ORDER', (f) => {
    const b = blocs(fs.readFileSync(path.join(SCRIPTS, f), 'utf8'))
    expect(b.length).toBeGreaterThan(0)
    for (const liste of b) expect(liste).toEqual(TERRITOIRE_ORDER)
  })
})
