// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sensibilite-5b` (AC6, C7) : GARDE STATIQUE des sommes de `nb_obs` dans `src/`.
 *
 * INV-013 (énoncé canonique: docs/invariants/README.md)
 *
 * Une observation diluée apparaît dans TOUTES les zones qui partagent une surface avec son unité
 * de diffusion. Sommer `nb_obs` de plusieurs zones la compte donc une fois par zone : le total
 * servi gonfle, sans erreur ni log. Les totaux multi-zones se comptent sur la couche, en
 * observations distinctes (`total_obs_distinct`, `nb_obs_distinct`, INV-009 pour le mécanisme).
 *
 * ⛔ ELLE NE JUGE PAS LE SQL, ELLE INTERDIT LE SILENCE (patron `comptageSqlCablage.test.ts`). Le
 * `GROUP BY` n'est jamais parsé par regex : chaque site `SUM(nb_obs)` / `SUM(x.nb_obs)` de `src/`
 * (hors commentaires, hors tests) porte une classe DÉCLARÉE À LA MAIN par quelqu'un qui a lu sa
 * requête, et le nombre de sites de sa déclaration englobante. Un site nouveau, ou un site de plus
 * dans une déclaration déjà classée, rougit tant qu'il n'est pas classé. Un verdict mal déclaré
 * passe la garde : c'est la revue qui le voit (même limite que `comptageSqlCablage`).
 *
 * Classes :
 *   - `zone_unique` : la somme est bornée à UNE zone (`WHERE code = $1` ou `GROUP BY` zone) ;
 *   - `axe_non_zonal` : la somme parcourt un axe sans zone (jour, taxon), sur une VM sans zone ;
 *   - `lieux_multiples_q3` : plusieurs lieux choisis (`= ANY`), décision Q3 option A du
 *     2026-10-01, mention à l'écran (INV-009) ; le gonflement est mesuré, pas changé (C7) ;
 *   - `repli_42p01` : repli VM → VM sur `observatoire_commune` quand la VM distincte manque
 *     (INV-005) ; ne se déclenche qu'en l'absence des VMs temporelles ;
 *   - `residu_saisonnalite` : saisonnalité par groupe de la fiche taxon, « résidu assumé » ;
 *   - `exempt` : la somme n'est pas un total affiché (tri, ETag, garde de seuil), raison écrite.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE_SRC = path.join(__dirname, '..', '..')
const RACINE_DEPOT = path.join(RACINE_SRC, '..')

type Classe = 'zone_unique' | 'axe_non_zonal' | 'lieux_multiples_q3' | 'repli_42p01' | 'residu_saisonnalite' | `exempt: ${string}`

interface Site {
  readonly classe: Classe
  /** Nombre de sites `SUM(nb_obs)` dans la déclaration (une seconde somme dans la même requête compte). */
  readonly n: number
}

/**
 * ⛔ L'INVENTAIRE : fichier → déclaration de premier niveau qui porte la somme → classe et nombre
 * de sites. Écrit à la main le 2026-10-10 en lisant chaque requête.
 */
