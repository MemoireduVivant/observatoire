// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Gardes **serveur** du bac à sable admin — story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3).
 *
 * ⛔ **Pourquoi ce module existe SÉPARÉMENT de `sandboxAdmin.ts` (D2).** `sandboxAdmin.ts` est
 * importé par `src/proxy.ts`, donc sa fermeture transitive entre dans le **bundle du proxy**
 * (une garde de BAS-0 le verrouille : `sandboxPreviewGardes.test.ts`, §discipline edge). Or
 * `auth()` vient de `@/auth`, qui tire `pg` et `bcryptjs` : l'importer là-bas les ferait entrer
 * dans ce bundle, chargé avant chaque requête. La réparation tentante serait alors de rendre `auth` edge-compatible, c'est-à-dire de
 * replier NextAuth entier dans le middleware. Même figure que `previewTransport.ts` vs
 * `parsePreviewParam.ts` (BAS-0) et `betaFlags.ts` vs `betaFeatures.ts`.
 *
 * ⇒ **Politique pure et edge-safe** dans `sandboxAdmin.ts` ; **gardes serveur** ici. C'est le
 * seul module que les pages et les routes importent.
 *
 * ⚠️ **Ce module ne tire plus rien de `@/auth` depuis la revue adverse du 2026-09-03** : il
 * portait une `actionAdminAutorisee()` documentée sur douze lignes comme « la garde des Server
 * Actions » — avec **zéro appelant et zéro test**. Un helper qui se présente comme la défense
 * de D6 sans être branché est pire qu'absent : le prochain développeur se croit couvert. Les
 * deux Server Actions réelles portent leur `sessionAdmin()` en propre, dans `admin/securite/actions.ts`,
 * et c'est là que vit la doctrine. ⛔ Ne PAS ré-introduire d'indirection ici sans l'y câbler.
 * La partition avec `sandboxAdmin.ts` reste, elle, entière : c'est elle qui garde le bundle edge.
 *
 * ⛔ **AUCUNE session n'est fabriquée ici, ni ailleurs (D10, AC10).** La tentation est forte :
 * un objet `session` bricolé en mode sandbox ferait passer les trois portes d'un coup, sans
 * toucher une seule route. Ce serait la pire décision du lot. `auth()` répond à « **qui**
 * écrit » ; une session factice répondrait « l'administrateur » à une question posée par un
 * inconnu, et ferait passer `generateTempPassword`, les deux Server Actions de
 * `/admin/securite`, et **toute garde future écrite par quelqu'un qui ignore ce chantier**.
 * Le bac à sable est un **second prédicat, en OU**, jamais une usurpation du premier.
 */
import type { Session } from 'next-auth'
import { isSandboxAdminEnabled, SANDBOX_LECTURE_SEULE } from './sandboxAdmin'
import { verdictAcces } from './siteAccess'
import { reponseRefusAcces } from './siteAccessCore'

/**
 * Ce que les gardes ont besoin de savoir d'une session : qu'elle existe.
 *
 * ⛔ **`unknown | null | undefined` SE RÉDUIT À `unknown`** — c'est ce qui était écrit ici, et
 * le paramètre n'était donc contraint par rien (revue adverse 2026-09-03). `refusLectureAdmin(req)`
 * — l'erreur la plus naturelle dans une route, où `req` est sous la main — compilait sans un
 * mot, le paramètre était truthy, la fonction rendait `null`, et **la route s'ouvrait à tout le
 * monde, flag ou pas**. Un `Session | null | undefined` fait rougir le compilateur au bon endroit.
 *
 * ⚠️ `import type`, donc **effacé à la compilation** : aucune fermeture de `next-auth` n'entre
 * ici, et la discipline edge de D2 est intacte (ce module est Node de toute façon, mais la
 * règle vaut d'être tenue partout).
 */
type SessionEventuelle = Session | null | undefined

/**
 * Vrai quand l'appelant est un **visiteur anonyme sur l'instance de démonstration**.
 *
 * ⚠️ Les DEUX conditions, jamais `sandbox` seul (D3) : sur l'instance de démonstration,
 * l'exploitant doit continuer à configurer sa propre vitrine. Le prédicat qui ouvre est
 * `session || sandbox` ; celui qui refuse une écriture est « **pas de session** ET sandbox ».
 */
export function estSandboxAnonyme(session: SessionEventuelle): boolean {
  return !session && isSandboxAdminEnabled()
}

/**
 * Garde de **LECTURE** d'une route admin ouverte au bac à sable (AC2) : `null` si la requête
 * est autorisée, la réponse **401** habituelle sinon.
 *
 * ⚠️ À n'appliquer qu'aux lectures dont les écrans ouverts ont besoin (`config`, `stat-info`,
 * `choropleth-config`, `zones-emprise`). `analytics` et `preview-territoire` gardent leur 401
 * **exprès** (AC8) : l'écran de la première est fermé (D5), la seconde est morte (G9).
 *
 * ⛔ **Visiteur anonyme du bac à sable : la barrière `site_access` s'applique** (story
 * `backlog-revue-demo`, AC4, constat B5-C-06). Les routes admin sont exemptées de
 * `withSiteAccess` parce que NextAuth les garde ; le bac à sable lève cette garde pour un
 * anonyme, qui lisait alors, sans mot de passe du site, les agrégats d'une instance privée. Il
 * reçoit désormais le même verdict que sur le reste du site (401 `site_access_required`, ou 503
 * quand l'état est inconnu). Une session admin, elle, ne passe pas par la barrière (statu quo).
 */
export async function refusLectureAdmin(
  session: SessionEventuelle,
  req: Pick<Request, 'headers'>,
): Promise<Response | null> {
  if (session) return null
  if (!isSandboxAdminEnabled()) return Response.json({ error: 'Non autorisé' }, { status: 401 })
  // `req` absent n'arrive qu'en test (Next passe toujours la requête) : aucun credential.
  const verdict = await verdictAcces({ classe: 'gated', surface: 'api', entetes: req?.headers ?? new Headers() })
  return verdict.kind === 'refuse' ? reponseRefusAcces(verdict.code) : null
}

/**
 * Garde d'**ÉCRITURE** : le 403 du bac à sable, ou `null` quand le flag est absent (la route
 * rend alors son 401 habituel, comportement inchangé sur toutes les instances — AC9).
 *
 * ⛔ **Ordre canonique, à ne pas permuter (D3, AC6)** :
 * ```ts
 * const csrfError = requireCsrfHeader(req)   // 1. inchangé
 * if (csrfError) return csrfError
 * const session = await sessionAdmin()       // 2. inchangé
 * if (!session) {
 *   const refus = refusEcritureSandbox()     // 3. 403 si sandbox, null sinon
 *   if (refus) return refus
 *   return Response.json({ error: 'Non autorisé' }, { status: 401 })  // 4. inchangé
 * }
 * ```
 * Écrire le refus **avant** `sessionAdmin()` fermerait l'écriture à l'exploitant lui-même, sur sa
 * propre instance, sans message compréhensible.
 *
 * ⚠️ **403 et non 401, et ce n'est pas un détail de style** : `redirectToLoginOn401`
 * (`src/lib/data/admin.ts`) expulse le navigateur vers `/admin/login` sur **tout** 401 reçu
 * par un loader admin. Un refus d'écriture en 401 ferait donc disparaître la page du prospect
 * à chaque clic, au lieu de lui dire la vérité.
 */
export function refusEcritureSandbox(): Response | null {
  if (!isSandboxAdminEnabled()) return null
  return Response.json({ error: SANDBOX_LECTURE_SEULE }, { status: 403 })
}
