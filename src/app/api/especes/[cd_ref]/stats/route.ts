// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — stats relations d'une espèce (KPI + phéno mensuelle + annuel).
 *
 * Story 8-6 (architecture §4.4). Quatre agrégations parallèles : KPI, phéno mensuelle,
 * évolution annuelle, phéno annualisée.
 *
 * ⛔ CE QUE CES QUATRE SURFACES COMPTENT A CHANGÉ (story
 * `backlog-comptage-obs-distinctes-1-fiches`). Elles agrégeaient `SUM(nb_obs)` sur
 * `observatoire_commune`, c'est-à-dire une somme qui FRANCHIT la frontière de zone : une
 * observation dont la géométrie touche huit communes y était comptée huit fois. Le défaut
 * n'était pas uniforme dans le temps (la part de géométries étendues varie par décennie), donc
 * il ne déformait pas seulement les valeurs, IL DÉFORMAIT LA PENTE — de 2014 à 2022, +8 %
 * affiché pour +50 % réel. Sur le CHEMIN FROID, les quatre lisent désormais
 * `observatoire_espece_temporel` (`COUNT(DISTINCT id_synthese)`, grain sans zone).
 *
 * ⛔ Le chemin FILTRÉ SANS LIEU (re-fetch 17-7, mode dégradé) suit la même règle depuis la story
 * `backlog-comptage-obs-distinctes-3-fiches-filtrees` (D4) : il lit `observatoire_espece_temporel`
 * jointe au catalogue, avec les mêmes clauses (mois, bornes, set d'années, cd_refs, groupes). Avec
 * lieu, il reste sur la VM de zone : une somme bornée à UNE zone est exacte.
 *
 * ⚠️ `nb_communes` (`COUNT(DISTINCT insee)`) n'est PAS touché : il était déjà juste.
 *
 * Multi-tenant : toutes les références aux VMs passent par `vm()` (`dbSchema.ts`)
 * et `getTerritoireConfig()` (`territoireConfig.ts`).
 *
 * Catch pattern Story 7.10 AC2 : message générique `'Erreur serveur interne'`.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { CACHE_AGGREGATES_STATS, buildAggregateETag, entetesSelonPreview } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { getDonneesVolumineusesThreshold } from '@/lib/adminConfig'
import { parseGeoFilterParams, isGeoFilterEmpty, lieuEtag } from '@/lib/fiches/geoFilterParams'
import { resolveStatutFilterCdRefs } from '@/lib/fiches/statutFilterService'
import { coldVmFirstRows, distinctFiltreRows } from '@/lib/fiches/coldVmFirst'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import {
  buildEspeceKpiObsDistinctesSql,
  buildEspecePhenoObsDistinctesSql,
  buildEspeceAnnuelObsDistinctesSql,
  buildEspeceAnMoisObsDistinctesSql,
  buildEspeceKpiObsDistinctesFiltreSql,
  buildPhenoObsDistinctesFiltreSql,
  buildAnnuelObsDistinctesFiltreSql,
  buildAnMoisObsDistinctesFiltreSql,
  nbObsServi,
  type LigneKpiObsDistinctes,
  type PerimetreDistinct,
} from '@/lib/fiches/comptageObsDistinctes'
import { getRegionRefCdSig } from '@/lib/regionRef'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { resolveGroupeEspece, parametrePerimetre } from '@/lib/fiches/groupeEspece'
import {
  toNumber,
  predicatPerimetre,
  resolveLieuVm,
  buildStatsFilterClauses,
  buildTaxonAnnuelSql,
  buildTaxonAnMoisSql,
  buildTaxonPhenoSql,
  type StatsFilterOpts,
} from '@/lib/taxonStatsQueries'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

interface KpiRow {
  nb_obs: string | number | null
  nb_communes: string | number | null
  an_min: number | null
  an_max: number | null
}

/**
 * Ligne du KPI VM-first (story `backlog-comptage-obs-distinctes-1-fiches`).
 *
 * ⛔ La mesure distincte, son repli et la règle qui les départage vivent dans
 * `comptageObsDistinctes.ts` : ce fichier ne les nomme JAMAIS lui-même (garde statique de
 * dépôt `comptageZoneCablage.test.ts`). Il compose seulement avec le reste du KPI, qui,
 * lui, n'a pas changé.
 */
type KpiObsDistinctesRow = LigneKpiObsDistinctes & {
  nb_communes: string | number | null
  an_min: number | null
  an_max: number | null
}

/**
 * KPI espèce du chemin FROID : total d'observations DISTINCTES depuis
 * `observatoire_espece_temporel`, `nb_communes` / bornes depuis la VM de zone (inchangés).
 *
 * Deux replis, deux causes distinctes, tous deux vers le COMPORTEMENT D'AVANT LA STORY (D4) :
 *  1. VM absente (`42P01`, instance `mdv`) ⇒ la requête entière échoue ⇒ requête historique ;
 *  2. VM présente mais espèce absente (refresh en retard) ⇒ `nb_obs_distinct` vaut `null`
 *     ⇒ on sert la somme de zone déjà ramenée par la MÊME requête (aucun aller-retour de plus).
 *
 * ⛔ Jamais un 500, ⛔ jamais un 0 : un compteur à zéro est un mensonge pire que le gonflement.
 */
async function fetchEspeceKpiFroid(
  cdRef: number | number[],
  vmZone: string,
  codeCol: string,
  enGroupe: boolean,
): Promise<KpiRow | undefined> {
  try {
    const r = await pool.query<KpiObsDistinctesRow>(buildEspeceKpiObsDistinctesSql(vmZone, enGroupe), [cdRef])
    const row = r.rows[0]
    if (row) {
      return {
        // Repli 2 — cf. `nbObsServi` : `null` ⇒ la VM ne porte pas cette espèce ⇒ somme de
        // zone (comportement d'avant la story). La règle est écrite là-bas, pas ici.
        nb_obs: nbObsServi(row),
        nb_communes: row.nb_communes,
        an_min: row.an_min,
        an_max: row.an_max,
      }
    }
  } catch (error) {
    // INV-005 (énoncé canonique: docs/invariants/README.md)
    // @invariant-unchanged:INV-005
    const code = (error as { code?: string } | null)?.code
    if (!code || !PG_UNDEFINED.has(code)) throw error
    // Repli 1 — VM absente (mdv) → requête historique ci-dessous.
  }
  const legacy = await pool.query<KpiRow>(
    `SELECT
        COALESCE(SUM(nb_obs), 0)::bigint           AS nb_obs,
        COUNT(DISTINCT ${codeCol})::bigint         AS nb_communes,
        MIN(an_obs)::int                           AS an_min,
        MAX(an_obs)::int                           AS an_max
       FROM ${vmZone}
      WHERE ${predicatPerimetre('cd_ref', enGroupe)}`,
    [cdRef]
  )
  return legacy.rows[0]
}

/**
 * KPI espèce FILTRÉ SANS LIEU (story comptage 3, D4) : observations distinctes sous le filtre, le
 * reste (communes, bornes) sur la VM de zone, en UNE requête. Objet absent ⇒ requête historique.
 */
async function fetchEspeceKpiFiltreSansLieu(
  cdRef: number | number[],
  vmZone: string,
  codeCol: string,
  opts: StatsFilterOpts,
  repli: () => Promise<KpiRow | undefined>,
): Promise<KpiRow | undefined> {
  try {
    const q = buildEspeceKpiObsDistinctesFiltreSql(vmZone, codeCol, opts)
    const r = await pool.query<KpiObsDistinctesRow>(q.sql, [cdRef, ...q.extraParams])
    const row = r.rows[0]
    if (row) return { nb_obs: nbObsServi(row), nb_communes: row.nb_communes, an_min: row.an_min, an_max: row.an_max }
  } catch (error) {
    // INV-005 (énoncé canonique: docs/invariants/README.md)
    // @invariant-unchanged:INV-005
    const code = (error as { code?: string } | null)?.code
    if (!code || !PG_UNDEFINED.has(code)) throw error
    console.error(`especes/stats KPI filtré : VM de comptage distinct ou catalogue absent (${code}) — repli sur la somme de zone`)
  }
  return repli()
}

interface PhenoRow {
  mois_obs: number
  nb_obs: string | number
}

interface AnnuelRow {
  an_obs: number
  nb_obs: string | number
}

interface AnMoisRow {
  an_obs: number
  mois_obs: number
  nb_obs: string | number
}

export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  // Re-fetch serveur paramétré (story 17-7, Option C). URL nue ⇒ geoFilter vide ⇒
  // `extraParams = []` ⇒ SQL byte-identique + même payload (AC-7.11). Sinon : agrégat
  // déjà filtré, JAMAIS de grain transféré au client.
  const geoFilter = parseGeoFilterParams(new URL(request.url))
  // Lieu (D-STATS.1) : sans lieu → observatoire_commune (= ficheBaseUniverse) ;
  // avec lieu → VM observatoire_{type} filtrée par code_zone (whitelist serveur).
  const { vm: statsVm, codeCol: statsCodeCol, lieu } = resolveLieuVm(geoFilter)

  // Axes grain-ligne (story opt-in #1) — groupe (`group2_inpn`). `taxo` est EXCLU côté
  // espèce (pas de descendance, décision de cadrage). LR/statut → set cd_ref résolu serveur
  // ci-dessous (pour une espèce, le set vaut {cdRef} si elle passe, sinon {} → fiche vide honnête).
  const groupes = geoFilter.groupe.length > 0 ? geoFilter.groupe : undefined

  // Chemin FROID (URL nue) vs FILTRÉ — story `backlog-comptage-obs-distinctes-1-fiches`.
  // Seul le FROID passe aux VM de comptage distinct (elles droppent les axes que le re-fetch
  // 17-7 porte). Miroir EXACT de la route taxon jumelle, pour qu'il n'y ait qu'UNE forme de
  // ce prédicat dans le dépôt.
  const filtered = !isGeoFilterEmpty(geoFilter)

  try {
    // Story `backlog-fiche-espece-perimetre-sous-especes` (D3), `sse=1` : le périmètre devient le
    // GROUPE de l'espèce et de ses sous-espèces, résolu ICI (jamais reçu du client). Groupe de
    // taille 1 (défaut, sous-espèce, espèce sans sous-espèce) ⇒ `$1 = cdRef`, SQL byte-identique.
    // Le prédicat `cd_ref = ANY($1::int[])` suit le groupe dans les QUATRE surfaces et les deux
    // chemins (froid, filtré) : jamais un KPI du groupe sur une courbe de l'espèce.
    const groupe = await resolveGroupeEspece(cdRef, geoFilter.sousEspeces)
    const { param: p1, enGroupe } = parametrePerimetre(groupe)

    // Voie D-B : LR/statut → set cd_ref (réemploi `statutFilterService`). Absent ⇒ undefined
    // ⇒ aucune clause (byte-identique AC-7.11). Le résolveur ne tourne QUE si LR/statut posé.
    //
    // ⚠️ Set TEMPOREL-INDÉPENDANT (scope lieu seul) : l'appartenance LR/statut est une
    // propriété de l'espèce, pas de l'année. Pour une espèce VU sans obs dans l'année
    // sélectionnée, le set reste {cdRef} → le KPI (qui applique le temporel) ressort vide
    // mais l'annuel (qui exclut le set année) montre TOUTES les années. Scoper le périmètre
    // par le temporel global viderait à tort l'annuel/pheno.
    let statutCdRefs: number[] | undefined
    if (geoFilter.listeRouge.length > 0 || geoFilter.statutRegl.length > 0) {
      const regionRef = await getRegionRefCdSig()
      statutCdRefs = await resolveStatutFilterCdRefs({
        vm: statsVm,
        whereCol: 'cd_ref',
        whereParam: p1,
        listeRouge: geoFilter.listeRouge,
        statutRegl: geoFilter.statutRegl,
        regionRef,
        filterOpts: { lieu, groupeCdRef: enGroupe },
      })
    }

    // Projections par surface (parité client AC-7.7) + axes grain-ligne sur TOUTES :
    //  - KPI    : intersection de TOUS les axes (mois + borne + set année + lieu + grain) ;
    //  - annuel : EXCLUT le SET année (garde la borne, miroir filterRowsExcludingYearSelection) ;
    //  - pheno  : EXCLUT le mois (12 mois visibles, miroir filterRowsExcludingAxis 'mois').
    const grainAxes = { cdRefs: statutCdRefs, groupes, groupeCdRef: enGroupe }
    const kpiOpts: StatsFilterOpts = { filters: geoFilter, lieu, ...grainAxes }
    const annuelOpts: StatsFilterOpts = { filters: { ...geoFilter, annees: [] }, lieu, ...grainAxes }
    const phenoOpts: StatsFilterOpts = { filters: { ...geoFilter, mois: [] }, lieu, ...grainAxes }

    const kpiClauses = buildStatsFilterClauses(kpiOpts, 2)
    const phenoQ = buildTaxonPhenoSql(statsVm, 'cd_ref', phenoOpts)
    const annuelQ = buildTaxonAnnuelSql(statsVm, 'cd_ref', annuelOpts)
    const anMoisQ = buildTaxonAnMoisSql(statsVm, 'cd_ref', kpiOpts)

    // ⛔ **A7/AC4 — QUATRE agrégations, et le seuil tenant N'EST PLUS DEDANS.**
    //
    // Ce `Promise.all` en portait cinq, sur un pool qui a cinq clients : zéro connexion libre
    // pendant l'exécution d'une route qui est sur le chemin nominal de TOUTE fiche. Mesuré le
    // 2026-09-13 sur `bas-biodivhdf` — à huit visiteurs simultanés, une salve sur trois rendait
    // **2 × HTTP 500 à 5,45 s**, signature de `connectionTimeoutMillis: 5000`.
    //
    // ⚠️ **Sortir le seuil ne coûte pas un aller-retour de plus PAR FICHE**, et c'est la raison
    // pour laquelle ce geste est acceptable ici : depuis A7/D3, `getDonneesVolumineusesThreshold()`
    // est caché (TTL de process + dédup en vol), donc il ne touche la base qu'une fois par
    // fenêtre de 30 s pour l'instance entière. Le remède refusé était l'inverse : border la
    // concurrence en laissant une lecture nue, ce qui aurait ajouté une latence série à chaque
    // fiche pour un bénéfice non mesuré.
    //
    // ⛔ **NUANCE POSÉE EN REVUE (2026-09-14) : la formulation absolue « ne coûte PAS un
    // aller-retour » était FAUSSE, et c'était la seule justification avancée du geste.** Sur un
    // DÉFAUT de cache — toutes les 30 s par process, à chaque démarrage de conteneur, et après
    // chaque écriture admin —, cette lecture qui était PARALLÈLE au `Promise.all` devient
    // SÉRIELLE derrière lui : cette requête-là paie bien un RTT complet en plus sur son chemin
    // critique (85 ms mesurés sur le tunnel de développement). Le coût est **borné et amorti**,
    // l'arbitrage reste bon — mais il est amorti, pas nul, et le chemin froid est précisément
    // celui que le lot A traite.
    // [backlog-comptage-obs-distinctes-1-fiches] chemin FROID (URL nue) : les QUATRE surfaces
    // passent au comptage d'observations DISTINCTES (`observatoire_espece_temporel`), avec
    // fallback gracieux → requêtes historiques. Chemin FILTRÉ : live inchangé.
    //
    // ⛔ LES QUATRE BASCULENT ENSEMBLE, ET C'EST LA DÉCISION QUI PORTE LE RESTE. Corriger le
    // KPI sans les courbes (ou l'inverse) ferait que le total n'égale plus la somme de la
    // série : une contradiction visible à l'œil nu, sur la même page. Elles tombent toutes de
    // la MÊME VM, donc elles ne peuvent pas diverger (la sommabilité sur l'axe temps est
    // mesurée — cf. bandeau de `comptageObsDistinctes.ts`).
    //
    // ⚠️ EN MODE FILTRÉ, LA PENTE REDEVIENT FAUSSE. Ce n'est pas un oubli : les VM de comptage
    // distinct droppent les axes zone/groupe/cd_ref que porte le re-fetch 17-7 (doctrine
    // `coldVmFirstRows`). Périmètre consigné — `deferred-work.md`, `D-COMPTAGE-FILTRE`.
    // Story comptage 3 (D4) — FILTRÉ SANS LIEU : observations distinctes (même règle que le client,
    // `sourceComptageObs`). Avec lieu : somme de zone, exacte, inchangée.
    const distinctFiltre = filtered && lieu === null
    const perim: PerimetreDistinct = { kind: 'espece', groupe: enGroupe }
    const kpiZoneFiltre = () =>
      pool.query<KpiRow>(
        `SELECT
            COALESCE(SUM(nb_obs), 0)::bigint           AS nb_obs,
            COUNT(DISTINCT ${statsCodeCol})::bigint    AS nb_communes,
            MIN(an_obs)::int                           AS an_min,
            MAX(an_obs)::int                           AS an_max
           FROM ${statsVm}
          WHERE ${predicatPerimetre('cd_ref', enGroupe)}${kpiClauses.clause}`,
        [p1, ...kpiClauses.extraParams]
      ).then((r) => r.rows[0])
    const phenoZone = () => pool.query<PhenoRow>(phenoQ.sql, [p1, ...phenoQ.extraParams]).then((r) => r.rows)
    const annuelZone = () => pool.query<AnnuelRow>(annuelQ.sql, [p1, ...annuelQ.extraParams]).then((r) => r.rows)
    const anMoisZone = () => pool.query<AnMoisRow>(anMoisQ.sql, [p1, ...anMoisQ.extraParams]).then((r) => r.rows)
    const distinctQ = (q: { sql: string; extraParams: unknown[] }) => ({ sql: q.sql, params: [p1, ...q.extraParams] })

    const [kpiRow, phenoRows, annuelRows, anMoisRows] = await Promise.all([
      !filtered
        ? fetchEspeceKpiFroid(p1, statsVm, statsCodeCol, enGroupe)
        : distinctFiltre
          ? fetchEspeceKpiFiltreSansLieu(p1, statsVm, statsCodeCol, kpiOpts, kpiZoneFiltre)
          : kpiZoneFiltre(),
      !filtered
        ? coldVmFirstRows<PhenoRow>(
            { sql: buildEspecePhenoObsDistinctesSql(enGroupe), params: [p1] },
            { sql: phenoQ.sql, params: [p1, ...phenoQ.extraParams] })
        : distinctFiltre
          ? distinctFiltreRows<PhenoRow>(distinctQ(buildPhenoObsDistinctesFiltreSql(perim, phenoOpts)), phenoZone, 'especes/stats pheno')
          : phenoZone(),
      !filtered
        ? coldVmFirstRows<AnnuelRow>(
            { sql: buildEspeceAnnuelObsDistinctesSql(enGroupe), params: [p1] },
            { sql: annuelQ.sql, params: [p1, ...annuelQ.extraParams] })
        : distinctFiltre
          ? distinctFiltreRows<AnnuelRow>(distinctQ(buildAnnuelObsDistinctesFiltreSql(perim, annuelOpts)), annuelZone, 'especes/stats annuel')
          : annuelZone(),
      !filtered
        ? coldVmFirstRows<AnMoisRow>(
            { sql: buildEspeceAnMoisObsDistinctesSql(enGroupe), params: [p1] },
            { sql: anMoisQ.sql, params: [p1, ...anMoisQ.extraParams] })
        : distinctFiltre
          ? distinctFiltreRows<AnMoisRow>(distinctQ(buildAnMoisObsDistinctesFiltreSql(perim, kpiOpts)), anMoisZone, 'especes/stats anMois')
          : anMoisZone(),
    ])

    // Seuil tenant résolu (story opt-in #2) APRÈS le `Promise.all` — même place que dans la
    // route taxon jumelle, pour qu'il n'y ait qu'UNE forme de ce chemin dans le dépôt. Clampé
    // + fallback 60 000 dans le getter, et CACHÉ depuis A7/D3 (voir le bandeau ci-dessus).
    const seuilVolumineux = await getDonneesVolumineusesThreshold()

    const kpi = {
      nb_obs: toNumber(kpiRow?.nb_obs),
      nb_communes: toNumber(kpiRow?.nb_communes),
      an_min: kpiRow?.an_min ?? null,
      an_max: kpiRow?.an_max ?? null,
    }

    const pheno = phenoRows.map((row) => ({
      mois_obs: row.mois_obs,
      nb_obs: toNumber(row.nb_obs),
    }))

    const annuel = annuelRows.map((row) => ({
      an_obs: row.an_obs,
      nb_obs: toNumber(row.nb_obs),
    }))

    const anMois = anMoisRows.map((row) => ({
      an_obs: row.an_obs,
      mois_obs: row.mois_obs,
      nb_obs: toNumber(row.nb_obs),
    }))

    // Drapeau seuil (story 17-2, AC-2.3 ; seuil tenant story opt-in #2) — posé ici
    // pour que le client dégrade AVANT de fetch /observations-filtrables. Aucun fetch
    // déclenché côté serveur. Le seuil est résolu par tenant (abaissable sous 60 000).
    const donneesVolumineuses = kpi.nb_obs >= seuilVolumineux

    // ETag dérivé périmètre + filtres + agrégat (varie au REFRESH VM) — court-circuit
    // 304 (miroir 17-2/17-6). `If-None-Match` correspondant ⇒ 304 sans re-sérialiser.
    // ⚠️ Sentinelle de FORME/SENS (story comptage 3, AC16) : sous un filtre sans lieu, `nb_obs`
    // compte désormais des observations distinctes. Sans ce jeton, un navigateur qui rejoue le
    // `If-None-Match` d'une réponse d'avant la story se verrait resservir l'ancien sens en 304
    // (l'ETag ne porte que le périmètre, les filtres et le KPI — qui peut coïncider). Bumper à
    // chaque changement de sens ou de forme du payload.
    const etag = buildAggregateETag([
      'shape:kpi+pheno+annuel+anMois;obs:distinct-sans-lieu',
      'cd_ref', cdRef,
      geoFilter.mois.join(','), geoFilter.anneeMin, geoFilter.anneeMax,
      geoFilter.annees.join(','), ...lieuEtag(geoFilter),
      geoFilter.listeRouge.join(','), geoFilter.statutRegl.join(','),
      geoFilter.groupe.join(','),
      kpi.nb_obs,
      // Story `backlog-fiche-espece-perimetre-sous-especes` (AC19) : deux périmètres, deux ETag, même
      // si leurs KPI coïncidaient. Jeton posé SEULEMENT en groupe : l'ETag de l'espèce seule ne bouge pas.
      ...(enGroupe ? [`groupe:${groupe.join(',')}`] : []),
    ])
    // ⛔ BAS-1, correctif de revue adverse du 2026-09-03 — **une réponse PRÉVISUALISÉE ne va ni
    // dans un cache partagé, ni dans une négociation `ETag`.** Cette route varie avec
    // `region_ref`, qui est une clé PRÉVISUALISABLE, alors que son ETag est dérivé des seuls
    // agrégats de données : preview et non-preview portaient donc le MÊME jeton faible, et un
    // `If-None-Match` rejoué servait la variante de l'autre régime en 304, sans corps et sans
    // trace. Le `netlify-vary` des constantes de cache ne liste pas `preview` : le CDN aurait
    // fait collapser les deux URL sur la même entrée. On sort des deux mécanismes d'un coup.
    const enPreview = await requetePorteUnPreview()
    const entetes = enPreview
      ? entetesSelonPreview(CACHE_AGGREGATES_STATS, true)
      : { ...CACHE_AGGREGATES_STATS, ETag: etag }
    if (!enPreview && request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers: entetes })
    }

    return NextResponse.json(
      { kpi, pheno, annuel, anMois, donneesVolumineuses },
      { headers: entetes }
    )
  } catch (error) {
    console.error('Erreur API especes/stats:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
