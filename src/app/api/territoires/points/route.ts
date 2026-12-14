// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route /api/territoires/points — points d'observation GeoJSON.
 *
 * Compression des noms de propriétés (vague 2 T4) :
 *   a  ← an_obs            m  ← mois_obs
 *   r  ← cd_ref            g2 ← group2_inpn
 *   n  ← nom_vulgaire      d  ← date_min au jour (`YYYY-MM-DD`)
 * `d` sert le panneau de clic (`ObsPointTooltip`), qui date au jour sur les deux mondes ;
 * `a` et `m` restent, les filtres client les lisent.
 * Les autres clés (id, groupe, ordre, famille, nom_scientifique) restent longues
 * car moins répétées ou moins compressibles au gzip. Mapping utilisé côté ObsMap.tsx.
 *
 * P-1 : double jointure taxref obligatoire (cf. docs/sql-geonature.md).
 * Un cd_nom saisi peut être un synonyme pur — les champs taxonomiques (group1/group2/ordre…)
 * ne sont renseignés que sur le taxon de référence (tref.cd_nom = t.cd_ref).
 * Sans la 2e jointure, ces synonymes produisent des points sans groupe/famille côté carte
 * alors qu'ils sont bien comptés dans les VMs → divergence stats ↔ carte.
 *
 * Story `backlog-sensibilite-5a` : lit la couche de diffusion par l'accesseur
 * (`lectureObservations.ts`), plus la source. Un point = une observation `precis` rattachée
 * EXACTEMENT à la zone ; toute autre observation diffusée dans la zone (diluée à son unité) se
 * compte, ventilée par (an, mois, cd_ref) pour suivre les filtres du client
 * (`meta.non_ponctuelles`, total dans `meta.nb_non_ponctuelles`). Couche absente : 503 nommé.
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
import { getPerimetrePrevisualise, requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { interrogerCouche, sqlNonPonctuellesZone, sqlPointsZone } from '@/lib/sensibilite/lectureObservations'
import { reponseCoucheIndisponible } from '@/lib/sensibilite/reponseCoucheIndisponible'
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
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'fine' }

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

const MAX_POINTS = 25000

/**
 * Réponse dégradée honnête : une `FeatureCollection` **vide mais NOMMÉE**.
 *
 * ⛔ Le contrat de forme est préservé (`features` reste un tableau) : `useObsMapData` valide
 * `Array.isArray(data.features)` et traiterait toute autre forme comme un payload invalide —
 * c'est-à-dire, à l'écran, exactement le silence que cette story existe pour tuer.
 * ⛔ **Aucun échantillonnage** (D4/AC13) : on ne sert pas un point sur dix. Une carte
 * plausible et fausse coûte plus qu'une carte absente et expliquée.
 */
function reponsePointsDegradee(raison: RaisonDegradation, nbObs: number | null) {
  const degrade = marqueurDegrade(raison, nbObs)
  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features: [],
      meta: { truncated: false, returned: 0, limit: MAX_POINTS, degrade },
    },
    { headers: { ...entetesDegrade(raison), 'X-Points-Degrade': raison } },
  )
}

