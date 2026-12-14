// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE STATIQUE DE DÉPÔT — le grand compteur de l'accueil, et ce qu'il ne doit PAS emporter
 * avec lui (story `backlog-comptage-obs-distinctes-2-accueil`, AC1 · AC2 · AC5 · AC6 · AC7 · AC9).
 *
 * ⛔ POURQUOI UNE GARDE STATIQUE ET PAS UN TEST DE COMPORTEMENT.
 *
 * Tout ce que cette story corrige vit dans un fichier `.sql` que personne n'exécute en CI :
 * le serveur de test n'a pas de base, et les tests de route mockent `pool.query`. Une faute
 * commise dans `create_web_mv_home_aggregates.sql` ne rougit donc NULLE PART — elle se
 * découvre au prochain refresh nocturne, sur le chiffre le plus vu du site.
 *
 * ⚠️ LE RISQUE PRINCIPAL EST L'HARMONISATION BIEN INTENTIONNÉE. Le même fichier porte DEUX
 * blocs qui se ressemblent et dont UN SEUL est faux :
 *   - `home_global_stats`        — `SUM(nb_obs)` SANS `GROUP BY` ⇒ la somme FRANCHIT la
 *                                  frontière de zone ⇒ sur-compte (+26,2 % sur `com`).
 *   - `territoire_stats_summary` — `SUM(nb_obs) … GROUP BY code` ⇒ la somme est BORNÉE à une
 *                                  zone ⇒ EXACTE (mesuré sur les 3 787 communes : gonflement
 *                                  0,0 %, corrélation de rang 1,0000).
 * Le second est JUSTE, classement compris : c'est lui qui alimente la carte choroplèthe
 * d'accueil. Le « corriger » par symétrie casserait une surface qui n'a jamais menti.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.join(__dirname, '..', '..', '..')
const SRC = path.join(RACINE, 'src')
const SCRIPT = path.join(RACINE, 'scripts', 'create_web_mv_home_aggregates.sql')
const ROUTE_ACCUEIL = path.join(RACINE, 'src', 'app', 'api', 'data', 'global-stats', 'route.ts')
const ROUTE_CARTE = path.join(RACINE, 'src', 'app', 'api', 'communes', 'stats', 'route.ts')
const ACCUEIL = path.join(RACINE, 'src', 'app', 'HomePageClient.tsx')

const sql = () => fs.readFileSync(SCRIPT, 'utf8')

/**
 * Le bloc de la VM 2, délimité par ses deux bornes textuelles.
 *
 * ⚠️ Les bornes sont volontairement des ancres du fichier lui-même : si quelqu'un les
 * déplace ou les renomme, l'extraction échoue et le test rougit — ce qui est le
 * comportement voulu, puisque déplacer ces bornes, c'est toucher au bloc.
 */
function blocVm2(contenu: string): string {
  const debut = contenu.indexOf('-- ─── VM 2 :')
  const fin = contenu.indexOf('CREATE UNIQUE INDEX idx_territoire_stats_summary_type_code')
  expect(debut, 'borne de début du bloc VM 2 introuvable').toBeGreaterThan(-1)
  expect(fin, 'borne de fin du bloc VM 2 introuvable').toBeGreaterThan(debut)
  return contenu.slice(debut, fin)
}

/** Les lignes de CODE (hors commentaires `--`, hors vides) d'un fragment SQL. */
function lignesDeCode(fragment: string): string[] {
  return fragment
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('--'))
}

describe('AC1 — la colonne existe, et elle compte des observations', () => {
  it('`home_global_stats` porte `total_obs_distinct`', () => {
    expect(sql()).toContain('total_obs_distinct')
  })

  it('elle est un COUNT(DISTINCT id_synthese), calculé depuis la COUCHE de diffusion', () => {
    // ⛔ JAMAIS depuis une VM au grain zone : un COUNT(DISTINCT) cross-zones est une
    // propriété D'ENSEMBLE, et l'information « ces N lignes sont la même observation » est
    // précisément ce que le grain zone a détruit. Une colonne ajoutée à l'existant ne peut
    // pas la porter. Depuis la story backlog-sensibilite-4, la source publique est la couche
    // de diffusion, jamais plus gn_synthese (garde scriptsVmDiffusion.test.ts).
    const contenu = sql()
    const executable = contenu.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n')
    expect(executable).toMatch(/COUNT\(DISTINCT\s+\w+\.id_synthese\)/)
    expect(executable).toContain('diffusion.obs_zone_publique')
    expect(executable).not.toContain('gn_synthese')
  })

  it('la route de l’accueil lit la base par `vm()`, jamais `web.` en dur (INV-003)', () => {
    // @invariant-unchanged:INV-003
    const route = fs.readFileSync(ROUTE_ACCUEIL, 'utf8')
    expect(route).toContain("vm('home_global_stats')")
    expect(route).not.toMatch(/\bweb\.home_global_stats\b/)
  })
})

