// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau PUR du mode d'application — types + fonctions de routage sans aucune I/O.
 *
 * ⚠️ **Ce module n'importe NI `pool`, NI `next/navigation`, NI quoi que ce soit de
 * server-only.** C'est sa raison d'être : `src/lib/appMode.ts` importe `pg` et n'est donc
 * pas bundlable dans un Client Component, alors que l'écran `/admin` doit dériver le monde
 * effectif au clic (réactif) plutôt que de recopier la règle. Même discipline que
 * `betaFlags.ts` (pur) vs `betaFeatures.ts` (pool), et que `shareConfig.ts`.
 *
 * ⚠️ **Point d'import** : `src/lib/appMode.ts` ré-exporte l'intégralité de ce module —
 * AUCUN call-site existant n'a bougé. Un Server Component continue d'importer
 * `@/lib/appMode` ; seuls les Client Components visent `@/lib/appModeCore`.
 *
 * ⚠️ **Garantie « périmètre > préférence », NON inscrite au registre d'invariants.**
 * Candidat `INV-006` examiné puis ÉCARTÉ (barre d'admission : la violation n'est pas
 * silencieuse — la garde rebondit et le visiteur atterrit quand même sur un monde ouvert,
 * au prix d'un hop). Elle est tenue par deux tests ORDINAIRES mais mordants, dans
 * `src/lib/__tests__/appMode.test.ts` : `homeFor.length === 1` et le test d'import-site de
 * `landingFor`. Ne pas les retirer en les prenant pour de la décoration.
 */

export type AppMode = 'territoire' | 'espece' | 'dual'

export const APP_MODES: readonly AppMode[] = ['territoire', 'espece', 'dual']

/** Le monde public auquel appartient une page gardée. */
export type Monde = 'territoire' | 'espece'

export const MONDES: readonly Monde[] = ['territoire', 'espece']

/** Vrai si `v` est une valeur de mode valide (whitelist stricte). */
export function isAppMode(v: unknown): v is AppMode {
  return typeof v === 'string' && (APP_MODES as readonly string[]).includes(v)
}

/**
 * Vrai si `v` est un monde public valide. ⚠️ `'dual'` est un *mode*, pas un *monde* :
 * il doit être rejeté ici (AC1.4 / AC2.2).
 */
export function isMonde(v: unknown): v is Monde {
  return typeof v === 'string' && (MONDES as readonly string[]).includes(v)
}

/** Cible canonique de redirection — slash final obligatoire (voir §canonicité ci-dessous). */
export type CibleMonde = '/territoires/' | '/especes/'

/**
 * Repli de **PÉRIMÈTRE** : où rabattre quelqu'un dont le monde est coupé.
 *
 * Ne connaît **PAS** la préférence tenant, et ne doit jamais l'apprendre.
 * ⚠️ **SIGNATURE FIGÉE à 1 paramètre (INV-006).** Une surcharge
 * `homeFor(mode, preferred)` produirait une fonction toujours pure, toujours typée, dont
 * tous les tests unitaires resteraient VERTS — et pourtant `assertMondeActif` pourrait lui
 * passer la préférence et rabattre un visiteur vers un monde COUPÉ. Échec muet. L'ancre-test
 * `homeFor.length === 1` est ce qui rend ce mauvais appel inécrivable.
 *
 * Renvoie l'URL **canonique** (slash final, `trailingSlash: true`) : émettre `/territoires`
 * non-slashé déclencherait un 308 de normalisation Next APRÈS le 307 de garde (double hop +
 * intermédiaire permanent caché). On vise donc directement `/territoires/` / `/especes/`.
 */
export function homeFor(mode: AppMode): CibleMonde {
  return mode === 'espece' ? '/especes/' : '/territoires/'
}

/**
 * Atterrissage de la racine `/` : où **envoyer par défaut** un visiteur.
 *
 * `preferred` (préférence du tenant, `admin_config['default_world']`) n'est honoré QUE si le
 * périmètre l'autorise, c.-à-d. en mode `'dual'` — **périmètre > préférence (D4)**, normalisé
 * ICI, à la lecture. Aucun gate croisé à l'écriture : l'état
 * `{ app_mode: 'territoire', default_world: 'espece' }` est légal en base et le reste (D5,
 * la valeur stockée est une *intention*, pas un *effet*).
 *
 * Entrée illisible (`undefined`, `null`, `''`, `'dual'`, casse/espaces, non-string) ⇒ repli
 * de périmètre (D6). La sortie appartient donc TOUJOURS à un monde ouvert par `app_mode`,
 * ce qui interdit structurellement la boucle avec `assertMondeActif`.
 *
 * ⚠️ **Call-sites whitelistés** (`src/lib/__tests__/appMode.test.ts`) : `src/app/page.tsx`
 * (qui ÉMET la redirection) et `AdminHomeClient.tsx` (qui l'AFFICHE — « État des lieux » la
 * dérive au lieu de recopier la règle). Ce que la liste interdit : qu'une **garde de
 * périmètre** apprenne la préférence tenant. `landingFor` n'est PAS un repli de garde —
 * une garde rabat avec `homeFor`.
 */
export function landingFor(mode: AppMode, preferred?: Monde | null): CibleMonde {
  if (mode !== 'dual') return homeFor(mode) // le périmètre gagne, toujours
  return isMonde(preferred) && preferred === 'espece' ? '/especes/' : '/territoires/'
}

/** Le monde correspondant à une cible canonique (inverse de `homeFor`/`landingFor`). */
export function mondeDeCible(cible: CibleMonde): Monde {
  return cible === '/especes/' ? 'espece' : 'territoire'
}
