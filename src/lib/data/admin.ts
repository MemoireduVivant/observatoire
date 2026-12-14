// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { AdminConfig } from '@/lib/adminConfig'
import { SANDBOX_LECTURE_SEULE, RefusSandboxError } from '@/lib/sandboxAdmin'
// ⛔ Story BAS-11 : module PUR À ZÉRO IMPORT. Raison d'origine : ce fichier était atteint
// depuis l'accueil PUBLIC (`useChoroplethData`), jusqu'à la story backlog-admin-05 qui a coupé ce
// lien. La discipline reste : ce module n'a aucune raison de tirer Zod ni le schéma preview.
import { declarerNonPortable, marqueurDeLaRoute } from '@/lib/sandboxNonPortable'
import type { StatInfoOverride, StatInfoWorld } from '@/lib/statInfoTypes'
import type { DonneesZonesType } from '@/lib/seuilEmpriseApercu'

export type AdminConfigPayload = {
  config: AdminConfig
  updatedAt: Record<string, string | null>
  /**
   * Par clé de TABLE, le jeton de version (story backlog-admin-06) : à renvoyer au lot pour le
   * contrôle 409. Absent d'une charge simulée par un test ; une clé absente de l'objet est une
   * ligne qui n'existe pas encore.
   */
  versions?: Record<string, string | null>
}

/**
 * Story backlog-cleanup-a11y-residuel AC6 — redirect login auto sur 401 admin.
 *
 * Détecte une réponse 401 sur un loader admin et redirige vers
 * `/admin/login?callbackUrl=<currentPath>` côté client. Retourne `true` quand
 * un redirect a été déclenché — dans ce cas le caller doit `return`/`throw`
 * pour interrompre son propre flow et éviter de parser un body manquant.
 *
 * Garde-fous :
 * - SSR-safe (no-op si `window` indisponible — laisse le caller gérer le 401
 *   via son fallback existant pour ne pas casser les tests / SSR).
 * - Évite la boucle de redirect si l'URL courante est déjà `/admin/login`
 *   (improbable mais protège contre une dérive future où la page login
 *   appellerait elle-même un loader admin).
 */
export function redirectToLoginOn401(res: Response): boolean {
  if (res.status !== 401) return false
  if (typeof window === 'undefined') return false
  const currentPath = window.location.pathname + window.location.search
  if (window.location.pathname.startsWith('/admin/login')) return false
  const callbackUrl = encodeURIComponent(currentPath)
  // preview-lien-exempt: cible admin — `avecPreview` la refuserait de toute façon (D3).
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- appelée par les chargeurs de données, hors de React : aucun routeur ici, et la connexion veut un chargement complet de la page
  window.location.assign(`/admin/login?callbackUrl=${callbackUrl}`)
  return true
}

async function fetchAdminJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  // preview-fetch-exempt: branche `/api/admin` — le middleware y EFFACE le header
  // (`proxy.ts`), donc décorer ne changerait rien au serveur. ⛔ Mais la vraie raison est
  // ailleurs, et elle est plus forte (BAS-2, D13) : `redirectToLoginOn401` construit
  // `/admin/login?callbackUrl=<URL COURANTE>` dès qu'une réponse est en 401. Un preview qui
  // voyagerait dans ces appels finirait dans une URL de REDIRECTION — et le symptôme d'un
  // accident sur ce chemin n'est pas « il manque des données », c'est « la page part ».
  const response = await fetch(path, signal ? { signal } : undefined)
  // ⚠️ Plus d'option `silent401` (story backlog-admin-05) : son seul appelant était le
  // choroplèthe de l'accueil PUBLIC, qui lisait une route admin et recevait un 401 muet. Une
  // surface publique ne lit jamais `/api/admin/*` : si le besoin revient, c'est une route publique.
  if (redirectToLoginOn401(response)) {
    // Redirect en cours — interrompre le flow par un throw plutôt que de
    // retourner une valeur invalide. Le caller verra une erreur jetée mais
    // le composant sera unmount au plus tard au document load suivant.
    throw new Error('Session admin expirée — redirection vers /admin/login')
  }
  if (!response.ok) {
    let body = ''
    try { body = await response.text() } catch { /* ignore */ }
    throw new Error(`Erreur API ${path}: ${response.status} — ${body}`)
  }
  return response.json()
}

