// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — stats agrégées d'un taxon supra (KPI + phéno + annuel)
 * sur l'ensemble de sa descendance.
 *
 * Story 9-4 (architecture §4, W4). **Miroir** de `/api/especes/[cd_ref]/stats` :
 * même `Promise.all` d'agrégations, seule la **clause de périmètre** change
 * (`WHERE ${whereCol} = $1` au lieu de `WHERE cd_ref = $1`). Le namespace est
 * volontairement séparé pour laisser `/api/especes/*` strictement intact.
 *
 * Le `lb_nom` qui compose le périmètre est résolu **serveur** depuis le `cd_ref`
 * (`getTaxonLbNom`) — jamais reçu du client. `cd_ref` inexistant / incohérent
 * avec le rang → payload vide (la garde 404 est en SSR `page.tsx`, Story 9-5).
 *
 * Multi-tenant : `vm()` + `getTerritoireConfig()` ; jamais d'interpolation du
 * paramètre HTTP. `typeVal` (pnr/rnn) en paramètre positionnel.
 */
import { NextResponse } from 'next/server'
import type { QueryResult, QueryResultRow } from 'pg'
import pool, { queryWithTimeout, POOL_MAX } from '@/lib/db'
import { mapAvecConcurrence } from '@/lib/concurrence'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES_STATS, buildAggregateETag, entetesSelonPreview } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangSupra, taxoSubgroupCol, type TaxonRangSupra } from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { parseGeoFilterParams, isGeoFilterEmpty, lieuEtag } from '@/lib/fiches/geoFilterParams'
import { resolveStatutFilterCdRefs } from '@/lib/fiches/statutFilterService'
import { coldVmFirstRows, coldVmFirstRowsGraceful, distinctFiltreRows } from '@/lib/fiches/coldVmFirst'
import { getRegionRefCdSig } from '@/lib/regionRef'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import {
  perimetreSupra,
  resolveLieuVm,
  buildTaxonKpiSql,
  buildTaxonPhenoSql,
  buildTaxonAnnuelSql,
  buildTaxonDecouvertesSql,
  buildTaxonDecouvertesFromEspecesSql,
  buildTaxonAnMoisSql,
  toNumber,
  type StatsFilterOpts,
  type TaxoClause,
} from '@/lib/taxonStatsQueries'
import {
  buildTaxonKpiObsDistinctesSql,
  buildTaxonPhenoObsDistinctesSql,
  buildTaxonAnMoisObsDistinctesSql,
  buildTaxonAnnuelObsDistinctesSql,
  buildTaxonKpiObsDistinctesFiltreSql,
  buildPhenoObsDistinctesFiltreSql,
  buildAnnuelObsDistinctesFiltreSql,
  buildAnMoisObsDistinctesFiltreSql,
  nbObsServi,
  type LigneKpiObsDistinctes,
  type PerimetreDistinct,
} from '@/lib/fiches/comptageObsDistinctes'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { getDonneesVolumineusesThreshold } from '@/lib/adminConfig'
import type { TaxonStatsPayload } from '@/types/fiche-taxon'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
}

interface KpiRow {
  nb_obs: string | number | null
  nb_especes: string | number | null
  nb_zones: string | number | null
  an_min: number | null
  an_max: number | null
}

/**
 * Ligne du KPI VM-first (story `backlog-comptage-obs-distinctes-1-fiches`).
 *
 * ⛔ La mesure distincte, son repli et la règle qui les départage vivent dans
 * `comptageObsDistinctes.ts` : ce fichier ne les nomme JAMAIS lui-même (garde statique de
 * dépôt `comptageZoneCablage.test.ts`).
 *
 * ⚠️ `Omit<…, 'nb_obs'>` : la requête ne PROJETTE PAS `nb_obs` (elle rend la mesure distincte
 * et son repli, sous deux autres noms). Hériter de `KpiRow` tel quel promettait un champ que
 * la base ne renvoie jamais — un type qui ment sur sa ligne.
 */
type KpiObsDistinctesRow = LigneKpiObsDistinctes & Omit<KpiRow, 'nb_obs'>

interface PhenoRow {
  mois_obs: number
  nb_obs: string | number
}

