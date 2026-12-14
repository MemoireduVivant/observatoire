// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route /api/territoires/calendar — nombre d'observations (ou d'especes distinctes) par jour.
 *
 * Grain journalier (absent des VMs mensuelles) : lu dans la couche de diffusion par l'accesseur
 * (`sqlCalendrierZone`, story `backlog-sensibilite-5b`), aux règles des VMs zonales. La somme d'un
 * calendrier égale la VM de sa zone (paire de concordance `D3`).
 *
 * Params :
 *   ?type=com   (defaut) — type de territoire
 *   &code=80021          — code du territoire (obligatoire)
 *   &metric=obs          — obs (defaut) | especes
 */
import { NextResponse } from 'next/server'
import {
  queryWithTimeout,
  TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS,
  PG_STATEMENT_TIMEOUT,
} from '@/lib/db'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { journaliserCoupureRoute } from '@/lib/reponseCoupure'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { getPerimetreRegnes } from '@/lib/perimetreRegnes'
import { interrogerCouche, sqlCalendrierZone } from '@/lib/sensibilite/lectureObservations'
import { reponseCoucheIndisponible } from '@/lib/sensibilite/reponseCoucheIndisponible'
import { getPerimetrePrevisualise, requetePorteUnPreview } from '@/lib/adminConfigEffective'
import {
  decideVolumeTerritoire,
  entetesDegrade,
  marqueurDegrade,
  TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD,
  type RaisonDegradation,
} from '@/lib/territoireVolume'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

/**
 * ⛔ **CINQUIÈME PLAFOND — celui de la PLATEFORME, et le tableau de `db.ts` l'ignorait.**
 * Story A8, relevé en revue adverse le 2026-09-14.
 *
 * Les quatre plafonds documentés sur `TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS` sont tous du côté
 * de la base. Il en existe un cinquième, **au-dessus de tous les autres et propre à l'hébergeur**
 * : la durée maximale d'exécution de la fonction serverless. Sur Coolify (un serveur Node
 * ordinaire) il n'existe pas et cette ligne est inerte ; sur **Netlify** — l'hébergeur documenté
 * d'une instance en service — une Function est tuée d'office autour de **10 s**, configurable
 * jusqu'à 26 s.
 *
 * ⇒ Sans cette déclaration, la ceinture de 30 s serait **injoignable** sur un déploiement
 * Netlify : la plateforme rendrait sa propre erreur avant que la route n'ait pu composer son
 * état dégradé honnête, et le visiteur perdrait l'encart `TerritoireVolumineuxNotice` — c'est-à-
 * dire précisément ce qu'A5 existe pour lui donner.
 *
 * ⚠️ **Non vérifié sur une instance Netlify réelle** (il n'y en a aucune en production) : voir
 * `A8-revue-2` dans `deferred-work.md`. La valeur suit le précédent des trois routes `gpkg` du
 * dépôt, qui déclarent déjà 60.
 */
export const maxDuration = 60

/**
 * Réponse dégradée honnête du calendrier — story A5 (D4/AC12).
 *
 * ⛔ **Pas un tableau vide.** Un `[]` est indistinguable d'« aucune observation » : le
 * calendrier rendrait une grille grise, sans erreur et sans un mot, sur un territoire qui
 * porte un demi-million d'observations. C'est le mensonge exact que la story existe pour tuer.
 * Le payload porte donc un marqueur `degrade` que l'UI transforme en encart nommé.
 *
 * ⚠️ **Le contrat de la route CHANGE de forme** (tableau → `{ days, degrade? }`). C'est
 * délibéré et borné : `loadTerritoireCalendar` est son unique appelant.
 */
function reponseCalendarDegradee(raison: RaisonDegradation, nbObs: number | null) {
  return NextResponse.json(
    { days: [], degrade: marqueurDegrade(raison, nbObs) },
    { headers: entetesDegrade(raison) },
  )
}

