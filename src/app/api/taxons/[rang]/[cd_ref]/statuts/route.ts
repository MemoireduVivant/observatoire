// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — **cube statuts** de la descendance d'un taxon supra (Epic 16,
 * story 16-2, insight A.12 « socle mutualisé »).
 *
 * Route **lazy** et **taxon-only** : une seule route alimente six stats
 * conservation/statuts (`listesRouges`, `waffleStatuts`, `statutsReglementaires`,
 * `sankeyGroupesStatuts`, `bumpStatutsLR`, versant statut-croisé de
 * `richesseAnnuelle`) — chaque composant n'est qu'une marginale/projection côté
 * client (câblage 16-5/16-6/16-7). Pas appelée dans `/stats` systématique (2
 * passes + jointure `v_bdc_status` + classification, plus lourd).
 *
 * Miroir structurel exact de `/api/taxons/[rang]/[cd_ref]/especes` (2 passes SQL) :
 *   1. Obs par espèce × groupe × année (`buildTaxonStatutsCubeObsSql`, grain fin
 *      `observatoire_commune`, `GROUP BY cd_ref, an_obs`).
 *   2. Statuts BDC des `cd_ref` retournés (`buildTaxonStatutsSql`,
 *      `taxonomie.v_bdc_status`, `= ANY($1::int[])`).
 * Le cube est composé **côté serveur** (`composeTaxonStatutsCube` réutilisant
 * `classifyStatuts`) → une ligne par `cd_ref`, identité préservée (COUNT(DISTINCT)
 * non additif sur l'année reste exact côté client).
 *
 * `lb_nom` résolu serveur, jamais reçu du client. Fallback gracieux
 * `PG_UNDEFINED` (`42P01`/`42703`, instance mdv minimale / `v_bdc_status`
 * absente) → cube vide en 200, jamais 500.
 */
import { buildTaxonStatutsCubeObsDistinctesSql, buildStatutsCubeObsDistinctesFiltreSql } from '@/lib/fiches/comptageObsDistinctes'
import { NextResponse } from 'next/server'
import pool, { queryWithTimeout } from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES_STATS, buildAggregateETag, entetesSelonPreview } from '@/lib/cacheHeaders'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangSupra, taxoSubgroupCol } from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { getRegionRefCdSig } from '@/lib/regionRef'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
// Story `backlog-statuts-s6` — Liste rouge préférée du tenant, déjà gatée (AC8/D4). Elle
// doit atteindre `classifyStatuts` : sans elle, ce cube diverge du badge de la fiche.
import { getListeLrPreferee } from '@/lib/statutsConfigServer'
import { parseGeoFilterParams, isGeoFilterEmpty, lieuEtag } from '@/lib/fiches/geoFilterParams'
import { resolveStatutFilterCdRefs } from '@/lib/fiches/statutFilterService'
import { coldVmFirstRows, distinctFiltreRows } from '@/lib/fiches/coldVmFirst'
import {
  perimetreSupra,
  resolveLieuVm,
  buildTaxonStatutsCubeObsSql,
  buildTaxonStatutsSql,
  composeTaxonStatutsCube,
  STATUTS_CUBE_VIDE,
  type StatsFilterOpts,
  type TaxoClause,
  type TaxonStatutCubeObsRow,
  type TaxonStatutRow,
} from '@/lib/taxonStatsQueries'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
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

  // Re-fetch serveur paramétré (story 17-7). URL nue ⇒ SQL byte-identique. Le cube obs
  // applique TOUS les axes (intersection — parité `statutsFromRows`, AC-7.7). `buildTaxonStatutsSql`
  // (pass 2, par cd_ref) reste INCHANGÉ : seul le SET de cd_ref présents change via le cube filtré.
  const geoFilter = parseGeoFilterParams(new URL(request.url))
  // story opt-in #3 (AC6) — URL filtrée ⇒ re-fetch opt-in : la passe 1 (scan grain fin, la plus
  // lourde sur un gros taxon) passe par `queryWithTimeout`. URL nue (cube de montage) ⇒ pool.query.
  const filtered = !isGeoFilterEmpty(geoFilter)
  const { vm: obsVm, lieu } = resolveLieuVm(geoFilter)

  // Axes grain-ligne (story opt-in #1) — taxo (sous-taxon, colonne whitelistée) + groupe.
  const taxoClause: TaxoClause | undefined = geoFilter.taxo
    ? { col: geoFilter.taxoCol ?? taxoSubgroupCol(rang), value: geoFilter.taxo }
    : undefined
  const groupes = geoFilter.groupe.length > 0 ? geoFilter.groupe : undefined
  const hasStatutFilter = geoFilter.listeRouge.length > 0 || geoFilter.statutRegl.length > 0

  // backlog-admin-04b : `getTaxonLbNom` applique le périmètre de règnes prévisualisé ; toutes les
  // sorties, vides et repli compris, passent donc par le gate (voir plus bas).
  const enPreview = await requetePorteUnPreview()

  try {
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      return NextResponse.json(STATUTS_CUBE_VIDE, { headers: entetesSelonPreview(CACHE_AGGREGATES_STATS, enPreview) })
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)

    // Voie D-B (story opt-in #1) : LR/statut → set cd_ref résolu SERVEUR. `regionRef` est
    // requise par le résolveur ET le compose → fetchée une fois ici quand LR/statut actif
    // (réutilisée plus bas) ; sinon fetchée à sa position d'origine (chemin non-régressé).
    let regionRef: string[] | null = null
    let statutCdRefs: number[] | undefined
    if (hasStatutFilter) {
      regionRef = await getRegionRefCdSig()
      statutCdRefs = await resolveStatutFilterCdRefs({
        vm: obsVm,
        whereCol,
        whereParam: param,
        listeRouge: geoFilter.listeRouge,
        statutRegl: geoFilter.statutRegl,
        regionRef,
        filterOpts: { filters: geoFilter, lieu },
      })
    }

    // Le cube obs applique TOUS les axes (intersection — parité `statutsFromRows`, AC-7.7).
    const cubeOpts: StatsFilterOpts = {
      filters: geoFilter,
      lieu,
      cdRefs: statutCdRefs,
      groupes,
      taxo: taxoClause,
    }

    // Pass 1 — grain fin filtré : observatoire_{lieu} (défaut commune) couvre la base.
    // story opt-in #3 (AC6) — borné par statement_timeout en re-fetch opt-in (filtré).
    // [backlog-perf-fiche-taxon T1] chemin FROID (cube de montage, !filtered) : VM-first
    // (statuts-cube·Aves ~70 ms via VM species vs 739 ms live) + fallback gracieux. Le chemin
    // FILTRÉ reste live (queryWithTimeout) : la VM species ne porte pas les axes zone/mois/groupe.
    const cubeObsQ = buildTaxonStatutsCubeObsSql(obsVm, whereCol, cubeOpts)
    const cubeZone = async () =>
      (await queryWithTimeout<TaxonStatutCubeObsRow>(cubeObsQ.sql, [param, ...cubeObsQ.extraParams])).rows
    // Story comptage 3 (D4) — FILTRÉ SANS LIEU : `nb_obs` du cube (par cd_ref × année) en
    // observations DISTINCTES ; avec lieu, somme de zone (exacte). Objet absent ⇒ cube de zone.
    const distinctQ = lieu === null ? buildStatutsCubeObsDistinctesFiltreSql(whereCol, cubeOpts) : null
    const obsRows = filtered
      ? distinctQ
        ? await distinctFiltreRows<TaxonStatutCubeObsRow>(
            { sql: distinctQ.sql, params: [param, ...distinctQ.extraParams] },
            cubeZone,
            'taxons/statuts cube',
            (sql, params) => queryWithTimeout<TaxonStatutCubeObsRow>(sql, params),
          )
        : await cubeZone()
      : await coldVmFirstRows<TaxonStatutCubeObsRow>(
          // D8 (lot comptage) — chemin froid en observations DISTINCTES.
          { sql: buildTaxonStatutsCubeObsDistinctesSql(vm('observatoire_taxon_especes')), params: [rang, param] },
          { sql: cubeObsQ.sql, params: [param, ...cubeObsQ.extraParams] },
        )

    if (obsRows.length === 0) {
      // Résultat vide avec filtres actifs → varier sur les params filtre (AC-7.5/CDN cache).
      return NextResponse.json(STATUTS_CUBE_VIDE, { headers: entetesSelonPreview(CACHE_AGGREGATES_STATS, enPreview) })
    }

    // Pass 2 — statuts BDC des cd_ref distincts retournés.
    const cdRefs = [...new Set(obsRows.map((r) => Number(r.cd_ref)))]
    const statutsResult = await pool.query<TaxonStatutRow>(buildTaxonStatutsSql(), [cdRefs])

    // Région de référence du tenant (story prep-postepic10-7) : priorité LRR/ZDET
    // régionale dans la classification. Défaut neutre si non configurée. Réutilise la
    // valeur déjà fetchée (chemin LR/statut) — sinon fetch ici (position d'origine).
    if (regionRef === null) regionRef = await getRegionRefCdSig()
    const listePreferee = await getListeLrPreferee()
    const payload = composeTaxonStatutsCube(obsRows, statutsResult.rows, regionRef, listePreferee)

    // ETag périmètre + filtres + nb d'espèces du cube → 304 (miroir /stats).
    //
    // ⚠️ **La préférence de Liste rouge y entre** (story `backlog-statuts-s6`) : elle change le
    // code retenu par espèce sans changer NI le périmètre, NI les filtres, NI `especes.length`
    // — les seules grandeurs que l'ETag portait. Un client (ou le CDN, `s-maxage` 24 h) rejouait
    // donc son `If-None-Match` et récupérait un cube dont le verdict précédait le réglage,
    // pendant que les cards, elles, avaient été revalidées : la divergence card ↔ fiche
    // d'INV-007, par la porte du cache HTTP. Relevé en revue adverse de S6.
    const etag = buildAggregateETag([
      // Story comptage 3 (AC16) — sentinelle de SENS : sous un filtre sans lieu, `nb_obs` du cube
      // compte des observations distinctes ; un 304 d'avant la story servirait l'ancien sens.
      'obs:distinct-sans-lieu',
      whereCol, param,
      geoFilter.mois.join(','), geoFilter.anneeMin, geoFilter.anneeMax,
      geoFilter.annees.join(','), ...lieuEtag(geoFilter),
      geoFilter.listeRouge.join(','), geoFilter.statutRegl.join(','),
      geoFilter.taxo, geoFilter.taxoCol, geoFilter.groupe.join(','),
      payload.especes.length, listePreferee,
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
    // Fallback gracieux : VM/relation absente (instance mdv minimale,
    // v_bdc_status absente) → cube vide en 200, jamais 500.
    if (error && typeof error === 'object' && 'code' in error && PG_UNDEFINED.has(String((error as { code: string }).code))) {
      return NextResponse.json(STATUTS_CUBE_VIDE, { headers: entetesSelonPreview(CACHE_AGGREGATES_STATS, enPreview) })
    }
    console.error('Erreur API taxons/statuts:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
