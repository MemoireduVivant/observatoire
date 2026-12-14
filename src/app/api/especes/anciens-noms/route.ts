// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — **recherche par ancien nom** (`/api/especes/anciens-noms?q=`), story
 * `backlog-recherche-anciens-noms`.
 *
 * La recherche de `/especes` est client et ne compare la saisie qu'aux noms ACTUELS du
 * catalogue (`filterAndSortCatalogue`). Un naturaliste qui tape *Lacerta muralis* n'y
 * trouvait rien, et concluait que l'espèce manquait. Cette route rend les synonymes TaxRef
 * (`cd_nom <> cd_ref`) des espèces du site qui correspondent à la saisie ; le client les
 * fusionne après les correspondances directes (`ajouterAnciensNoms`).
 *
 * ── Décisions ──────────────────────────────────────────────────────────────
 *  - D1 : route dédiée, appelée seulement quand le visiteur tape. Les synonymes ne voyagent
 *    PAS avec le catalogue (déjà ~398 Ko pour tous les visiteurs).
 *  - D2 : ⛔ requête TOUJOURS restreinte au catalogue du tenant (`vm()`, INV-003) : TaxRef
 *    entier compte 400 000 synonymes sans index, et renverrait vers des espèces absentes du
 *    site. Pas d'`unaccent` (non garanti sur tous les tenants ; les noms scientifiques n'ont
 *    pas d'accents).
 *  - ⛔ **Forme LATERAL, et pas `cd_ref IN (SELECT … catalogue)`** — mesuré sur le PNR le
 *    2026-09-24 (10 207 espèces, 62 582 synonymes, aucun index sur `lb_nom`) : sous la forme
 *    `IN`, un motif RARE fait croire le filtre sélectif et le planificateur bascule sur un
 *    `Parallel Seq Scan` de TaxRef entier, jusqu'à 807 ms. Or le motif rare est exactement
 *    le cas d'usage (un ancien nom précis). Le `LATERAL … OFFSET 0` fige le parcours par le
 *    catalogue : ~100 ms stables quel que soit le motif, coût qui croît avec le catalogue et
 *    non avec la saisie. Décision : pas d'index (geste de provisionnement).
 *    Le `MIN` agrégé du LATERAL garde ce parcours (un agrégat ne se remonte pas).
 *  - ⛔ **`LIMIT 20` compte des ESPÈCES, pas des synonymes** (revue du 2026-09-24) : une
 *    ligne par `cd_ref`, le premier ancien nom par ordre alphabétique (ce que le client
 *    garde de toute façon), et les espèces que la recherche DIRECTE trouve déjà (nom valide
 *    ou vernaculaire qui correspond) sont écartées avant la limite. Sans ça, « Rana »
 *    remplissait les 20 places de synonymes de *Rana temporaria*, que le client jetait, et
 *    *Rana esculenta*, le cas d'usage, n'arrivait jamais.
 *  - D3 : le périmètre de règnes n'est PAS appliqué ici, et ce n'est pas un oubli : le
 *    client ne garde que les `cd_ref` de son catalogue chargé, déjà filtré par le périmètre.
 *  - Repli gracieux : catalogue absent (`42P01`/`42703`) ⇒ `{ resultats: [] }`, jamais un
 *    500 (famille INV-005).
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_SUGGESTIONS } from '@/lib/cacheHeaders'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import type { AncienNom } from '@/types/espece-catalogue'
// ⛔ `echapperMotifIlike` / `motifsAnciensNoms` vivent dans le noyau, PAS ici : Next.js refuse
// tout export de `route.ts` hors méthodes HTTP et options de segment (« is not a valid Route
// export field »), et l'erreur n'apparaît qu'au `next build`, pas à vitest ni à `tsc`.
import { ANCIENS_NOMS_Q_MIN, motifsAnciensNoms } from '@/lib/especes/anciensNomsCore'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

/** Bornes de la saisie, après `trim` (minimum : `ANCIENS_NOMS_Q_MIN`). En dehors : réponse vide, aucune requête. */
const Q_MAX = 80
const LIMITE = 20

function sqlAnciensNoms(catalogueVm: string): string {
  return `
    SELECT c.cd_ref, s.ancien_nom
    FROM (
      SELECT DISTINCT cd_ref FROM ${catalogueVm}
      WHERE NOT (COALESCE(nom_valide, '') ILIKE $1 OR COALESCE(nom_vern, '') ILIKE $1)
    ) c
    CROSS JOIN LATERAL (
      SELECT MIN(t.lb_nom) AS ancien_nom
      FROM taxonomie.taxref t
      WHERE t.cd_ref = c.cd_ref
        AND t.cd_nom <> t.cd_ref
        AND (t.lb_nom ILIKE $2 OR t.lb_nom ILIKE $3)
    ) s
    WHERE s.ancien_nom IS NOT NULL
    ORDER BY s.ancien_nom, c.cd_ref
    LIMIT ${LIMITE}`
}

function reponse(resultats: AncienNom[]): NextResponse {
  return NextResponse.json({ resultats }, { headers: CACHE_SUGGESTIONS })
}

export const GET = withSiteAccess(async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get('q') ?? '').trim()
  if (q.length < ANCIENS_NOMS_Q_MIN || q.length > Q_MAX) return reponse([])

  try {
    const { rows } = await pool.query<{ cd_ref: string | number; ancien_nom: string }>(
      sqlAnciensNoms(vm('observatoire_especes_catalogue')),
      motifsAnciensNoms(q),
    )
    return reponse(rows.map((r) => ({ cd_ref: Number(r.cd_ref), ancien_nom: r.ancien_nom })))
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) return reponse([])
    console.error('Erreur API especes/anciens-noms:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
