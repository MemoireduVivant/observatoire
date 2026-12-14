// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-carte-mailles-territoire` (B12b) — **le SQL de la carte de mailles
 * du monde territoire**, et lui seul.
 *
 * Module **PUR** : ni `pool`, ni MapLibre, ni lecture d'environnement. Il est importé par la
 * route (`src/app/api/territoires/mailles/route.ts`) **et** par le spike de mesure
 * (`scripts/spike_perf_b12b_carte_mailles_territoire.ts`). C'est la voie 1 de D3 de B12a :
 * *« une requête recopiée à la main dans un script de mesure mesure le script, pas le produit »*.
 *
 * ## Les comptes viennent de la couche de diffusion (story `backlog-sensibilite-5b`)
 *
 * Les comptes sont construits par l'accesseur des observations
 * (`sqlComptesMaillesZone`, `src/lib/sensibilite/lectureObservations.ts`) : auto-jointure de
 * `diffusion.obs_zone_publique`, la zone du territoire d'un côté, les cellules de la grille de
 * l'autre. Une observation compte dans une cellule où le public peut la voir, exacte ou diluée ;
 * une observation sensible n'apparaît qu'au grain où elle est diffusée, et jamais dans une grille
 * plus fine que son grain (D-R15b, règle tenue par la couche). Celles qui ne sont représentées
 * dans aucune cellule de la grille sont comptées à part (`nb_non_representees`).
 *
 * ⛔ **Aucun `ST_Intersects`** (E3, refusée dans les DEUX sens par B12a §4) : elle peignait
 * **+133,2 %** d'observations sur la Baie de Somme *et* **perdait 43 à 55 % des mailles**. Une
 * perte ne se voit pas : rien à l'écran ne distingue une maille vide d'une maille absente.
 *
 * ⛔ **Les comptes ne viennent JAMAIS d'`observatoire_mailles`** (D4). Elle répond à « que contient
 * la maille X », des deux côtés de la frontière du territoire : c'est E3 par une autre porte.
 *
 * ## Le grain, et ce qu'il impose
 *
 * Grain `(maille)`, **jamais `(maille × cd_ref)`** : au second grain, B12a mesurait un surcoût payé
 * à **chaque** chargement, y compris ceux où le visiteur ne filtre jamais. ⇒ Le filtrage est une
 * **re-requête serveur** (D6, patron 17-7).
 *
 * ## Le périmètre de règnes (D7 / AC11)
 *
 * Il est posé par l'accesseur, sur le taxon de RÉFÉRENCE (`tref`), avec la double jointure TaxRef
 * sur le `cd_nom` saisi que la couche garde, et seulement si un filtre taxonomique ou un périmètre
 * restreint l'exige. La garde `perimetreRegnesCablage.test.ts` vérifie l'ancrage.
 */
import { GRILLE_MAILLE_SERVIE, sqlGrilleMailleServie } from './grilleMailles'
import type { PerimetreRegnes } from './perimetreRegnesCore'
import type { GeoFilterParams } from './fiches/geoFilterParams'
import { sqlComptesMaillesZone, sqlNonRepresenteesMailles, type FiltresMailles, type ZoneLue } from './sensibilite/lectureObservations'

/** Paramètre positionnel accepté par les requêtes de ce module. */
export type ParamMailles = string | number | number[] | string[]

export interface OptionsMaillesTerritoire {
  /**
   * `bat.type_code` de la zone — **constante serveur** issue de `getTerritoireConfig(type)`,
   * jamais le paramètre HTTP `?type=` (`docs/sql-geonature.md`). Il part malgré tout
   * en **paramètre positionnel** : rien n'oblige à l'interpoler, donc on ne l'interpole pas.
   */
  areaTypeCode: string
  /** `area_code` de la zone — entrée HTTP, **toujours** en positionnel. */
  code: string
  /** Périmètre taxonomique du tenant (D7/AC11). Libre ⇒ aucune jointure, aucune clause. */
  perimetre: PerimetreRegnes
  /** Filtres temporels de la carte (mois / bornes d'année / set d'années). */
  filtres?: GeoFilterParams
  /**
   * **Paires année-mois**, au format `YYYY-MM` — l'axe propre au monde territoire.
   *
   * ⛔ **Il ne se ramène PAS à `mois` + `annees`, et c'est pour cela qu'il existe.** Le filtre
   * calendrier (`selectedDate`, posé par `CalendarObservations`) est testé **par paire** côté
   * client : `p.a === year && p.m === month`. Traduit en `?annees=2020,2021&mois=5,6`, il
   * deviendrait « (2020 ou 2021) ET (mai ou juin) » — **quatre** combinaisons pour **deux**
   * choisies. La carte aurait peint plus que ce que le filtre retient, sans qu'un seul compteur
   * de la page ne bouge.
   *
   * ⚠️ Volontairement absent de `parseGeoFilterParams` : ce parseur sert sept routes de fiche qui
   * n'ont pas ce filtre, et y ajouter un axe qu'aucune n'honore élargirait leur clé de cache CDN
   * pour rien.
   */
  dates?: string[]
  /**
   * Set de `cd_ref` retenus par les filtres taxonomiques et statutaires du visiteur.
   *
   * ⚠️ **Le filtre porte sur le taxon de RÉFÉRENCE (`tref.cd_nom`), jamais sur le `cd_nom`
   * saisi** : un synonyme pur n'a pas ses colonnes taxonomiques renseignées, et le client
   * raisonne sur des `cd_ref` (`speciesData` est keyée ainsi). Filtrer sur le `cd_nom` saisi
   * perdrait toutes les observations saisies sous un synonyme — silencieusement.
   *
   * `undefined`/`null` ⇒ **aucun filtre** (et donc aucune jointure TaxRef si le périmètre est
   * libre). `[]` ⇒ `ANY('{}')` ⇒ carte vide, ce qui est la réponse juste à « aucune espèce ne
   * passe le filtre » — c'est le contrat de 18-37 côté fiche, conservé à l'identique.
   */
  cdRefs?: number[] | null
}