/**
 * Lit le code machine d'une réponse en échec, sans jamais faire échouer la lecture elle-même.
 *
 * ⚠️ Story BAS-3 — `postAdminMutation` ne lisait PAS le corps (`throw new Error('Erreur ' +
 * status)`). Il faut le lire pour distinguer le 403 du bac à sable du 403 CSRF (G5), **sans
 * casser les appelants** qui n'attendent qu'un rejet : d'où un rejet qui reste une `Error`
 * ordinaire, simplement reconnaissable.
 */
async function refusSandboxDeLaReponse(res: Response): Promise<boolean> {
  if (res.status !== 403) return false
  try {
    const corps = (await res.json()) as { error?: string }
    return corps?.error === SANDBOX_LECTURE_SEULE
  } catch {
    return false
  }
}

/**
 * ⛔ **L'UNIQUE porte de sortie en échec d'une écriture admin** — story BAS-11 (T1, D2, AC10).
 *
 * ## Pourquoi une extraction, et pourquoi elle n'est pas cosmétique
 *
 * Les trois mutations de ce module portaient le **même triplet recopié** : `redirectToLoginOn401`
 * → `refusSandboxDeLaReponse` → `throw`. Trois copies, parce que l'ex-`saveChoroplethAdminConfig`
 * (retirée par la story backlog-admin-05, le style vit désormais dans `admin_config`)
 * n'empruntait pas `postAdminMutation` (elle faisait un `PUT` **par ligne** dans un `Promise.all`).
 * C'était supportable tant que le triplet ne faisait que jeter ; il doit désormais **poser un
 * marqueur**, et trois copies d'une déclaration divergeraient à la quatrième écriture — ce qui
 * est précisément le reproche que cette story adresse aux écrans (D2, verbatim : *« sans cette
 * extraction, la story pose exactement le doublon qu'elle reproche aux écrans »*).
 *
 * ## ⛔ Le marqueur est posé ICI, là où le refus est DÉTECTÉ ET TYPÉ
 *
 * Pas dans les écrans : BAS-4 a établi que la source de la charge est le point d'écriture, et le
 * rideau D de `previewChargeCablage.test.ts` interdit aux écrans de toucher l'accumulateur.
 * L'appelant ne fournit que **la route** ; c'est une table pure (`MARQUEUR_PAR_ROUTE`) qui dit
 * quel réglage elle désigne, et `null` — une route sans marqueur — traverse sans rien faire.
 *
 * ⚠️ **Sur la branche du refus UNIQUEMENT.** Sur une instance normale l'écriture réussit, ce
 * chemin n'est jamais pris, et l'accumulateur reste vide par construction (AC6).
 *
 * ⚠️ Le message d'échec ordinaire est désormais uniforme (`Erreur <status>`), là où les trois
 * copies rendaient `Erreur 500`, `Erreur` et une `Error` **sans message** : aucun écran ne lit
 * ce texte autrement que pour l'afficher tel quel, et le plus informatif des trois gagne.
 */
async function rejeterEchecEcritureAdmin(res: Response, route: string): Promise<void> {
  if (redirectToLoginOn401(res)) {
    throw new Error('Session admin expirée — redirection vers /admin/login')
  }
  if (res.ok) return
  if (await refusSandboxDeLaReponse(res)) {
    // ⛔ Story BAS-11 (D1, AC1, AC2) — **le geste est le point d'accrochage, pas la clé.** Ce
    // bouton a peut-être lancé deux autres écritures que `useAdminConfig.save` a capturées ;
    // celle-ci ne peut pas voyager (table distincte d'`admin_config`). Sans cette ligne, le
    // bandeau annonce « Ce lien emporte 2 réglages » — une phrase VRAIE et trompeuse, plus
    // coûteuse à diagnostiquer qu'un silence, parce qu'elle rassure et referme la question.
    declarerNonPortable(marqueurDeLaRoute(route))
    throw new RefusSandboxError()
  }
  throw new Error(`Erreur ${res.status}`)
}

