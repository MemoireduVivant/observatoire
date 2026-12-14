// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE DE LA VM DES CONTOURS PAR PALIER (story `backlog-contours-1-fabrication-paliers`).
 *
 * `scripts/create_web_mv_contours_paliers.sql` fabrique un jeu de contours par palier de zoom,
 * simplifiés en couverture là où la donnée forme un pavage. Son comportement contre un vrai
 * PostgreSQL (méthode, écart au pixel, défauts) est asserté par le script lui-même, à chaque
 * fabrication (D1-8), et mesuré sur herpéto (mesures/2026-10-20-contours-paliers-herpeto). Cette
 * garde tient, sans base, ce qu'une relecture du SQL ne verrait pas d'un coup d'œil : un palier ou
 * un `k` écrit deux fois, un type historique oublié, une fenêtre filtrée avant d'être calculée.
 */
import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { TERRITOIRE_CONFIG, TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import { ENSEMBLE_BASCULE, FICHIER_REFRESH } from '../bascule'
import { clesDeComptageSql } from '../../concordance/anneau1'

const SCRIPTS = path.resolve(__dirname, '../..')
const SCRIPT = 'create_web_mv_contours_paliers.sql'
const brut = fs.readFileSync(path.join(SCRIPTS, SCRIPT), 'utf8')
/** SQL exécutable : commentaires `--` et méta-commandes `psql` retirés. */
const sql = brut
  .split('\n')
  .filter((l) => !/^\s*\\/.test(l))
  .map((l) => l.replace(/--.*$/, ''))
  .join('\n')
const vue = sql.slice(sql.indexOf('CREATE MATERIALIZED VIEW web.contours_paliers AS'), sql.indexOf(';', sql.indexOf('CREATE MATERIALIZED VIEW web.contours_paliers AS')))
const assertion = sql.slice(sql.indexOf('DO $assertion_contours$'), sql.indexOf('$assertion_contours$;'))

describe('la VM contours_paliers', () => {
  it('jit coupé, aucun statement_timeout (garde AC8 de scriptsVmDiffusion), aucun REFRESH', () => {
    expect(sql).toMatch(/^SET jit = off;$/m)
    expect(sql).not.toMatch(/statement_timeout/)
    expect(sql).not.toMatch(/REFRESH MATERIALIZED VIEW/)
  })

  it('D1-3 : les paliers et k sont écrits une seule fois, en tête de la vue', () => {
    expect(sql.match(/generate_series\(/g)?.length).toBe(1)
    expect(vue.match(/78271\.517/g)?.length).toBe(1)
    const paliers = vue.match(/paliers AS \(\s*SELECT z::smallint AS palier, ([\d.]+) \* 78271\.517 \/ 2 \^ z AS tolerance\s+FROM generate_series\((\d+), (\d+)\) AS z\s*\)/)
    expect(paliers, 'CTE paliers au format attendu').not.toBeNull()
    expect(vue.indexOf('paliers AS (')).toBeLessThan(vue.indexOf('servis AS ('))
  })

  it('D1-2 : chaque type historique est servi si sa VM zonale a une ligne, toutes ses zones entrent', () => {
    for (const type of TERRITOIRE_ORDER) {
      const c = TERRITOIRE_CONFIG[type]!
      const lecture = c.typeVal
        ? new RegExp(`\\('${c.areaTypeCode}', EXISTS \\(SELECT 1 FROM ${c.vm.replace('.', '\\.')} WHERE type_zone = '${c.typeVal}'\\)\\)`)
        : new RegExp(`\\('${c.areaTypeCode}', EXISTS \\(SELECT 1 FROM ${c.vm.replace('.', '\\.')}\\)\\)`)
      expect(vue, type).toMatch(lecture)
    }
    // Toutes les zones du type, jamais seulement celles qui portent des données.
    expect(vue).not.toMatch(/area_code\s*=\s*a\.area_code|\.insee\s*=|code_zone\s*=/)
  })

  it('D1-2 : l’assertion relit la même règle, type historique par type historique', () => {
    for (const type of TERRITOIRE_ORDER) {
      const c = TERRITOIRE_CONFIG[type]!
      const vm = c.vm.replace('.', '\\.')
      const relecture = c.typeVal
        ? new RegExp(`b\\.type_code IN \\([^)]*'${c.areaTypeCode}'[^)]*\\) AND EXISTS \\(SELECT 1 FROM ${vm} v WHERE v\\.type_zone = b\\.type_code\\)`)
        : new RegExp(`b\\.type_code = '${c.areaTypeCode}' AND EXISTS \\(SELECT 1 FROM ${vm}\\)`)
      expect(assertion, type).toMatch(relecture)
    }
  })

  it('D1-2 : les types génériques viennent du zonage publié, servis s’ils ont des lignes dans observatoire_zonage', () => {
    expect(vue).toMatch(/FROM diffusion\.zonage_zone zz\s+JOIN diffusion\.zonage_type t ON t\.code_source = zz\.code_source\s+WHERE EXISTS \(SELECT 1 FROM web\.observatoire_zonage v WHERE v\.type_zone = t\.id_type\)/)
  })

  it('D1-4 : la méthode vient de la donnée, ST_CoverageInvalidEdges à 1 unité, seuil 1 %, aucune liste de types', () => {
    expect(vue).toMatch(/ST_CoverageInvalidEdges\(geom, 1\) OVER \(PARTITION BY area_type_code\)/)
    expect(vue).toMatch(/avg\(fautive::integer\) AS part_fautive/)
    expect(vue).toMatch(/CASE WHEN m\.part_fautive <= 0\.01 THEN 'couverture' ELSE 'polygone' END AS methode/)
    const decision = vue.slice(vue.indexOf('methodes AS ('), vue.indexOf('couverture AS ('))
    expect(decision).not.toMatch(/'(COM|M10|DEP|REG|ENS|ZNIEFF1|SCOT|SCEN)'/)
  })

  it('D1-6 : transformation en 3857 d’abord, SRID reposé après la simplification, puis ST_Multi ; pas de GeoJSON', () => {
    expect(vue).toMatch(/ST_Transform\(a\.geom, 3857\)/)
    expect(vue).toMatch(/ST_Transform\(zz\.geom, 3857\)/)
    expect(vue).toMatch(/ST_SetSRID\(ST_CoverageSimplify\(z\.geom, p\.tolerance\) OVER \(\s*PARTITION BY z\.area_type_code, p\.palier ORDER BY z\.area_code COLLATE "C"\s*ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING\), 3857\) AS geom/)
    expect(vue).toMatch(/ST_Multi\(CASE WHEN c\.fautive_sortie/)
    expect(vue).toMatch(/ST_Multi\(ST_SimplifyPreserveTopology\(z\.geom, p\.tolerance\)\)/)
    expect(vue).toMatch(/::geometry\(MultiPolygon, 3857\)/)
    expect(sql).not.toMatch(/ST_AsGeoJSON|ST_SnapToGrid|ST_ReducePrecision/)
  })

  it('la fenêtre de couverture voit le type entier : seul un filtre sur la méthode (par type) la précède', () => {
    const couverture = vue.slice(vue.indexOf('couverture AS ('), vue.indexOf('controlee AS ('))
    expect(couverture).toMatch(/WHERE z\.methode = 'couverture'\s*\),\s*$/)
  })

  it('D1-5 étendue (2026-10-20) : seule une zone saine en entrée et fautive en sortie est recollée, à 1 unité, sur ses voisines du même palier', () => {
    expect(vue).toMatch(/ST_CoverageInvalidEdges\(c\.geom, 1\) OVER \(PARTITION BY c\.area_type_code, c\.palier\) IS NOT NULL AS fautive_sortie/)
    expect(vue).toMatch(/CASE WHEN c\.fautive_sortie AND NOT c\.fautive\s+THEN coalesce\(ST_Snap\(c\.geom, \(SELECT ST_Collect\(v\.geom\) FROM couverture v\s+WHERE v\.area_type_code = c\.area_type_code AND v\.palier = c\.palier\s+AND v\.area_code <> c\.area_code AND v\.geom && ST_Expand\(c\.geom, 1\)\), 1\),\s+c\.geom\)/)
    // Le recollage ne dispense pas de l'assertion : elle revérifie les défauts en sortie.
    expect(assertion).toMatch(/WHERE x\.fautives_sortie > x\.fautives_entree/)
  })

  it('polygone (story backlog-contours-6, décision du 2026-10-21) : un contour cassé par la simplification est réparé, un contour valide n’est pas touché, une zone effacée garde sa source', () => {
    // Sur une base réelle, ST_SimplifyPreserveTopology cassait 317 contours valides d'ENS, ZNIEFF1 et SCEN
    // (trou hors de son contour, parties emboîtées) et effaçait un ENS de 76 m² (ens62_1447).
    const polygone = vue.slice(vue.indexOf('UNION ALL', vue.indexOf('FROM controlee c')))
    // Une seule évaluation (OFFSET 0 empêche le planificateur de déplier le LATERAL) : la
    // simplification n'est pas déterministe (S59167, une SCEN mesurée : deux résultats en cinq appels),
    // et dépliée, le CASE testerait une variante valide puis servirait l'autre, invalide.
    expect(polygone).toMatch(/CROSS JOIN LATERAL \(SELECT ST_Multi\(ST_SimplifyPreserveTopology\(z\.geom, p\.tolerance\)\) AS g OFFSET 0\) s/)
    // Réparé seulement s'il est invalide ou vide : MakeValid ne passe jamais sur un contour valide.
    expect(polygone).toMatch(/CASE WHEN ST_IsValid\(s\.g\) AND NOT ST_IsEmpty\(s\.g\) THEN s\.g/)
    expect(polygone).toMatch(/ST_Multi\(ST_CollectionExtract\(ST_MakeValid\(s\.g, 'method=structure'\), 3\)\)/)
    // Réparé mais vide (zone plus petite que la tolérance) : la géométrie source, réparée elle aussi.
    expect(polygone).toMatch(/ST_Multi\(ST_CollectionExtract\(ST_MakeValid\(z\.geom, 'method=structure'\), 3\)\)/)
    // La couverture n'est pas concernée : aucun MakeValid avant la branche polygone.
    expect(vue.slice(0, vue.indexOf('FROM controlee c'))).not.toMatch(/ST_MakeValid/)
    // L'assertion reste stricte sur la validité.
    expect(assertion).toMatch(/WHERE geom IS NULL OR ST_IsEmpty\(geom\) OR NOT ST_IsValid\(geom\)/)
  })

  it('D1-12 : id_tuile = rang dense du code dans son type, indépendant de la collation de la base', () => {
    expect(vue).toMatch(/dense_rank\(\) OVER \(PARTITION BY area_type_code ORDER BY area_code COLLATE "C"\)::integer AS id_tuile/)
    expect(vue).not.toMatch(/id_area|id_zone/)
  })

  it('la concordance (anneau 1) : aucun alias de comptage du script n’est un mot écrit dans src/', () => {
    // L'anneau 1 prend tout `count(…) AS x` d'un create_web_mv*.sql pour une colonne servie, et
    // accuse toute route qui écrit `x`. `count(…) AS methode` (la route de tuiles lira `methode`) ou
    // `AS n` (l'admin écrit `n`) l'ont fait rougir le 2026-10-21 : les alias restent propres au script.
    const cles = clesDeComptageSql(brut)
    expect(cles).not.toContain('methode')
    const lus: string[] = []
    const parcourir = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) parcourir(p)
        else if (/\.[jt]sx?$/.test(e.name)) lus.push(fs.readFileSync(p, 'utf8'))
      }
    }
    parcourir(path.resolve(SCRIPTS, '../src'))
    for (const c of cles) expect(lus.some((t) => new RegExp(`\\b${c}\\b`).test(t)), c).toBe(false)
  })

  it('D1-1 : index unique au grain, index GIST sur geom, ANALYZE final', () => {
    expect(sql).toMatch(/CREATE UNIQUE INDEX idx_contours_paliers_grain\s+ON web\.contours_paliers \(area_type_code, area_code, palier\);/)
    expect(sql).toMatch(/CREATE INDEX idx_contours_paliers_geom\s+ON web\.contours_paliers USING gist \(geom\);/)
    expect(sql.trim()).toMatch(/ANALYZE web\.contours_paliers;$/)
  })

  it('D1-8 : l’assertion lève, après la vue, sur chacun de ses contrôles', () => {
    expect(sql.indexOf('DO $assertion_contours$')).toBeGreaterThan(sql.indexOf('CREATE MATERIALIZED VIEW web.contours_paliers AS'))
    for (const motif of [
      /RAISE EXCEPTION 'contours_paliers, complétude/,
      /RAISE EXCEPTION 'contours_paliers, géométrie/,
      /RAISE EXCEPTION 'contours_paliers, id_tuile/,
      /RAISE EXCEPTION 'contours_paliers, défauts nouveaux/,
      /RAISE EXCEPTION 'contours_paliers, écart au pixel/,
    ]) expect(assertion).toMatch(motif)
    // D1-9 : échantillon déterministe, fautives en entrée comprises ; le p95, jamais le max.
    expect(assertion).toMatch(/abs\(hashtext\(s\.area_type_code \|\| s\.area_code\)::bigint\) % 20 = 0/)
    expect(assertion).toMatch(/percentile_cont\(0\.95\)/)
    expect(assertion).not.toMatch(/max\(\s*ST_HausdorffDistance/)
  })
})

describe('contours_paliers dans la bascule', () => {
  const refresh = fs.readFileSync(FICHIER_REFRESH, 'utf8')

  it('D1-7 : juste après geom_simplified dans ENSEMBLE_BASCULE', () => {
    const ordre = ENSEMBLE_BASCULE.map((e) => e.script)
    expect(ordre.indexOf(SCRIPT)).toBe(ordre.indexOf('create_web_mv_geom_simplified.sql') + 1)
    expect(ENSEMBLE_BASCULE.find((e) => e.script === SCRIPT)?.vms).toEqual(['contours_paliers'])
  })

  it('D1-8 : la sonde consigne la méthode par type et les lignes par palier, contrôle informatif', () => {
    const sonde = refresh.slice(refresh.indexOf('DO $sonde$'), refresh.indexOf('$sonde$;'))
    const controle = sonde.slice(sonde.indexOf("'contours_paliers'"), sonde.indexOf("'contours_paliers'") + 400)
    expect(sonde).toMatch(/FROM web\.contours_paliers_new/)
    expect(controle).toMatch(/'etat', 'ok'/)
    expect(controle).toMatch(/'methodes'/)
    expect(controle).toMatch(/'lignes_par_palier'/)
  })
})