/** La zone et les filtres, dans la forme de l'accesseur, pour la grille servie. */
function versAccesseur(opts: OptionsMaillesTerritoire): { zone: ZoneLue } & FiltresMailles {
  return {
    zone: { typeCode: opts.areaTypeCode, areaCode: opts.code },
    grille: GRILLE_MAILLE_SERVIE,
    filtres: opts.filtres,
    dates: opts.dates,
    cdRefs: opts.cdRefs,
    perimetre: opts.perimetre,
  }
}

/**
 * **Le cœur mesurable : les mailles et leurs comptes, sans géométrie**, sur la grille servie.
 * La route sert {@link buildTerritoireMaillesSql}, qui n'est que celle-ci augmentée du `JOIN` de
 * géométrie. Le compte de chaque maille est un nombre d'observations distinctes.
 *
 * ⛔ **Mais la SOMME de ces comptes n'est PAS un nombre d'observations** (T-6 de B12a) : une
 * observation diluée, ou non ponctuelle, appartient légitimement à plusieurs mailles : 217 189
 * rattachements pour 202 235 observations distinctes sur la Baie de Somme, mesurés sur la source
 * avant la couche. AC18 en tire la conséquence à l'écran : aucun total.
 *
 * Paramètres `[type_code, code, grille, …filtres, …règnes]`.
 */
export function buildTerritoireMaillesComptesSql(
  opts: OptionsMaillesTerritoire,
): { sql: string; params: ParamMailles[] } {
  const q = sqlComptesMaillesZone(versAccesseur(opts))
  return { sql: q.sql, params: q.params as ParamMailles[] }
}

/**
 * Observations du territoire, mêmes filtres que la carte, diffusées à une maille plus large que la
 * grille servie (C2 de la story `backlog-sensibilite-5b`). Une ligne `{ n }`. Sur M10, 0 en
 * pratique ; le compteur prend son sens avec une grille plus fine.
 */
export function buildTerritoireMaillesNonRepresenteesSql(
  opts: OptionsMaillesTerritoire,
): { sql: string; params: ParamMailles[] } {
  const q = sqlNonRepresenteesMailles(versAccesseur(opts))
  return { sql: q.sql, params: q.params as ParamMailles[] }
}

/**
 * **La requête servie par la route** : les comptes, plus la géométrie simplifiée.
 *
 * ✅ **La jonction ne peut pas être trouée** : depuis `backlog-sensibilite-4`, `geom_simplified`
 * porte toutes les zones de `ref_geo` de ses types, donc toute maille comptée y a sa géométrie.
 * ⛔ Aucun repli « géométrie manquante » à écrire. Le filtre « zone qui porte des données
 * publiques » est appliqué à la lecture (`contoursZones.ts`), pas dans la VM.
 *
 * @param geomVm nom qualifié de `geom_simplified`, **résolu par `vm()`** chez l'appelant
 *               (INV-003 : jamais `web.` en dur — la route est dans `src/**`, le spike non).
 */
export function buildTerritoireMaillesSql(
  opts: OptionsMaillesTerritoire,
  geomVm: string,
): { sql: string; params: ParamMailles[] } {
  const comptes = buildTerritoireMaillesComptesSql(opts)

  const sql = `
    SELECT
      agg.maille       AS code_zone,
      agg.nb_obs,
      g.geometry_json  AS geometry
    FROM (${comptes.sql}) agg
    JOIN ${geomVm} g
      ON g.area_code = agg.maille
     AND ${sqlGrilleMailleServie('g')}
    ORDER BY agg.nb_obs DESC
  `

  return { sql, params: comptes.params }
}
