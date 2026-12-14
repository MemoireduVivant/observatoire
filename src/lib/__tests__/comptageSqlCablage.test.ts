// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE STATIQUE ÉLARGIE — « un COUNT(DISTINCT) ne se somme que sur un grain qui partitionne les
 * observations » (story `backlog-comptage-especes-1-lot-comptage`, D7, AC21, AC28, AC31, AC33).
 *
 * `comptageZoneCablage.test.ts` garde `src/**` (le symbole `nb_obs_distinct` ne vit qu'au point de
 * passage). Celle-ci garde `scripts/**.sql` et le SCHÉMA, là où les trois défauts de ce lot sont nés :
 * un `SUM(nb_obs) GROUP BY cd_ref` qui franchissait la frontière de zone, écrit quatre fois, dans
 * quatre fichiers, à quatre moments, sans que rien ne le regarde.
 *
 * ⛔ ELLE NE JUGE PAS LE SQL, ELLE INTERDIT LE SILENCE (cadrage D7). Le `GROUP BY` n'est jamais parsé
 * par regex (le SQL est multi-CTE, un regex rendrait des verdicts faux dans les deux sens) : le
 * verdict de chaque fichier est DÉCLARÉ À LA MAIN, une fois, par quelqu'un qui a lu son `GROUP BY`.
 * Ce que la garde exige, c'est que la déclaration existe, et qu'elle tienne ce qu'elle promet.
 *
 * Rideaux :
 *   R-SQL-1 — tout `scripts/**.sql` qui somme `nb_obs` porte un verdict (auto-découverte : un fichier
 *             NEUF rougit) ; et la table ne garde pas de verdict orphelin.
 *   R-SQL-2 — verdict `distinct` ⇒ le fichier porte une mesure distincte : `nb_obs_distinct`, ou
 *             un `COUNT(DISTINCT …id_synthese)` calculé sur place (`home_aggregates`).
 *   R-SQL-3 — verdict `exempt` ⇒ une raison écrite.
 *   R-SQL-4 — jamais `nb_obs_zone AS nb_obs` (ni dans `scripts/**`, ni dans `src/**`) : l'alias
 *             rendrait tout grep aveugle ; la traduction se fait une fois, au point de passage.
 *   R-SQL-5 — toute jointure sur `nom_taxon` dans un `create_web_mv_*.sql` porte la CTE de clé
 *             `cle_taxon` (D11 : les deux côtés produits par la même expression).
 * Plus : la garde de SCHÉMA (AC21), l'ORDRE du refresh (AC28, F4), et INV-005 (AC33).
 *
 * INV-009 (énoncé canonique: docs/invariants/README.md)
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'
import { COLONNES_VM_CATALOGUE_LUES, SCHEMA_ATTENDU_VMS } from '@/lib/especes/catalogueSql'
import { TERRITOIRE_CONFIG, TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import { ENSEMBLE_BASCULE, versionNew } from '../../../scripts/vms/bascule'

const RACINE = path.join(__dirname, '..', '..', '..')
const SCRIPTS = path.join(RACINE, 'scripts')
const lire = (rel: string) => fs.readFileSync(path.join(RACINE, rel), 'utf8')

/** Les trois VMs que le lot de comptage a basculées, avec leur script de création. */
const VMS_DU_LOT = [
  { vm: 'observatoire_especes_catalogue', script: 'create_web_mv_especes_catalogue.sql' },
  { vm: 'observatoire_taxon_rangs', script: 'create_web_mv_taxon_rangs.sql' },
  { vm: 'observatoire_taxon_especes', script: 'create_web_mv_taxon_especes.sql' },
] as const

/** SQL exécutable : commentaires `--` et méta-commandes `psql` retirés. */
export function sqlExecutable(sql: string): string {
  return sql
    .split('\n')
    .filter((l) => !/^\s*\\/.test(l))
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n')
}

const SUM_NB_OBS = /SUM\(\s*(?:\w+\.)?nb_obs\s*\)/i

type Verdict = 'zone' | 'distinct' | 'exempt'
/**
 * ⛔ LA TABLE DE VERDICTS — une ligne par fichier qui somme `nb_obs`, écrite par un humain qui a lu
 * le `GROUP BY`. `zone` : chaque somme est bornée à une zone (exacte). `distinct` : une somme
 * franchit la zone, elle est gardée comme compte de RATTACHEMENTS et la mesure servie est
 * `nb_obs_distinct`. `exempt` : la somme de rattachements est l'OBJET du script (contrôle).
 */
const VERDICTS = {
  'create_web_mv_especes_catalogue.sql': { verdict: 'distinct', raison: 'SUM(nb_obs) GROUP BY cd_ref franchit la zone : gardé en repli, la route sert nb_obs_sp / nb_obs_distinct.' },
  'create_web_mv_taxon_rangs.sql': { verdict: 'distinct', raison: 'SUM par rang franchit la zone : nb_obs_distinct servi par la fiche, nb_obs en repli.' },
  'create_web_mv_taxon_especes.sql': { verdict: 'distinct', raison: 'SUM par (rang, cd_ref, an) franchit la zone : le chemin froid sert nb_obs_distinct (D8).' },
  'create_web_mv_home_aggregates.sql': { verdict: 'distinct', raison: 'home_global_stats sert total_obs_distinct pour le total national ; territoire_stats_summary est borné par GROUP BY zone.' },
  'create_web_mv_home_commune_stats.sql': { verdict: 'zone', raison: 'GROUP BY insee : une commune, une somme exacte.' },
  'import-gbif/sql/A4-40-parite.sql': { verdict: 'exempt', raison: 'Contrôle de parité : la somme de rattachements y est comparée aux paires (obs × zone), c’est son objet.' },
  'refresh_all_web_mv.sql': { verdict: 'exempt', raison: 'Bloc généré : copie des scripts de création déjà jugés ci-dessus (garde basculeVmsCablage). Sa sonde somme nb_obs par type pour le comparer aux couples (observation × zone) de la couche : c’est son objet.' },
} as const satisfies Record<string, { verdict: Verdict; raison: string }>

function sqlDeScripts(dir = SCRIPTS, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) sqlDeScripts(p, acc)
    else if (e.name.endsWith('.sql')) acc.push(path.relative(SCRIPTS, p).split(path.sep).join('/'))
  }
  return acc
}

