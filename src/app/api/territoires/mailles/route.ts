// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route `/api/territoires/mailles` — **densité d'observations par maille, pour un territoire**.
 * Story `backlog-perf-carte-mailles-territoire` (B12b), lot B.
 *
 * ## Ce qu'elle remplace, et pourquoi
 *
 * La carte du territoire télécharge aujourd'hui **6 813 Ko** de points pour n'en dessiner que
 * **12,4 %** — `/api/territoires/points` tronque à 25 000 (`MAX_POINTS`) et la bannière de
 * troncature **étiquette** ce biais sans le réparer. Sur les deux plus gros parcs, la garde de
 * volume d'A5 refuse même la requête : ils n'ont **aucune** carte.
 *
 * Cette route rend **~1 Ko**, sur **la totalité** des observations. Elle n'est donc pas
 * seulement moins chère : elle est **plus complète**, et c'est un argument qui ne se mesure pas
 * en millisecondes.
 *
 * ⛔ **Elle ne remplace PAS la route `points`**, qui reste le mode « Observations détaillées »
 * et garde sa garde de volume, sa bannière et son encart dégradé (D8).
 *
 * ## Le SQL n'est pas ici
 *
 * Il vit dans [`@/lib/territoireMaillesQuery`](../../../../lib/territoireMaillesQuery.ts), un
 * module **pur**, parce que le **spike de mesure l'importe aussi** : c'est ce qui garantit que
 * les chiffres publiés par le relevé mesurent le produit et non un script (voie 1 de D3 de
 * B12a).
 *
 * ## Les trois pièges de cette route, tous silencieux
 *
 * 1. ⛔ **Le `netlify-vary`.** Voir {@link CACHE_TERRITOIRE_GEO} : servir cette route sous le
 *    régime de la **fiche** collapserait toutes les zones sur une entrée CDN, pendant 24 h.
 * 2. ⛔ **Le périmètre de règnes** (D7/AC11, règle stricte 14). Il est appliqué par le builder,
 *    sur le taxon de RÉFÉRENCE, et la garde `perimetreRegnesCablage.test.ts` a gagné l'ancrage
 *    qui le vérifie — elle était **structurellement aveugle** à cette forme de requête, qui ne
 *    lisait pas la table des observations brutes en tête de `FROM`.
 * 3. ⛔ **La somme des compteurs n'est PAS un nombre d'observations** (AC18) : 41,9 % des
 *    observations du lot SiRF ne sont pas ponctuelles, donc une observation appartient
 *    légitimement à plusieurs mailles — 217 189 pour 202 235 observations distinctes sur la
 *    Baie de Somme. La route ne publie **aucun total** ; l'affichage non plus.
 *
 * ## Les comptes viennent de la couche de diffusion (story `backlog-sensibilite-5b`)
 *
 * Une observation compte dans une maille où le public peut la voir ; une observation diffusée à
 * une maille plus large que la grille servie n'entre dans aucune cellule, et la réponse le dit :
 * `meta.nb_non_representees` (présent aussi dans un dégradé, si le compteur a tourné ; affichage
 * en story 7). Couche absente : 503 nommé, jamais un repli vers la source.
 *
 * ## Ce qu'elle ne sert PAS, et la décision est écrite
 *
 * ⛔ **Aucune période (`an_min`/`an_max`)**, contrairement à la carte de fiche. La fiche la lit
 * dans une VM qui **porte les dates** ; ici elle imposait, quand les comptes lisaient la source,
 * une jointure sur la table des observations **sur le chemin par défaut**, mesurée à **+ 58,3 %**
 * de buffers (1 387 182 → 2 196 122). Le panneau au clic sait se taire (`plageDeLaMaille` rend
 * `null`). ⛔ Et surtout : sur un tenant au périmètre de règnes restreint la jointure est payée,
 * donc servir « la période quand elle est gratuite » ferait varier le CONTENU du panneau selon
 * un réglage d'administration sans rapport — deux instances du même produit affichant deux
 * panneaux différents, sans qu'une ligne de code ne le dise. Relevé §6.
 */