describe('AC2 — `total_obs` reste, et le script dit ce qu’elle compte', () => {
  it('la colonne est conservée dans la VM', () => {
    // D1 : le totalisable et le non-totalisable portent des noms différents, et les deux
    // vivent. `total_obs` répond correctement à une autre question (« combien de
    // rattachements ? ») — c'est la même mesure qui sert la carte.
    expect(sql()).toMatch(/COALESCE\(SUM\(nb_obs\), 0\)::bigint\s+AS total_obs/)
  })

  it('un commentaire nomme la mesure réelle : des RATTACHEMENTS', () => {
    // ⚠️ Sans ce mot écrit à côté de la colonne, le prochain lecteur lit « total_obs » et
    // comprend « total des observations » — l'exact malentendu que la story corrige.
    expect(sql()).toMatch(/RATTACHEMENT/i)
  })
})

describe('AC5 — un comptage PAR TYPE, jamais un facteur global', () => {
  it('les 7 types de territoire sont mappés depuis leur `type_code` ref_geo', () => {
    // ⚠️ Le gonflement n'est PAS uniforme : mesuré sur une base réelle le 2026-09-21,
    // epci +3,9 % · mailles +6,7 % · znieff +13,1 % · com +26,2 % · ens +158,8 %
    // (pnr et rnn : ~0 %). Aucun facteur ne peut donc corriger le bandeau — chaque ligne a
    // besoin de son propre comptage.
    const contenu = sql()
    const attendus: Array<[string, string]> = [
      ['COM', 'com'],
      ['ZNIEFF1', 'znieff'],
      ['ENS', 'ens'],
      ['PNR', 'pnr'],
      ['RNN', 'rnn'],
      ['EPCI', 'epci'],
      ['M10', 'mailles'],
    ]
    for (const [typeCode, areaType] of attendus) {
      expect(
        contenu,
        `le type ${areaType} n'est pas mappé depuis son type_code ${typeCode}`,
      ).toMatch(new RegExp(`WHEN\\s+'${typeCode}'\\s+THEN\\s+'${areaType}'`))
    }
  })

  it('aucun facteur multiplicatif n’est appliqué au total', () => {
    // Le remède faux que la story nomme : diviser `total_obs` par un ratio mesuré.
    const contenu = sql()
    expect(contenu).not.toMatch(/total_obs\s*[*/]\s*[\d.]/)
    expect(contenu).not.toMatch(/[\d.]\s*[*/]\s*total_obs\b/)
  })

  it('le repli d’une ligne sans comptage est `total_obs`, jamais 0 (D4)', () => {
    // ⛔ Le mode de panne que ce COALESCE ferme : un `type_code` qui ne correspond à rien
    // sur un tenant (nomenclature ref_geo différente) laisserait la jointure sans ligne.
    // Avec un repli à 0, l'accueil annoncerait « 0 observation » — une panne VISIBLE, là où
    // le gonflement était invisible. Avec un repli sur `total_obs`, il revoit son chiffre
    // d'avant la story. Dans le cas légitime (type réellement sans observation), les deux
    // valent 0 : le repli est neutre.
    expect(sql()).toMatch(/COALESCE\(\s*d\.total_obs_distinct\s*,\s*p\.total_obs\s*\)/)
  })
})