/** Les fichiers qui somment `nb_obs`, selon le SQL exécutable. */
export function sommeurs(fichiers: Record<string, string>): string[] {
  return Object.entries(fichiers).filter(([, sql]) => SUM_NB_OBS.test(sqlExecutable(sql))).map(([f]) => f).sort()
}

const MESURE_DISTINCTE = /nb_obs_distinct|COUNT\(\s*DISTINCT\s+(?:\w+\.)?id_synthese\s*\)/i
const ALIAS_ZONE = /nb_obs_zone\s+AS\s+nb_obs\b/i
const JOINTURE_NOM_TAXON = /\bON\b[^;]*?\bnom_taxon\s*=/i

describe('R-SQL-1 à R-SQL-5 — les sommes de nb_obs dans scripts/**', () => {
  const tous = Object.fromEntries(sqlDeScripts().map((f) => [f, fs.readFileSync(path.join(SCRIPTS, f), 'utf8')]))

  it('R-SQL-1 — chaque fichier qui somme nb_obs porte un verdict, et la table n’a pas de verdict orphelin', () => {
    const trouves = sommeurs(tous)
    expect(trouves, 'Fichier neuf qui somme nb_obs : lire son GROUP BY, puis le déclarer dans VERDICTS.').toEqual(Object.keys(VERDICTS).sort())
  })

  it('R-SQL-2 — verdict `distinct` ⇒ le fichier porte une mesure distincte', () => {
    for (const [f, v] of Object.entries(VERDICTS)) {
      if (v.verdict === 'distinct') expect(sqlExecutable(tous[f]), f).toMatch(MESURE_DISTINCTE)
    }
  })

  it('R-SQL-3 — chaque verdict porte une raison écrite', () => {
    for (const [f, v] of Object.entries(VERDICTS)) expect(v.raison.length, f).toBeGreaterThan(20)
  })

  it('R-SQL-4 — jamais `nb_obs_zone AS nb_obs`, ni en SQL ni en TypeScript', () => {
    for (const [f, sql] of Object.entries(tous)) expect(sqlExecutable(sql), f).not.toMatch(ALIAS_ZONE)
    const src = path.join(RACINE, 'src')
    const fautifs: string[] = []
    const parcours = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name)
        if (e.isDirectory()) { if (e.name !== '__tests__' && e.name !== 'test') parcours(p) }
        else if (/\.tsx?$/.test(e.name) && ALIAS_ZONE.test(stripComments(fs.readFileSync(p, 'utf8')))) fautifs.push(p)
      }
    }
    parcours(src)
    expect(fautifs).toEqual([])
  })

  it('R-SQL-5 — une jointure sur nom_taxon dans create_web_mv_*.sql porte la CTE de clé', () => {
    for (const [f, sql] of Object.entries(tous)) {
      if (!/^create_web_mv_.*\.sql$/.test(f)) continue
      const x = sqlExecutable(sql)
      if (JOINTURE_NOM_TAXON.test(x)) expect(x, `${f} joint sur nom_taxon sans CTE de clé (D11)`).toMatch(/\bcle_taxon\s+AS\s*\(/i)
    }
  })

  it('anti-tautologie : chaque rideau voit la faute qu’il interdit', () => {
    expect(sommeurs({ 'neuf.sql': 'SELECT cd_ref, SUM(nb_obs) FROM web.observatoire_commune GROUP BY cd_ref' })).toEqual(['neuf.sql'])
    expect(sommeurs({ 'commente.sql': '-- SUM(nb_obs) ici\nSELECT 1' })).toEqual([])
    expect(sommeurs({ 'echo.sql': "\\echo 'SUM(nb_obs)'\nSELECT 1" })).toEqual([])
    expect('SELECT nb_obs_zone AS nb_obs FROM t').toMatch(ALIAS_ZONE)
    const sansCle = 'SELECT * FROM a z LEFT JOIN b d ON d.rang = z.rang AND d.nom_taxon = z.nom_taxon'
    expect(JOINTURE_NOM_TAXON.test(sansCle) && !/\bcle_taxon\s+AS\s*\(/i.test(sansCle)).toBe(true)
  })
})