import { NextResponse } from 'next/server'
import {
  queryWithTimeout,
  TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS,
  PG_STATEMENT_TIMEOUT,
} from '@/lib/db'
import { vm, USE_GEOM_SIMPLIFIED } from '@/lib/dbSchema'
import { journaliserCoupureRoute } from '@/lib/reponseCoupure'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { CACHE_TERRITOIRE_GEO, buildAggregateETag, entetesSelonPreview } from '@/lib/cacheHeaders'
import { getPerimetreRegnes } from '@/lib/perimetreRegnes'
import { getPerimetrePrevisualise, requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { parseGeoFilterParams } from '@/lib/fiches/geoFilterParams'
import { lireCdRefsParam } from '@/lib/cdRefsParam'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { buildTerritoireMaillesNonRepresenteesSql, buildTerritoireMaillesSql } from '@/lib/territoireMaillesQuery'
import { interrogerCouche } from '@/lib/sensibilite/lectureObservations'
import { reponseCoucheIndisponible } from '@/lib/sensibilite/reponseCoucheIndisponible'
import { entetesDegrade, marqueurDegrade, type RaisonDegradation } from '@/lib/territoireVolume'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

/**
 * ⛔ **Cinquième plafond, celui de la plateforme** — même raison que sur la route `points` :
 * sur Netlify une Function est tuée d'office autour de 10 s, et la ceinture de route serait
 * alors **injoignable**, donc l'état dégradé honnête ne serait jamais composé.
 */
export const maxDuration = 60

interface MailleRow {
  code_zone: string
  nb_obs: string | number
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | object | null
}

/**
 * Réponse dégradée honnête : une `FeatureCollection` **vide mais NOMMÉE**, exactement comme la
 * route `points`.
 *
 * ⛔ Le contrat de forme est préservé (`features` reste un tableau) : le hook valide
 * `Array.isArray(data.features)` et traiterait toute autre forme comme un payload invalide —
 * c'est-à-dire, à l'écran, le silence que l'encart d'A5 existe pour tuer.
 */
function reponseMaillesDegradee(raison: RaisonDegradation, nbNonRepresentees?: number) {
  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features: [],
      meta: {
        degrade: marqueurDegrade(raison, null),
        // Absent si la requête du compteur n'a pas tourné : jamais un 0 inventé.
        ...(nbNonRepresentees === undefined ? {} : { nb_non_representees: nbNonRepresentees }),
      },
    },
    { headers: { ...entetesDegrade(raison), 'X-Mailles-Degrade': raison } },
  )
}