export const INVENTAIRE: Readonly<Record<string, Readonly<Record<string, Site>>>> = {
  'src/app/api/choropleth/suggestions/route.ts': {
    SOMME_OBS_AVANT_LOT: { classe: 'exempt: tri des suggestions par volume, aucun total affiché', n: 1 },
  },
  'src/app/api/especes/[cd_ref]/stats/route.ts': {
    fetchEspeceKpiFroid: { classe: 'repli_42p01', n: 1 },
    GET: { classe: 'lieux_multiples_q3', n: 1 },
  },
  'src/app/api/especes/catalogue/route.ts': { CATALOGUE_FALLBACK_SQL: { classe: 'repli_42p01', n: 1 } },
  'src/app/api/taxons/[rang]/[cd_ref]/enfants/route.ts': { buildFallbackSql: { classe: 'repli_42p01', n: 1 } },
  'src/app/api/territoires/badge/route.ts': { GET: { classe: 'zone_unique', n: 2 } },
  'src/app/api/territoires/choropleth/route.ts': { GET: { classe: 'zone_unique', n: 1 } },
  'src/app/api/territoires/geodata/route.ts': { GET: { classe: 'zone_unique', n: 2 } },
  // Story backlog-sensibilite-7 : les deux requêtes jumelles des espèces n'en font plus qu'une (4 → 3).
  'src/app/api/territoires/gpkg/route.ts': { GET: { classe: 'zone_unique', n: 3 } },
  'src/app/api/territoires/pheno/route.ts': { GET: { classe: 'zone_unique', n: 1 } },
  'src/app/api/territoires/pheno-annuel/route.ts': {
    GET: { classe: 'exempt: route sans appelant dans le client (aucun total servi à un écran)', n: 1 },
  },
  'src/app/api/territoires/synthese/route.ts': { GET: { classe: 'zone_unique', n: 1 } },
  // Story backlog-sensibilite-7 : `grain_diffusion` d'une lecture de VM bornée à UNE zone (`gpkg`).
  'src/lib/sensibilite/dilution.ts': { SQL_GRAIN_DIFFUSION_VM: { classe: 'zone_unique', n: 1 } },
  'src/lib/fiches/comptageObsDistinctes.ts': {
    buildEspeceKpiObsDistinctesSql: { classe: 'repli_42p01', n: 1 },
    kpiFiltreSql: { classe: 'repli_42p01', n: 1 },
    buildLignesZoneParCdRefSql: { classe: 'lieux_multiples_q3', n: 1 },
    buildSurcoucheLieuxSql: { classe: 'lieux_multiples_q3', n: 2 },
  },
  'src/lib/fiches/observationsFiltrablesQuery.ts': {
    buildObservationsFiltrablesAggQuery: { classe: 'zone_unique', n: 2 },
    buildObservationsFiltrablesGardeQuery: { classe: 'exempt: garde de seuil et ETag, jamais affichée', n: 1 },
  },
  'src/lib/fiches/territoiresQuery.ts': { buildTerritoiresAggQuery: { classe: 'zone_unique', n: 2 } },
  'src/lib/homeCommuneStatsQuery.ts': { buildHomeCommuneStatsSql: { classe: 'zone_unique', n: 1 } },
  'src/lib/ingestCatalog.ts': { buildCatalogFallbackSql: { classe: 'exempt: ORDER BY, tri du repli d’ingestion', n: 1 } },
  'src/lib/perimetreRegnes.ts': { getRegnesPresents: { classe: 'repli_42p01', n: 1 } },
  'src/lib/taxonStatsQueries.ts': {
    buildTaxonKpiSql: { classe: 'lieux_multiples_q3', n: 1 },
    buildTaxonAnnuelFromEspecesSql: { classe: 'exempt: variante …FromEspeces sans appelant runtime', n: 1 },
    buildTaxonStructureFromEspecesSql: { classe: 'exempt: variante …FromEspeces sans appelant runtime', n: 1 },
    buildTaxonStatutsCubeFromEspecesSql: { classe: 'exempt: variante …FromEspeces sans appelant runtime', n: 1 },
    buildTaxonEspecesFromEspecesSql: { classe: 'exempt: variante …FromEspeces sans appelant runtime', n: 2 },
    buildTaxonAnnuelSql: { classe: 'lieux_multiples_q3', n: 1 },
    buildTaxonAnMoisSql: { classe: 'lieux_multiples_q3', n: 1 },
    buildJournalierDensiteVmSql: { classe: 'axe_non_zonal', n: 1 },
    buildJournalierBySetSql: { classe: 'axe_non_zonal', n: 1 },
    buildTaxonPhenoSql: { classe: 'lieux_multiples_q3', n: 1 },
    buildTaxonEspecesSql: { classe: 'repli_42p01', n: 2 },
    buildTaxonStatutsCubeObsSql: { classe: 'repli_42p01', n: 1 },
    buildTaxonMaillesSql: { classe: 'zone_unique', n: 1 },
    buildTaxonMaillesGpkgSql: { classe: 'zone_unique', n: 1 },
    buildTaxonStructureSql: { classe: 'repli_42p01', n: 1 },
    buildTaxonSaisonnaliteGroupeSql: { classe: 'residu_saisonnalite', n: 1 },
  },
}

const SOMME = /\bSUM\s*\(\s*(?:\w+\.)?nb_obs\s*\)/gi
/** Déclaration de premier niveau (colonne 0) : fonction, constante ou variable de module. */
const DECLARATION = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+(\w+)|^(?:export\s+)?(?:const|let)\s+(\w+)/

/** Pur : les sommes d'une source, par déclaration de premier niveau, commentaires exclus. */
export function sommesParDeclaration(source: string): Record<string, number> {
  const out: Record<string, number> = {}
  let decl = '(module)'
  for (const ligne of stripComments(source).split('\n')) {
    const m = DECLARATION.exec(ligne)
    if (m) decl = m[1] ?? m[2]
    const n = (ligne.match(SOMME) ?? []).length
    if (n) out[decl] = (out[decl] ?? 0) + n
  }
  return out
}

