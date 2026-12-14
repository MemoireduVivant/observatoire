// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — ventilation territoriale d'un **taxon supra** (rang + cd_ref) :
 * observations de toute sa descendance par territoire × année × mois, UNION
 * cross-VM `observatoire_{type}`. **Miroir** de `/api/especes/[cd_ref]/territoires`,
 * seule la clause de périmètre change (`WHERE {RANG_COL[rang]} = $1` au lieu de
 * `WHERE cd_ref = $1`).
 *
 * Story 15-5 (couche data, Epic 15). Consommée par 15-10b (cross-filtering aux 5
 * rangs supra).
 *
 * Garanties (AC2/AC3/AC4) :
 *   - `force-dynamic` ; rang validé via `isTaxonRangSupra` (`espece`/`genre` → 400) ;
 *     `parseCdRef` → 400 si invalide ; requête **paramétrée**.
 *   - Périmètre via `perimetreSupra()` (point de verrouillage unique, D4) : le
 *     `lb_nom` est résolu **serveur** depuis le `cd_ref` (`getTaxonLbNom`), jamais
 *     reçu du client ; il part en paramètre positionnel. `cd_ref` inexistant /
 *     incohérent avec le rang → `{ rows: [] }` 200 (la garde 404 est en SSR).
 *   - Mêmes garanties multi-tenant que l'espèce : `vm()`, `type_zone` positionnel,
 *     fallback VM absente, garde-seuil `tooLarge` (AC7).
 */
import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure. ⛔ La RÉPONSE de cette route ne change pas
// (`500`, contrat sans marqueur dégradé) : seul son triage devient complet. Voir `A7-suite-4`.
import { journaliserCoupureRoute } from '@/lib/reponseCoupure'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { parseCdRef } from '@/lib/validateCdRef'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { perimetreSupra } from '@/lib/taxonStatsQueries'
import { fetchTerritoiresBreakdown } from '@/lib/fiches/territoiresService'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
}

export const GET = withSiteAccess(async function GET(_request: Request, { params }: RouteContext) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`).
  const enPreview = await requetePorteUnPreview()
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    // Périmètre de descendance : lb_nom résolu serveur, jamais reçu du client.
    const lbNom = await getTaxonLbNom(rang, cdRef)
    if (lbNom === null) {
      return NextResponse.json({ rows: [] }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
    }
    const { whereCol, param } = perimetreSupra(rang, lbNom)

    const payload = await fetchTerritoiresBreakdown(whereCol, param)
    return NextResponse.json(payload, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
  } catch (error) {
    // ⚠️ **A7/revue — c'est CETTE route qui a produit les 500 mesurés**, pas `points` ni
    // `calendar` : la campagne de salves d'A7 porte sur `/api/taxons/{rang}/{cd_ref}/territoires/`
    // et y relève 5 × HTTP 500 à 12 clients, **avec le code A7 déployé**. D4/AC5 n'a gardé que
    // les deux autres routes ; le mode de panne public reste donc ouvert ici.
    //
    // ⛔ **Ce qui est fait ici, et pourquoi PAS la réponse dégradée.** Le contrat de cette route
    // est `{ rows }` : elle n'a **aucun** marqueur `degrade`, et son client ne sait pas en lire
    // un. Y rendre `{ rows: [] }` en 200 sur une famine remplacerait un `500` bruyant par un
    // « ce taxon n'a aucune observation » — c'est-à-dire un mensonge muet, la classe même
    // d'erreur que D4 existe pour tuer. Le motif est donc **NOMMÉ au journal**, le code HTTP ne
    // bouge pas, et l'ajout d'un marqueur au contrat (avec le client qui va avec) reste un
    // arbitrage ouvert : `A7-suite-4` dans `deferred-work.md`.
    //
    // ⛔ **B11/D3 — plus aucune comparaison de littéral de motif** (`motif === 'pool' ||
    // motif === 'client'`) : elle compilait, restait verte, et laissait le quatrième motif
    // sortir en `500` ANONYME — c'est-à-dire sans même la ligne de journal qui le rattache.
    // ⛔ **Le statut, lui, NE CHANGE PAS** : `A7-suite-4` reste ouvert, et son arbitrage
    // (ajouter un marqueur au contrat, et le client qui l'affiche) n'appartient pas à B11. Lui
    // mettre un `503` ici remplacerait un choix documenté par un geste réflexe.
    const motif = journaliserCoupureRoute(error, {
      route: 'taxons/territoires',
      rang,
      cd_ref: cdRef,
      suite: '500 rendu (contrat sans marqueur dégradé, cf. A7-suite-4)',
    })
    if (!motif) {
      console.error('Erreur API taxons/territoires:', error)
    }
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
