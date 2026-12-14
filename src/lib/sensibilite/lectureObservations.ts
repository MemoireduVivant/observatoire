// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'accesseur des observations : le SEUL point de passage de `src/` vers les observations de la
 * couche de diffusion. Lecteurs fins (story `backlog-sensibilite-5a`, G1) : points, liste
 * « données limitées », compteur des observations non dessinées, existence d'une fiche. Lecteurs
 * agrégés (story `backlog-sensibilite-5b`) : calendrier d'une zone, comptes de mailles d'un
 * territoire par grille, journalier de repli d'une fiche. Aucun fichier de `src/` ne lit la
 * source : l'application ne lit que la couche (INV-012).
 *
 * ⛔ Une route qui sert une observation individuelle ou sa géométrie (granularité `fine` de la
 * barrière) passe par ici, jamais par la source : elle porte des observations sensibles au
 * mètre près, la couche ne porte que ce qui est diffusé, au grain diffusé. Garde
 * `diffusionCablage.test.ts` (ce fichier est le seul de `src/` à nommer
 * `diffusion('obs_diffusion')` et `diffusion('obs_zone_publique')`).
 *
 * Règles de lecture :
 *   - seul le grain `precis` se dessine (D-R15) : point = `sensi_grain = 'precis'` et une
 *     géométrie ponctuelle ; tout le reste de ce qui est diffusé se COMPTE, sans se dessiner
 *     (`nb_non_ponctuelles`), et une observation `non_diffuse` n'existe pas (elle n'est pas dans
 *     la couche) ;
 *   - double jointure TaxRef `t` / `tref` sur `o.cd_nom`, le prédicat taxon sur `tref` (règle de
 *     `docs/sql-geonature.md`, arbitrage B3). ⚠️ La jointure de `tref` porte aussi `tref.cd_nom = o.cd_ref` :
 *     c'est le levier d'index (`obs_publique_cd_ref_idx`, la couche n'indexe pas `cd_nom`). La
 *     couche calcule son `cd_ref` par la même double jointure : l'égalité ne retire rien sur une
 *     instance `web`, et sur un adaptateur qui calculerait autrement elle ne peut que restreindre ;
 *   - le périmètre de règnes s'applique ICI, à la lecture, jamais dans la couche figée (D-R16) :
 *     chaque constructeur reçoit le périmètre en argument, résolu par l'appelant avec la valeur
 *     prévisualisée (`getPerimetreRegnes(await getPerimetrePrevisualise())`) ;
 *   - aucune valeur venue de la requête HTTP n'est interpolée : tout passe en `$N`. Les seuls
 *     identifiants interpolés sont des constantes de ce module (colonne de rang vérifiée sur une
 *     liste fermée, `vm('taxref_species_map')`) ; la grille d'une carte de mailles passe en `$3`,
 *     validée par `estCodeGrilleMaille`.
 *
 * Module PUR : ni `pool`, ni `next/server`. Les constructeurs rendent `{ sql, params }` ; l'appelant
 * exécute à travers `interrogerCouche`, qui nomme l'absence de la couche (B7).
 * Documentation : `docs/diffusion/couche.md` § « Lecteurs fins ».
 */
import { diffusion, vm } from '@/lib/dbSchema'
import { estCodeGrilleMaille, type CodeGrilleMaille } from '@/lib/grilleMailles'
import { estPerimetreRestreint, sqlFiltreRegne, sqlPerimetreRegne, type PerimetreRegnes } from '@/lib/perimetreRegnesCore'
import { OBJETS_DIFFUSION } from './coucheDiffusion'

export interface RequeteSql {
  readonly sql: string
  readonly params: unknown[]
}

/** Colonnes de rang supra de TaxRef qu'un prédicat peut viser (liste fermée, interpolée). */
export const COLONNES_RANG_SUPRA = ['regne', 'phylum', 'classe', 'ordre', 'famille'] as const
export type ColonneRangSupra = (typeof COLONNES_RANG_SUPRA)[number]

/**
 * Le taxon lu : une espèce (son `cd_ref`, ou son groupe espèce et sous-espèces, `sse=1`), ou un
 * taxon supra par sa colonne de rang et son `lb_nom` résolu serveur.
 */
export type PredicatTaxon =
  | { readonly kind: 'espece'; readonly groupe: readonly number[] }
  | { readonly kind: 'supra'; readonly colonne: ColonneRangSupra; readonly valeur: string }

/** Filtres de temps de la fiche (`parseGeoFilterParams`), appliqués par le serveur. */
export interface FiltresTemps {
  readonly mois: readonly number[]
  readonly anneeMin: number | null
  readonly anneeMax: number | null
  readonly annees: readonly number[]
}

/** Une zone de territoire, par son type `ref_geo` et son code (constante serveur et valeur HTTP). */
export interface ZoneLue {
  readonly typeCode: string
  readonly areaCode: string
}

// Noms résolus à l'appel, jamais au chargement du module : un test qui double `@/lib/dbSchema`
// sans `diffusion` ne doit pas casser chaque module qui importe l'accesseur.
const obs = () => diffusion('obs_diffusion')
const zonePublique = () => diffusion('obs_zone_publique')

/** Les jointures taxonomiques, depuis l'alias de l'observation (`o`). */
const JOINTURES_TAXREF = `JOIN taxonomie.taxref t    ON t.cd_nom    = o.cd_nom
        JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref AND tref.cd_nom = o.cd_ref`

/** Un point se dessine : grain précis et géométrie ponctuelle. */
const EST_PONCTUELLE = `o.sensi_grain = 'precis' AND o.geom_point IS NOT NULL`

/** Prédicat taxon sur `tref`, valeur en `$1`. */
function predicatSql(p: PredicatTaxon): { clause: string; param: unknown } {
  if (p.kind === 'espece') {
    if (p.groupe.length === 0 || !p.groupe.every((n) => Number.isInteger(n))) {
      throw new Error('lectureObservations : groupe d’espèce vide ou non entier')
    }
    return p.groupe.length > 1
      ? { clause: 'tref.cd_ref = ANY($1::int[])', param: [...p.groupe] }
      : { clause: 'tref.cd_ref = $1', param: p.groupe[0] }
  }
  if (!(COLONNES_RANG_SUPRA as readonly string[]).includes(p.colonne)) {
    throw new Error(`lectureObservations : colonne de rang refusée « ${p.colonne} »`)
  }
  return { clause: `tref.${p.colonne} = $1`, param: p.valeur }
}

/** Clauses temporelles sur `o.date_min`, numérotées à partir de `debut`. */
function clausesTemps(f: FiltresTemps, debut: number): { clause: string; params: unknown[]; suivant: number } {
  const clauses: string[] = []
  const params: unknown[] = []
  let n = debut
  if (f.mois.length > 0) {
    clauses.push(`AND EXTRACT(MONTH FROM o.date_min) = ANY($${n++}::int[])`)
    params.push([...f.mois])
  }
  if (f.anneeMin !== null) {
    clauses.push(`AND EXTRACT(YEAR FROM o.date_min) >= $${n++}`)
    params.push(f.anneeMin)
  }
  if (f.anneeMax !== null) {
    clauses.push(`AND EXTRACT(YEAR FROM o.date_min) <= $${n++}`)
    params.push(f.anneeMax)
  }
  if (f.annees.length > 0) {
    clauses.push(`AND EXTRACT(YEAR FROM o.date_min) = ANY($${n++}::int[])`)
    params.push([...f.annees])
  }
  return { clause: clauses.map((c) => `\n          ${c}`).join(''), params, suivant: n }
}

/** Les `id_area` de la zone, résolus par `ref_geo` (index de `obs_zone_exacte` et `unite_zone`). */
const ZONES_ID_AREA = `ANY(ARRAY(
            SELECT a.id_area FROM ref_geo.l_areas a
              JOIN ref_geo.bib_areas_types bat ON bat.id_type = a.id_type
             WHERE bat.type_code = $1 AND a.area_code = $2))`

// ── Points et compteur, par taxon (fiche espèce, fiche taxon supra) ───────────────────────────

/** Points d'un taxon : `$1` taxon, `$2` limite, puis filtres de temps, puis règnes. */
export function sqlPointsTaxon(o: {
  predicat: PredicatTaxon
  filtresTemps: FiltresTemps
  perimetre: PerimetreRegnes
  limite: number
}): RequeteSql {
  const p = predicatSql(o.predicat)
  const t = clausesTemps(o.filtresTemps, 3)
  const r = sqlFiltreRegne('tref', t.suivant, o.perimetre)
  return {
    sql: `
        SELECT
          o.id_synthese                          AS id_synthese,
          ST_X(o.geom_point)                     AS lon,
          ST_Y(o.geom_point)                     AS lat,
          EXTRACT(YEAR  FROM o.date_min)::int    AS an,
          EXTRACT(MONTH FROM o.date_min)::int    AS mois,
          TO_CHAR(o.date_min, 'YYYY-MM-DD')      AS jour
        FROM ${obs()} o
        ${JOINTURES_TAXREF}
        WHERE ${p.clause}
          AND ${EST_PONCTUELLE}
          AND o.date_min IS NOT NULL${t.clause}${r.clause}
        ORDER BY o.date_min DESC
        LIMIT $2
      `,
    params: [p.param, o.limite, ...t.params, ...r.params],
  }
}

/** Observations diffusées du même taxon, mêmes filtres, qui ne se dessinent pas. Hors `LIMIT`. */
export function sqlNonPonctuellesTaxon(o: {
  predicat: PredicatTaxon
  filtresTemps: FiltresTemps
  perimetre: PerimetreRegnes
}): RequeteSql {
  const p = predicatSql(o.predicat)
  const t = clausesTemps(o.filtresTemps, 2)
  const r = sqlFiltreRegne('tref', t.suivant, o.perimetre)
  return {
    sql: `
        SELECT count(*)::int AS n
        FROM ${obs()} o
        ${JOINTURES_TAXREF}
        WHERE ${p.clause}
          AND NOT (${EST_PONCTUELLE})
          AND o.date_min IS NOT NULL${t.clause}${r.clause}
      `,
    params: [p.param, ...t.params, ...r.params],
  }
}

// ── Points et compteur ventilé, par zone (page territoire) ────────────────────────────────────

/**
 * Points d'une zone : appartenance `exacte` (grain `precis` seul, liens figés par la couche).
 * Paramètres `[type_code, area_code, limite, …règnes]`, ceux de la route d'avant.
 */
export function sqlPointsZone(o: { zone: ZoneLue; perimetre: PerimetreRegnes; limite: number }): RequeteSql {
  const r = sqlFiltreRegne('tref', 4, o.perimetre)
  return {
    sql: `
      SELECT
        o.id_synthese,
        ST_X(o.geom_point)                     AS lon,
        ST_Y(o.geom_point)                     AS lat,
        EXTRACT(YEAR  FROM o.date_min)::int    AS an_obs,
        EXTRACT(MONTH FROM o.date_min)::int    AS mois_obs,
        TO_CHAR(o.date_min, 'YYYY-MM-DD')      AS jour,
        tref.cd_nom::text                      AS cd_ref,
        COALESCE(tref.group1_inpn, 'Inconnu') AS groupe,
        COALESCE(tref.group2_inpn, 'Inconnu') AS group2,
        COALESCE(tref.ordre,       'Inconnu') AS ordre,
        COALESCE(tref.famille,     'Inconnu') AS famille,
        COALESCE(tref.lb_nom,      '')        AS nom_scientifique,
        COALESCE(tref.nom_vern, tref.lb_nom, '') AS nom_vulgaire
      FROM ${zonePublique()} z
      JOIN ${obs()} o ON o.id_synthese = z.id_synthese
      ${JOINTURES_TAXREF}
      WHERE z.zone_id_area = ${ZONES_ID_AREA}
        AND z.appartenance = 'exacte'
        AND ${EST_PONCTUELLE}
        AND o.date_min IS NOT NULL${r.clause}
      ORDER BY o.date_min DESC
      LIMIT $3
    `,
    params: [o.zone.typeCode, o.zone.areaCode, o.limite, ...r.params],
  }
}

/**
 * Observations diffusées de la zone qui ne s'y dessinent pas (appartenance `diluee`, ou exacte
 * sans point), ventilées au grain des VMs zonales `(an, mois, cd_ref)` : la carte du territoire
 * filtre ses points côté client, le compteur doit pouvoir suivre (arbitrage B4). Aucune
 * information nouvelle : c'est le grain de `observatoire_*`.
 */
export function sqlNonPonctuellesZone(o: { zone: ZoneLue; perimetre: PerimetreRegnes }): RequeteSql {
  const r = sqlFiltreRegne('tref', 3, o.perimetre)
  return {
    sql: `
      SELECT
        EXTRACT(YEAR  FROM o.date_min)::int    AS an,
        EXTRACT(MONTH FROM o.date_min)::int    AS mois,
        tref.cd_nom::text                      AS cd_ref,
        count(DISTINCT o.id_synthese)::int     AS n
      FROM ${zonePublique()} z
      JOIN ${obs()} o ON o.id_synthese = z.id_synthese
      ${JOINTURES_TAXREF}
      WHERE z.zone_id_area = ${ZONES_ID_AREA}
        AND NOT (z.appartenance = 'exacte' AND ${EST_PONCTUELLE})
        AND o.date_min IS NOT NULL${r.clause}
      GROUP BY 1, 2, 3
      ORDER BY 1, 2, 3
    `,
    params: [o.zone.typeCode, o.zone.areaCode, ...r.params],
  }
}

// ── Liste « données limitées » (fiche espèce) ─────────────────────────────────────────────────

/**
 * Observations d'un taxon, sans rien qui localise : `$1` taxon, `$2` limite, puis règnes.
 * Piège : l'identifiant de l'observation ne sort pas. Les routes de points le servent pour les
 * observations précises ; le servir ici aussi relierait une observation diluée à un point.
 * Il ne reste que dans le tri, pour un ordre stable.
 */
export function sqlObservationsTaxon(o: { predicat: PredicatTaxon; perimetre: PerimetreRegnes; limite: number }): RequeteSql {
  const p = predicatSql(o.predicat)
  const r = sqlFiltreRegne('tref', 3, o.perimetre)
  return {
    sql: `SELECT
          EXTRACT(YEAR  FROM o.date_min)::int      AS an,
          EXTRACT(MONTH FROM o.date_min)::int      AS mois,
          EXTRACT(DAY   FROM o.date_min)::int      AS jour,
          TO_CHAR(o.date_min::date, 'YYYY-MM-DD')  AS date_iso
         FROM ${obs()} o
         ${JOINTURES_TAXREF}
        WHERE ${p.clause}
          AND o.date_min IS NOT NULL${r.clause}
        ORDER BY o.date_min DESC, o.id_synthese DESC
        LIMIT $2`,
    params: [p.param, o.limite, ...r.params],
  }
}

/**
 * Garde « données limitées » (B5) : compte, au plus jusqu'au seuil, ce que la liste listerait.
 * `$1` taxon, `$2` seuil, puis règnes. Rend une ligne `{ n }`, `n ≤ seuil`.
 */
export function sqlGardeDonneesLimitees(o: { predicat: PredicatTaxon; perimetre: PerimetreRegnes; seuil: number }): RequeteSql {
  const p = predicatSql(o.predicat)
  const r = sqlFiltreRegne('tref', 3, o.perimetre)
  return {
    sql: `SELECT count(*)::int AS n FROM (
          SELECT 1
            FROM ${obs()} o
            ${JOINTURES_TAXREF}
           WHERE ${p.clause}
             AND o.date_min IS NOT NULL${r.clause}
           LIMIT $2
        ) diffusees`,
    params: [p.param, o.seuil, ...r.params],
  }
}

// ── Existence d'une fiche (B8) ────────────────────────────────────────────────────────────────

/** Le taxon a-t-il au moins une observation diffusée ? `$1` taxon, puis règnes. Ligne `{ existe }`. */
export function sqlExisteDiffusee(predicat: PredicatTaxon, perimetre: PerimetreRegnes): RequeteSql {
  const p = predicatSql(predicat)
  const r = sqlFiltreRegne('tref', 2, perimetre)
  return {
    sql: `SELECT EXISTS (
          SELECT 1
            FROM ${obs()} o
            ${JOINTURES_TAXREF}
           WHERE ${p.clause}${r.clause}
        ) AS existe`,
    params: [p.param, ...r.params],
  }
}

/**
 * Le même `EXISTS`, CORRÉLÉ à une ligne TaxRef de la requête hôte : les résolveurs d'identité
 * (`especeServerData.ts`) l'intègrent à leur propre requête, un aller-retour de moins.
 *
 * @param cible `colonneCdRef` (espèce) ou `colonneValeur` (supra) : expression `alias.colonne` de
 *        la requête hôte, constante du call-site, jamais une valeur HTTP (vérifiée ici).
 * @param numeroParam numéro du `$N` libre chez l'appelant, pour le périmètre de règnes.
 */
export function sqlClauseExisteDiffusee(
  cible:
    | { readonly kind: 'espece'; readonly colonneCdRef: string }
    | { readonly kind: 'supra'; readonly colonne: ColonneRangSupra; readonly colonneValeur: string },
  perimetre: PerimetreRegnes,
  numeroParam: number,
): { clause: string; params: unknown[] } {
  const hote = cible.kind === 'espece' ? cible.colonneCdRef : cible.colonneValeur
  if (!/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/.test(hote)) {
    throw new Error(`lectureObservations : colonne hôte refusée « ${hote} »`)
  }
  if (cible.kind === 'supra' && !(COLONNES_RANG_SUPRA as readonly string[]).includes(cible.colonne)) {
    throw new Error(`lectureObservations : colonne de rang refusée « ${cible.colonne} »`)
  }
  const predicat = cible.kind === 'espece' ? `tref.cd_ref = ${hote}` : `tref.${cible.colonne} = ${hote}`
  const r = sqlFiltreRegne('tref', numeroParam, perimetre)
  return {
    clause: `EXISTS (
          SELECT 1
            FROM ${obs()} o
            ${JOINTURES_TAXREF}
           WHERE ${predicat}${r.clause}
        )`,
    params: r.params,
  }
}

// ── Lecteurs agrégés (story `backlog-sensibilite-5b`) ──────────────────────────────────────────
//
// Calendrier d'une zone, comptes de mailles d'un territoire, journalier de repli d'une fiche. Ils
// ne servent que des comptes (granularité `agregee`), jamais une observation : la couche leur
// donne les observations diffusées, au grain diffusé, et la règle de grille (D-R15b : une
// observation n'a aucune ligne dans une grille plus fine que son grain) est déjà dans
// `diffusion.unite_zone`. ⛔ Ne pas la réécrire ici.

/** Statuts qu'écartent les VMs zonales, lus par leur CODE (A3 de la story 4) ; NULL conservé. */
const STATUTS_DES_VMS_ZONALES = `(z.statut_observation IS NULL OR z.statut_observation <> 'No')
        AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))`

export type MetriqueCalendrier = 'obs' | 'especes'

/**
 * Calendrier d'une zone : observations (ou espèces) par jour, aux règles des VMs zonales (grain
 * `departement` écarté, mono-mois, statuts par code). La somme des `value` en métrique `obs`
 * égale donc `SUM(nb_obs)` de la VM zonale de la zone (paire `D3`). Une observation n'a qu'une
 * ligne par zone dans `obs_zone_publique` ; le `DISTINCT` protège d'un `area_code` doublé dans
 * `ref_geo`, comme le `GROUP BY a.area_code` des VMs.
 *
 * Métrique `especes` : `COUNT(DISTINCT m.cd_ref_sp)` sans `COALESCE` (INV-004), la carte des
 * espèces jointe sur le taxon de référence du `cd_nom` saisi. Paramètres `[type_code, code,
 * …règnes]`.
 *
 * `non_localise` (story `backlog-sensibilite-7`, jour tramé) : toutes les observations du jour
 * sont diluées dans la zone, aucune n'y est localisée précisément. Lu dans la même requête, sur la
 * même ligne : il ne change ni `value` ni la somme de la paire `D3`.
 */
export function sqlCalendrierZone(o: { zone: ZoneLue; metrique: MetriqueCalendrier; perimetre: PerimetreRegnes }): RequeteSql {
  if (o.metrique !== 'obs' && o.metrique !== 'especes') {
    throw new Error(`lectureObservations : métrique de calendrier refusée « ${String(o.metrique)} »`)
  }
  const especes = o.metrique === 'especes'
  const r = sqlPerimetreRegne(3, o.perimetre, 'z')
  const jointures = [
    especes ? `JOIN taxonomie.taxref t ON t.cd_nom = z.cd_nom\n      LEFT JOIN ${vm('taxref_species_map')} m ON m.cd_ref = t.cd_ref` : '',
    r.joins,
  ].filter(Boolean)
  return {
    sql: `
      SELECT TO_CHAR(z.date_min::date, 'YYYY-MM-DD') AS day,
             ${especes ? 'COUNT(DISTINCT m.cd_ref_sp)' : 'COUNT(DISTINCT z.id_synthese)'} AS value,
             bool_and(z.appartenance = 'diluee') AS non_localise
      FROM ${zonePublique()} z${jointures.map((j) => `\n      ${j}`).join('')}
      WHERE z.zone_id_area = ${ZONES_ID_AREA}
        AND z.sensi_grain <> 'departement'
        AND z.date_min IS NOT NULL
        AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
        AND ${STATUTS_DES_VMS_ZONALES}${r.clause}
      GROUP BY z.date_min::date
      ORDER BY z.date_min::date
    `,
    params: [o.zone.typeCode, o.zone.areaCode, ...r.params],
  }
}

/** Ce que la carte de mailles d'un territoire peut filtrer (route `territoires/mailles`). */
export interface FiltresMailles {
  /** Grille des comptes : constante serveur validée, toujours en `$3`, jamais lue d'un paramètre HTTP. */
  readonly grille: CodeGrilleMaille
  readonly filtres?: FiltresTemps
  /** Paires année-mois `YYYY-MM` (filtre calendrier, testé par paire, jamais en mois × années). */
  readonly dates?: readonly string[]
  /** `cd_ref` retenus ; `undefined`/`null` = aucun filtre, `[]` = carte vide (contrat 18-37). */
  readonly cdRefs?: readonly number[] | null
  readonly perimetre: PerimetreRegnes
}

/**
 * Jointures et clauses des filtres de la carte de mailles, sur l'alias `zt` (la zone du
 * territoire), numérotées à partir de `$4`. Rien n'est posé si rien ne l'exige : sans filtre
 * taxonomique ni périmètre restreint, aucune jointure TaxRef.
 */
function filtresMaillesSql(o: FiltresMailles): { joins: string; clauses: string; params: unknown[] } {
  if (!estCodeGrilleMaille(o.grille)) throw new Error(`lectureObservations : grille refusée « ${String(o.grille)} »`)
  const f = o.filtres
  const dates = (o.dates ?? []).filter((d) => /^\d{4}-\d{2}$/.test(d))
  const cdRefs = o.cdRefs ?? undefined
  if (cdRefs !== undefined && !cdRefs.every((n) => Number.isInteger(n))) {
    throw new Error('lectureObservations : cd_ref non entier dans le filtre de la carte')
  }
  const besoinTaxref = cdRefs !== undefined || estPerimetreRestreint(o.perimetre)
  const clauses: string[] = []
  const params: unknown[] = []
  let n = 4
  // ⚠️ Bornes d'années en propre (jamais fusionnées avec le set d'années ni les paires), borne
  // haute EXCLUE : la colonne est un `timestamp` (revue adverse de B12b, 2026-09-16).
  if (f?.anneeMin != null) {
    clauses.push(`AND zt.date_min >= make_date($${n++}, 1, 1)`)
    params.push(f.anneeMin)
  }
  if (f?.anneeMax != null) {
    clauses.push(`AND zt.date_min <  make_date($${n++} + 1, 1, 1)`)
    params.push(f.anneeMax)
  }
  if (f && f.annees.length > 0) {
    clauses.push(`AND EXTRACT(YEAR FROM zt.date_min)::int = ANY($${n++}::int[])`)
    params.push([...f.annees])
  }
  if (f && f.mois.length > 0) {
    clauses.push(`AND EXTRACT(MONTH FROM zt.date_min)::int = ANY($${n++}::int[])`)
    params.push([...f.mois])
  }
  if (dates.length > 0) {
    clauses.push(`AND (EXTRACT(YEAR FROM zt.date_min)::int * 100 + EXTRACT(MONTH FROM zt.date_min)::int) = ANY($${n++}::int[])`)
    params.push(dates.map((d) => Number(d.slice(0, 4)) * 100 + Number(d.slice(5, 7))))
  }
  if (cdRefs !== undefined) {
    clauses.push(`AND tref.cd_nom = ANY($${n++}::int[])`)
    params.push([...cdRefs])
  }
  const r = sqlFiltreRegne('tref', n, o.perimetre)
  if (r.clause) clauses.push(r.clause.trim())
  params.push(...r.params)
  return {
    joins: besoinTaxref
      ? `\n      JOIN taxonomie.taxref t    ON t.cd_nom    = zt.cd_nom\n      JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref`
      : '',
    clauses: clauses.map((c) => `\n        ${c}`).join(''),
    params,
  }
}

/**
 * Comptes de mailles d'un territoire, pour la grille `o.grille` : chaque cellule compte les
 * observations du territoire qui y apparaissent (exactes ou diluées). Une observation `maille10`
 * n'a aucune ligne M1, M2 ni M5 : elle n'entre dans aucune de leurs cellules, la couche l'a
 * décidé ; elle est comptée par {@link sqlNonRepresenteesMailles}.
 *
 * ⚠️ Les cellules se cherchent observation par observation (`LATERAL … OFFSET 0`, la même
 * barrière dans le `NOT EXISTS` du compteur) : sans elle, le planificateur peut joindre par hash
 * TOUTES les lignes de la grille de l'instance, pour une commune de cent observations. Mesuré
 * sur le volume synthétique du harnais le 2026-10-10 ; la forme ne dépend plus des statistiques.
 *
 * ⛔ La somme des comptes n'est pas un nombre d'observations (une observation diluée apparaît
 * dans plusieurs cellules) : la route ne publie aucun total (AC18 de B12b).
 * Paramètres `[type_code, code, grille, …filtres, …règnes]`. Colonnes `maille`, `nb_obs`.
 */
export function sqlComptesMaillesZone(o: { zone: ZoneLue } & FiltresMailles): RequeteSql {
  const f = filtresMaillesSql(o)
  return {
    sql: `
      SELECT zm.zone_area_code AS maille, count(DISTINCT zt.id_synthese)::bigint AS nb_obs
      FROM ${zonePublique()} zt
      CROSS JOIN LATERAL (
        SELECT g.zone_area_code FROM ${zonePublique()} g
         WHERE g.id_synthese = zt.id_synthese AND g.zone_type_code = $3
        OFFSET 0) zm${f.joins}
      WHERE zt.zone_id_area = ${ZONES_ID_AREA}${f.clauses}
      GROUP BY 1
    `,
    params: [o.zone.typeCode, o.zone.areaCode, o.grille, ...f.params],
  }
}

/**
 * Observations du territoire, mêmes filtres que la carte, diffusées à une maille plus large que
 * la grille : grain autre que `precis` et aucune ligne dans la grille (C2). Une observation
 * `precis` sans cellule (en mer) n'est pas « diffusée à une maille plus large » et ne compte pas.
 * Mêmes paramètres que {@link sqlComptesMaillesZone}. Une ligne `{ n }`.
 */
export function sqlNonRepresenteesMailles(o: { zone: ZoneLue } & FiltresMailles): RequeteSql {
  const f = filtresMaillesSql(o)
  return {
    sql: `
      SELECT count(DISTINCT zt.id_synthese)::int AS n
      FROM ${zonePublique()} zt${f.joins}
      WHERE zt.zone_id_area = ${ZONES_ID_AREA}
        AND zt.sensi_grain <> 'precis'
        AND NOT EXISTS (
          SELECT 1 FROM ${zonePublique()} zm
           WHERE zm.id_synthese = zt.id_synthese AND zm.zone_type_code = $3
          OFFSET 0)${f.clauses}
    `,
    params: [o.zone.typeCode, o.zone.areaCode, o.grille, ...f.params],
  }
}

/**
 * Densité journalière d'un taxon, repli de la VM `observatoire_calendrier_densite` quand elle
 * manque (C5) : mêmes règles qu'elle (`COUNT(*)`, `date_min IS NOT NULL` seul, toute observation
 * diffusée). `$1` taxon, puis règnes. Colonnes `date_iso`, `nb_obs`.
 */
export function sqlJournalierCouche(o: { predicat: PredicatTaxon; perimetre: PerimetreRegnes }): RequeteSql {
  const p = predicatSql(o.predicat)
  const r = sqlFiltreRegne('tref', 2, o.perimetre)
  return {
    sql: `
        SELECT
          to_char(o.date_min, 'YYYY-MM-DD') AS date_iso,
          COUNT(*)::bigint                  AS nb_obs
        FROM ${obs()} o
        ${JOINTURES_TAXREF}
        WHERE ${p.clause}
          AND o.date_min IS NOT NULL${r.clause}
        GROUP BY to_char(o.date_min, 'YYYY-MM-DD')
        ORDER BY date_iso
      `,
    params: [p.param, ...r.params],
  }
}

// ── Couche absente (B7) ───────────────────────────────────────────────────────────────────────

/** `undefined_table` (couche jamais construite) et `insufficient_privilege` (droits non posés). */
export const CODES_COUCHE_INDISPONIBLE: ReadonlySet<string> = new Set(['42P01', '42501'])

/**
 * La couche ne se lit pas : nommée pour ne JAMAIS être confondue avec un repli. ⛔ L'erreur ne
 * porte pas le `code` PostgreSQL en propriété : les routes qui replient en silence sur un `42P01`
 * (VM absente, INV-005) ne la reconnaissent pas, et une couche absente reste bruyante partout.
 */
export class CoucheIndisponibleError extends Error {
  readonly codePg: string
  constructor(codePg: string, options?: { cause?: unknown }) {
    super(`couche de diffusion indisponible (${codePg})`, options)
    this.name = 'CoucheIndisponibleError'
    this.codePg = codePg
  }
}

export function estCoucheIndisponible(err: unknown): err is CoucheIndisponibleError {
  return err instanceof CoucheIndisponibleError || (err as { name?: unknown } | null)?.name === 'CoucheIndisponibleError'
}

/**
 * Le message PostgreSQL nomme-t-il un objet de la couche ? `relation "diffusion.obs_zone_publique"
 * does not exist` (nom qualifié tel qu'écrit dans la requête), `permission denied for schema
 * diffusion`, `permission denied for view obs_zone_publique` (nom nu). Un objet hors couche
 * (`web.geom_simplified`, `web.taxref_species_map`) ne le nomme pas.
 */
export function messageNommeLaCouche(message: unknown): boolean {
  if (typeof message !== 'string') return false
  if (/\bdiffusion\.[a-z_]+/.test(message) || /\bschema "?diffusion"?/.test(message)) return true
  return OBJETS_DIFFUSION.some((nom) => new RegExp(`\\b(?:view|table|relation|materialized view) "?${nom}"?(?:\\b|$)`).test(message))
}

/**
 * Exécute une lecture de la couche. Un `42P01` ou un `42501` devient `CoucheIndisponibleError` ;
 * ⛔ jamais de repli vers la source : il rouvrirait la fuite sans bruit (B7).
 *
 * `requeteMixte` (lecteurs agrégés, C4 de la story 5b) : la requête lit aussi des objets hors de
 * la couche (`taxref_species_map`, `geom_simplified`), dont l'absence garde son traitement propre
 * (500, ou repli INV-005). L'erreur n'est alors celle de la couche que si son message la nomme.
 */
export async function interrogerCouche<T>(lecture: () => Promise<T>, options?: { requeteMixte?: boolean }): Promise<T> {
  try {
    return await lecture()
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code
    if (typeof code === 'string' && CODES_COUCHE_INDISPONIBLE.has(code)) {
      if (!options?.requeteMixte || messageNommeLaCouche((err as { message?: unknown }).message)) {
        throw new CoucheIndisponibleError(code, { cause: err })
      }
    }
    throw err
  }
}