describe('AC6 — le second bloc du même fichier est INTOUCHÉ', () => {
  /**
   * L'empreinte du bloc `territoire_stats_summary`, figée le 2026-09-21.
   *
   * ⚠️ CE TEST EST FAIT POUR ROUGIR SUR UNE BONNE INTENTION. S'il casse, la question n'est
   * pas « comment mettre l'empreinte à jour » mais « pourquoi ce bloc change ». Il est
   * mesuré JUSTE : sa somme est bornée par `GROUP BY code`, donc elle ne franchit aucune
   * frontière de zone (gonflement 0,0 % sur les 3 787 communes, corrélation de rang 1,0000).
   * Le toucher casse la carte choroplèthe d'accueil, classement compris.
   *
   * Seul changement admis depuis : le 2026-10-11, une branche `mailles` AJOUTÉE en pied
   * (story `backlog-choropleth-mailles-sans-filtre`), même forme que ses six voisines,
   * qui restent identiques. La choroplèthe sans filtre lit cette vue pour tout type ; sans
   * elle, les mailles n'avaient pas de carte. Garde dédiée : `territoireStatsSummaryMailles.test.ts`.
   */
  const EMPREINTE_VM2 = [
    'DROP MATERIALIZED VIEW IF EXISTS web.territoire_stats_summary;',
    'CREATE MATERIALIZED VIEW web.territoire_stats_summary AS',
    "SELECT 'com'::text    AS area_type, insee     AS code, MAX(nom_commune) AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_commune    GROUP BY insee",
    'UNION ALL',
    "SELECT 'znieff'::text AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_znieff     GROUP BY code_zone",
    'UNION ALL',
    "SELECT 'ens'::text    AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_ens        GROUP BY code_zone",
    'UNION ALL',
    "SELECT 'pnr'::text    AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_protection WHERE type_zone = 'PNR' GROUP BY code_zone",
    'UNION ALL',
    "SELECT 'rnn'::text    AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_protection WHERE type_zone = 'RNN' GROUP BY code_zone",
    'UNION ALL',
    "SELECT 'epci'::text   AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_epci        GROUP BY code_zone",
    'UNION ALL',
    "SELECT 'mailles'::text AS area_type, code_zone AS code, MAX(nom_zone)  AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_mailles     GROUP BY code_zone;",
  ]

  it('le SQL de `territoire_stats_summary` est byte-identique à son état d’avant la story', () => {
    // Story backlog-territoires-4 (D4-7) : les 7 branches historiques restent byte-identiques ; seule
    // la branche de la VM générique s'ajoute après elles (le `;` de la dernière passe à la nouvelle).
    const lignes = lignesDeCode(blocVm2(sql()))
    const historiques = [...EMPREINTE_VM2.slice(0, -1), EMPREINTE_VM2[EMPREINTE_VM2.length - 1].replace(/;$/, '')]
    expect(lignes.slice(historiques.length)).toEqual([
      'UNION ALL',
      "SELECT type_zone      AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_zonage     GROUP BY type_zone, code_zone;",
    ])
    expect(
      lignes.slice(0, historiques.length),
      'Le bloc `territoire_stats_summary` a changé. Il est mesuré JUSTE (somme bornée par ' +
        'GROUP BY) et alimente la carte choroplèthe d’accueil. Vérifier que ce n’est pas une ' +
        '« harmonisation » avec le bloc voisin, qui lui est faux pour une raison qui ne le ' +
        'concerne pas.',
    ).toEqual(historiques)
  })

  it('le comptage distinct n’a pas débordé dans le second bloc', () => {
    const bloc = blocVm2(sql())
    expect(bloc).not.toContain('total_obs_distinct')
    expect(bloc).not.toContain('id_synthese')
  })

  it('`home_commune_stats` n’est pas touchée par ce script', () => {
    // Elle vit dans son propre fichier et est mesurée juste (somme au grain insee).
    expect(sql()).not.toContain('home_commune_stats')
  })
})

describe('AC7 — la carte choroplèthe lit la même chose qu’avant', () => {
  it('`/api/communes/stats` ne connaît pas la colonne de comptage distinct', () => {
    // ⚠️ La carte classe les communes entre elles : c'est une comparaison à zone UNIQUE,
    // où `nb_obs` est exact. Lui servir un comptage distinct par commune ne la rendrait
    // pas « plus juste » — il n'existe pas, et la somme des distincts communaux dépasserait
    // le total de ~26 % de toute façon (l'additivité est perdue par construction).
    const route = fs.readFileSync(ROUTE_CARTE, 'utf8')
    expect(route).not.toContain('total_obs_distinct')
    expect(route).toContain("vm('home_commune_stats')")
  })
})

