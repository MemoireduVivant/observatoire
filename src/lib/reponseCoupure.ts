// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-triage-coupures-routes-territoires` (B11) — **TRIAGE DES COUPURES
 * D'INFRASTRUCTURE AU BORD DES ROUTES**, extrait une fois pour les dix-sept routes de
 * `src/app/api/territoires/`.
 *
 * ## Le défaut, écrit une fois pour ne plus le redécouvrir
 *
 * `POOL_MAX` vaut **5**, `connectionTimeoutMillis` **5 s**, et une page territoire lance
 * **≈ 14 requêtes**. Les deux routes lourdes retiennent leur client **30 s**
 * (`TERRITOIRE_LOURD_STATEMENT_TIMEOUT_MS`). Les suivantes sont donc rejetées à 5 s **sans
 * `code`** — `motifCoupure` sait les classer depuis A7, mais **aucune des quinze routes
 * restantes ne l'appelait** : leur `catch` rendait `{ error: 'Erreur serveur' }, 500`.
 *
 * ⇒ Le visiteur attend cinq secondes et obtient un trou. L'exploitant lit
 * `Erreur API territoires/stats: 500`, et rien d'autre. C'est littéralement « une erreur 500 que
 * personne ne sait rattacher à rien », c'est-à-dire ce que la décision D4 d'A7 existe pour tuer,
 * laissé ouvert sur quinze routes.
 *
 * ## ⛔ CE QUE CE MODULE NE FAIT PAS, ET QU'IL NE FAUT PAS LUI PRÊTER
 *
 * **Aucun consommateur du dépôt ne distingue aujourd'hui un `503` d'un `500`** :
 * `src/lib/data/_fetchApi.ts` jette sur **tout** `!response.ok`, sans lire le statut. Le visiteur
 * voit donc exactement ce qu'il voyait avant. Le gain est **au journal et au contrat**, jamais à
 * l'écran :
 *
 * 1. le journal **nomme le motif** — « il était trop long » et « il n'y avait plus de connexion »
 *    appellent des remèdes **opposés**, et les confondre a déjà coûté une story ;
 * 2. le statut HTTP **devient vrai** : `5xx` transitoire et réessayable, pas « le serveur a un
 *    bogue ». C'est la condition préalable de tout affichage client qui voudrait un jour dire
 *    « réessayez » plutôt que de faire disparaître un graphique ;
 * 3. la cible « **zéro route non triée** » devient vérifiable par une machine
 *    (`src/lib/__tests__/triageCoupuresRoutesCablage.test.ts`).
 *
 * ## Pourquoi DEUX fonctions, et pas une
 *
 * Le triage existait déjà en **trois exemplaires**, et les trois ne rendent pas la même réponse,
 * pour des raisons écrites et bonnes :
 *
 * | Call-site | Réponse sur coupure | Pourquoi |
 * |---|---|---|
 * | `territoires/points` | `200` dégradé | le contrat porte un marqueur `degrade` |
 * | `territoires/calendar` | `200` dégradé | idem |
 * | `taxons/…/territoires` | **`500` inchangé** | contrat `{ rows }` **sans marqueur** : y rendre `{ rows: [] }` en 200 dirait « ce taxon n'a aucune observation », soit le mensonge muet que D4 tue (`A7-suite-4`) |
 *
 * ⇒ **La partie partageable n'est pas la RÉPONSE, c'est le TRIAGE et le JOURNAL.**
 * `journaliserCoupureRoute` sert les appelants qui ont déjà leur réponse ; `reponseCoupure` est
 * écrit **sur** lui, jamais à côté — deux chemins de journalisation divergeraient au premier
 * changement de format.
 *
 * ## ⛔ Pourquoi un module NEUF, et jamais `db.ts`
 *
 * Ce module importe `next/server`. `src/lib/db.ts` est importé par des scripts `npx tsx`
 * (`scripts/check-tenant.ts`, `scripts/mesure_perf_sidebar.ts`,
 * `scripts/spike_pool_socket_coupee.ts`) qui n'ont **aucun runtime Next** : un import de
 * `next/server` dans `db.ts` casserait les trois, et le message ne nommerait pas la cause.
 * Une assertion explicite le verrouille (`__tests__/reponseCoupure.test.ts`), parce que la
 * régression est **muette** pour la suite unitaire.
 */
import { NextResponse } from 'next/server'
import { motifCoupure, LIBELLE_MOTIF_COUPURE, type MotifCoupure } from '@/lib/db'

