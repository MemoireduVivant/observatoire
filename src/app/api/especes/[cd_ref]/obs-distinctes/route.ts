// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API : observations d'une ESPÈCE par `cd_ref × an × mois` (story
 * `backlog-fiche-espece-perimetre-sous-especes`, D4). Miroir de la route taxon
 * `/api/taxons/[rang]/[cd_ref]/obs-distinctes` (story Comptage 3), même contrat compact
 * (`obsDistinctesPayload.ts`).
 *
 * ⛔ CE QU'ELLE SERT. Sous `sse=1`, le GROUPE de l'espèce et de ses sous-espèces (résolu serveur,
 * `groupeEspece.ts`), sinon l'espèce seule. Le bloc « Observations » en tire ses pastilles (une par
 * `cd_ref`, sous les filtres du visiteur, filtrées côté client) ; en mode groupe, la fiche en tire sa
 * matière distincte (repliée sur `an × mois`) : somme des pastilles = KPI, par construction (D7).
 *
 * ⛔ DEUX MESURES, décidées comme côté client (`sourceComptageObs`) :
 *   - sans lieu : observations DISTINCTES (`observatoire_espece_temporel`) ;
 *   - avec `lieu` + `type_lieu` : somme de la ZONE UNIQUE (VM du type, whitelist `resolveLieuVm`),
 *     exacte parce qu'elle ne franchit aucune frontière de zone (INV-009). Une zone sans observation
 *     du groupe rend `lignes: []` : c'est une mesure (0), pas une panne ;
 *   - avec plusieurs lieux d'un type (`lieu=a,b`, story `backlog-filtres-especes-8`) : somme des
 *     zones, Q3 option A, la fiche porte la mention.
 *
 * ⛔ `indisponible` plutôt que vide sans lieu (VM absente `42P01`/`42703`, VM ou catalogue vides) :
 * le client retombe alors sur la matière de ronde 1 et ne peint pas de pastilles fausses. Jamais un
 * 500, jamais un 0 servi comme une mesure. Périmètre de règnes appliqué à la résolution du groupe
 * (règle 14), `vm()` partout (INV-003).
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES_STATS, buildAggregateETag, entetesSelonPreview } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { parseGeoFilterParams, lieuEtag } from '@/lib/fiches/geoFilterParams'
import { resolveGroupeEspece } from '@/lib/fiches/groupeEspece'
import { resolveLieuVm } from '@/lib/taxonStatsQueries'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import {
  buildObsDistinctesLignesSql,
  buildObsDistinctesTaxonsParCdRefSql,
  buildLignesZoneParCdRefSql,
} from '@/lib/fiches/comptageObsDistinctes'
import type { ObsDistinctesPayload, TaxonObsDistinctes, LigneObsDistinctes } from '@/lib/fiches/obsDistinctesPayload'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

interface TaxonRow extends TaxonObsDistinctes {
  cd_ref: string
}

interface LigneRow {
  cd_ref: string
  an_obs: number
  mois_obs: number
  nb_obs: string | number
}

const indisponible = (raison: string): ObsDistinctesPayload => ({ indisponible: true, raison })

// concordance-exempt: matière brute filtrée côté client (pastilles du bloc « Observations ») ; sans lieu sa somme égale le kpi.nb_obs froid du même périmètre, lu sur la même VM (observatoire_espece_temporel)
export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  const enPreview = await requetePorteUnPreview()
  const geoFilter = parseGeoFilterParams(new URL(request.url))
  // Lieu : whitelist serveur (`getTerritoireConfig`) ; type invalide ⇒ lieu ignoré (comme `/stats`).
  const { vm: vmZone, lieu } = resolveLieuVm(geoFilter)

  try {
    const groupe = await resolveGroupeEspece(cdRef, geoFilter.sousEspeces)
    let payload: ObsDistinctesPayload
    try {
      const taxonsR = await pool.query<TaxonRow>(buildObsDistinctesTaxonsParCdRefSql(vm('observatoire_especes_catalogue')), [groupe])
      const taxons: Record<string, TaxonObsDistinctes> = {}
      for (const t of taxonsR.rows) {
        taxons[t.cd_ref] = {
          cd_ref_sp: t.cd_ref_sp, nom_valide: t.nom_valide, nom_vern: t.nom_vern,
          group1_inpn: t.group1_inpn, group2_inpn: t.group2_inpn, ordre: t.ordre,
          famille: t.famille, classe: t.classe, phylum: t.phylum, regne: t.regne,
        }
      }
      const zoneQ = lieu ? buildLignesZoneParCdRefSql(vmZone, lieu) : null
      const lignesR = zoneQ
        ? await pool.query<LigneRow>(zoneQ.sql, [groupe, ...zoneQ.extraParams])
        : await pool.query<LigneRow>(buildObsDistinctesLignesSql(), [groupe])
      if (!lieu && (lignesR.rows.length === 0 || Object.keys(taxons).length === 0)) {
        // ⛔ Sans lieu, l'espèce a des observations (sinon la fiche n'appellerait pas la route) :
        // aucune ligne = VM ou catalogue vides / en retard. Indisponible, jamais « 0 ».
        console.error(`especes/obs-distinctes : aucune ligne pour ${cdRef} (catalogue ou VM de comptage distinct vides) : repli client`)
        payload = indisponible('matière vide')
      } else {
        const lignes: LigneObsDistinctes[] = lignesR.rows.map((l) => [l.cd_ref, l.an_obs, l.mois_obs, Number(l.nb_obs)])
        payload = { taxons, lignes }
      }
    } catch (error) {
      // INV-005 (énoncé canonique: docs/invariants/README.md)
      // @invariant-unchanged:INV-005
      const code = (error as { code?: string } | null)?.code
      if (!code || !PG_UNDEFINED.has(code)) throw error
      console.error(`especes/obs-distinctes : VM ou colonne absente (${code}) sur ${cdRef} : repli client`, error)
      payload = indisponible(`objet absent (${code})`)
    }

    const etag = 'lignes' in payload
      ? buildAggregateETag([
          'especes-obs-distinctes', cdRef, groupe.join(','), ...lieuEtag(geoFilter),
          payload.lignes.length, payload.lignes.reduce((a, l) => a + l[3], 0),
        ])
      : null
    // ⛔ Un « indisponible » est TRANSITOIRE (VM en refresh ou absente) : jamais 24 h de cache.
    const headers = entetesSelonPreview(
      etag ? { ...CACHE_AGGREGATES_STATS, ETag: etag } : { 'Cache-Control': 'no-store' },
      enPreview,
    )
    if (!enPreview && etag && request.headers.get('if-none-match') === etag) {
      return new NextResponse(null, { status: 304, headers })
    }
    return NextResponse.json(payload, { headers })
  } catch (error) {
    console.error('Erreur API especes/obs-distinctes:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
