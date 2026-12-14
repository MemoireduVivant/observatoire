// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — flux DISTINCT de la fiche taxon supra (story
 * `backlog-comptage-obs-distinctes-3-fiches-filtrees`, D3).
 *
 * ⛔ POURQUOI ELLE EXISTE. Sans lieu posé, la fiche taxon re-dérive dans le navigateur une vingtaine
 * de représentations (KPI, annuel, phéno, groupes, top espèces, tableau…) en sommant les lignes de
 * commune de `/observations-filtrables`. Une observation dont la géométrie touche deux communes y
 * était comptée deux fois, et pas uniformément dans le temps : la pente mentait (INV-009). Cette
 * route sert la même matière SANS dimension zone — `cd_ref × an × mois`, observations distinctes —
 * que le client filtre avec les MÊMES accesseurs (le sélecteur de source D2 choisit la matière).
 *
 * Contrat (`obsDistinctesPayload.ts`) : `{ taxons, lignes }` compact, ou `{ indisponible, raison }`.
 * ⛔ Indisponible plutôt que vide dans TOUS les cas d'échec — VM absente (`42P01`, instance `mdv`),
 * colonne absente (`42703`), VM vide, taxon absent du catalogue : le client retombe alors sur les
 * communes (comportement d'avant la story). Jamais un 500, jamais un 0 servi comme une mesure.
 *
 * Aucun paramètre de filtre : matière BRUTE, filtrée côté client (même famille de cache que
 * `/observations-filtrables`). Périmètre de règnes du tenant appliqué (règle 14), `vm()` partout
 * (INV-003), `lb_nom` résolu serveur (jamais reçu du client), colonne de rang whitelistée.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES, buildAggregateETag, entetesSelonPreview } from '@/lib/cacheHeaders'
import { parseCdRef } from '@/lib/validateCdRef'
import { requetePorteUnPreview, getPerimetrePrevisualise } from '@/lib/adminConfigEffective'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { perimetreSupra } from '@/lib/taxonStatsQueries'
import { getPerimetreRegnes, sqlFiltreRegne } from '@/lib/perimetreRegnes'
import { getDonneesVolumineusesThreshold } from '@/lib/adminConfig'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import {
  buildObsDistinctesGardeSql,
  buildObsDistinctesLignesSql,
  buildObsDistinctesTaxonsSql,
} from '@/lib/fiches/comptageObsDistinctes'
import type { ObsDistinctesPayload, TaxonObsDistinctes, LigneObsDistinctes } from '@/lib/fiches/obsDistinctesPayload'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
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

// concordance-exempt: matière brute filtrée côté client, aucun chiffre affiché tel quel ; sa somme égale kpi.nb_obs froid au point par an et mois, prouvé par scripts/golden_comptage_obs_distinctes.ts
export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  // ⛔ Miroir de `/observations-filtrables` : une réponse prévisualisée ne va jamais dans un cache
  // partagé, et le 304 est neutralisé sous preview.
  const enPreview = await requetePorteUnPreview()

  try {
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      return NextResponse.json(indisponible('taxon introuvable'), { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)
    const catalogue = vm('observatoire_especes_catalogue')

    let payload: ObsDistinctesPayload
    try {
      // 1. Garde de volume — même mesure que `kpi.nb_obs` froid, donc même bascule que le drapeau
      //    `donneesVolumineuses` que le client lit avant de fetcher. Défense en profondeur.
      const garde = await pool.query<{ total: string | number | null }>(buildObsDistinctesGardeSql(), [rang, lbNom])
      const total = garde.rows[0]?.total
      const seuil = await getDonneesVolumineusesThreshold()
      if (total === null || total === undefined) {
        console.error(`obs-distinctes: ${rang} ${lbNom} absent de la VM de comptage distinct (refresh en retard) — repli client sur les communes`)
        payload = indisponible('taxon absent de la VM de comptage distinct')
      } else if (Number(total) >= seuil) {
        payload = indisponible('volume')
      } else {
        // 2. Taxons du périmètre (catalogue, périmètre de règnes du tenant).
        const filtreRegne = sqlFiltreRegne('c', 2, await getPerimetreRegnes(await getPerimetrePrevisualise()))
        const taxonsR = await pool.query<TaxonRow>(
          buildObsDistinctesTaxonsSql(catalogue, whereCol, filtreRegne.clause),
          [param, ...filtreRegne.params],
        )
        const taxons: Record<string, TaxonObsDistinctes> = {}
        for (const t of taxonsR.rows) {
          taxons[t.cd_ref] = {
            cd_ref_sp: t.cd_ref_sp, nom_valide: t.nom_valide, nom_vern: t.nom_vern,
            group1_inpn: t.group1_inpn, group2_inpn: t.group2_inpn, ordre: t.ordre,
            famille: t.famille, classe: t.classe, phylum: t.phylum, regne: t.regne,
          }
        }
        const cdRefs = Object.keys(taxons).map(Number)
        // 3. Lignes distinctes des taxons retenus.
        const lignesR = cdRefs.length > 0
          ? await pool.query<LigneRow>(buildObsDistinctesLignesSql(), [cdRefs])
          : { rows: [] as LigneRow[] }
        if (lignesR.rows.length === 0) {
          // ⛔ Un taxon qui a des observations (sinon la fiche n'appellerait pas cette route) et
          // aucune ligne ici : catalogue ou VM vides / en retard. Indisponible, jamais « 0 ».
          console.error(`obs-distinctes: aucune ligne pour ${rang} ${lbNom} (catalogue ou VM de comptage distinct vides) — repli client sur les communes`)
          payload = indisponible('matière vide')
        } else {
          const lignes: LigneObsDistinctes[] = lignesR.rows.map((l) => [l.cd_ref, l.an_obs, l.mois_obs, Number(l.nb_obs)])
          payload = { taxons, lignes }
        }
      }
    } catch (error) {
      // INV-005 (énoncé canonique: docs/invariants/README.md)
      // @invariant-unchanged:INV-005
      const code = (error as { code?: string } | null)?.code
      if (!code || !PG_UNDEFINED.has(code)) throw error
      console.error(`obs-distinctes: VM ou colonne absente (${code}) sur ${rang} ${lbNom} — repli client sur les communes`, error)
      payload = indisponible(`objet absent (${code})`)
    }

    const etag = 'lignes' in payload
      ? buildAggregateETag(['obs-distinctes', rang, cdRef, payload.lignes.length, payload.lignes.reduce((a, l) => a + l[3], 0)])
      : buildAggregateETag(['obs-distinctes', rang, cdRef, payload.raison])
    // ⛔ Un « indisponible » NON déterministe (VM en refresh ou absente, matière vide) ne se met jamais
    // en cache 24 h : il figerait tous les visiteurs sur les rattachements de commune après le retour
    // de la VM. Seul `volume` (déterministe pour un taxon donné) reste cacheable.
    const transitoire = !('lignes' in payload) && payload.raison !== 'volume'
    const headers = entetesSelonPreview(
      transitoire ? { 'Cache-Control': 'no-store' } : { ...CACHE_AGGREGATES, ETag: etag },
      enPreview,
    )
    if (!enPreview && !transitoire && request.headers.get('if-none-match') === etag) {
      return new NextResponse(null, { status: 304, headers })
    }
    return NextResponse.json(payload, { headers })
  } catch (error) {
    console.error('Erreur API taxons/obs-distinctes:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
