// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * POINT DE PASSAGE UNIQUE du comptage d'OBSERVATIONS DISTINCTES des fiches
 * (story `backlog-comptage-obs-distinctes-1-fiches`, D2).
 *
 * ────────────────────────────────────────────────────────────────────────────
 * ⛔ DEUX MESURES, DEUX NOMS, ET LE MÉLANGE NE CASSE RIEN DE VISIBLE.
 *
 * `nb_obs`          — compte des RATTACHEMENTS (grain `observatoire_*` : zone × an × mois
 *                     × cd_ref). ⚠️ Il est JUSTE, et il doit le rester : c'est lui qui sert
 *                     la carte choroplèthe, `territoire_stats_summary`, `home_commune_stats`
 *                     et toute page territoire — toutes surfaces à zone UNIQUE, où la somme
 *                     ne franchit aucune frontière (mesuré sur les 3 787 communes :
 *                     gonflement 0,0 %, corrélation de rang 1,0000). ADDITIF par zone.
 *
 * `nb_obs_distinct` — compte des OBSERVATIONS (`COUNT(DISTINCT id_synthese)`, grain SANS
 *                     dimension zone). NON ADDITIF par zone, par construction.
 *
 * ⛔ L'ADDITIVITÉ EST PERDUE, ET C'EST ASSUMÉ (D3) : la somme des compteurs communaux
 * DÉPASSERA le total de ~26 %. C'est une propriété mathématique d'un ensemble, pas un
 * défaut à réparer. ⛔ Ne pas chercher une structure décomposable (HLL et consorts : 1 à 2 %
 * d'erreur, inacceptable sur un chiffre servi comme officiel).
 *
 * ⚠️ POURQUOI UN MODULE, ET PAS DEUX CONSTANTES. Ce fichier possède à la fois LES NOMS DE VM
 * et LES REQUÊTES. C'est ce qui rend la garde statique tenable : `nb_obs_distinct` et les
 * deux noms de VM n'apparaissent NULLE PART AILLEURS dans `src/**`, donc tout call-site neuf
 * doit passer par ici — c'est-à-dire par ce bandeau. Un call-site qui mélangerait les deux
 * mesures ne lèverait aucune erreur, ne rougirait aucun type, et afficherait simplement deux
 * chiffres qui se contredisent dans la même page. Garde : `comptageZoneCablage.test.ts`,
 * valve `comptage-zone-exempt: <raison>` bornée à la ligne. Même figure qu'`especeComptable.ts`
 * (INV-004) un cran plus bas : sur l'axe ZONE au lieu de l'axe TAXON.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * ⚠️ PÉRIMÈTRE SERVI PAR CES BUILDERS : le chemin FROID (URL nue) ET, depuis la story
 * `backlog-comptage-obs-distinctes-3-fiches-filtrees`, le chemin FILTRÉ SANS LIEU (§ « Chemin
 * filtré » plus bas). Le chemin filtré AVEC lieu reste sur les builders live de
 * `taxonStatsQueries.ts` : une somme bornée à UNE zone est exacte. `D-COMPTAGE-FILTRE` est soldé.
 *
 * ⚠️ MULTI-TENANT (D4) : VM absente (`42P01`, instance `mdv`) ou taxon absent ⇒ FALLBACK
 * GRACIEUX vers le comportement d'AVANT la story. ⛔ JAMAIS un 500, ⛔ JAMAIS UN 0 AFFICHÉ :
 * un compteur à zéro est un mensonge pire que le gonflement. Les VM ne sont PAS dans
 * `HEALTH_EXPECTED_VMS` (INV-005 — sinon restart-loop Coolify).
 *
 * ⚠️ `SUM(nb_obs_distinct)` SUR L'AXE TEMPS EST EXACT, et c'est MESURÉ, pas supposé
 * (2026-09-21, Pinson des arbres 4564 : 88 375 par sommation des mois = 88 375 recalculé
 * depuis la source au même périmètre). Une observation a exactement UNE `date_min`, donc
 * elle occupe exactement UNE ligne par cd_ref. C'est ce qui permet au KPI, à la phéno, à
 * l'annuel et à l'an×mois de tomber tous de la même VM — et de ne pas pouvoir se contredire.
 *
 * ⚠️ Le SQL ci-dessous projette la colonne sous l'alias `nb_obs`. C'est VOULU : le contrat de
 * sortie des routes ne change pas (un seul champ `nb_obs` dans le payload, aucun client à
 * recâbler). ⛔ C'est précisément pour cela que la DISCIPLINE DU NOM doit vivre côté SQL, où
 * les deux mesures coexistent : une fois l'alias posé, plus rien en aval ne distingue les deux.
 *
 * Multi-tenant : accès par `vm()` uniquement (INV-003), jamais `web.` en dur.
 */
// INV-009 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-009
// INV-013 (énoncé canonique: docs/invariants/README.md) : les mesures distinctes de ce module
// viennent de VMs construites sur la couche de diffusion, où une observation diluée dans
// plusieurs zones compte une fois ; un total multi-zones n'est jamais une somme de VMs zonales.
// @invariant:INV-013
import { vm } from '@/lib/dbSchema'
import { SQL_EST_ESPECE } from '@/lib/especeComptable'
import { buildStatsFilterClauses, predicatPerimetre, predicatLieu, type LieuFilter, type StatsFilterOpts } from '@/lib/taxonStatsQueries'
import { sqlFiltreRegne, type PerimetreRegnes } from '@/lib/perimetreRegnesCore'

/**
 * Ligne d'un KPI VM-first : la mesure distincte ET son repli, ramenés par la MÊME requête.
 *
 * ⚠️ `nb_obs_distinct` vaut `null` QUAND LA VM NE PORTE PAS LE TAXON — un `SUM` sans ligne
 * rend `NULL`. C'est un SIGNAL, pas une valeur. ⛔ Ne jamais le `COALESCE` à 0 côté SQL :
 * on ne distinguerait plus « aucune observation » de « VM en retard ».
 */
export interface LigneKpiObsDistinctes {
  nb_obs_distinct: string | number | null
  nb_obs_zone: string | number | null
}

/**
 * ⛔ LA RÈGLE DE REPLI, ÉCRITE UNE SEULE FOIS — c'est la garantie « jamais un 0 » de D4.
 *
 * Les deux routes de fiche en ont besoin, et recopier `a ?? b` chez chacune serait la
 * duplication la plus discrète du lot : les deux copies resteraient vertes en divergeant, et
 * le jour où l'une d'elles écrirait `COALESCE(…, 0)` ou `?? 0`, une fiche afficherait
 * « 0 observation » sur une instance dont la VM a simplement pris du retard — un mensonge
 * PIRE que le gonflement que toute la story corrige.
 *
 * ⚠️ `??` et non `||` : `0` est une valeur LÉGITIME ici (un taxon sans observation dans le
 * périmètre), et `||` la remplacerait par la somme de zone.
 */
export function nbObsServi(ligne: LigneKpiObsDistinctes): string | number | null {
  return ligne.nb_obs_distinct ?? ligne.nb_obs_zone
}

/** VM grain `(cd_ref, an_obs, mois_obs)` — `scripts/create_web_mv_espece_temporel.sql`. */
export const vmEspeceTemporel = (): string => vm('observatoire_espece_temporel')

/** VM grain `(rang, nom_taxon, an_obs, mois_obs)` — `scripts/create_web_mv_taxon_temporel_distinct.sql`. */
export const vmTaxonTemporelDistinct = (): string => vm('observatoire_taxon_temporel_distinct')

/* ══════════════════════════════════════════════════════════════════════════
 * FICHE ESPÈCE — `$1` = cd_ref (entier)
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * KPI espèce — le total d'observations distinctes vient de la VM, `nb_communes` / `an_min` /
 * `an_max` restent lus sur la VM de zone.
 *
 * ⛔ `nb_communes` N'EST PAS TOUCHÉ, et ce n'est pas un oubli : il est `COUNT(DISTINCT insee)`,
 * donc déjà JUSTE (le multi-rattachement duplique l'observation, jamais la commune). Le faire
 * bouger serait dégrader une surface qui ne l'a jamais été (AC8).
 *
 * ⚠️ `nb_obs_distinct` SORT VOLONTAIREMENT `NULL` quand la VM ne connaît pas l'espèce — un
 * `SUM` sans ligne rend `NULL`, et ce NULL est le SIGNAL de repli. ⛔ Ne PAS le `COALESCE` à 0
 * ici : la route ne saurait plus distinguer « cette espèce n'a aucune observation » de « la VM
 * est en retard », et afficherait 0 dans le second cas — exactement ce que D4 interdit.
 */
export function buildEspeceKpiObsDistinctesSql(vmZone: string, groupe = false): string {
  // Story `backlog-fiche-espece-perimetre-sous-especes`, `groupe` : `$1` est le groupe de l'espèce
  // et de ses sous-espèces. `nb_communes` reste un `COUNT(DISTINCT insee)` sur le GROUPE (AC8), jamais
  // une somme de `nb_communes` par taxon. Défaut ⇒ SQL byte-identique.
  return `SELECT
            (SELECT SUM(nb_obs_distinct)::bigint
               FROM ${vmEspeceTemporel()}
              WHERE ${predicatPerimetre('cd_ref', groupe)})                       AS nb_obs_distinct,
            COALESCE(SUM(nb_obs), 0)::bigint           AS nb_obs_zone,
            COUNT(DISTINCT insee)::bigint              AS nb_communes,
            MIN(an_obs)::int                           AS an_min,
            MAX(an_obs)::int                           AS an_max
           FROM ${vmZone}
          WHERE ${predicatPerimetre('cd_ref', groupe)}`
}

/** Phéno espèce (SUM par mois). ≡ `buildTaxonPhenoSql` non filtré, mesure distincte. */
export function buildEspecePhenoObsDistinctesSql(groupe = false): string {
  return `SELECT
            mois_obs::int                AS mois_obs,
            SUM(nb_obs_distinct)::bigint AS nb_obs
           FROM ${vmEspeceTemporel()}
          WHERE ${predicatPerimetre('cd_ref', groupe)}
            AND mois_obs IS NOT NULL
          GROUP BY mois_obs
          ORDER BY mois_obs`
}

/**
 * Évolution annuelle espèce (SUM par an). ≡ `buildTaxonAnnuelSql` non filtré, mesure distincte.
 *
 * ⚠️ Pas de `nb_especes` ici, et ce n'est pas une omission : côté espèce il vaut trivialement 1
 * et la route ne le mappe pas (`annuel = rows.map(({ an_obs, nb_obs }) => …)`). L'émettre
 * obligerait cette VM à porter `cd_ref_sp`, donc à connaître INV-004, pour une valeur ignorée.
 */
export function buildEspeceAnnuelObsDistinctesSql(groupe = false): string {
  return `SELECT
            an_obs::int                  AS an_obs,
            SUM(nb_obs_distinct)::bigint AS nb_obs
           FROM ${vmEspeceTemporel()}
          WHERE ${predicatPerimetre('cd_ref', groupe)}
            AND an_obs IS NOT NULL
          GROUP BY an_obs
          ORDER BY an_obs`
}

/** Phéno annualisée espèce (an × mois). ≡ `buildTaxonAnMoisSql` non filtré, mesure distincte. */
export function buildEspeceAnMoisObsDistinctesSql(groupe = false): string {
  return `SELECT
            an_obs::int                  AS an_obs,
            mois_obs::int                AS mois_obs,
            SUM(nb_obs_distinct)::bigint AS nb_obs
           FROM ${vmEspeceTemporel()}
          WHERE ${predicatPerimetre('cd_ref', groupe)}
            AND an_obs   IS NOT NULL
            AND mois_obs IS NOT NULL
          GROUP BY an_obs, mois_obs
          ORDER BY an_obs, mois_obs`
}

/* ══════════════════════════════════════════════════════════════════════════
 * FICHE TAXON SUPRA — `$1` = rang (whitelisté), `$2` = nom_taxon (`lb_nom`)
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * KPI taxon — total distinct depuis la VM, le reste (`nb_especes`, `nb_zones`, bornes) reste
 * lu sur `observatoire_taxon_rangs`.
 *
 * ⛔ `nb_especes` est un `COUNT(DISTINCT cd_ref_sp)` : déjà JUSTE (le multi-rattachement
 * duplique l'observation, jamais l'espèce — vérifié contre la source sur 5 années, écart nul)
 * et régi par INV-004. Le recalculer ici le ferait sortir de son passage obligé.
 *
 * ⚠️ Si la VM de comptage distinct est absente, CETTE REQUÊTE ENTIÈRE échoue en `42P01` et
 * l'appelant retombe sur le live — donc sur le comportement d'avant la story, KPI gonflé
 * compris. C'est le contrat D4 : dégradation gracieuse, jamais un 500, jamais un 0.
 */
export function buildTaxonKpiObsDistinctesSql(vmRangs: string): string {
  return `SELECT
            (SELECT SUM(nb_obs_distinct)::bigint
               FROM ${vmTaxonTemporelDistinct()}
              WHERE rang = $1 AND nom_taxon = $2)      AS nb_obs_distinct,
            r.nb_obs                                   AS nb_obs_zone,
            r.nb_especes,
            r.nb_zones,
            r.an_min,
            r.an_max
           FROM ${vmRangs} r
          WHERE r.rang = $1 AND r.nom_taxon = $2`
}

/** Phéno taxon (SUM par mois). ≡ `buildTaxonPhenoSql` non filtré, mesure distincte. */
export function buildTaxonPhenoObsDistinctesSql(): string {
  return `SELECT
            mois_obs::int                AS mois_obs,
            SUM(nb_obs_distinct)::bigint AS nb_obs
           FROM ${vmTaxonTemporelDistinct()}
          WHERE rang = $1 AND nom_taxon = $2
            AND mois_obs IS NOT NULL
          GROUP BY mois_obs
          ORDER BY mois_obs`
}

/** Phéno annualisée taxon (an × mois). ≡ `buildTaxonAnMoisSql` non filtré, mesure distincte. */
export function buildTaxonAnMoisObsDistinctesSql(): string {
  return `SELECT
            an_obs::int                  AS an_obs,
            mois_obs::int                AS mois_obs,
            SUM(nb_obs_distinct)::bigint AS nb_obs
           FROM ${vmTaxonTemporelDistinct()}
          WHERE rang = $1 AND nom_taxon = $2
            AND an_obs   IS NOT NULL
            AND mois_obs IS NOT NULL
          GROUP BY an_obs, mois_obs
          ORDER BY an_obs, mois_obs`
}

/**
 * Évolution annuelle taxon — `nb_obs` distinct (VM de comptage) ET `nb_especes`
 * (`observatoire_taxon_especes`), en UNE requête.
 *
 * ⛔ `FULL JOIN`, et une seule requête — deux décisions, deux raisons distinctes.
 *  - UNE requête : les deux valeurs alimentent la MÊME série. En deux allers-retours, elles
 *    pourraient être servies par deux états de la base (refresh entre les deux) et la courbe
 *    porterait deux millésimes. C'est aussi un client de pool en moins (budget A7).
 *  - `FULL JOIN` plutôt qu'`INNER` : les deux VM ont le même périmètre, donc le même jeu
 *    d'années — mais si l'une prend du retard au refresh, un `INNER JOIN` FERAIT DISPARAÎTRE
 *    des années de la courbe, en silence. Le `FULL JOIN` laisse le trou visible (une valeur
 *    nulle) au lieu d'escamoter le point.
 */
export function buildTaxonAnnuelObsDistinctesSql(vmEspeces: string): string {
  return `SELECT
            COALESCE(d.an_obs, e.an_obs)::int AS an_obs,
            d.nb_obs                          AS nb_obs,
            e.nb_especes                      AS nb_especes
           FROM (
             SELECT an_obs, SUM(nb_obs_distinct)::bigint AS nb_obs
               FROM ${vmTaxonTemporelDistinct()}
              WHERE rang = $1 AND nom_taxon = $2
                AND an_obs IS NOT NULL
              GROUP BY an_obs
           ) d
           FULL JOIN (
             SELECT an_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_especes
               FROM ${vmEspeces}
              WHERE rang = $1 AND nom_taxon = $2
                AND an_obs IS NOT NULL
              GROUP BY an_obs
           ) e ON e.an_obs = d.an_obs
          ORDER BY 1`
}

/* ══════════════════════════════════════════════════════════════════════════
 * CHEMIN FILTRÉ SANS LIEU — story `backlog-comptage-obs-distinctes-3-fiches-filtrees` (D4)
 *
 * Le re-fetch serveur du mode dégradé (`/stats`, `/statuts` filtrés) sommait `nb_obs` sur toutes
 * les communes dès qu'un axe était posé : le KPI « depuis 2000 » d'une grosse espèce dépassait
 * celui de la période entière. Sans lieu, les sommes filtrées lisent désormais
 * `observatoire_espece_temporel` (grain `cd_ref × an × mois`, observations distinctes), jointe au
 * catalogue pour porter l'axe groupe, l'axe taxo et le périmètre de rang. Exact parce que la mesure
 * s'additionne sur `cd_ref`, l'année et le mois (0 observation portant deux `cd_ref`, mesuré) —
 * JAMAIS sur la zone, d'où l'interdiction du lieu dans ces builders.
 *
 * ⛔ LES CLAUSES SUIVENT L'ORDRE ET LA FORME DE `buildStatsFilterClauses` (mois → borne min →
 * borne max → set d'années → cd_refs → groupes → taxo) pour que leurs paramètres `$N` soient
 * EXACTEMENT ceux de la requête de zone jumelle : le KPI embarque la sous-requête distincte à côté
 * de l'agrégat de zone, dans UNE requête, avec UN tableau de paramètres. Une divergence d'ordre
 * lierait une borne d'année à un mois, sans erreur. Verrou : `comptageObsDistinctesFiltre.test.ts`.
 * ══════════════════════════════════════════════════════════════════════════ */

/** Périmètre de la matière distincte : une espèce (`$1` = cd_ref) ou un taxon (`$1` = lb_nom). */
export type PerimetreDistinct =
  /** `groupe` : `$1` est le groupe espèce + sous-espèces (story sous-espèces) ; défaut = un `cd_ref`. */
  | { kind: 'espece'; groupe?: boolean }
  | { kind: 'taxon'; rangCol: string }

const vmCatalogue = (): string => vm('observatoire_especes_catalogue')

/** `FROM` commun : la VM distincte jointe au catalogue (taxonomie, groupe, colonne de rang). */
function fromDistinct(): string {
  return `FROM ${vmEspeceTemporel()} t
           JOIN ${vmCatalogue()} c ON c.cd_ref = t.cd_ref`
}

function perimetreSql(p: PerimetreDistinct): string {
  // `rangCol` vient de `RANG_COL` via `perimetreSupra` : constante serveur whitelistée, jamais HTTP.
  return p.kind === 'espece' ? predicatPerimetre('t.cd_ref', p.groupe) : `c.${p.rangCol} = $1`
}

/**
 * Clauses du filtrage distinct, à partir de `$2`. ⛔ `opts.lieu` doit être nul : la matière distincte
 * n'a pas de zone (un lieu posé ⇒ la route reste sur la somme de zone, exacte). `taxo.col` est
 * whitelisté par la route (`TAXO_FILTER_COLS` / `taxoSubgroupCol`), tous présents au catalogue.
 */
export function clausesObsDistinctesFiltre(
  opts: StatsFilterOpts,
): { clause: string; extraParams: (number | number[] | string | string[])[] } {
  if (opts.lieu) throw new Error('clausesObsDistinctesFiltre : un lieu posé se compte sur la zone, jamais ici')
  const clauses: string[] = []
  const extraParams: (number | number[] | string | string[])[] = []
  let idx = 2
  const f = opts.filters
  if (f) {
    if (f.mois.length > 0) { clauses.push(`AND t.mois_obs = ANY($${idx++}::int[])`); extraParams.push(f.mois) }
    if (f.anneeMin !== null) { clauses.push(`AND t.an_obs >= $${idx++}`); extraParams.push(f.anneeMin) }
    if (f.anneeMax !== null) { clauses.push(`AND t.an_obs <= $${idx++}`); extraParams.push(f.anneeMax) }
    if (f.annees.length > 0) { clauses.push(`AND t.an_obs = ANY($${idx++}::int[])`); extraParams.push(f.annees) }
  }
  if (opts.cdRefs !== undefined) { clauses.push(`AND t.cd_ref = ANY($${idx++}::int[])`); extraParams.push(opts.cdRefs) }
  if (opts.groupes && opts.groupes.length > 0) { clauses.push(`AND c.group2_inpn = ANY($${idx++}::text[])`); extraParams.push(opts.groupes) }
  if (opts.taxo) { clauses.push(`AND c.${opts.taxo.col} = $${idx++}`); extraParams.push(opts.taxo.value) }
  const clause = clauses.length > 0 ? '\n            ' + clauses.join('\n            ') : ''
  return { clause, extraParams }
}

/**
 * KPI filtré sans lieu, en UNE requête : la somme distincte (sous-requête) à côté de l'agrégat de
 * zone INCHANGÉ (communes / espèces / zones / bornes, déjà justes). `nb_obs_distinct` NULL ⇒ aucune
 * ligne distincte sous ce filtre : `nbObsServi` rend alors la somme de zone de la MÊME requête (0 si
 * le filtre est vide des deux côtés, la valeur de zone si la VM est en retard). ⛔ Jamais 0 forcé.
 *
 * `projectionZone` : les colonnes de zone du KPI (espèce : communes ; taxon : espèces + zones).
 */
function kpiFiltreSql(
  p: PerimetreDistinct,
  vmZone: string,
  whereZone: string,
  projectionZone: string,
  opts: StatsFilterOpts,
): { sql: string; extraParams: (number | number[] | string | string[])[] } {
  const zone = buildStatsFilterClauses(opts, 2)
  const distinct = clausesObsDistinctesFiltre(opts)
  const sql = `SELECT
            (SELECT SUM(t.nb_obs_distinct)::bigint
               ${fromDistinct()}
              WHERE ${perimetreSql(p)}${distinct.clause})   AS nb_obs_distinct,
            COALESCE(SUM(nb_obs), 0)::bigint                AS nb_obs_zone,
            ${projectionZone},
            MIN(an_obs)::int                                AS an_min,
            MAX(an_obs)::int                                AS an_max
           FROM ${vmZone}
          WHERE ${predicatPerimetre(whereZone, p.kind === 'espece' && p.groupe)}${zone.clause}`
  // Les deux jeux de clauses partagent le MÊME tableau : c'est l'invariant d'ordre ci-dessus.
  return { sql, extraParams: zone.extraParams }
}

/** KPI espèce filtré sans lieu. `$1` = cd_ref. */
export function buildEspeceKpiObsDistinctesFiltreSql(vmZone: string, codeCol: string, opts: StatsFilterOpts) {
  return kpiFiltreSql({ kind: 'espece', groupe: opts.groupeCdRef }, vmZone, 'cd_ref', `COUNT(DISTINCT ${codeCol})::bigint AS nb_communes`, opts)
}

/** KPI taxon filtré sans lieu. `$1` = lb_nom, `rangCol` = `RANG_COL[rang]`. */
export function buildTaxonKpiObsDistinctesFiltreSql(vmZone: string, codeCol: string, rangCol: string, opts: StatsFilterOpts) {
  return kpiFiltreSql(
    { kind: 'taxon', rangCol },
    vmZone,
    rangCol,
    // INV-004 — `nb_especes` reste le COUNT(DISTINCT cd_ref_sp) de zone (identique sur les deux
    // matières, D7) : il n'est pas recalculé ici.
    `COUNT(DISTINCT cd_ref_sp)::bigint AS nb_especes,
            COUNT(DISTINCT ${codeCol})::bigint AS nb_zones`,
    opts,
  )
}

/** Phéno filtrée sans lieu (SUM par mois). */
export function buildPhenoObsDistinctesFiltreSql(p: PerimetreDistinct, opts: StatsFilterOpts) {
  const { clause, extraParams } = clausesObsDistinctesFiltre(opts)
  const sql = `SELECT
            t.mois_obs::int                AS mois_obs,
            SUM(t.nb_obs_distinct)::bigint AS nb_obs
           ${fromDistinct()}
          WHERE ${perimetreSql(p)}
            AND t.mois_obs IS NOT NULL${clause}
          GROUP BY t.mois_obs
          ORDER BY t.mois_obs`
  return { sql, extraParams }
}

/**
 * Évolution annuelle filtrée sans lieu. Taxon : `nb_especes` = COUNT(DISTINCT cd_ref_sp) du
 * catalogue — même ensemble d'observations que la zone, donc même valeur (D7, INV-004).
 */
export function buildAnnuelObsDistinctesFiltreSql(p: PerimetreDistinct, opts: StatsFilterOpts) {
  const { clause, extraParams } = clausesObsDistinctesFiltre(opts)
  const especes = p.kind === 'taxon' ? ',\n            COUNT(DISTINCT c.cd_ref_sp)::int AS nb_especes' : ''
  const sql = `SELECT
            t.an_obs::int                  AS an_obs,
            SUM(t.nb_obs_distinct)::bigint AS nb_obs${especes}
           ${fromDistinct()}
          WHERE ${perimetreSql(p)}
            AND t.an_obs IS NOT NULL${clause}
          GROUP BY t.an_obs
          ORDER BY t.an_obs`
  return { sql, extraParams }
}

/** Phéno annualisée filtrée sans lieu (an × mois). */
export function buildAnMoisObsDistinctesFiltreSql(p: PerimetreDistinct, opts: StatsFilterOpts) {
  const { clause, extraParams } = clausesObsDistinctesFiltre(opts)
  const sql = `SELECT
            t.an_obs::int                  AS an_obs,
            t.mois_obs::int                AS mois_obs,
            SUM(t.nb_obs_distinct)::bigint AS nb_obs
           ${fromDistinct()}
          WHERE ${perimetreSql(p)}
            AND t.an_obs   IS NOT NULL
            AND t.mois_obs IS NOT NULL${clause}
          GROUP BY t.an_obs, t.mois_obs
          ORDER BY t.an_obs, t.mois_obs`
  return { sql, extraParams }
}

/** Cube statuts pass 1 filtré sans lieu (obs par cd_ref × année). ≡ `buildTaxonStatutsCubeObsSql` hors mesure. */
export function buildStatutsCubeObsDistinctesFiltreSql(rangCol: string, opts: StatsFilterOpts) {
  const { clause, extraParams } = clausesObsDistinctesFiltre(opts)
  const sql = `SELECT
            t.cd_ref::text                 AS cd_ref,
            MAX(c.cd_ref_sp)::text         AS cd_ref_sp,
            MAX(c.group2_inpn)             AS group2_inpn,
            t.an_obs::int                  AS an_obs,
            SUM(t.nb_obs_distinct)::bigint AS nb_obs
           ${fromDistinct()}
          WHERE ${perimetreSql({ kind: 'taxon', rangCol })}
            AND t.an_obs IS NOT NULL${clause}
          GROUP BY t.cd_ref, t.an_obs
          ORDER BY t.cd_ref::int, t.an_obs`
  return { sql, extraParams }
}

/* ══════════════════════════════════════════════════════════════════════════
 * FLUX DISTINCT DE LA FICHE TAXON — story `backlog-comptage-obs-distinctes-3-fiches-filtrees` (D3)
 *
 * La matière que la fiche taxon FILTRE dans le navigateur sans lieu posé : grain `cd_ref × an × mois`
 * en observations distinctes, c'est-à-dire `observatoire_espece_temporel` restreint aux `cd_ref` du
 * taxon. ⚠️ L'additivité sur `cd_ref` est MESURÉE, pas supposée : une observation n'a qu'un `cd_nom`,
 * donc qu'un `cd_ref` (0 observation sur ~1,5 M portant deux `cd_ref`, Aves, 2026-09-21). Sommer ce
 * flux sur n'importe quel sous-ensemble de taxons (groupe, sous-taxon, statut) est donc EXACT.
 * ⛔ Il ne se somme PAS sur les zones : il n'en a pas (INV-009).
 *
 * Deux requêtes plutôt qu'une jointure large : la taxonomie (≤ quelques milliers de `cd_ref`) part
 * UNE fois dans un dictionnaire, les lignes (jusqu'à ~10⁵) ne portent que quatre nombres. Mesuré le
 * 2026-09-30 sur Aves : 26 Mo de JSON en lignes plates, 1,9 Mo en dictionnaire (204 Ko brotli).
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * Taxons du flux distinct, depuis le catalogue (grain `cd_ref`, sans zone). `$1` = `lb_nom` du taxon,
 * comparé à la colonne de rang WHITELISTÉE (`RANG_COL[rang]`, via `perimetreSupra`, jamais un
 * paramètre HTTP). `clauseRegne` : fragment de `sqlFiltreRegne('c', 2, …)` (règle 14), vide sur un
 * périmètre libre ⇒ SQL byte-identique.
 */
export function buildObsDistinctesTaxonsSql(vmCatalogue: string, rangCol: string, clauseRegne: string): string {
  return `SELECT
            c.cd_ref::text     AS cd_ref,
            c.cd_ref_sp::text  AS cd_ref_sp,
            c.nom_valide, c.nom_vern, c.group1_inpn, c.group2_inpn,
            c.ordre, c.famille, c.classe, c.phylum, c.regne
           FROM ${vmCatalogue} c
          WHERE c.${rangCol} = $1${clauseRegne}`
}

/**
 * Lignes du flux distinct : `$1` = tableau des `cd_ref` retenus par {@link buildObsDistinctesTaxonsSql}.
 * ⛔ Pas de `COALESCE(…, 0)` : une ligne n'existe que si l'observation existe.
 */
export function buildObsDistinctesLignesSql(): string {
  return `SELECT
            cd_ref::text                 AS cd_ref,
            an_obs::int                  AS an_obs,
            mois_obs::int                AS mois_obs,
            nb_obs_distinct::bigint      AS nb_obs
           FROM ${vmEspeceTemporel()}
          WHERE cd_ref = ANY($1::int[])
            AND an_obs   IS NOT NULL
            AND mois_obs IS NOT NULL`
}

/* ══════════════════════════════════════════════════════════════════════════
 * FLUX DE LA FICHE ESPÈCE PAR `cd_ref` : story `backlog-fiche-espece-perimetre-sous-especes` (D4)
 *
 * `GET /api/especes/[cd_ref]/obs-distinctes/` sert, pour l'espèce (et ses sous-espèces sous
 * `sse=1`), le même contrat compact que la route taxon : une taxonomie par `cd_ref`, des lignes
 * `[cd_ref, an, mois, nb_obs]`. Les pastilles du bloc « Observations » en sortent ; en mode groupe,
 * la matière distincte de la fiche aussi (repliée sur `an × mois`) : somme des pastilles = KPI, par
 * construction (D7).
 *
 * ⛔ DEUX MESURES, choisies comme côté client (`sourceComptageObs`, D2 de Comptage 3) :
 *   - aucun lieu : observations DISTINCTES (`observatoire_espece_temporel`, {@link buildObsDistinctesLignesSql}) ;
 *   - un lieu    : somme de la ZONE UNIQUE (VM `observatoire_{type}`, {@link buildLignesZoneParCdRefSql}),
 *                  exacte parce qu'elle ne franchit aucune frontière de zone (INV-009) ;
 *   - des lieux  : somme des zones d'UN type (story `backlog-filtres-especes-8`, Q3 option A, même
 *                  forme que la surcouche de l'accueil). Une observation à cheval y compte une fois
 *                  par lieu ; la fiche porte la mention (`MENTION_SOMME_LIEUX`).
 * ══════════════════════════════════════════════════════════════════════════ */

/** Taxonomie des `cd_ref` du groupe, depuis le catalogue. `$1` = tableau de `cd_ref` (résolu serveur). */
export function buildObsDistinctesTaxonsParCdRefSql(vmCatalogue: string): string {
  return `SELECT
            c.cd_ref::text     AS cd_ref,
            c.cd_ref_sp::text  AS cd_ref_sp,
            c.nom_valide, c.nom_vern, c.group1_inpn, c.group2_inpn,
            c.ordre, c.famille, c.classe, c.phylum, c.regne
           FROM ${vmCatalogue} c
          WHERE c.cd_ref = ANY($1::int[])`
}

/**
 * Lignes `cd_ref × an × mois` des zones posées (un ou plusieurs lieux d'UN type). Sous un lieu :
 * somme de zone unique, exacte, `$2` = le code (SQL d'avant la story `backlog-filtres-especes-8`,
 * à l'octet). Sous plusieurs : somme des zones (Q3 option A), `$2` = tableau de codes
 * (`= ANY($2::text[])`). `$1` = groupe de `cd_ref`, `$3` = valeur discriminante (`pnr`/`rnn`) si
 * `typeCol`. `vmZone`, `codeCol`, `typeCol` viennent de la whitelist `getTerritoireConfig` (via
 * `resolveLieuVm`), jamais d'un paramètre HTTP ; les codes ne sont jamais interpolés.
 */
export function buildLignesZoneParCdRefSql(vmZone: string, lieu: LieuFilter): { sql: string; extraParams: (string | string[])[] } {
  const p = predicatLieu(lieu.codeCol, lieu.values, 2)
  const extraParams: (string | string[])[] = [p.param]
  const avecDiscriminant = Boolean(lieu.typeCol && lieu.typeVal)
  if (avecDiscriminant) extraParams.push(lieu.typeVal as string)
  const discriminant = avecDiscriminant ? `
            AND ${lieu.typeCol} = $3` : ''
  const sql = `SELECT
            cd_ref::text                 AS cd_ref,
            an_obs::int                  AS an_obs,
            mois_obs::int                AS mois_obs,
            SUM(nb_obs)::bigint          AS nb_obs
           FROM ${vmZone}
          WHERE cd_ref = ANY($1::int[])
            AND ${p.sql}${discriminant}
            AND an_obs   IS NOT NULL
            AND mois_obs IS NOT NULL
          GROUP BY cd_ref, an_obs, mois_obs`
  return { sql, extraParams }
}

/**
 * Garde de volume du flux distinct (défense en profondeur de la route) : le total distinct du taxon,
 * lu sur la VM de rang — la MÊME mesure que `kpi.nb_obs` du chemin froid, donc la même bascule que le
 * drapeau `donneesVolumineuses` que le client consulte avant de fetcher. `$1` = rang, `$2` = lb_nom.
 * `NULL` si la VM ne porte pas le taxon (retard de refresh) : la route traite ce cas comme indisponible.
 */
export function buildObsDistinctesGardeSql(): string {
  return `SELECT SUM(nb_obs_distinct)::bigint AS total
           FROM ${vmTaxonTemporelDistinct()}
          WHERE rang = $1 AND nom_taxon = $2`
}

/* ══════════════════════════════════════════════════════════════════════════
 * CATALOGUE `/especes` — story `backlog-comptage-especes-1-lot-comptage` (D1, D2, F2, F3)
 *
 * Le catalogue porte, depuis ce lot, les DEUX mesures côte à côte, par leur nom :
 *   - `nb_obs` / `nb_communes`       : rattachements de zone / communes du taxon seul
 *                                      (repli d'une instance d'avant le lot) ;
 *   - `nb_obs_distinct`              : observations distinctes du taxon seul ;
 *   - `nb_obs_sp` / `nb_communes_sp` : mesure REPLIÉE du groupe (espèce + sous-espèces),
 *                                      portée par toutes les lignes du groupe ;
 *   - `est_repr`                     : la ligne qui représente son groupe dans la LISTE.
 * ⛔ Aucun alias `AS nb_obs` côté SQL (rideau R-SQL-4) : la traduction vers le champ `nb_obs` du
 * payload se fait ICI, une fois, dans `mesuresServiesCatalogue`.
 * ══════════════════════════════════════════════════════════════════════════ */

/** Les colonnes que le lot ajoute à `observatoire_especes_catalogue`, lues par leur nom. */
export const COLONNES_COMPTAGE_CATALOGUE = ['nb_obs_distinct', 'nb_obs_sp', 'nb_communes_sp', 'est_repr'] as const

/** Fragment de projection des colonnes du lot (lecture VM nominale). */
export const SQL_COLONNES_COMPTAGE_CATALOGUE = COLONNES_COMPTAGE_CATALOGUE.join(', ')

/**
 * Ligne de catalogue vue par le comptage. ⚠️ `undefined` ≠ `null`, et c'est tout le contrat :
 * `est_repr === undefined` ⇒ la lecture ne portait pas les colonnes du lot (VM d'ancien schéma,
 * chemin live) ⇒ ancien comptage, sans repliement ; `nb_obs_sp === null` ⇒ la VM porte la colonne
 * mais pas la valeur (retard de refresh, F2) ⇒ repli sur la valeur de zone de la ligne.
 */
export interface LigneComptageCatalogue {
  cd_ref: string | number
  cd_ref_sp?: string | number | null
  nb_obs: string | number | null
  nb_communes: string | number | null
  nb_obs_distinct?: string | number | null
  nb_obs_sp?: string | number | null
  nb_communes_sp?: string | number | null
  est_repr?: boolean | null
}

/**
 * ⛔ LE FILTRE DE LA LISTE, écrit une fois. Garde une ligne par groupe (`est_repr`), et REFUSE de
 * servir un catalogue amputé (F3) : si un groupe d'espèce n'a pas de représentant, la route sert
 * les lignes NON filtrées plutôt que de faire disparaître une espèce sans erreur ni log.
 *
 * Pourquoi en TypeScript et pas `WHERE est_repr` : un `WHERE` rendrait un tableau vide, ou amputé,
 * que la route ne saurait pas distinguer d'une VM légitimement vide.
 *
 * T-c : une non-espèce (`cd_ref_sp` NULL) est TOUJOURS gardée — elle porte des observations du
 * TOTAL. Si la VM la marque `est_repr = false` (défaut de build), elle reste servie et c'est dit.
 */
export function garderRepresentants<T extends LigneComptageCatalogue>(
  lignes: readonly T[],
): { lignes: T[]; replie: boolean } {
  if (lignes.length === 0 || lignes[0].est_repr === undefined) return { lignes: [...lignes], replie: false }
  const groupes = new Map<string, number>()
  let nonEspecesMasquees = 0
  const gardees: T[] = []
  for (const l of lignes) {
    const nonEspece = l.cd_ref_sp === null || l.cd_ref_sp === undefined
    if (nonEspece) {
      if (l.est_repr !== true) nonEspecesMasquees++
      gardees.push(l)
      continue
    }
    const cle = String(l.cd_ref_sp)
    groupes.set(cle, (groupes.get(cle) ?? 0) + (l.est_repr === true ? 1 : 0))
    if (l.est_repr === true) gardees.push(l)
  }
  if (nonEspecesMasquees > 0) {
    console.error(`catalogue: ${nonEspecesMasquees} non-espèce(s) à est_repr = false dans la VM (défaut de build, T-c) — gardée(s) dans le feed`)
  }
  const sansRepresentant = [...groupes.values()].filter((n) => n !== 1).length
  if (sansRepresentant > 0) {
    console.error(`catalogue: ${sansRepresentant} groupe(s) d'espèce sans représentant unique (est_repr) — catalogue servi NON replié (F3), rebâtir la VM`)
    return { lignes: [...lignes], replie: false }
  }
  return { lignes: gardees, replie: true }
}

/**
 * ⛔ LA MESURE SERVIE, écrite une fois. `replie` vient de `garderRepresentants`.
 *   - replié            ⇒ la mesure du groupe (`nb_obs_sp`, `nb_communes_sp`) ;
 *   - non replié (F3)   ⇒ la mesure distincte de la ligne seule (jamais le total du groupe, qui
 *                         serait compté autant de fois que le groupe a de lignes) ;
 *   - colonnes absentes ⇒ l'ancien comptage (`nb_obs`, `nb_communes`).
 * Une valeur NULL (F2) retombe sur la valeur de zone de la ligne. ⛔ Jamais 0 : `??`, pas `||`.
 */
export function mesuresServiesCatalogue(
  l: LigneComptageCatalogue,
  replie: boolean,
): { nb_obs: string | number | null; nb_communes: string | number | null } {
  if (l.est_repr === undefined) return { nb_obs: l.nb_obs, nb_communes: l.nb_communes }
  if (replie) return { nb_obs: l.nb_obs_sp ?? l.nb_obs, nb_communes: l.nb_communes_sp ?? l.nb_communes }
  return { nb_obs: l.nb_obs_distinct ?? l.nb_obs, nb_communes: l.nb_communes }
}

/**
 * Colonnes du lot comptage sur les deux VMs d'agrégats de la fiche taxon (D1, D8). Composées avec
 * celles du catalogue dans `SCHEMA_ATTENDU_VMS` (`catalogueSql.ts`), que lisent `/api/health` et
 * la garde de schéma.
 */
export const COLONNES_COMPTAGE_VMS_TAXON = {
  observatoire_taxon_rangs: ['nb_obs_distinct'],
  observatoire_taxon_especes: ['nb_obs_distinct'],
} as const

/* ══════════════════════════════════════════════════════════════════════════
 * LISTES D'ESPÈCES ET SOMMES SUR LE CATALOGUE — lot comptage, D8 (« chaque monde reçoit la règle
 * que l'autre applique déjà »). Chemin FROID uniquement : les pendants live de
 * `taxonStatsQueries.ts` restent au grain zone, comme le reste du chemin filtré
 * (`D-COMPTAGE-FILTRE`). Mesuré sur une base réelle : la liste d'Aves affichait 4 474 102 observations
 * pour 3 471 950 réelles (+28,9 %).
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * ⛔ LA RÈGLE DE REPLI DES SOMMES, en SQL. `nb_obs_distinct` quand la VM le porte, la valeur de zone
 * sinon (F2 : colonne présente mais valeur absente, refresh en retard). JAMAIS 0 : un `COALESCE`
 * vers la mesure de zone, jamais vers une constante. Le NULL ne survient que dans un état que
 * l'assertion de build et celle de `refresh_all_web_mv.sql` font échouer bruyamment.
 * ⚠️ Le repli est PAR LIGNE, dans la somme, jamais autour : `COALESCE(SUM(a), SUM(b))` ne replie que
 * si TOUTES les lignes sont NULL, et un NULL partiel (un `cd_ref` en retard entre deux refresh)
 * sous-comptait alors le groupe en silence, `SUM` ignorant le NULL (revue adverse, 2026-09-29).
 */
const SOMME_OBS_SERVIE = 'SUM(COALESCE(nb_obs_distinct, nb_obs))'

/** Même règle, sur UNE ligne du catalogue (pas d'agrégat). */
const SOMME_LIGNE_SERVIE = 'COALESCE(nb_obs_distinct, nb_obs)'

/**
 * Somme d'observations distinctes sur des lignes du CATALOGUE (grain `cd_ref`, sans zone). Exacte
 * sur n'importe quel sous-ensemble de taxons : une observation a un seul `cd_ref`. Consommée par
 * `/api/taxons/.../enfants` (sous-groupes de la fiche) et `getRegnesPresents` (écran admin). Sur
 * une VM d'ancien schéma, la colonne manque : `42703`, et ces lecteurs retombent sur le live.
 */
export const SQL_SOMME_OBS_CATALOGUE = SOMME_OBS_SERVIE

/**
 * Liste des espèces d'un taxon supra, repliée par représentant précalculé (T3), en observations
 * distinctes. ≡ `buildTaxonEspecesFromEspecesSql` (`taxonStatsQueries.ts`) pour la COMPOSITION
 * (mêmes membres, mêmes représentants, mêmes noms) ; ⚠️ l'ORDRE change, par construction : la
 * liste est triée sur la mesure qu'elle affiche. Tie-break `cd_ref_sp::int` conservé.
 */
export function buildTaxonEspecesObsDistinctesSql(vmEspeces: string): string {
  return `SELECT
            repr_cd_ref::text     AS cd_ref,
            MAX(repr_nom_vern)    AS nom_vern,
            MAX(repr_nom_valide)  AS nom_valide,
            MAX(repr_group2_inpn) AS group2_inpn,
            ${SOMME_OBS_SERVIE}::bigint AS nb_obs
           FROM ${vmEspeces}
          WHERE rang = $1 AND nom_taxon = $2 AND ${SQL_EST_ESPECE}
          GROUP BY cd_ref_sp, repr_cd_ref
          ORDER BY ${SOMME_OBS_SERVIE} DESC, cd_ref_sp::int ASC`
}

/** Cube structure (obs par cd_ref × année + ascendance), observations distinctes. ≡ `buildTaxonStructureFromEspecesSql` hors mesure. */
export function buildTaxonStructureObsDistinctesSql(vmEspeces: string): string {
  return `SELECT
            cd_ref::text         AS cd_ref,
            MAX(cd_ref_sp)::text AS cd_ref_sp,
            MAX(nom_valide)      AS nom_valide,
            MAX(nom_vern)        AS nom_vern,
            MAX(group2_inpn)     AS group2_inpn,
            MAX(famille)         AS famille,
            MAX(ordre)           AS ordre,
            MAX(classe)          AS classe,
            MAX(phylum)          AS phylum,
            MAX(regne)           AS regne,
            an_obs::int          AS an_obs,
            ${SOMME_OBS_SERVIE}::bigint AS nb_obs
           FROM ${vmEspeces}
          WHERE rang = $1 AND nom_taxon = $2
            AND an_obs IS NOT NULL
          GROUP BY cd_ref, an_obs
          ORDER BY cd_ref::int, an_obs`
}

/** Cube statuts pass 1 (obs par cd_ref × année), observations distinctes. ≡ `buildTaxonStatutsCubeFromEspecesSql` hors mesure. */
export function buildTaxonStatutsCubeObsDistinctesSql(vmEspeces: string): string {
  return `SELECT
            cd_ref::text         AS cd_ref,
            MAX(cd_ref_sp)::text AS cd_ref_sp,
            MAX(group2_inpn)     AS group2_inpn,
            an_obs::int          AS an_obs,
            ${SOMME_OBS_SERVIE}::bigint AS nb_obs
           FROM ${vmEspeces}
          WHERE rang = $1 AND nom_taxon = $2
            AND an_obs IS NOT NULL
          GROUP BY cd_ref, an_obs
          ORDER BY cd_ref::int, an_obs`
}

/* ══════════════════════════════════════════════════════════════════════════
 * FICHE ESPÈCE — bloc « Sous-espèces observées » (lot comptage, D4). `$1` = cd_ref de l'espèce.
 *
 * La card de `/especes` porte le total REPLIÉ (espèce + sous-espèces), le KPI de la fiche celui du
 * seul `cd_ref` de l'espèce : décision du 2026-09-29, la fiche n'est pas repliée. Ce bloc est ce
 * qui rend l'écart LISIBLE au lieu de le laisser passer pour une erreur : il liste les sous-espèces
 * et donne le total du groupe, qui est le chiffre de la card.
 * ══════════════════════════════════════════════════════════════════════════ */

/** Sous-espèces observées d'une espèce + total du groupe, depuis le catalogue (grain cd_ref). */
export function buildSousEspecesObserveesSql(vmCatalogue: string): string {
  return `SELECT
            cd_ref::int                                  AS cd_ref,
            nom_valide,
            nom_vern,
            ${SOMME_LIGNE_SERVIE}::bigint                AS nb_obs,
            nb_communes::int                             AS nb_communes,
            nb_obs_sp::bigint                            AS nb_obs_groupe,
            nb_communes_sp::int                          AS nb_communes_groupe
           FROM ${vmCatalogue}
          WHERE cd_ref_sp = $1 AND cd_ref <> $1
          ORDER BY ${SOMME_LIGNE_SERVIE} DESC, cd_ref`
}

/* ══════════════════════════════════════════════════════════════════════════
 * SURCOUCHE DE L'ACCUEIL ESPÈCE — story `backlog-filtres-especes-7-surcouche-observations`
 *
 * `POST /api/especes/surcouche` rend, pour un état d'années, de mois et de lieux, une ligne par
 * `cd_ref` : `[cd_ref, cd_ref_sp, mesure, communes]`. Le client remplace les comptes du catalogue
 * par ceux-ci (`appliquerSurcouche`). DEUX mesures, choisies comme la fiche (Q3, option A,
 * tranchée sur le verdict de la story 0) :
 *   - aucun lieu      : observations DISTINCTES (`observatoire_espece_temporel`), exactes.
 *                       ⛔ JAMAIS `observatoire_commune` sans lieu : +24 % de gonflement et 1,2 à
 *                       7,9 s mesurés sur biodivhdf, contre 18 à 50 ms ici ;
 *   - un ou des lieux : somme de la VM de zone du type. Exacte sous UN lieu (aucune frontière
 *                       franchie, INV-009) ; sous plusieurs, une observation à cheval y compte
 *                       une fois par lieu, et l'écran le dit. ⛔ Jamais de dédoublonnage depuis
 *                       les observations brutes : 44 à 92 s mesurés sur deux EPCI.
 * Les deux mesures sortent sous LEUR nom (`nb_obs_distinct`, `nb_obs_zone`), jamais `AS nb_obs` :
 * la route les traduit, une fois, vers la position du flux.
 *
 * Communes : `COUNT(DISTINCT insee)`, et seulement sous un lieu COMMUNAL. Sans lieu, aucun chemin
 * rapide (1,0 à 7,9 s, story 0) ; sous un autre type, la VM n'a pas de commune. Sous lieu
 * communal, `GROUPING SETS` rend en un balayage les communes de chaque `cd_ref` ET celles de chaque
 * groupe espèce + sous-espèces (`cd_ref_sp`) : celles du groupe ne se somment pas (une commune où
 * l'espèce et sa sous-espèce sont vues compterait deux fois).
 *
 * Paramètres : bornes et mois en `$N`, codes de lieu en `$N::text[]`, `typeVal` en `$N` ; `vmZone`,
 * `codeCol`, `typeCol` viennent de la whitelist `getTerritoireConfig`, jamais du corps reçu.
 * Périmètre de règnes (règle 14) : `sqlFiltreRegne` sur la colonne `regne` (catalogue sans lieu,
 * VM de zone avec).
 * ══════════════════════════════════════════════════════════════════════════ */

/** Les axes temporels de la surcouche. */
export interface FiltresTempsSurcouche {
  anneeMin: number | null
  anneeMax: number | null
  mois: readonly number[]
}

/** Zone résolue par la whitelist (`getTerritoireConfig`), jamais par le corps reçu. */
export interface ZoneSurcouche {
  vm: string
  codeCol: string
  typeCol?: string
  typeVal?: string
}

/** Clauses temporelles sur `alias`, à partir de `$debut` ; le prochain numéro libre est rendu. */
function clausesTempsSurcouche(
  alias: string,
  f: FiltresTempsSurcouche,
  debut: number,
): { clauses: string[]; params: unknown[]; suivant: number } {
  const clauses: string[] = []
  const params: unknown[] = []
  let idx = debut
  if (f.anneeMin !== null) { clauses.push(`${alias}.an_obs >= $${idx++}`); params.push(f.anneeMin) }
  if (f.anneeMax !== null) { clauses.push(`${alias}.an_obs <= $${idx++}`); params.push(f.anneeMax) }
  if (f.mois.length > 0) { clauses.push(`${alias}.mois_obs = ANY($${idx++}::int[])`); params.push([...f.mois]) }
  return { clauses, params, suivant: idx }
}

/**
 * Surcouche SANS lieu : observations distinctes par `cd_ref`, exactes (une observation a une date
 * et un `cd_ref`). `cd_ref_sp` et `regne` viennent du catalogue (la VM temporelle ne les porte
 * pas) ; la jointure est 1:1 sur `cd_ref`. ⛔ Au moins un axe temporel est requis : sans axe ni
 * lieu, la route n'a rien à servir (AC3).
 */
export function buildSurcoucheSansLieuSql(
  f: FiltresTempsSurcouche,
  perimetre: PerimetreRegnes,
): { sql: string; params: unknown[] } {
  const temps = clausesTempsSurcouche('t', f, 1)
  if (temps.clauses.length === 0) throw new Error('buildSurcoucheSansLieuSql : aucun axe temporel, rien à filtrer')
  const regne = sqlFiltreRegne('c', temps.suivant, perimetre)
  const sql = `SELECT
            t.cd_ref::int                       AS cd_ref,
            c.cd_ref_sp::int                    AS cd_ref_sp,
            SUM(t.nb_obs_distinct)::bigint      AS nb_obs_distinct
           FROM ${vmEspeceTemporel()} t
           JOIN ${vmCatalogue()} c ON c.cd_ref = t.cd_ref
          WHERE ${temps.clauses.join('\n            AND ')}${regne.clause}
          GROUP BY t.cd_ref, c.cd_ref_sp`
  return { sql, params: [...temps.params, ...regne.params] }
}

/**
 * Surcouche AVEC lieu(x) : somme de la VM de zone sur les codes demandés (`$1::text[]`), par
 * `cd_ref`. `communes` (lieu communal seulement) ajoute `COUNT(DISTINCT insee)` et, par
 * `GROUPING SETS`, les lignes de groupe (`par_groupe = 1`, `cd_ref` NULL) que lit la route.
 */
export function buildSurcoucheLieuxSql(
  zone: ZoneSurcouche,
  codes: readonly string[],
  f: FiltresTempsSurcouche,
  perimetre: PerimetreRegnes,
  communes: boolean,
): { sql: string; params: unknown[] } {
  const params: unknown[] = [[...codes]]
  let idx = 2
  const clauses = [`z.${zone.codeCol} = ANY($1::text[])`]
  if (zone.typeCol && zone.typeVal !== undefined) {
    clauses.push(`z.${zone.typeCol} = $${idx++}`)
    params.push(zone.typeVal)
  }
  const temps = clausesTempsSurcouche('z', f, idx)
  clauses.push(...temps.clauses)
  params.push(...temps.params)
  const regne = sqlFiltreRegne('z', temps.suivant, perimetre)
  params.push(...regne.params)
  const where = `WHERE ${clauses.join('\n            AND ')}${regne.clause}`
  if (!communes) {
    return {
      sql: `SELECT
            z.cd_ref::int                       AS cd_ref,
            z.cd_ref_sp::int                    AS cd_ref_sp,
            SUM(z.nb_obs)::bigint               AS nb_obs_zone
           FROM ${zone.vm} z
          ${where}
          GROUP BY z.cd_ref, z.cd_ref_sp`,
      params,
    }
  }
  // cd-ref-sp-null-assume: l'ensemble `(z.cd_ref_sp)` produit une ligne de groupe NULL (non-espèces), que `versReponse` (route surcouche) écarte ; un `SQL_EST_ESPECE` ici retirerait aussi les lignes au grain cd_ref.
  return {
    sql: `SELECT
            z.cd_ref::int                       AS cd_ref,
            z.cd_ref_sp::int                    AS cd_ref_sp,
            SUM(z.nb_obs)::bigint               AS nb_obs_zone,
            COUNT(DISTINCT z.${zone.codeCol})::int AS nb_communes,
            GROUPING(z.cd_ref)::int             AS par_groupe
           FROM ${zone.vm} z
          ${where}
          GROUP BY GROUPING SETS ((z.cd_ref, z.cd_ref_sp), (z.cd_ref_sp))`,
    params,
  }
}

/** Une ligne rendue par {@link buildSurcoucheSansLieuSql} ou {@link buildSurcoucheLieuxSql}. */
export interface LigneSqlSurcouche {
  cd_ref: number | null
  cd_ref_sp: number | null
  nb_obs_distinct?: string | number | null
  nb_obs_zone?: string | number | null
  nb_communes?: number | null
  /** `1` : ligne de groupe (`GROUPING SETS`, lieu communal), `cd_ref` NULL. */
  par_groupe?: number
}

/**
 * ⛔ LA MESURE SERVIE PAR LA SURCOUCHE, écrite une fois : la colonne que la requête a produite
 * (une seule des deux existe par requête), jamais un mélange. `null` : la ligne n'a pas de mesure,
 * la route l'écarte (jamais un 0, AC5).
 */
export function mesureServieSurcouche(r: LigneSqlSurcouche): number | null {
  const v = r.nb_obs_distinct !== undefined ? r.nb_obs_distinct : r.nb_obs_zone
  if (v === null || v === undefined) return null
  const n = typeof v === 'string' ? Number(v) : v
  return Number.isFinite(n) ? n : null
}