async function postAdminMutation(path: string, body: unknown): Promise<void> {
  // preview-fetch-exempt: branche `/api/admin` — le middleware y EFFACE le header
  // (`proxy.ts`), donc décorer ne changerait rien au serveur. ⛔ Mais la vraie raison est
  // ailleurs, et elle est plus forte (BAS-2, D13) : `redirectToLoginOn401` construit
  // `/admin/login?callbackUrl=<URL COURANTE>` dès qu'une réponse est en 401. Un preview qui
  // voyagerait dans ces appels finirait dans une URL de REDIRECTION — et le symptôme d'un
  // accident sur ce chemin n'est pas « il manque des données », c'est « la page part ».
  const res = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(body),
  })
  // ⚠️ La route est **relayée telle qu'elle a été reçue** : c'est l'appelant qui sait quel
  // réglage il écrit, et `marqueurDeLaRoute` normalise la barre finale (les deux orthographes
  // cohabitent dans ce fichier, et une comparaison stricte n'en aurait reconnu qu'une).
  await rejeterEchecEcritureAdmin(res, path)
}

export async function loadAdminConfig(signal?: AbortSignal): Promise<AdminConfigPayload> {
  return fetchAdminJson<AdminConfigPayload>('/api/admin/config/', signal)
}

/**
 * Le style de la carte tel que le VISITEUR le reçoit, pour l'écran `/admin/carte` quand la clé
 * `choropleth_style` est absente (story backlog-admin-05, AC6) : c'est la table legacy traduite
 * par le shim SERVEUR, servie résolue par la route publique `/api/choropleth-ui`.
 *
 * ⛔ **Lu ici, NON décoré, et jamais par `loadChoroplethUiConfig`** (rideau R4 de
 * `previewFetchCablage.test.ts`) : `/api/choropleth-ui` VARIE sous preview, puisqu'une charge
 * peut porter `choropleth_style`. Un écran de configuration doit montrer la base réelle ; par la
 * porte décorée, il montrerait un jour le style prévisualisé d'un visiteur, et le premier
 * « Enregistrer » le publierait.
 */
export async function loadStyleCartePublie(signal?: AbortSignal): Promise<unknown> {
  // preview-fetch-exempt: route PUBLIQUE lue NON décorée, exprès (rideau R4) : elle varie sous
  // preview (`choropleth_style`), et l'écran admin doit voir la base réelle, jamais la charge
  // d'un visiteur. Pas de `fetchAdminJson` non plus : ce n'est pas une route admin, un 401 n'y a
  // pas de sens et ne doit jamais renvoyer vers la page de connexion.
  // `no-store` : la route est en cache public, et l'écran doit voir la base de maintenant.
  const res = await fetch('/api/choropleth-ui/', { cache: 'no-store', ...(signal ? { signal } : {}) })
  if (!res.ok) throw new Error(`Erreur API /api/choropleth-ui/: ${res.status}`)
  const data = (await res.json()) as { choropleth_style?: unknown; choropleth_style_illisible?: boolean }
  // ⛔ La table existe mais n'a pas pu être lue : ce sont les défauts, pas le style du tenant.
  // Lever, pour que l'écran bloque l'enregistrement au lieu de graver ces défauts dans la clé.
  if (data.choropleth_style_illisible) throw new Error('Style publié illisible (/api/choropleth-ui/)')
  return data.choropleth_style
}

/**
 * La réponse de `/api/admin/zones-emprise` (story `backlog-territoires-6`) : l'état de l'emprise,
 * et pour un type les données de l'aperçu. `zones: null` sans emprise publiée, ou base
 * indisponible (`indisponible`).
 */
export interface ReponseZonesEmprise {
  emprise: { publiee: boolean; partsCalculees: boolean }
  type: string
  zones: DonneesZonesType | null
  indisponible?: boolean
}

/** Les parts de surface d'un type, et celles des zones nommées en exception (`codes`). */
export async function loadZonesEmprise(
  type: string,
  codes: readonly string[],
  signal?: AbortSignal,
): Promise<ReponseZonesEmprise> {
  const query = `type=${encodeURIComponent(type)}${codes.length > 0 ? `&codes=${codes.map(encodeURIComponent).join(',')}` : ''}`
  return fetchAdminJson<ReponseZonesEmprise>(`/api/admin/zones-emprise/?${query}`, signal)
}

