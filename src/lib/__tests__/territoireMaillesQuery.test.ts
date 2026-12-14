// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-carte-mailles-territoire` (B12b) — **le SQL de la carte de mailles du
 * territoire**, par le comportement. Depuis `backlog-sensibilite-5b`, les comptes viennent de la
 * couche de diffusion par l'accesseur (`sqlComptesMaillesZone`) : ce fichier tient ce que la carte
 * en fait (grille servie, filtres, géométrie), l'accesseur tient la forme fine de la requête
 * (`src/lib/sensibilite/__tests__/lectureObservationsAgregees.test.ts`).
 *
 * ⛔ **L'invariant de non-régression change de référence** : la requête E2 que B12a avait mesurée
 * lisait la source (`cor_area_synthese`) ; elle n'est plus servie. La référence est désormais la
 * forme sur la couche dont le harnais (`scripts/sensibilite/harnais_routes.ts`, AC4) vérifie les
 * plans par index, et dont la latence se mesure sur la base de démo à la mise en base (T11).
 */
import { describe, it, expect } from 'vitest'
import {
  buildTerritoireMaillesComptesSql,
  buildTerritoireMaillesNonRepresenteesSql,
  buildTerritoireMaillesSql,
} from '@/lib/territoireMaillesQuery'
import { PERIMETRE_REGNES_DEFAUT } from '@/lib/perimetreRegnesCore'
import type { GeoFilterParams } from '@/lib/fiches/geoFilterParams'

const LIBRE = PERIMETRE_REGNES_DEFAUT
const RESTREINT = { regnes: ['Animalia'] }
const BASE = { areaTypeCode: 'EPCI', code: '200070993' }

const FILTRE_VIDE: GeoFilterParams = {
  mois: [],
  anneeMin: null,
  anneeMax: null,
  annees: [],
  lieu: null,
  listeRouge: [],
  statutRegl: [],
  taxo: null,
  taxoCol: null,
  groupe: [],
  sousEspeces: false,
}

/**
 * **Les comptes sur la couche, au périmètre libre et sans filtre.**
 *
 * ⚠️ Recopiée ici DÉLIBÉRÉMENT : un test d'invariance qui dériverait sa référence du code qu'il
 * teste ne testerait rien. Si le constructeur s'en écarte, ce test rougit, et le plan vérifié par
 * le harnais n'est plus celui de la requête servie.
 */
const COMPTES_SUR_LA_COUCHE = `
      SELECT zm.zone_area_code AS maille, count(DISTINCT zt.id_synthese)::bigint AS nb_obs
      FROM diffusion.obs_zone_publique zt
      CROSS JOIN LATERAL (
        SELECT g.zone_area_code FROM diffusion.obs_zone_publique g
         WHERE g.id_synthese = zt.id_synthese AND g.zone_type_code = $3
        OFFSET 0) zm
      WHERE zt.zone_id_area = ANY(ARRAY(
            SELECT a.id_area FROM ref_geo.l_areas a
              JOIN ref_geo.bib_areas_types bat ON bat.id_type = a.id_type
             WHERE bat.type_code = $1 AND a.area_code = $2))
      GROUP BY 1
    `

describe('Périmètre LIBRE et aucun filtre : la forme de référence, sans jointure de plus', () => {
  it('reproduit la forme sur la couche au caractère près', () => {
    const { sql } = buildTerritoireMaillesComptesSql({ ...BASE, perimetre: LIBRE })
    expect(sql).toBe(COMPTES_SUR_LA_COUCHE)
  })

  it('un filtre VIDE ne change rien non plus', () => {
    // ⚠️ `filtres` fourni mais vide est le cas RÉEL d'une page non filtrée : `parseGeoFilterParams`
    // rend toujours un objet. S'il ajoutait la moindre jointure, le chemin par défaut paierait un
    // coût que personne n'a mesuré.
    const { sql } = buildTerritoireMaillesComptesSql({ ...BASE, perimetre: LIBRE, filtres: FILTRE_VIDE })
    expect(sql).toBe(COMPTES_SUR_LA_COUCHE)
  })

  it('jamais la source, aucune jointure TaxRef, la grille servie en $3', () => {
    const { sql, params } = buildTerritoireMaillesComptesSql({ ...BASE, perimetre: LIBRE })
    expect(sql).not.toMatch(/gn_synthese|cor_area_synthese/)
    expect(sql).not.toMatch(/taxonomie\.taxref/)
    expect(params).toEqual(['EPCI', '200070993', 'M10'])
  })
})

