// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Comparaison de chemin d'URL **tolérante à la barre finale**, partagée par tous les mocks E2E.
 *
 * ## Le mode d'échec, et c'est le seul MUET du lot B2
 *
 * `next.config.js` déclare `trailingSlash: true` : toute URL `/api/…` écrite sans barre finale
 * reçoit un **308** avant d'atteindre sa route, et la story B2
 * (`backlog-perf-catalogue-poids-mort-et-barre-oblique`) a donc ajouté la barre à **61**
 * call-sites de `src/**`.
 *
 * ⛔ **Un matcher Playwright strict (`url.pathname === '/api/territoires/statuts'`) cesse alors
 * d'intercepter.** Il ne « rougit » pas : la requête part vers une API **absente en E2E** (le
 * serveur Playwright tourne sans base), et le test passe sur un état vide ou casse **loin de sa
 * cause** — sur un `aria-checked`, sur un compteur à zéro, jamais sur une URL. C'est le risque
 * R4 de la story, classé *haute gravité* pour cette raison.
 *
 * ## ⛔ Pourquoi une NORMALISATION, et jamais une barre recopiée dans le matcher (D9)
 *
 * Écrire `url.pathname === '/api/territoires/statuts/'` reproduirait le défaut à l'envers : le
 * prochain call-site qui perdrait sa barre rendrait le mock aveugle, et le test rougirait de
 * nouveau loin de sa cause. Un mock a pour métier de reconnaître une ressource, pas d'épeler une
 * orthographe.
 *
 * ## Origine
 *
 * Le patron n'est pas neuf : `e2e/fiches-especes/fixtures.ts` et `ficheFiltresFixtures.ts` le
 * portaient déjà, chacun dans son coin, et **vingt-cinq** specs de `fiches-especes` en
 * bénéficiaient donc sans le savoir — c'est pourquoi elles ont traversé B2 sans broncher. B2 ne
 * l'invente pas, elle l'**extrait** pour que `e2e/helpers/mock-api.ts` et les specs mobiles en
 * profitent aussi (`improve-once-benefit-both`).
 */

/** Le chemin d'une URL, sans sa ou ses barres finales (`/api/x/` et `/api/x` se confondent). */
export function cheminNormalise(url: string | URL): string {
  const u = typeof url === 'string' ? new URL(url) : url
  return u.pathname.replace(/\/+$/, '')
}

/** `true` si `url` désigne le chemin `chemin`, quelle que soit sa barre finale. */
export function memeChemin(url: string | URL, chemin: string): boolean {
  return cheminNormalise(url) === chemin.replace(/\/+$/, '')
}

/** `true` si le chemin de `url` se termine par `suffixe`, barre finale ignorée. */
export function cheminSeTerminePar(url: string | URL, suffixe: string): boolean {
  return cheminNormalise(url).endsWith(suffixe)
}