// concordance-exempt: observations du territoire tombant dans chaque maille, question qu'aucune autre surface ne pose (la maille-territoire compte la maille entière)
export const GET = withSiteAccess(async function GET(request: Request) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`), et le 304 y est neutralisé.
  const enPreview = await requetePorteUnPreview()
  const url = new URL(request.url)
  const type = url.searchParams.get('type')?.toLowerCase() ?? 'com'
  const code = url.searchParams.get('code')

  if (!code) {
    return NextResponse.json({ error: 'Paramètre code requis' }, { status: 400 })
  }

  // ⛔ La VM et le `area_type_code` sont résolus par la WHITELIST, jamais interpolés depuis le
  // paramètre HTTP (règle stricte 12). Un type inconnu ne descend pas jusqu'au SQL.
  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ type: 'FeatureCollection', features: [] }, { status: 400 })
  }

  // ⚠️ Même porte que la carte de fiche : sans `geom_simplified`, il n'y a pas de géométrie de
  // maille à servir, et une `FeatureCollection` vide serait un mensonge par omission.
  if (!USE_GEOM_SIMPLIFIED) {
    return NextResponse.json(
      { error: 'Carte mailles indisponible (USE_GEOM_SIMPLIFIED=false)' },
      { status: 501 },
    )
  }

  const filtres = parseGeoFilterParams(url)
  // ⚠️ `lireCdRefsParam` et non un `get()` nu : la distinction « absent » (carte pleine) et
  // « présent mais vide » (carte vide, honnête) est le contrat du canal, et c'est elle qui se
  // perd quand on recopie. Voir `@/lib/cdRefsParam`.
  const cdRefs = lireCdRefsParam(url.searchParams)
  // ⚠️ `dates` est l'axe PROPRE au territoire (paires `YYYY-MM`) : il ne passe pas par
  // `parseGeoFilterParams`, qui sert sept routes de fiche n'ayant pas ce filtre. Validé ici,
  // borné, et jamais concaténé au SQL — voir `territoireMaillesQuery`.
  const dates = (url.searchParams.get('dates') ?? '')
    .split(',')
    .map((d) => d.trim())
    .filter((d) => /^\d{4}-\d{2}$/.test(d))
    .slice(0, 512)

  // Le compteur des observations non représentées, mesuré AVANT la carte : une carte coupée par
  // la ceinture le porte encore (`meta` du dégradé).
  let nbNonRepresentees: number | undefined
  try {
    const opts = {
      areaTypeCode: config.areaTypeCode,
      code,
      perimetre: await getPerimetreRegnes(await getPerimetrePrevisualise()),
      filtres,
      dates,
      cdRefs,
    }
    const { sql, params } = buildTerritoireMaillesSql(opts, vm('geom_simplified'))

    // ⛔ **La ceinture de ROUTE, et D8 l'a amendée sur une mesure.** La garde de volume d'A5
    // n'est PAS reprise ici : le coût de cette requête ne croît pas avec le nombre
    // d'observations *rendues*, et au périmètre libre elle était franchement moins chère que la
    // route `points` sur ces mêmes zones (3 393 268 contre 6 330 373 buffers sur le PNR Baie de
    // Somme, mesurés sur la source). La refuser d'avance priverait de carte les deux seuls
    // territoires qui n'en avaient aucune.
    // ⚠️ **Mais le comportement à FROID n'est pas mesurable** (vider le cache d'une instance qui
    // sert trois applications est exclu), et A5 a chiffré un facteur ≈ 21 entre chaud et froid
    // sur cette même zone. La ceinture est donc la parade : elle **attrape** le cas défavorable
    // au lieu de le refuser, et rend l'état dégradé honnête plutôt qu'un `500` après 60 s.
    // ⛔ Couche absente ou illisible : 503 nommé (C4 de la story 5b) ; `geom_simplified` absente
    // garde son repli INV-005 plus bas (`requeteMixte` : seul un message qui nomme la couche
    // compte pour elle).
    const compteur = buildTerritoireMaillesNonRepresenteesSql(opts)
    const lignesCompteur = await interrogerCouche(
      () => queryWithTimeout<{ n: number }>(compteur.sql, compteur.params as unknown[], TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS),
      { requeteMixte: true },
    )
    nbNonRepresentees = Number(lignesCompteur.rows[0]?.n ?? 0)
    const result = await interrogerCouche(
      () => queryWithTimeout<MailleRow>(sql, params as unknown[], TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS),
      { requeteMixte: true },
    )

    const features = result.rows
      .filter((row) => row.geometry !== null)
      .map((row) => ({
        type: 'Feature' as const,
        geometry: row.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon,
        properties: {
          code: row.code_zone,
          nb_obs: Number(row.nb_obs),
        },
      }))

    // ETag dérivé du périmètre, des filtres et des agrégats — il varie donc au REFRESH comme au
    // changement de filtre.
    //
    // ⛔ **Sentinelle de FORME en première part**, patron de la carte de fiche et leçon payée par
    // B10 : sans elle, l'ajout d'une propriété aux `features` ne fait varier **aucune** part
    // hachée, si bien qu'un client — ou une entrée CDN — détenant l'ancien corps revalide,
    // reçoit un `304`, et reserve indéfiniment un payload amputé. Le symptôme se tait pour
    // toujours, tant qu'un REFRESH ne déplace ni le nombre de mailles ni la somme.
    // ⛔ À bumper à chaque évolution de la forme des `properties` ou de `meta`, y compris le
    // jour où la période y entrerait (`meta.nb_non_representees` : story `backlog-sensibilite-5b`).
    const totalNbObs = features.reduce((s, f) => s + f.properties.nb_obs, 0)
    const etag = buildAggregateETag([
      'shape:code+nb_obs;meta:nb_non_representees',
      type,
      code,
      filtres.mois.join(','),
      filtres.anneeMin,
      filtres.anneeMax,
      filtres.annees.join(','),
      dates.join(','),
      cdRefs === undefined ? '∅' : cdRefs.join(','),
      // ⚠️ Le périmètre de règnes entre dans la clé : il change ce que la carte compte, sans
      // toucher ni aux filtres ni au nombre de mailles servies (il exclut 15 observations sur
      // 5,28 millions sur l'instance mesurée — donc `features.length` et parfois même
      // `totalNbObs` sont rigoureusement identiques). Une entrée de tenant qui déplace un
      // résultat doit entrer dans la clé de cache qui le sert.
      (await getPerimetreRegnes(await getPerimetrePrevisualise())).regnes.join(','),
      features.length,
      totalNbObs,
      nbNonRepresentees,
    ])
    if (!enPreview && request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers: { ...CACHE_TERRITOIRE_GEO, ETag: etag } })
    }

    return NextResponse.json(
      { type: 'FeatureCollection', features, meta: { nb_non_representees: nbNonRepresentees } },
      { headers: entetesSelonPreview({ ...CACHE_TERRITOIRE_GEO, ETag: etag }, enPreview) },
    )
  } catch (error) {
    const indisponible = reponseCoucheIndisponible(error, 'territoires/mailles')
    if (indisponible) return indisponible

    // ⚠️ La ceinture rend un `57014` : un DÉGRADÉ GRACIEUX, jamais un `500`. Même contrat que la
    // route `points`, et pour la même raison — remplacer une attente par une erreur que personne
    // ne sait rattacher à rien serait le pire résultat possible.
    if ((error as { code?: string } | null)?.code === PG_STATEMENT_TIMEOUT) {
      console.error(
        `[territoires/mailles] coupure ${PG_STATEMENT_TIMEOUT} à ` +
          `${TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS} ms — type=${type} code=${code} : ` +
          `état dégradé honnête servi`,
      )
      return reponseMaillesDegradee('coupure', nbNonRepresentees)
    }

    // ⛔ **INV-005 — fallback gracieux `PG_UNDEFINED`** : sur une instance `mdv` où
    // `geom_simplified` n'est pas provisionnée, la route rend une `FeatureCollection` vide et
    // **jamais un `500`**. ⚠️ Le test vient AVANT le triage des coupures : un `42P01` n'est pas
    // une panne d'infrastructure, et le classer en `503` remplacerait un repli qui fonctionne par
    // une panne inventée (AC10 de B11, la classe d'erreur la plus proche de celles qu'on trie).
    const codePg = (error as { code?: string } | null)?.code
    if (codePg && PG_UNDEFINED.has(codePg)) {
      return NextResponse.json(
        { type: 'FeatureCollection', features: [] },
        { headers: entetesSelonPreview(CACHE_TERRITOIRE_GEO, enPreview) },
      )
    }

    // B11 — triage des coupures d'infrastructure. ⛔ Le résultat est RENDU : l'appeler et jeter
    // sa valeur journaliserait la coupure puis rendrait quand même le `500`.
    const motif = journaliserCoupureRoute(error, {
      route: 'territoires/mailles',
      type,
      code,
      suite: 'état dégradé honnête servi',
    })
    if (motif) {
      return reponseMaillesDegradee('coupure', nbNonRepresentees)
    }
    console.error('Erreur API territoires/mailles:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