describe('AC11 — périmètre RESTREINT : le filtre est posé, sur le taxon de RÉFÉRENCE', () => {
  const { sql, params } = buildTerritoireMaillesComptesSql({ ...BASE, perimetre: RESTREINT })

  it('pose la double jointure TaxRef sur le cd_nom saisi que garde la couche', () => {
    expect(sql).toMatch(/JOIN taxonomie\.taxref t\s+ON t\.cd_nom\s+= zt\.cd_nom/)
    expect(sql).toMatch(/JOIN taxonomie\.taxref tref ON tref\.cd_nom = t\.cd_ref/)
  })

  it('filtre sur `tref.regne`, JAMAIS sur le taxon saisi', () => {
    // ⛔ Un synonyme pur n'a pas ses colonnes taxonomiques renseignées : filtrer sur `t` perdrait
    // silencieusement toutes les observations saisies sous un synonyme.
    expect(sql).toMatch(/tref\.regne = ANY\(\$4::text\[\]\)/)
    expect(sql).not.toMatch(/\bt\.regne/)
    expect(params).toEqual(['EPCI', '200070993', 'M10', ['Animalia']])
  })
})

describe('Filtres temporels', () => {
  it('borne les années par `date_min`, borne haute EXCLUE', () => {
    // ⛔ `date_min` est un `timestamp` : `<= make_date(a, 12, 31)` perdrait toutes les
    // observations du 31 décembre dont l'heure n'est pas minuit. Silencieusement.
    const { sql, params } = buildTerritoireMaillesComptesSql({
      ...BASE,
      perimetre: LIBRE,
      filtres: { ...FILTRE_VIDE, anneeMin: 2015, anneeMax: 2024 },
    })
    expect(sql).toMatch(/zt\.date_min >= make_date\(\$4, 1, 1\)/)
    expect(sql).toMatch(/zt\.date_min <  make_date\(\$5 \+ 1, 1, 1\)/)
    expect(sql).not.toMatch(/make_date\(\$\d+, 12, 31\)/)
    expect(params).toEqual(['EPCI', '200070993', 'M10', 2015, 2024])
  })

  it('`anneeMax` SEUL (cas `excludeIncompleteYear`) ne restreint pas à cette seule année', () => {
    // ⛔ Régression trouvée en revue adverse le 2026-09-16 : une fusion des bornes faisait de
    // l'unique valeur présente à la fois le minimum ET le maximum.
    const { sql, params } = buildTerritoireMaillesComptesSql({
      ...BASE,
      perimetre: LIBRE,
      filtres: { ...FILTRE_VIDE, anneeMax: 2024 },
    })
    expect(sql).not.toMatch(/zt\.date_min >= make_date/)
    expect(sql).toMatch(/zt\.date_min <  make_date\(\$4 \+ 1, 1, 1\)/)
    expect(params).toEqual(['EPCI', '200070993', 'M10', 2024])
  })

  it('`anneeMin`/`anneeMax` restent la plage réglée même combinés à une `annee` plus large', () => {
    // ⛔ Régression trouvée en revue adverse le 2026-09-16 : le visiteur règle 2020–2024 puis
    // clique 2015 dans un graphique ; la carte ne doit PAS peindre 2015.
    const { sql, params } = buildTerritoireMaillesComptesSql({
      ...BASE,
      perimetre: LIBRE,
      filtres: { ...FILTRE_VIDE, anneeMin: 2020, anneeMax: 2024, annees: [2015] },
    })
    expect(sql).toMatch(/zt\.date_min >= make_date\(\$4, 1, 1\)/)
    expect(sql).toMatch(/zt\.date_min <  make_date\(\$5 \+ 1, 1, 1\)/)
    expect(sql).toMatch(/EXTRACT\(YEAR FROM zt\.date_min\)::int = ANY\(\$6::int\[\]\)/)
    expect(params).toEqual(['EPCI', '200070993', 'M10', 2020, 2024, [2015]])
  })

  it('un set d’années TROUÉ garde son prédicat exact (2017 n’est pas retenue entre 2015 et 2020)', () => {
    const { sql, params } = buildTerritoireMaillesComptesSql({
      ...BASE,
      perimetre: LIBRE,
      filtres: { ...FILTRE_VIDE, annees: [2015, 2020] },
    })
    expect(sql).toMatch(/EXTRACT\(YEAR FROM zt\.date_min\)::int = ANY\(\$4::int\[\]\)/)
    expect(params).toEqual(['EPCI', '200070993', 'M10', [2015, 2020]])
  })
})