/**
 * Ce que le journal doit pouvoir nommer, en plus du motif.
 *
 * ⛔ **Aucun champ qui ne soit pas DÉJÀ journalisé aujourd'hui.** `db.ts` prend grand soin de
 * n'y déverser aucune donnée identifiante (cf. `extraitSql`, qui écarte les paramètres
 * positionnels) : ce sac reprend exactement les champs que `points` et `calendar` écrivent
 * déjà (`type`, `code`, `metric`), et rien de plus.
 */
export interface ContexteCoupure {
  /** Nom court de la route, tel qu'il apparaît entre crochets dans le journal. */
  route: string
  /**
   * Ce que la route FAIT de la coupure, en clair et en fin de ligne.
   *
   * ⛔ **Obligatoirement déclaré par l'appelant qui ne rend PAS le `503`**, et c'est le seul
   * champ de ce sac qui ne soit pas une donnée : `points` et `calendar` rendent un **dégradé
   * `200`**, `taxons/…/territoires` garde son **`500`**. Un défaut « 503 rendu » écrit dans le
   * journal d'une route qui rend 200 serait un journal FAUX — c'est-à-dire exactement le mal
   * que cette story existe pour soigner, réintroduit par la porte d'à côté.
   */
  suite?: string
  [champ: string]: string | number | null | undefined
}

/** Ce que fait `reponseCoupure`, et donc le défaut de `suite`. */
const SUITE_503 = "503 rendu (coupure d'infrastructure, réessayable)"

/** `type=com code=80001` — les champs vides sont omis, jamais rendus `undefined`. */
function formateContexte(contexte: ContexteCoupure): string {
  return Object.entries(contexte)
    .filter(([cle, v]) => cle !== 'route' && cle !== 'suite' && v !== undefined && v !== null && v !== '')
    .map(([cle, v]) => `${cle}=${v}`)
    .join(' ')
}

/**
 * Journalise la coupure en nommant **route + motif**, et rend son motif — ou `null` si l'erreur
 * n'en est pas une, auquel cas **rien n'est journalisé ici** (l'appelant garde son propre
 * `console.error`, et son propre statut).
 *
 * Pour un appelant qui a **déjà** sa réponse dégradée (`points`, `calendar`) ou qui garde
 * délibérément son `500` (`taxons/…/territoires`).
 *
 * `console.error` **DÉLIBÉRÉMENT** — même raison que `db.ts` : `scripts/remove-debug-logs.js`
 * conserve `error` et retire `log`/`warn`/`debug`. En `console.warn`, ce message disparaîtrait
 * du build de production, qui est le seul endroit où il compte.
 */
export function journaliserCoupureRoute(
  error: unknown,
  contexte: ContexteCoupure,
): MotifCoupure | null {
  const motif = motifCoupure(error)
  if (!motif) return null
  const code = (error as { code?: unknown } | null)?.code
  const details = formateContexte(contexte)
  console.error(
    `[${contexte.route}] ${LIBELLE_MOTIF_COUPURE[motif]} (code ${String(code)})` +
      `${details ? ` — ${details}` : ''} : ${contexte.suite ?? SUITE_503}`,
  )
  return motif
}

/**
 * Corps de la réponse `503`. `reason` porte le **motif machine**, distinct par construction du
 * `'native-unavailable'` de `territoires/gpkg` : deux pannes, deux codes machine.
 */
export interface CorpsCoupure {
  error: string
  reason: MotifCoupure
}

/**
 * Rend la réponse **`503` triée**, ou **`null`** quand l'erreur n'est pas une coupure — auquel
 * cas l'appelant garde son `500`, qui est là où doit aller tout ce qui n'est pas une panne
 * d'infrastructure (à commencer par le `42P01` d'INV-005).
 *
 * ⛔ **`Cache-Control: no-store`, NON NÉGOCIABLE.** Les routes de ce répertoire servent
 * `CACHE_GEOMETRIES` / `CACHE_AGGREGATES` en succès, avec un `s-maxage` de **24 h**. Un incident
 * transitoire mis en cache **fige un territoire en panne pour une journée**, sur un CDN partagé,
 * et le symptôme suivant n'a plus de cause visible du tout.
 *
 * ⛔ **AUCUN `Retry-After`.** Aucun précédent dans `src/**`, aucun client ne le lit, et une
 * valeur inventée est pire qu'absente : elle prescrirait un rythme de réessai à des robots sans
 * qu'on ait mesuré ce que le pool supporte. C'est une borne de débit, elle se mesure d'abord.
 */
export function reponseCoupure(
  error: unknown,
  contexte: ContexteCoupure,
): NextResponse<CorpsCoupure> | null {
  const motif = journaliserCoupureRoute(error, contexte)
  if (!motif) return null
  return NextResponse.json(
    { error: 'Service temporairement indisponible', reason: motif },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  )
}