export const GET = withSiteAccess(async function GET(request: Request) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`).
  const enPreview = await requetePorteUnPreview()
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'
  const code = searchParams.get('code')
  const metric = searchParams.get('metric')?.toLowerCase() ?? 'obs'

  if (!code) {
    return NextResponse.json({ error: 'Paramètre code requis' }, { status: 400 })
  }

  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })
  }

  if (metric !== 'obs' && metric !== 'especes') {
    return NextResponse.json({ error: 'Métrique non supportée (obs|especes)' }, { status: 400 })
  }

  // GARDE DE VOLUME (story A5, D3/AC5) — décision AVANT la requête coûteuse, sur un chiffre
  // déjà calculé, lu en indexé. Mesuré le 2026-09-13 sur `pnr`/`FR8000057` : 509 444 lignes
  // agrégées, `500` après 60 s en production les 11 et 12 septembre 2026.
  // ⚠️ Le grain de SORTIE est pourtant petit (10 787 jours) : c'est le travail d'agrégation
  // qui coûte, pas le transfert — d'où une garde et non une pagination.
  // ⚠️ Pas de chiffre (VM absente, type `mailles`) ⇒ pas de décision ⇒ comme avant la story.
  // ⚠️ L'appel vit DANS le `try` : au-dessus, une erreur relancée par `getTerritoireNbObs`
  // remontait hors du handler en `500` nu, sans journal. Voir `points/route.ts`, même remarque.
  try {
    const volume = await decideVolumeTerritoire(type, code)
    if (volume.tooLarge) {
      console.error(
        `[territoires/calendar] territoire trop volumineux — type=${type} code=${code} ` +
        `metric=${metric} nb_obs=${volume.nbObs} > seuil=${TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD} : ` +
        `requête NON exécutée, état dégradé honnête servi`,
      )
      return reponseCalendarDegradee('volume', volume.nbObs)
    }

    // La couche, par l'accesseur (C3 de la story 5b) : `obs_zone_publique` par `zone_id_area`,
    // zone résolue d'abord dans `ref_geo`. Règles des VMs zonales : grain `departement` écarté,
    // mono-mois, statuts lus par leur CODE avec `IS NULL OR` (un `<>` nu vidait le calendrier du
    // tenant INTERREG, 2026-09-08). Métrique `especes` : `COUNT(DISTINCT m.cd_ref_sp)` sans
    // `COALESCE` (INV-004) ; métrique `obs` : chaque observation de la zone, une fois.
    // Périmètre de règnes : jointures 1:1 sur l'observation, posées seulement s'il est restreint.
    // PNR ('PNR') et RNN ('RNN') ont des type_code distincts dans bib_areas_types : la zone se
    // résout sans discriminant de plus.
    // Ceinture (D5/AC14) : plafond de ROUTE (30 s depuis A8), le plus bas des quatre, donc celui qui
    // mord ; son `57014` est traité en dégradé gracieux par le `catch` ci-dessous.
    // ⛔ Couche absente ou illisible : 503 nommé, jamais un repli vers la source (C4). Une relation
    // hors couche (`taxref_species_map`) absente garde son 500 (INV-005).
    const { sql, params } = sqlCalendrierZone({
      zone: { typeCode: config.areaTypeCode, areaCode: code },
      metrique: metric,
      perimetre: await getPerimetreRegnes(await getPerimetrePrevisualise()),
    })
    const result = await interrogerCouche(
      () => queryWithTimeout<{ day: string; value: number; non_localise?: boolean | null }>(sql, params, TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS),
      { requeteMixte: true },
    )

    // Story backlog-sensibilite-7 : `non_localise` seulement quand il est vrai (jour tramé). Un jour
    // sans le champ est un jour plein, l'écran d'avant la story.
    const days = result.rows.map(row => ({
      day: row.day,
      value: Number(row.value),
      ...(row.non_localise === true ? { non_localise: true } : {}),
    }))

    return NextResponse.json({ days }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
  } catch (error) {
    const indisponible = reponseCoucheIndisponible(error, 'territoires/calendar')
    if (indisponible) return indisponible
    // AC15 — coupure de la ceinture ⇒ dégradé gracieux nommé, jamais un 500.
    if ((error as { code?: string } | null)?.code === PG_STATEMENT_TIMEOUT) {
      console.error(
        `[territoires/calendar] coupure ${PG_STATEMENT_TIMEOUT} à ` +
        `${TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS} ms — type=${type} code=${code} ` +
        `metric=${metric} : état dégradé honnête servi`,
      )
      return reponseCalendarDegradee('coupure', null)
    }
    // ⛔ A7/D4 — les rejets SANS `code` rendaient un 500 : la famine du pool
    // (`connectionTimeoutMillis`, aucune connexion obtenue), le `query_timeout` client, et
    // depuis B11 la connexion perdue. Motifs machine DISTINCTS dans le journal — « trop long »,
    // « plus de connexion » et « le lien est tombé » appellent des remèdes opposés. La réponse
    // reste celle de la coupure (`raison: 'coupure'`) : une valeur de plus casserait
    // `normaliseDegrade` chez un client encore ancien pendant une bascule de déploiement.
    //
    // ⛔ **B11/D3 — plus aucune comparaison de littéral de motif ici** : elle compilait, restait
    // verte, et faisait tomber le quatrième motif dans le 500. Voir le bandeau jumeau de
    // `points/route.ts`.
    const motif = journaliserCoupureRoute(error, {
      route: 'territoires/calendar',
      type,
      code,
      metric,
      suite: 'état dégradé honnête servi',
    })
    if (motif) {
      return reponseCalendarDegradee('coupure', null)
    }
    console.error('Erreur API territoires/calendar:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