describe('AC21 — le schéma que le code lit est celui que les scripts produisent', () => {
  const catalogue = sqlExecutable(lire('scripts/create_web_mv_especes_catalogue.sql'))
  const selectFinal = catalogue.slice(catalogue.lastIndexOf('\nSELECT'), catalogue.indexOf('\nFROM base b'))

  it('chaque colonne lue par la route catalogue est produite par le SELECT final du script', () => {
    for (const col of COLONNES_VM_CATALOGUE_LUES) {
      expect(selectFinal, `colonne ${col}`).toMatch(new RegExp(`(\\b\\w+\\.${col}\\b|\\bAS\\s+${col}\\b)`))
    }
  })

  it('les VMs taxon produisent nb_obs_distinct', () => {
    for (const f of ['create_web_mv_taxon_rangs.sql', 'create_web_mv_taxon_especes.sql']) {
      expect(sqlExecutable(lire(`scripts/${f}`)), f).toMatch(/\.nb_obs_distinct\b|AS nb_obs_distinct\b/)
    }
  })

  it('l’assertion du refresh et /api/health vérifient EXACTEMENT les mêmes colonnes', () => {
    // L'assertion du refresh, qui reconstruit toutes les VMs, vérifie tout le schéma que
    // /api/health attend (zonales comprises depuis backlog-sensibilite-4).
    const refresh = lire('scripts/refresh_all_web_mv.sql')
    const bloc = refresh.slice(refresh.lastIndexOf('DO $assertion$'))
    const tuples = [...bloc.matchAll(/\('(\w+)',\s*'(\w+)'\)/g)].map((m) => `${m[1]}.${m[2]}`).sort()
    const attenduPlat = Object.entries(SCHEMA_ATTENDU_VMS).flatMap(([v, cs]) => cs.map((c) => `${v}.${c}`)).sort()
    expect(tuples).toEqual(attenduPlat)
  })
})

describe('AC24 — la bascule construit `_new` depuis le script de création LUI-MÊME', () => {
  for (const b of VMS_DU_LOT) {
    it(`${b.vm} : cible et index suffixés, REFRESH redondant et \\set retirés, rien d’autre renommé`, () => {
      const brut = lire(`scripts/${b.script}`)
      const { sql, index } = versionNew(brut, b.vm)
      expect(index.length).toBeGreaterThan(0)
      expect(sqlExecutable(sql)).toMatch(new RegExp(`CREATE MATERIALIZED VIEW web\\.${b.vm}_new AS`))
      expect(sqlExecutable(sql)).not.toMatch(new RegExp(`\\bweb\\.${b.vm}(?![A-Za-z0-9_])`))
      for (const i of index) expect(sql).toMatch(new RegExp(`\\b${i}_new\\b`))
      expect(sql).not.toMatch(/^\s*\\set/m)
      expect(sql).not.toMatch(new RegExp(`REFRESH MATERIALIZED VIEW web\\.${b.vm}_new;`))
      // L'assertion de build lit bien `_new` : elle échoue AVANT le RENAME.
      expect(sql).toMatch(new RegExp(`FROM web\\.${b.vm}_new`))
      // Les SOURCES ne sont jamais renommées.
      expect(sql).toMatch(/web\.observatoire_espece_temporel\b/)
    })
  }
})