export async function loadStatInfo(
  world: StatInfoWorld = 'territoire',
  signal?: AbortSignal,
): Promise<Record<string, StatInfoOverride>> {
  // Story backlog-loaders-hardening AC1 — try/catch silent fallback aligné
  // sur le contrat documenté « silent {} pour TOUS les rejects non-AbortError ».
  // AbortError ré-émis sans wrap (préserve contrat React strict mode unmount).
  // Story 19-17 : `world` world-aware — `?world=fiche` charge le slice fiche.
  const url = `/api/admin/stat-info/?world=${world}`
  let res: Response
  try {
    // preview-fetch-exempt: branche `/api/admin` — le middleware y EFFACE le header
    // (`proxy.ts`), donc décorer ne changerait rien au serveur. ⛔ Mais la vraie raison est
    // ailleurs, et elle est plus forte (BAS-2, D13) : `redirectToLoginOn401` construit
    // `/admin/login?callbackUrl=<URL COURANTE>` dès qu'une réponse est en 401. Un preview qui
    // voyagerait dans ces appels finirait dans une URL de REDIRECTION — et le symptôme d'un
    // accident sur ce chemin n'est pas « il manque des données », c'est « la page part ».
    res = await fetch(url, signal ? { signal } : undefined)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    return {}
  }
  // AC6 : 401 = session expirée → redirect login + throw (cohérent avec les autres
  // loaders admin). Retourner `{}` après `assign()` laissait le caller continuer son
  // flow et appeler `setStatInfoOverrides({})` sur un composant qui va unmount.
  if (redirectToLoginOn401(res)) {
    throw new Error('Session admin expirée — redirection vers /admin/login')
  }
  if (!res.ok) return {}
  try {
    return await res.json()
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    return {}
  }
}

export async function saveStatInfo(
  stat_key: string,
  data: StatInfoOverride,
  world: StatInfoWorld = 'territoire',
): Promise<void> {
  // Story 19-17 : `world` discrimine la PK `(world, stat_key)` côté route — le texte
  // fiche saisi n'écrase jamais l'override territoire de la même clé promue (et inverse).
  await postAdminMutation('/api/admin/stat-info/', { world, stat_key, data })
}

/**
 * ⛔ **UNE seule écriture de la route, lue par le `fetch` ET par le classement** (correctif de
 * revue adverse, 2026-09-12). Dans `postAdminMutation`, la route relayée au helper EST celle qui
 * a été interrogée (`path`) : elles ne peuvent pas diverger. Ici, le littéral était **recopié** à
 * côté de l'appel, et les deux copies n'avaient aucun lien. Une constante ne peut pas mentir à
 * moitié.
 *
 * Story backlog-admin-05 : `loadChoroplethAdminConfig` et `saveChoroplethAdminConfig` ont quitté
 * ce module. Le style de la carte est la clé `choropleth_style`, écrite par `useAdminConfig.save`
 * et lue par l'accueil sur `/api/choropleth-ui` ; la route `/api/admin/choropleth-config` n'a plus
 * d'appelant et ne vit que jusqu'au DROP de sa table.
 */
const ROUTE_RESET = '/api/admin/reset/'

export async function resetAdminConfig(): Promise<void> {
  // preview-fetch-exempt: branche `/api/admin` — le middleware y EFFACE le header
  // (`proxy.ts`), donc décorer ne changerait rien au serveur. ⛔ Mais la vraie raison est
  // ailleurs, et elle est plus forte (BAS-2, D13) : `redirectToLoginOn401` construit
  // `/admin/login?callbackUrl=<URL COURANTE>` dès qu'une réponse est en 401. Un preview qui
  // voyagerait dans ces appels finirait dans une URL de REDIRECTION — et le symptôme d'un
  // accident sur ce chemin n'est pas « il manque des données », c'est « la page part ».
  const res = await fetch(ROUTE_RESET, {
    method: 'POST',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  })
  // capture-geste-exempt: cette écriture vit sur `/admin/securite`, nommé dans
  // `CHEMINS_ADMIN_FERMES_EN_SANDBOX` (`@/lib/sandboxAdmin`) — l'écran est FERMÉ en bac à sable,
  // donc le refus n'y est pas atteignable et il n'y a aucun réglage à nommer au visiteur. Lui
  // donner un marqueur nommerait un réglage qu'il n'a aucun moyen d'écrire (BAS-11, D7).
  // ⚠️ **La valve CITE la constante, elle n'affirme pas la fermeture** : le jour où cet écran
  // s'ouvrirait, c'est la liste qui change, et une garde vérifie que le chemin y figure encore.
  await rejeterEchecEcritureAdmin(res, ROUTE_RESET)
}
