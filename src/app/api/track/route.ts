// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: écriture seule (mesure d'audience), aucune donnée en sortie (AC5).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
/**
 * Route pixel d'ingestion analytics — `POST /api/track` (story analytics-1, AC2). **v1**.
 *
 * Reçoit un event d'usage `{ event_type, target?, meta? }` émis en `sendBeacon` par le client
 * (`src/lib/analytics/track.ts`) et l'INSÈRE dans `${vm('analytics_events')}`. Le hash
 * visiteur et le device sont dérivés **serveur** (l'IP et le UA brut ne quittent jamais le
 * process — cf. `src/lib/analytics/hash.ts`, cookieless).
 *
 * ⚠️ **DÉGRADABLE — l'analytics est sacrifiable, le métier ne l'est pas.**
 *   - Répond **204** dans TOUS les cas (jamais un 500) : body illisible, `event_type`
 *     inconnu, analytics OFF, DB down / table absente (42P01), pool saturé.
 *   - Gate on/off **authoritatif serveur** (`getAnalyticsEnabled`, fail-safe OFF) : un beacon
 *     reçu alors que le tenant a l'analytics désactivée n'INSÈRE rien.
 *   - Whitelist `event_type` fermée (`ANALYTICS_EVENT_TYPES`) : un type inconnu ⇒ 204 sans
 *     INSERT (pas de junk en base).
 *   - **Grammaire `target`/`meta` fermée** (analytics-3, AC1 — `@invariant-unchanged:INV-006`) :
 *     un `target` hors grammaire ⇒ 204 SANS INSERT, exactement comme un type inconnu (jamais
 *     un 4xx, jamais un 500, et **jamais de log de la valeur refusée** — logger une valeur
 *     suspectée de PII pour dire qu'on l'a refusée l'écrirait sur disque). Un `meta` porteur
 *     de clés inconnues est **amputé**, pas rejeté. C'est ce qui donne à INV-006 une
 *     application *runtime* : jusqu'ici l'invariant n'était tenu que par l'analyse statique
 *     de `src/**`, donc réfutable par un simple `curl` ou par un bundle JS périmé.
 *   - INSERT **fire-and-forget** : jamais attendu de façon bloquante, toute erreur avalée
 *     (`.catch(() => {})`). Aucune des 5 connexions du pool (`src/lib/db.ts`, `max: 5`)
 *     n'est retenue au-delà de l'INSERT ; si le pool est saturé, l'event est abandonné
 *     silencieusement. **Ne PAS** utiliser `queryWithTimeout` (il checkout un client dédié) :
 *     on veut ici le chemin le plus léger et jetable.
 *   - INSERT paramétré `$1..$5` via `vm('analytics_events')` — jamais de concaténation, jamais
 *     `web.` hardcodé (INV-003). Aucune PII dans la réponse (204 vide) ni loggée.
 */
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { getAnalyticsEnabled } from '@/lib/analyticsConfig'
import { isAnalyticsEventType } from '@/lib/analyticsConfigCore'
import { visitorHash, deviceFromUserAgent, selVisiteur } from '@/lib/analytics/hash'
import {
  isAcceptableTarget,
  normalizeTrackedPath,
  sanitizeMeta,
} from '@/lib/analytics/targetGrammar'
import { jourParis } from '@/lib/analytics/jour'

export const dynamic = 'force-dynamic'

/** Réponse 204 vide — forgée à chaque appel (une Response n'est pas réutilisable). */
function noContent(): Response {
  return new Response(null, { status: 204 })
}