interface AnnuelRow {
  an_obs: number
  nb_obs: string | number
  nb_especes: string | number
}

interface DecouverteRow {
  an_obs: number
  nb_especes: string | number
}

interface AnMoisRow {
  an_obs: number
  mois_obs: number
  nb_obs: string | number
}

/**
 * Exécute une requête d'agrégation et retombe sur `[]` si la VM est absente
 * (`42P01`/`42703` ∈ `PG_UNDEFINED` — instance mdv sans la VM), comme le
 * fallback KPI Plan C. Réservé aux clés **neuves** (annuel/anMois, story 16-1) :
 * jamais une 500 sur une VM optionnelle. Toute autre erreur est relancée (un vrai
 * bug ne doit pas être masqué).
 */
async function gracefulRows<T extends QueryResultRow>(
  sql: string,
  params: (string | number | number[] | string[])[],
  // story opt-in #3 — executor injecté : `pool.query` (défaut, chemin non filtré) ou
  // `queryWithTimeout` (re-fetch opt-in filtré, garde-fou statement_timeout).
  exec: QueryExec = poolExec,
): Promise<T[]> {
  try {
    const result = await exec<T>(sql, params)
    return result.rows
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) return []
    throw error
  }
}

/**
 * Executor d'agrégation injectable (story opt-in #3, AC6). Le chemin non filtré garde `pool.query`
 * (`poolExec`) ; le re-fetch opt-in filtré passe par `queryWithTimeout` (`timeoutExec`) pour borner
 * la durée des requêtes lourdes sur les gros taxons. `unknown[]` couvre les params positionnels
 * hétérogènes (string/number/array) des `build*Sql`.
 */
type QueryExec = <T extends QueryResultRow>(sql: string, params: unknown[]) => Promise<QueryResult<T>>
const poolExec: QueryExec = (sql, params) => pool.query(sql, params)
const timeoutExec: QueryExec = (sql, params) => queryWithTimeout(sql, params)

/**
 * KPI supra avec bascule Plan C (story prep-postepic9-1) : lit la VM précalculée
 * `observatoire_taxon_rangs` (lookup ~0,1 ms vs ~1,2 s en live pour le règne) ;
 * **fallback gracieux** vers la requête live (`buildTaxonKpiSql`) si :
 *   - la VM est absente (instance mdv sans la VM → 42P01/42703), OU
 *   - la VM existe mais ne contient pas (encore) le taxon (refresh en retard,
 *     homonyme manquant) → 0 ligne.
 * Multi-tenant-safe : aucune instance ne casse, la lenteur n'affecte que les
 * instances sans VM (petites bases mdv → live acceptable).
 */
/**
 * Budget de clients du pool pour UNE route de fiche — story A7 (`backlog-perf-budget-clients-pool`).
 *
 * ⛔ `POOL_MAX - 1`, jamais `4` en dur : le jour où `max` bougera — c'est exactement ce que la
 * story A7 prépare, en produisant le chiffre de `waitingMax` qui permettra de le décider —, un
 * littéral recopié ici serait une seconde vérité qui ne suivrait pas, sans un mot. Même raison
 * que l'export de `POOL_MAX` lui-même, et même exigence que la garde `poolConcurrenceCablage`.
 *
 * ⚠️ Ce que le `- 1` garantit est borné et vrai : **une** fiche en vol n'absorbe jamais le pool
 * entier. Il ne dit rien de la concurrence entre requêtes HTTP — deux visiteurs simultanés
 * prennent 8 clients sur 5. Ce second étage se décide avec `max`, pas avec une borne de plus.
 */
const BUDGET_CLIENTS_FICHE = POOL_MAX - 1