describe('L’axe `dates` — les PAIRES année-mois du filtre calendrier', () => {
  it('encode les paires en `AAAAMM`, en un seul prédicat', () => {
    // ⛔ C'est le piège que cet axe existe pour fermer : sérialisé en `annees` + `mois`, deux
    // dates cliquées deviendraient QUATRE combinaisons. Ici elles restent deux.
    const { sql, params } = buildTerritoireMaillesComptesSql({
      ...BASE,
      perimetre: LIBRE,
      dates: ['2020-05', '2021-06'],
    })
    expect(sql).toMatch(
      /\(EXTRACT\(YEAR FROM zt\.date_min\)::int \* 100 \+ EXTRACT\(MONTH FROM zt\.date_min\)::int\) = ANY/,
    )
    expect(params).toEqual(['EPCI', '200070993', 'M10', [202005, 202106]])
  })

  it('une date malformée est IGNORÉE, jamais réparée', () => {
    const { sql } = buildTerritoireMaillesComptesSql({
      ...BASE,
      perimetre: LIBRE,
      dates: ['pas-une-date', '2020-5'],
    })
    // Aucune date retenue ⇒ aucune clause ⇒ forme de référence.
    expect(sql).toBe(COMPTES_SUR_LA_COUCHE)
  })
})

describe('Le canal `cd_refs`', () => {
  it('filtre sur `tref.cd_nom`, le taxon de RÉFÉRENCE', () => {
    const { sql, params } = buildTerritoireMaillesComptesSql({
      ...BASE,
      perimetre: LIBRE,
      cdRefs: [60585, 61000],
    })
    expect(sql).toMatch(/tref\.cd_nom = ANY\(\$4::int\[\]\)/)
    expect(params).toEqual(['EPCI', '200070993', 'M10', [60585, 61000]])
  })

  it('un set VIDE rend une carte vide, jamais la carte pleine', () => {
    // ⛔ Le « faux réactif » que 18-37 interdit : le visiteur a posé un filtre qui ne retient
    // aucune espèce ; replier vers la carte pleine lui ferait croire que son filtre n'a rien
    // retiré, alors qu'il a tout retiré.
    const { sql, params } = buildTerritoireMaillesComptesSql({ ...BASE, perimetre: LIBRE, cdRefs: [] })
    expect(sql).toMatch(/tref\.cd_nom = ANY\(\$4::int\[\]\)/)
    expect(params[3]).toEqual([])
  })

  it('`undefined` ⇒ AUCUNE clause : la forme de référence', () => {
    // ⚠️ Mesuré sur la source : une clause `ANY(2 736 valeurs)` qui n'exclut personne coûtait
    // + 117 % de buffers. L'absence de filtre doit rester l'absence de clause.
    const { sql } = buildTerritoireMaillesComptesSql({ ...BASE, perimetre: LIBRE, cdRefs: undefined })
    expect(sql).toBe(COMPTES_SUR_LA_COUCHE)
  })
})

describe('Le compteur des non représentées (story backlog-sensibilite-5b, C2)', () => {
  it('mêmes paramètres que les comptes, sur la grille servie', () => {
    const opts = { ...BASE, perimetre: RESTREINT, filtres: { ...FILTRE_VIDE, mois: [5] }, cdRefs: [1] }
    const compteur = buildTerritoireMaillesNonRepresenteesSql(opts)
    expect(compteur.params).toEqual(buildTerritoireMaillesComptesSql(opts).params)
    expect(compteur.sql).toContain("zt.sensi_grain <> 'precis'")
    expect(compteur.sql).toContain('zm.zone_type_code = $3')
  })
})