describe('la VM du bandeau n’a qu’un seul lecteur — et c’est lui qui porte la règle', () => {
  /**
   * ⛔ POURQUOI CETTE GARDE MORD SUR LA FAUTE RÉELLE, ET NON SUR SON REFLET.
   *
   * Interdire le seul nom `total_obs_distinct` hors d'un point de passage serait décoratif :
   * la faute à craindre n'est PAS d'écrire le nom de la bonne colonne ailleurs, c'est
   * d'écrire celui de l'ANCIENNE — `total_obs` — dans une surface neuve qui affichera
   * « observations ». Ce nom-là est trop commun pour être interdit par un scan.
   *
   * Ce qui est scannable, c'est la VM : tout lecteur de `home_global_stats` doit passer par
   * la route de l'accueil, c'est-à-dire lire le bandeau où les deux mesures sont nommées.
   * (Même figure que `comptageObsDistinctes.ts` pour les fiches, un cran plus haut.)
   */
  const LECTEUR_UNIQUE = path.join('app', 'api', 'data', 'global-stats', 'route.ts')
  const VALVE = /comptage-zone-exempt\s*:\s*\S/

  function fichiersSource(dir: string, acc: string[] = []): string[] {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
        fichiersSource(p, acc)
      } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
        acc.push(p)
      }
    }
    return acc
  }

  /** Lignes de CODE (commentaires retirés) nommant la VM, valves honorées. */
  function violations(contenu: string): number[] {
    const valves = new Set<number>()
    contenu.split('\n').forEach((l, i) => {
      if (VALVE.test(l)) valves.add(i + 2) // la valve couvre la ligne SUIVANTE
    })
    const out: number[] = []
    stripComments(contenu)
      .split('\n')
      .forEach((ligne, i) => {
        if (valves.has(i + 1)) return
        if (ligne.includes('home_global_stats')) out.push(i + 1)
      })
    return out
  }

  it('`home_global_stats` n’est lue que par la route de l’accueil', () => {
    const fautifs: string[] = []
    for (const f of fichiersSource(SRC)) {
      const rel = path.relative(SRC, f)
      if (rel === LECTEUR_UNIQUE) continue
      for (const n of violations(fs.readFileSync(f, 'utf8'))) fautifs.push(`src/${rel}:${n}`)
    }
    expect(
      fautifs,
      'Ces sites lisent la VM du bandeau d’accueil hors de son lecteur unique. Elle porte ' +
        'DEUX mesures du « nombre d’observations » (`total_obs`, des rattachements ; ' +
        '`total_obs_distinct`, des observations) et lire la mauvaise ne casse rien de ' +
        'visible. Passer par src/' +
        LECTEUR_UNIQUE +
        ', dont le bandeau porte la règle, ou poser une valve « comptage-zone-exempt: ' +
        '<raison> » sur la ligne précédente.\n\n' +
        fautifs.join('\n'),
    ).toEqual([])
  })

  it('la garde saurait voir une faute réintroduite (anti-tautologie)', () => {
    // ⛔ Un gardien qu'on n'a jamais vu mordre n'est pas un gardien.
    expect(violations("await pool.query(`SELECT total_obs FROM ${vm('home_global_stats')}`)\n")).toHaveLength(1)
    expect(violations('// on ne lit jamais home_global_stats ici\n')).toEqual([])
    expect(
      violations('// comptage-zone-exempt: lecture de contrôle\nconst t = `home_global_stats`\n'),
    ).toEqual([])
    expect(violations('// comptage-zone-exempt:\nconst t = `home_global_stats`\n')).toHaveLength(1)
  })
})

describe('AC9 — on ne s’excuse pas d’un chiffre juste', () => {
  it('le libellé du bandeau reste « Observations », sans note explicative', () => {
    // ⛔ D3 : ajouter une phrase sur le comptage à l'endroit le plus vu du site apprendrait
    // au visiteur à se méfier d'un chiffre qui n'a plus de raison d'être suspecté.
    const accueil = fs.readFileSync(ACCUEIL, 'utf8')
    expect(accueil).toContain('Observations')
    expect(accueil).not.toMatch(/rattachement/i)
    expect(accueil).not.toMatch(/comptées une seule fois/i)
    expect(accueil).not.toMatch(/observations distinctes/i)
  })
})