export async function POST(request: Request): Promise<Response> {
  // 1) Parse best-effort — un body illisible n'est jamais une erreur (204).
  let body: { event_type?: unknown; target?: unknown; meta?: unknown }
  try {
    body = await request.json()
  } catch {
    return noContent()
  }

  // 2) Whitelist fermée du type — un type inconnu ⇒ 204 sans INSERT (pas de junk).
  const eventType = body?.event_type
  if (!isAnalyticsEventType(eventType)) return noContent()

  // 3) Grammaire fermée du `target` (analytics-3, AC1) — AVANT le gate on/off et avant tout
  //    accès DB : c'est la garde la moins chère, et la seule qui donne à INV-006 une
  //    application runtime. Hors grammaire ⇒ 204 sans INSERT, sans log de la valeur.
  //    ⚠️ Un `target` présent mais **d'un autre type** (nombre, objet, tableau) est REFUSÉ, pas
  //    effacé. L'écraser en `null` le ferait retomber sur la règle « l'absence de target n'est
  //    pas une violation » : la ligne serait ÉCRITE avec `target NULL`, roulée sous `''`, et
  //    gonflerait la sentinelle sans jamais pouvoir être attribuée — l'inverse exact du
  //    contrat annoncé en tête de fichier (« hors grammaire ⇒ 204 SANS INSERT »).
  if (body.target !== undefined && body.target !== null && typeof body.target !== 'string') {
    return noContent()
  }
  const rawTarget = typeof body.target === 'string' ? body.target : null
  if (!isAcceptableTarget(eventType, rawTarget)) return noContent()

  // 4) Gate on/off authoritatif serveur (fail-safe OFF — ne throw jamais). Un beacon reçu
  //    alors que le tenant est OFF n'INSÈRE rien.
  const enabled = await getAnalyticsEnabled()
  if (!enabled) return noContent()

  // 5) + 6) Dérivation SERVEUR + INSERT fire-and-forget, ENVELOPPÉS dans un try/catch.
  //    L'IP et le UA brut ne sont NI stockés NI loggés. Le contrat « 204 dans TOUS les cas,
  //    jamais un 500 » (AC2) doit tenir même sur un throw SYNCHRONE : l'`.catch()` posé sur
  //    la promesse ne couvre QUE le rejet asynchrone (pool saturé, 42P01…), PAS un throw
  //    synchrone (`pool.query` qui lève au lieu de rejeter sur un pool détruit, dérivation
  //    inattendue). On avale les deux ⇒ l'analytics est sacrifiée, le métier ne voit jamais
  //    un 500 émis d'ici.
  try {
    const ip =
      request.headers.get('x-nf-client-connection-ip') ??
      request.headers.get('x-forwarded-for') ??
      ''
    const ua = request.headers.get('user-agent') ?? ''
    // ⚠️ Jour **PARISIEN**, pas UTC (analytics-3, §Décision 3). Le sel du hash tourne au
    // même instant que le `GROUP BY jour` du rollup (`src/lib/analytics/jour.ts`). Avec
    // l'ancien `toISOString().slice(0,10)` (UTC), le hash basculait à 02 h heure de Paris,
    // au MILIEU d'une journée de rollup : un même visiteur recevait deux hash le même jour
    // parisien et le `COUNT(DISTINCT visitor_hash)` le comptait deux fois. Le chiffre restait
    // plausible — c'est ce qui rend la faute invisible.
    const dayISO = jourParis()
    // Sel lu à chaque appel : jamais une constante du code (`selVisiteur`).
    const hash = visitorHash(ip, ua, dayISO, selVisiteur())
    const device = deviceFromUserAgent(ua)

    // `page_view` : on stocke la forme NORMALISÉE (slash final coupé), pas la valeur reçue —
    // `/especes` et `/especes/` sont le même écran et ne doivent pas scinder le rollup en
    // deux lignes. La grammaire a déjà été validée en (3) ⇒ le repli `?? rawTarget` est
    // inatteignable, il n'est là que pour le typage.
    const target =
      eventType === 'page_view' && rawTarget !== null
        ? (normalizeTrackedPath(rawTarget) ?? rawTarget)
        : rawTarget
    // `meta` AMPUTÉ (clés hors whitelist retirées, valeurs scalaires tronquées), jamais
    // rejeté : la fréquentation reste juste, seule l'annotation disparaît.
    const meta = sanitizeMeta(body.meta)

    // INSERT fire-and-forget — appelé SYNCHRONEMENT (mesurable) mais JAMAIS attendu ; le rejet
    // ASYNCHRONE (pool saturé, 42P01/42703, timeout) est avalé par `.catch()`.
    const inserting = pool.query(
      `INSERT INTO ${vm('analytics_events')} (event_type, target, meta, visitor_hash, device)
       VALUES ($1, $2, $3, $4, $5)`,
      [eventType, target, meta, hash, device],
    )
    if (inserting && typeof (inserting as Promise<unknown>).catch === 'function') {
      ;(inserting as Promise<unknown>).catch(() => {})
    }
  } catch {
    // Throw SYNCHRONE (pool.query cassé, dérivation) ⇒ event abandonné, 204 quand même.
  }

  return noContent()
}