describe('La requête SERVIE — géométries incluses', () => {
  it('joint `geom_simplified` sur la grille servie, sans aucun `ST_Intersects`', () => {
    // ⛔ E3 (jointure spatiale) a été refusée par B12a dans les DEUX sens : + 133,2 %
    // d'observations peintes ET 43 à 55 % des mailles PERDUES. Si un `ST_Intersects` réapparaît
    // ici, c'est cette requête-là qui est revenue.
    const { sql } = buildTerritoireMaillesSql({ ...BASE, perimetre: LIBRE }, 'web.geom_simplified')
    expect(sql).toMatch(/JOIN web\.geom_simplified g/)
    expect(sql).toMatch(/g\.area_type_code = 'M10'/)
    expect(sql).not.toMatch(/ST_Intersects/)
  })

  it('les comptes ne viennent JAMAIS d’`observatoire_mailles` (D4)', () => {
    // ⛔ La VM répond à « que contient la maille X », **des deux côtés de la frontière** :
    // mesuré : + 133,2 % sur la Baie de Somme.
    const { sql } = buildTerritoireMaillesSql({ ...BASE, perimetre: RESTREINT, cdRefs: [1] }, 'web.geom_simplified')
    expect(sql).not.toMatch(/observatoire_mailles/)
  })

  it('ordonne par compte décroissant et projette la forme attendue', () => {
    const { sql } = buildTerritoireMaillesSql({ ...BASE, perimetre: LIBRE }, 'web.geom_simplified')
    expect(sql).toMatch(/agg\.maille\s+AS code_zone/)
    expect(sql).toMatch(/g\.geometry_json\s+AS geometry/)
    expect(sql).toMatch(/ORDER BY agg\.nb_obs DESC/)
  })

  it('⛔ AUCUNE période : `an_min`/`an_max` ne sont pas servis (décision écrite)', () => {
    // La servir faisait varier le panneau au clic selon un réglage d'administration sans rapport.
    // Relevé B12b §6.
    const { sql } = buildTerritoireMaillesSql({ ...BASE, perimetre: LIBRE }, 'web.geom_simplified')
    expect(sql).not.toMatch(/an_min/)
    expect(sql).not.toMatch(/an_max/)
  })
})

describe('Sécurité SQL — rien de ce qui vient du réseau n’est interpolé', () => {
  it('le code de zone et le type partent en positionnels', () => {
    const { sql, params } = buildTerritoireMaillesComptesSql({
      areaTypeCode: 'PNR',
      code: "'; DROP TABLE x; --",
      perimetre: LIBRE,
    })
    expect(sql).not.toContain('DROP TABLE')
    expect(params[1]).toBe("'; DROP TABLE x; --")
  })
})

// ─── Story backlog-sensibilite-7, AC7 : une maille est dessinée ENTIÈRE ─────────────────────

describe('AC7 : la géométrie servie est celle de la cellule, jamais découpée sur le territoire', () => {
  const opts = { ...BASE, perimetre: LIBRE }

  it('la géométrie vient de geom_simplified, par le code de la maille, telle quelle', () => {
    const { sql } = buildTerritoireMaillesSql(opts, 'web.geom_simplified')
    expect(sql).toMatch(/g\.geometry_json\s+AS geometry/)
    expect(sql).toMatch(/JOIN web\.geom_simplified g\s+ON g\.area_code = agg\.maille/)
  })

  it('aucune opération de découpage ou d’intersection géométrique, ni dans la requête ni dans la route', () => {
    const { sql } = buildTerritoireMaillesSql(opts, 'web.geom_simplified')
    const route = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../../app/api/territoires/mailles/route.ts'), 'utf8')
    for (const texte of [sql, route]) {
      expect(texte).not.toMatch(/ST_(Intersection|ClipByBox2D|Difference|Split|SymDifference)\s*\(/i)
    }
  })
})