export const GET = withSiteAccess(async function GET(request: Request) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`).
  const enPreview = await requetePorteUnPreview()
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'
  const code = searchParams.get('code')

  if (!code) {
    return NextResponse.json({ error: 'Paramètre code requis' }, { status: 400 })
  }

  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ type: 'FeatureCollection', features: [] }, { status: 400 })
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  //  GARDE DE VOLUME (story A5, D3/AC5) — la décision se prend AVANT la requête coûteuse.
  //
  //  Mesuré le 2026-09-13 sur `pnr`/`FR8000057` : 519 188 observations appariées pour en
  //  afficher 25 000 ⇒ **94 872 ms à froid**, contre ~4 500 ms tout en cache. Le
  //  `statement_timeout` de l'instance valant 1 min, la route rendait **`500` après 60 s** —
  //  deux fois, les 11 et 12 septembre 2026.
  //
  //  ⛔ La lecture de `territoire_stats_summary` est INDEXÉE (`(area_type, code)`) et ne touche
  //  jamais les observations : une garde qui coûterait cher ne serait pas une garde.
  //  ⚠️ Sans réponse (VM absente, type `mailles` exclu de la VM) ⇒ **pas de décision** ⇒ on sert
  //  exactement comme avant la story. Voir `src/lib/territoireVolume.ts`.
  // ══════════════════════════════════════════════════════════════════════════════════════════
  //  ⚠️ **L'appel vit DANS le `try`, et ce n'est pas cosmétique.** Placé au-dessus, il
  //  rendait la route dépendante d'une lecture qu'elle ne faisait pas avant la story : toute
  //  erreur que `getTerritoireNbObs` relance (vrai bug SQL) remontait **hors du handler**,
  //  donc en `500` nu, sans passer par le `console.error` ci-dessous. La garde posée pour
  //  supprimer des `500` en fabriquait un nouveau, muet. Relevé en revue adverse le 2026-09-13.
  try {
    const volume = await decideVolumeTerritoire(type, code)
    if (volume.tooLarge) {
      console.error(
        `[territoires/points] territoire trop volumineux — type=${type} code=${code} ` +
        `nb_obs=${volume.nbObs} > seuil=${TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD} : ` +
        `requête NON exécutée, état dégradé honnête servi`,
      )
      return reponsePointsDegradee('volume', volume.nbObs)
    }

    // Périmètre taxonomique du tenant (story backlog-perimetre-regnes-admin). Le filtre
    // porte sur `tref` (taxon de RÉFÉRENCE) et non `t` : un synonyme pur n'a pas ses
    // colonnes taxonomiques renseignées, filtrer sur lui perdrait des points légitimes.
    // Périmètre libre ⇒ clause et paramètre vides. L'accesseur le pose après (type, code, LIMIT).
    const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
    const zone = { typeCode: config.areaTypeCode, areaCode: code }
    const points = sqlPointsZone({ zone, perimetre, limite: MAX_POINTS + 1 })
    const nonPonctuelles = sqlNonPonctuellesZone({ zone, perimetre })
    // Ceinture (D5/AC14) : plafond de ROUTE (30 s depuis A8), strictement sous les trois autres
    // (client `pg` 35 s, défaut serveur du pool 45 s, `statement_timeout` de l'instance 60 s).
    // C'est donc TOUJOURS lui qui mord, et il rend un `57014` que le `catch` ci-dessous
    // traite en dégradé gracieux au lieu d'un 500. Voir `TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS`.
    // Pas de filtre de statut (absences, invalides) : statu quo de la route d'avant, les VMs
    // (observatoire_*) appliquent ces filtres séparément pour les stats agrégées.
    // En séquence, pas en `Promise.all` : une connexion du pool (`POOL_MAX`) par requête de page.
    const result = await interrogerCouche(() =>
      queryWithTimeout<{
        id_synthese: number
        lon: number
        lat: number
        an_obs: number
        mois_obs: number
        jour: string
        cd_ref: string
        groupe: string
        group2: string
        ordre: string
        famille: string
        nom_scientifique: string
        nom_vulgaire: string
      }>(points.sql, points.params, TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS),
    )
    const ventilation = await interrogerCouche(() =>
      queryWithTimeout<{ an: number; mois: number; cd_ref: string; n: number }>(
        nonPonctuelles.sql,
        nonPonctuelles.params,
        TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS,
      ),
    )
    // Story `backlog-sensibilite-5a` (B4) : `[an, mois, cd_ref, n]`, au grain des VMs zonales.
    // Le libellé visible appartient à `backlog-sensibilite-7`.
    const non_ponctuelles = ventilation.rows.map((v) => [v.an, v.mois, v.cd_ref, v.n] as [number, number, string, number])
    const nb_non_ponctuelles = non_ponctuelles.reduce((total, v) => total + v[3], 0)

    const truncated = result.rows.length > MAX_POINTS
    const rows = truncated ? result.rows.slice(0, MAX_POINTS) : result.rows

    if (truncated) {
      console.error(`[territoires/points] Résultats tronqués à ${MAX_POINTS} pour type=${type} code=${code} — territoire à gros volume, envisager Option I premium`)
    }

    const features = rows.map(row => ({
      type: 'Feature' as const,
      geometry: {
        type: 'Point' as const,
        coordinates: [row.lon, row.lat] as [number, number],
      },
      properties: {
        id:               row.id_synthese,
        a:                row.an_obs,
        m:                row.mois_obs,
        d:                row.jour,
        r:                row.cd_ref,
        groupe:           row.groupe,
        g2:               row.group2,
        ordre:            row.ordre,
        famille:          row.famille,
        nom_scientifique: row.nom_scientifique,
        n:                row.nom_vulgaire || row.nom_scientifique,
      },
    }))

    // Si tronqué : pas de cache edge (sinon 24h de stale-while-revalidate pourraient
    // servir un résultat tronqué même après un REFRESH de la VM qui aurait changé l'ordre).
    const cacheHeaders = truncated
      ? { 'Cache-Control': 'no-store' }
      : entetesSelonPreview(CACHE_AGGREGATES, enPreview)

    return NextResponse.json(
      {
        type: 'FeatureCollection',
        features,
        meta: { truncated, returned: rows.length, limit: MAX_POINTS, nb_non_ponctuelles, non_ponctuelles },
      },
      {
        headers: {
          ...cacheHeaders,
          'X-Points-Truncated': truncated ? 'true' : 'false',
        },
      }
    )
  } catch (error) {
    // Story `backlog-sensibilite-5a` (B7) : une couche absente n'est ni une coupure ni un
    // territoire vide. 503 nommé, `no-store`, jamais de repli vers la source.
    const indisponible = reponseCoucheIndisponible(error, 'territoires/points')
    if (indisponible) return indisponible
    // AC15 — une requête coupée par la ceinture rend un DÉGRADÉ GRACIEUX, jamais un 500.
    //
    // ⛔ Le pire résultat possible de cette story serait de remplacer une attente de 60 s par
    // une erreur que personne ne sait rattacher à rien. Une coupure a donc son propre état,
    // DISTINCT de celui de la garde de volume : la garde sait pourquoi elle refuse, la ceinture
    // constate seulement que c'était trop long — et `nbObs` y vaut `null`, parce qu'on ne l'a
    // pas mesuré. ⚠️ Réponse en `no-store` : mettre 24 h de cache sur un incident transitoire
    // figerait l'état dégradé d'un territoire qui fonctionne.
    if ((error as { code?: string } | null)?.code === PG_STATEMENT_TIMEOUT) {
      console.error(
        `[territoires/points] coupure ${PG_STATEMENT_TIMEOUT} à ` +
        `${TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS} ms — type=${type} code=${code} : ` +
        `état dégradé honnête servi (la garde de volume n'avait pas de chiffre pour décider)`,
      )
      return reponsePointsDegradee('coupure', null)
    }
    // ⛔ **A7/D4 — les rejets SANS `code` que le test `=== '57014'` ci-dessus laisse filer.**
    //
    // `motifCoupure` reconnaît des coupures d'infrastructure qui rendaient sinon un **500** —
    // exactement ce qu'A5 existe pour supprimer : la FAMINE du pool (aucune connexion obtenue
    // en 5 s, la requête n'a jamais atteint Postgres), le `query_timeout` CLIENT (le client a
    // renoncé, le serveur non), et depuis B11 la CONNEXION PERDUE (socket morte en vol).
    //
    // ⛔ **Le motif machine DIFFÈRE**, et ce n'est pas une coquetterie de journal : « c'était
    // trop long », « il n'y avait plus de connexion » et « le lien est tombé » appellent des
    // remèdes OPPOSÉS. Les confondre a déjà coûté une story.
    //
    // ⛔ **B11/D3 — ON NE COMPARE PLUS DE LITTÉRAUX DE MOTIF ICI.** Le test historique
    // `motif === 'pool' || motif === 'client'` compilait, restait vert, et faisait tomber le
    // quatrième motif dans le `500` : TypeScript ne peut pas voir qu'un `||` de deux littéraux
    // d'une union de quatre est incomplet. Le helper est désormais le seul juge, et c'est la
    // seule forme qui reste juste quand un cinquième motif apparaîtra.
    //
    // ⚠️ La RÉPONSE, elle, reste celle de la coupure (`raison: 'coupure'`). Ajouter une
    // valeur au marqueur casserait `normaliseDegrade`, qui rend `null` sur toute raison
    // inconnue : pendant la fenêtre de bascule d'un déploiement, un client encore ancien
    // perdrait l'encart d'explication et n'aurait plus qu'une carte vide et muette.
    const motif = journaliserCoupureRoute(error, {
      route: 'territoires/points',
      type,
      code,
      suite: 'état dégradé honnête servi',
    })
    if (motif) {
      return reponsePointsDegradee('coupure', null)
    }
    console.error('Erreur API territoires/points:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