describe('VM 3 `home_emprise` — l’emprise de l’instance (story backlog-territoires-3, AC5, AC6)', () => {
  /**
   * ⛔ Ce que la VM 3 doit compter : les observations rattachées à l'emprise, chacune UNE fois,
   * sur la couche de diffusion. Une observation diluée à la maille, à cheval sur le bord de
   * l'emprise, porte une seule ligne `EMPRISE` dans `obs_zone_publique` ; un `SUM(nb_obs)` ou un
   * `COUNT(*)` redeviendraient le défaut que le bloc VM 1 a corrigé. Les espèces se comptent par
   * `cd_ref_sp`, sans `COALESCE` (INV-004) : NULL veut dire « pas une espèce ».
   */
  function blocVm3(contenu: string): string {
    const debut = contenu.indexOf('-- ─── VM 3 : home_emprise')
    const fin = contenu.indexOf('CREATE UNIQUE INDEX idx_home_emprise_code')
    expect(debut, 'borne de début du bloc VM 3 introuvable').toBeGreaterThan(-1)
    expect(fin, 'borne de fin du bloc VM 3 introuvable').toBeGreaterThan(debut)
    return contenu.slice(debut, fin)
  }

  it('le bloc VM 3 suit le bloc VM 2, sans le toucher', () => {
    const contenu = sql()
    expect(contenu.indexOf('-- ─── VM 3 : home_emprise')).toBeGreaterThan(
      contenu.indexOf('CREATE UNIQUE INDEX idx_territoire_stats_summary_type_code'),
    )
  })

  it('compte en COUNT(DISTINCT …) sur la couche, filtré sur EMPRISE, mêmes filtres que la VM 1', () => {
    const code = lignesDeCode(blocVm3(sql())).join('\n')
    expect(code).toContain('COUNT(DISTINCT z.id_synthese)::bigint AS total_obs_distinct')
    expect(code).toContain('COUNT(DISTINCT m.cd_ref_sp)::int AS total_esp')
    expect(code).toContain('FROM diffusion.obs_zone_publique z')
    expect(code).toContain("WHERE z.zone_type_code = 'EMPRISE'")
    expect(code).toContain("AND z.sensi_grain <> 'departement'")
    expect(code).toContain("AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)")
    expect(code).toContain("AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')")
    expect(code).toContain("AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))")
    expect(code).toContain('JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref')
    expect(code).toContain('LEFT JOIN web.taxref_species_map m ON m.cd_ref = tref.cd_nom')
    expect(code).toMatch(/GROUP BY z\.zone_type_code/)
  })

  it('aucune somme de rattachements, aucun COUNT(*), aucun COALESCE sur cd_ref_sp', () => {
    const code = lignesDeCode(blocVm3(sql())).join('\n')
    expect(code).not.toMatch(/SUM\s*\(/i)
    expect(code).not.toMatch(/COUNT\s*\(\s*\*\s*\)/i)
    expect(code).not.toMatch(/COALESCE\s*\([^)]*cd_ref_sp/i)
  })

  it('index unique (REFRESH CONCURRENTLY) et refresh initial', () => {
    const contenu = sql()
    expect(contenu).toMatch(/CREATE UNIQUE INDEX idx_home_emprise_code\s+ON web\.home_emprise \(code_source\);/)
    expect(contenu).toMatch(/^REFRESH MATERIALIZED VIEW web\.home_emprise;$/m)
  })

  it('`home_emprise` n’est lue que par la route de l’accueil', () => {
    const lecteurs: string[] = []
    const parcourir = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name !== '__tests__' && e.name !== 'test') parcourir(p)
        } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          if (stripComments(fs.readFileSync(p, 'utf8')).includes('home_emprise')) lecteurs.push(path.relative(SRC, p))
        }
      }
    }
    parcourir(SRC)
    expect(lecteurs).toEqual([path.join('app', 'api', 'data', 'global-stats', 'route.ts')])
    expect(fs.readFileSync(ROUTE_ACCUEIL, 'utf8')).toContain("vm('home_emprise')")
  })
})