async function fetchTaxonKpi(
  rang: TaxonRangSupra,
  lbNom: string,
  whereCol: string,
  liveVm: string,
  liveCodeCol: string,
  /**
   * Story 17-7 : en mode FILTRÉ, le KPI passe TOUJOURS par le live `buildTaxonKpiSql`
   * étendu (clauses `opts`) — JAMAIS la VM rangs (KPI TOTAL non filtré uniquement,
   * AC-7.4). `undefined` ⇒ mode non filtré : chemin VM-first→live byte-identique.
   */
  kpiOpts?: StatsFilterOpts | null,
  // story opt-in #3 — executor du KPI live FILTRÉ (garde-fou statement_timeout en re-fetch opt-in).
  // Défaut `pool.query` (chemin non filtré inchangé : il ne reçoit jamais d'executor).
  exec: QueryExec = poolExec,
): Promise<KpiRow | undefined> {
  if (kpiOpts) {
    // Story comptage 3 (D4) — FILTRÉ SANS LIEU : observations DISTINCTES sous le filtre (sous-requête
    // sur la VM de comptage distinct + catalogue), espèces/zones/bornes sur la VM de zone, en UNE
    // requête. Objet absent ⇒ KPI live d'avant la story. Avec lieu : somme de zone, exacte.
    if (!kpiOpts.lieu) {
      try {
        const q = buildTaxonKpiObsDistinctesFiltreSql(liveVm, liveCodeCol, whereCol, kpiOpts)
        const r = await exec<KpiObsDistinctesRow>(q.sql, [lbNom, ...q.extraParams])
        const row = r.rows[0]
        if (row) {
          return { nb_obs: nbObsServi(row), nb_especes: row.nb_especes, nb_zones: row.nb_zones, an_min: row.an_min, an_max: row.an_max }
        }
      } catch (error) {
        // INV-005 (énoncé canonique: docs/invariants/README.md)
        // @invariant-unchanged:INV-005
        const code = (error as { code?: string } | null)?.code
        if (!code || !PG_UNDEFINED.has(code)) throw error
        console.error(`taxons/stats KPI filtré ${rang} ${lbNom} : VM de comptage distinct ou catalogue absent (${code}) — repli sur la somme de zone`)
      }
    }
    const { sql, extraParams } = buildTaxonKpiSql(liveVm, liveCodeCol, whereCol, kpiOpts)
    const liveResult = await exec<KpiRow>(sql, [lbNom, ...extraParams])
    return liveResult.rows[0]
  }
  try {
    // [backlog-comptage-obs-distinctes-1-fiches] `nb_obs` vient désormais du comptage
    // d'observations DISTINCTES (`observatoire_taxon_temporel_distinct`) ; `nb_especes`,
    // `nb_zones` et les bornes restent lus sur `observatoire_taxon_rangs`, où ils sont déjà
    // justes. ⛔ `nb_especes` est un COUNT(DISTINCT cd_ref_sp) régi par INV-004 : le
    // recalculer ici le sortirait de son passage obligé.
    //
    // ⚠️ Si l'UNE des deux VM manque, la requête entière lève `42P01` et l'on retombe sur le
    // live — donc sur le comportement d'avant la story, gonflement compris. C'est le contrat
    // D4 : dégradation gracieuse, jamais un 500, jamais un 0.
    const vmResult = await pool.query<KpiObsDistinctesRow>(
      buildTaxonKpiObsDistinctesSql(vm('observatoire_taxon_rangs')),
      [rang, lbNom]
    )
    const vmRow = vmResult.rows[0]
    if (vmRow) {
      return {
        // Repli — cf. `nbObsServi` : `null` ⇒ la VM de comptage ne porte pas ce taxon
        // (refresh en retard) ⇒ valeur de zone, déjà ramenée par la MÊME requête. La règle
        // est écrite là-bas, pas ici. ⛔ Jamais 0 : cf. D4.
        nb_obs: nbObsServi(vmRow),
        nb_especes: vmRow.nb_especes,
        nb_zones: vmRow.nb_zones,
        an_min: vmRow.an_min,
        an_max: vmRow.an_max,
      }
    }
    // VM présente mais taxon absent → on tombe sur le live ci-dessous.
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (!code || !PG_UNDEFINED.has(code)) throw error
    // VM absente (mdv) → fallback live.
  }
  const { sql } = buildTaxonKpiSql(liveVm, liveCodeCol, whereCol)
  const liveResult = await pool.query<KpiRow>(sql, [lbNom])
  return liveResult.rows[0]
}