/** Pur : les écarts entre un relevé et l'inventaire (sites non classés, comptes, orphelins). */
export function ecarts(releve: Record<string, Record<string, number>>, inventaire: typeof INVENTAIRE): string[] {
  const out: string[] = []
  for (const [f, decls] of Object.entries(releve)) {
    for (const [d, n] of Object.entries(decls)) {
      const s = inventaire[f]?.[d]
      if (!s) out.push(`${f} › ${d} : ${n} somme(s) de nb_obs non classée(s)`)
      else if (s.n !== n) out.push(`${f} › ${d} : ${n} somme(s), ${s.n} classée(s) (${s.classe})`)
    }
  }
  for (const [f, decls] of Object.entries(inventaire)) {
    for (const d of Object.keys(decls)) {
      if (!releve[f]?.[d]) out.push(`${f} › ${d} : classé, mais aucune somme relevée (retirer la ligne)`)
    }
  }
  return out
}

function fichiers(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== '__tests__' && e.name !== '__mocks__' && e.name !== 'node_modules') fichiers(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

function releveDepot(): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {}
  for (const abs of fichiers(RACINE_SRC)) {
    const s = sommesParDeclaration(fs.readFileSync(abs, 'utf8'))
    if (Object.keys(s).length) out[path.relative(RACINE_DEPOT, abs).split(path.sep).join('/')] = s
  }
  return out
}

describe('backlog-sensibilite-5b (AC6, INV-013) : chaque somme de nb_obs de src/ est classée', () => {
  const releve = releveDepot()

  it('aucune somme non classée, aucun compte divergent, aucun classement orphelin', () => {
    const e = ecarts(releve, INVENTAIRE)
    expect(
      e,
      `${e.join('\n')}\n→ un total qui franchit les zones se compte sur la couche (observations distinctes, INV-013) ; ` +
        'sinon classer le site dans INVENTAIRE, avec sa raison s’il est exempt.',
    ).toEqual([])
  })

  it('une exemption porte une raison écrite', () => {
    for (const decls of Object.values(INVENTAIRE)) {
      for (const s of Object.values(decls)) {
        if (s.classe.startsWith('exempt')) expect(s.classe).toMatch(/^exempt: \S.{9,}/)
      }
    }
  })

  it('non-vacuité : le relevé voit au moins 40 sommes, dans au moins 15 fichiers', () => {
    const total = Object.values(releve).flatMap((d) => Object.values(d)).reduce((a, b) => a + b, 0)
    expect(total).toBeGreaterThanOrEqual(40)
    expect(Object.keys(releve).length).toBeGreaterThanOrEqual(15)
  })
})

describe('backlog-sensibilite-5b (AC6) : ANTI-TAUTOLOGIE sur sources forgées', () => {
  it('le détecteur voit `SUM(nb_obs)` et `SUM(z.nb_obs)`, ignore la prose', () => {
    const src = [
      '// SUM(nb_obs) en commentaire',
      'export function totalZones() {',
      '  return `SELECT SUM(nb_obs) FROM v`',
      '}',
      'export const LIEUX = `SELECT SUM( z.nb_obs ) FROM v z`',
      '/* SUM(x.nb_obs) */',
    ].join('\n')
    expect(sommesParDeclaration(src)).toEqual({ totalZones: 1, LIEUX: 1 })
  })

  it('une somme neuve non classée rougit', () => {
    const releve = { 'src/lib/neuf.ts': { totalAccueil: 1 } }
    expect(ecarts(releve, {})).toEqual(['src/lib/neuf.ts › totalAccueil : 1 somme(s) de nb_obs non classée(s)'])
  })

  it('une somme de plus dans une déclaration classée rougit', () => {
    const inv = { 'src/a.ts': { GET: { classe: 'zone_unique' as const, n: 1 } } }
    expect(ecarts({ 'src/a.ts': { GET: 2 } }, inv)).toEqual(['src/a.ts › GET : 2 somme(s), 1 classée(s) (zone_unique)'])
  })

  it('un classement sans somme relevée rougit (l’inventaire ne garde pas d’orphelin)', () => {
    const inv = { 'src/a.ts': { GET: { classe: 'zone_unique' as const, n: 1 } } }
    expect(ecarts({}, inv)).toEqual(['src/a.ts › GET : classé, mais aucune somme relevée (retirer la ligne)'])
  })
})