describe('AC28 / F4 : l’ordre des constructions suit les dépendances du lot', () => {
  it('refresh_all_web_mv.sql : les VMs temporelles construites AVANT taxon_rangs, taxon_especes et le catalogue', () => {
    // Depuis la bascule (backlog-sensibilite-4), chaque VM est construite en `_new` dans l'ordre
    // d'ENSEMBLE_BASCULE ; le fichier porte ce bloc tel que généré (garde basculeVmsCablage).
    const x = sqlExecutable(lire('scripts/refresh_all_web_mv.sql'))
    const pos = (vm: string) => x.indexOf(`CREATE MATERIALIZED VIEW web.${vm}_new AS`)
    for (const vm of ['observatoire_espece_temporel', 'observatoire_taxon_rangs', 'observatoire_taxon_especes', 'observatoire_especes_catalogue']) {
      expect(pos(vm), vm).toBeGreaterThan(-1)
    }
    expect(pos('observatoire_espece_temporel')).toBeLessThan(pos('observatoire_taxon_rangs'))
    expect(pos('observatoire_espece_temporel')).toBeLessThan(pos('observatoire_taxon_especes'))
    expect(pos('observatoire_espece_temporel')).toBeLessThan(pos('observatoire_especes_catalogue'))
    expect(x).not.toMatch(/observatoire_taxon_temporel(_new)?\b(?!_distinct)/)
    const ordre = ENSEMBLE_BASCULE.flatMap((e) => e.vms)
    expect(ordre.indexOf('observatoire_espece_temporel')).toBeLessThan(ordre.indexOf('observatoire_taxon_rangs'))
  })

  it('import-gbif/vues.sh crée les VMs temporelles avant les trois agrégats, et plus la VM supprimée', () => {
    const v = lire('scripts/import-gbif/vues.sh')
    const pos = (f: string) => v.indexOf(`"${f}`)
    expect(pos('create_web_mv_espece_temporel.sql')).toBeLessThan(pos('create_web_mv_taxon_rangs.sql'))
    expect(pos('create_web_mv_espece_temporel.sql')).toBeLessThan(pos('create_web_mv_especes_catalogue.sql'))
    expect(v).not.toContain('"create_web_mv_taxon_temporel.sql')
  })
})

describe('AC33 / NR-8 — aucune VM de ce lot n’entre au health-check (INV-005)', () => {
  it('les types scorés restent les 7 VMs de territoire', () => {
    expect([...TERRITOIRE_ORDER].sort()).toEqual(['com', 'ens', 'epci', 'mailles', 'pnr', 'rnn', 'znieff'])
  })
  it('aucune VM du lot n’est la VM d’un type de territoire', () => {
    // Les VMs du LOT (la migration et ses deux VMs temporelles) ; les VMs zonales sont dans
    // SCHEMA_ATTENDU_VMS pour leur colonne nb_obs_diluees (backlog-sensibilite-4), pas dans le lot.
    const scorees = Object.values(TERRITOIRE_CONFIG).map((c) => c.vm)
    for (const v of [...VMS_DU_LOT.map((b) => b.vm), 'observatoire_espece_temporel', 'observatoire_taxon_temporel_distinct']) {
      expect(scorees.some((s) => s.endsWith(`.${v}`)), v).toBe(false)
    }
  })
})

describe('AC13 / T-a — chaque lecture de la route catalogue porte sa décision de comptage', () => {
  /** `pool.query` de la route, avec le marqueur `lecture-catalogue: <clé>` de la ligne précédente. */
  function lectures(source: string): { ligne: number; cle: string | null }[] {
    const lignes = source.split('\n')
    const out: { ligne: number; cle: string | null }[] = []
    lignes.forEach((l, i) => {
      if (!/\bpool\.query\b/.test(stripComments(l))) return
      const m = /\/\/\s*lecture-catalogue:\s*(\w+)/.exec(lignes[i - 1] ?? '')
      out.push({ ligne: i + 1, cle: m ? m[1] : null })
    })
    return out
  }
  const route = lire('src/app/api/especes/catalogue/route.ts')

  it('aucune lecture sans marqueur, aucun marqueur hors registre, aucune clé du registre sans lecture', async () => {
    const { DECISIONS_LECTURES_CATALOGUE } = await import('@/lib/especes/catalogueSql')
    const trouvees = lectures(route)
    expect(trouvees.length).toBeGreaterThan(0)
    expect(trouvees.filter((l) => l.cle === null).map((l) => l.ligne), 'pool.query sans « // lecture-catalogue: <clé> » sur la ligne précédente').toEqual([])
    const cles = new Set(trouvees.map((l) => l.cle))
    for (const c of cles) expect(Object.keys(DECISIONS_LECTURES_CATALOGUE), `clé ${c}`).toContain(c)
    for (const c of Object.keys(DECISIONS_LECTURES_CATALOGUE)) expect([...cles], `clé ${c} sans lecture`).toContain(c)
  })

  it('anti-tautologie : une 4ᵉ lecture sans marqueur est vue', () => {
    const faute = `// lecture-catalogue: live\nawait pool.query(A)\nconst x = 1\nawait pool.query(B)\n`
    expect(lectures(faute)).toEqual([{ ligne: 2, cle: 'live' }, { ligne: 4, cle: null }])
  })
})