/** Payload stats vide cohérent (cd_ref inexistant / incohérent avec le rang). */
function emptyStats(): TaxonStatsPayload {
  return {
    kpi: { nb_obs: 0, nb_especes: 0, an_min: null, an_max: null, nb_zones: 0 },
    pheno: [],
    annuel: [],
    decouvertes: [],
    anMois: [],
    donneesVolumineuses: false,
  }
}

export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  // Re-fetch serveur paramétré (story 17-7, Option C). URL nue ⇒ geoFilter vide ⇒
  // chemin KPI VM-first + SQL byte-identique (AC-7.11). Filtré ⇒ KPI live + clauses.
  const geoFilter = parseGeoFilterParams(new URL(request.url))
  const filtered = !isGeoFilterEmpty(geoFilter)
  const { vm: statsVm, codeCol: statsCodeCol, lieu } = resolveLieuVm(geoFilter)

  // Axe `taxo` (sous-taxon, story opt-in #1) — colonne whitelistée (`taxoCol` validé au
  // parse, sinon sous-niveau immédiat du rang). N'a de sens qu'en supra (descendance).
  const taxoClause: TaxoClause | undefined = geoFilter.taxo
    ? { col: geoFilter.taxoCol ?? taxoSubgroupCol(rang), value: geoFilter.taxo }
    : undefined
  const groupes = geoFilter.groupe.length > 0 ? geoFilter.groupe : undefined

  try {
    // backlog-admin-04b : `getTaxonLbNom` applique le périmètre de règnes prévisualisé, la sortie
    // « taxon hors périmètre » dépend donc du lien et passe par le gate (voir plus bas).
    const enPreview = await requetePorteUnPreview()
    // Périmètre de descendance : lb_nom résolu serveur, jamais reçu du client.
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      return NextResponse.json(emptyStats(), { headers: entetesSelonPreview(CACHE_AGGREGATES_STATS, enPreview) })
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)

    // Voie D-B (story opt-in #1) : LR/statut → set cd_ref résolu SERVEUR (réemploi
    // `buildTaxonStatutsSql` + `classifyStatuts`). Appliqué ensuite à toutes les surfaces
    // via `cdRefs`. Absent ⇒ undefined ⇒ aucune clause (byte-identique).
    //
    // ⚠️ Le set de membership LR/statut est TEMPOREL-INDÉPENDANT (scope lieu seul) : il
    // miroite exactement `filteredCdRefs` côté client, calculé sur TOUT le grain puis
    // intersecté par surface. Le temporel est appliqué par CHAQUE surface sur sa requête
    // principale (kpi/annuel/pheno ont des projections temporelles divergentes — annuel
    // sans set année, pheno sans mois). Scoper le périmètre par le temporel global ici
    // sous-compterait annuel/pheno dès qu'un mois/une année est aussi posé.
    let statutCdRefs: number[] | undefined
    if (geoFilter.listeRouge.length > 0 || geoFilter.statutRegl.length > 0) {
      const regionRef = await getRegionRefCdSig()
      statutCdRefs = await resolveStatutFilterCdRefs({
        vm: statsVm,
        whereCol,
        whereParam: param,
        listeRouge: geoFilter.listeRouge,
        statutRegl: geoFilter.statutRegl,
        regionRef,
        filterOpts: { lieu },
      })
    }

    // Projections par surface (parité client AC-7.7) + axes grain-ligne sur TOUTES.
    const grainAxes = { cdRefs: statutCdRefs, groupes, taxo: taxoClause }
    const kpiOpts: StatsFilterOpts = { filters: geoFilter, lieu, ...grainAxes }
    const annuelOpts: StatsFilterOpts = { filters: { ...geoFilter, annees: [] }, lieu, ...grainAxes }
    const phenoOpts: StatsFilterOpts = { filters: { ...geoFilter, mois: [] }, lieu, ...grainAxes }

    const phenoQ = buildTaxonPhenoSql(statsVm, whereCol, phenoOpts)
    const annuelQ = buildTaxonAnnuelSql(statsVm, whereCol, annuelOpts)
    // story 18-58 — rythme de découverte : MÊMES opts que l'annuel (borne année GARDÉE = clippe
    // l'axe X dans la sous-requête MIN ⇒ primeur within-window ; SET `annees` strippé). Parité
    // stricte territoire (décision Étape 0).
    const decouvertesQ = buildTaxonDecouvertesSql(statsVm, whereCol, annuelOpts)
    const anMoisQ = buildTaxonAnMoisSql(statsVm, whereCol, kpiOpts)

    // story opt-in #3 (AC6) — en re-fetch opt-in FILTRÉ, les agrégations passent par
    // `queryWithTimeout` (statement_timeout prudent) ; URL nue ⇒ `pool.query` byte-identique.
    const exec: QueryExec = filtered ? timeoutExec : poolExec

    // [backlog-perf-fiche-taxon T1/T2] chemin FROID (URL nue) : agrégats précalculés avec
    // fallback gracieux → live commune (pheno·Aves 1572→0,4 ms mesuré). Chemin FILTRÉ : live
    // borné (queryWithTimeout) inchangé — les VMs droppent les axes zone/mois/cd_ref/groupe.
    //
    // ⛔ [backlog-comptage-obs-distinctes-1-fiches] KPI / phéno / an×mois / annuel lisent
    // désormais `observatoire_taxon_temporel_distinct` (`COUNT(DISTINCT id_synthese)`, grain
    // SANS zone) au lieu de sommer des rattachements. `decouvertes` est INCHANGÉ : il compte
    // des ESPÈCES (première année par `cd_ref_sp`), que le multi-rattachement ne duplique
    // jamais — le toucher dégraderait une surface déjà juste.
    //
    // ⚠️ `observatoire_taxon_temporel`, qui n'était plus lue par aucune route, a été SUPPRIMÉE
    // par `backlog-comptage-especes-1-lot-comptage` (D9, `DROP` joué par instance).
    // ⚠️ Corollaire pour la FENÊTRE DE DÉPLOIEMENT : entre la mise en ligne du code et
    // l'exécution des deux scripts SQL, le chemin froid tombe en LIVE (et non plus sur
    // l'ancienne VM), donc phéno·Aves repasse à ~1 572 ms. Fenêtre courte et pilotée par
    // l'opérateur ; c'est le prix d'un fallback à deux niveaux plutôt qu'à trois.
    const vmEspeces = vm('observatoire_taxon_especes')

    // Story comptage 3 (D4) — FILTRÉ SANS LIEU : phéno / annuel / an×mois en observations DISTINCTES
    // (même règle que le client, `sourceComptageObs`), repli sur la somme de zone d'avant la story si
    // l'objet manque. `decouvertes` compte des ESPÈCES (première année) : inchangé (D7).
    const distinctFiltre = filtered && lieu === null
    const perim: PerimetreDistinct = { kind: 'taxon', rangCol: whereCol }
    const distinctQ = (q: { sql: string; extraParams: unknown[] }) => ({ sql: q.sql, params: [param, ...q.extraParams] })
    const phenoZone = () => exec<PhenoRow>(phenoQ.sql, [param, ...phenoQ.extraParams]).then((r) => r.rows)
    const annuelZone = () => gracefulRows<AnnuelRow>(annuelQ.sql, [param, ...annuelQ.extraParams], exec)
    const anMoisZone = () => gracefulRows<AnMoisRow>(anMoisQ.sql, [param, ...anMoisQ.extraParams], exec)

    // ⛔ **A7/AC4 — CINQ agrégations sur un pool de CINQ, donc QUATRE en vol au plus.**
    //
    // Ce `Promise.all` prenait cinq clients simultanés, sur le chemin nominal de toute fiche
    // taxon : zéro connexion libre pendant son exécution, pour l'instance entière. Mesuré le
    // 2026-09-13 sur `bas-biodivhdf` — à huit visiteurs, une salve sur trois rendait **2 × HTTP
    // 500 à 5,45 s**, signature de `connectionTimeoutMillis: 5000` (une famine de pool, pas une
    // requête lente : elle n'a jamais obtenu de connexion).
    //
    // ⚠️ **La garde statique d'A4 ne voyait rien, et c'est correct de sa part** : elle tolère un
    // littéral dont la longueur est connue et ≤ `POOL_MAX`. Cinq ≤ cinq. Ce que cette story
    // établit, c'est que le budget d'une page n'est pas `POOL_MAX` mais `POOL_MAX - 1` — il faut
    // qu'il reste de quoi servir le visiteur suivant.
    //
    // ⛔ **Ceci ne rend RIEN plus rapide et ne doit pas être présenté comme tel** : cinq requêtes
    // en 4 puis 1, c'est borné, pas accéléré. Ce qu'on achète est que la fiche cesse de prendre
    // le pool entier — le symptôme, lui, apparaissait sur la page du voisin.
    const taches: ReadonlyArray<() => Promise<unknown>> = [
      // KPI filtré = TOUJOURS live (jamais la VM rangs, AC-7.4) ; non filtré = VM-first.
      () => fetchTaxonKpi(rang, param, whereCol, statsVm, statsCodeCol, filtered ? kpiOpts : null, exec),
      () => filtered
        ? distinctFiltre
          ? distinctFiltreRows<PhenoRow>(distinctQ(buildPhenoObsDistinctesFiltreSql(perim, phenoOpts)), phenoZone, 'taxons/stats pheno', exec)
          : phenoZone()
        : coldVmFirstRows<PhenoRow>(
            { sql: buildTaxonPhenoObsDistinctesSql(), params: [rang, param] },
            { sql: phenoQ.sql, params: [param, ...phenoQ.extraParams] }),
      // Clés neuves story 16-1 / 18-58 : fallback gracieux par clé (42P01/42703 → []) — en FILTRÉ
      // via gracefulRows, en FROID via coldVmFirstRowsGraceful (VM→live→[] si les deux absents :
      // préserve le contrat « jamais 500 » sur instance non migrée / colonne cd_ref_sp absente).
      () => filtered
        ? distinctFiltre
          ? distinctFiltreRows<AnnuelRow>(distinctQ(buildAnnuelObsDistinctesFiltreSql(perim, annuelOpts)), annuelZone, 'taxons/stats annuel', exec)
          : annuelZone()
        : coldVmFirstRowsGraceful<AnnuelRow>(
            { sql: buildTaxonAnnuelObsDistinctesSql(vmEspeces), params: [rang, param] },
            { sql: annuelQ.sql, params: [param, ...annuelQ.extraParams] }),
      () => filtered
        ? gracefulRows<DecouverteRow>(decouvertesQ.sql, [param, ...decouvertesQ.extraParams], exec)
        : coldVmFirstRowsGraceful<DecouverteRow>(
            { sql: buildTaxonDecouvertesFromEspecesSql(vmEspeces), params: [rang, param] },
            { sql: decouvertesQ.sql, params: [param, ...decouvertesQ.extraParams] }),
      () => filtered
        ? distinctFiltre
          ? distinctFiltreRows<AnMoisRow>(distinctQ(buildAnMoisObsDistinctesFiltreSql(perim, kpiOpts)), anMoisZone, 'taxons/stats anMois', exec)
          : anMoisZone()
        : coldVmFirstRowsGraceful<AnMoisRow>(
            { sql: buildTaxonAnMoisObsDistinctesSql(), params: [rang, param] },
            { sql: anMoisQ.sql, params: [param, ...anMoisQ.extraParams] }),
    ]

    // ⚠️ Le cast de tuple est le prix d'un ordonnanceur générique : `mapAvecConcurrence` rend
    // `R[]`, où `R` est l'union des cinq types de retour. Il est SÛR parce que l'ordre des
    // résultats est celui des entrées — clause 1 du contrat du helper, gardée par ses propres
    // tests. ⛔ Ne pas « simplifier » en réordonnant les tâches : l'ordre EST le typage ici.
    const [kpiRow, phenoRows, annuelRows, decouvertesRows, anMoisRows] = (await mapAvecConcurrence(
      taches,
      BUDGET_CLIENTS_FICHE,
      (tache) => tache(),
    )) as [KpiRow | undefined, PhenoRow[], AnnuelRow[], DecouverteRow[], AnMoisRow[]]

    // Seuil tenant résolu (story opt-in #2) APRÈS le Promise.all — `fetchTaxonKpi` émet
    // plusieurs requêtes internes (lookup VM + fallback live) ; l'isoler ici évite tout
    // entrelacement de séquence avec elles. Clampé + fallback 60 000 dans le getter.
    const seuilVolumineux = await getDonneesVolumineusesThreshold()

    const kpi = {
      nb_obs: toNumber(kpiRow?.nb_obs),
      nb_especes: toNumber(kpiRow?.nb_especes),
      an_min: kpiRow?.an_min ?? null,
      an_max: kpiRow?.an_max ?? null,
      nb_zones: toNumber(kpiRow?.nb_zones),
    }

    const pheno = phenoRows.map((row) => ({
      mois_obs: row.mois_obs,
      nb_obs: toNumber(row.nb_obs),
    }))

    const annuel = annuelRows.map((row) => ({
      an_obs: row.an_obs,
      nb_obs: toNumber(row.nb_obs),
      nb_especes: toNumber(row.nb_especes),
    }))

    const decouvertes = decouvertesRows.map((row) => ({
      an_obs: row.an_obs,
      nb_especes: toNumber(row.nb_especes),
    }))

    const anMois = anMoisRows.map((row) => ({
      an_obs: row.an_obs,
      mois_obs: row.mois_obs,
      nb_obs: toNumber(row.nb_obs),
    }))

    // Drapeau seuil (story 17-2, AC-2.3 ; seuil tenant story opt-in #2) — dégradation
    // client AVANT fetch /observations-filtrables. Pertinent surtout pour les grands
    // rangs supra. Le seuil est résolu par tenant (abaissable sous 60 000).
    const donneesVolumineuses = kpi.nb_obs >= seuilVolumineux

    const payload: TaxonStatsPayload = { kpi, pheno, annuel, decouvertes, anMois, donneesVolumineuses }

    // ETag périmètre + filtres + agrégat → 304 (miroir route espèce / 17-6).
    // ⚠️ Sentinelle de FORME du payload (`shape:`) : l'ETag ne dépend que du périmètre/filtres/nb_obs,
    // PAS des clés sérialisées — ajouter une clé (ex. `decouvertes` story 18-58) sans bumper ce jeton
    // ferait servir un 304 sur un corps CACHÉ d'avant l'ajout (sans la clé) → crash client. Bumper à
    // chaque évolution de la forme de `TaxonStatsPayload`.
    const etag = buildAggregateETag([
      // Story comptage 3 (AC16) — `;obs:distinct-sans-lieu` : sous un filtre sans lieu, `nb_obs`
      // compte désormais des observations distinctes. Un 304 d'avant la story servirait l'ancien sens.
      'shape:kpi+pheno+annuel+decouvertes+anMois;obs:distinct-sans-lieu',
      whereCol, param,
      geoFilter.mois.join(','), geoFilter.anneeMin, geoFilter.anneeMax,
      geoFilter.annees.join(','), ...lieuEtag(geoFilter),
      geoFilter.listeRouge.join(','), geoFilter.statutRegl.join(','),
      geoFilter.taxo, geoFilter.taxoCol, geoFilter.groupe.join(','),
      kpi.nb_obs,
    ])
    // ⛔ BAS-1, correctif de revue adverse du 2026-09-03 — **une réponse PRÉVISUALISÉE ne va ni
    // dans un cache partagé, ni dans une négociation `ETag`.** Cette route varie avec
    // `region_ref`, qui est une clé PRÉVISUALISABLE, alors que son ETag est dérivé des seuls
    // agrégats de données : preview et non-preview portaient donc le MÊME jeton faible, et un
    // `If-None-Match` rejoué servait la variante de l'autre régime en 304, sans corps et sans
    // trace. Le `netlify-vary` des constantes de cache ne liste pas `preview` : le CDN aurait
    // fait collapser les deux URL sur la même entrée. On sort des deux mécanismes d'un coup.
    const entetes = enPreview
      ? entetesSelonPreview(CACHE_AGGREGATES_STATS, true)
      : { ...CACHE_AGGREGATES_STATS, ETag: etag }
    if (!enPreview && request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers: entetes })
    }

    return NextResponse.json(payload, { headers: entetes })
  } catch (error) {
    console.error('Erreur API taxons/stats:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
