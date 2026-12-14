// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-2-routes-api` (BAS-2) — **la porte des APPELS DE DONNÉES.**
 *
 * BAS-1 a câblé les surfaces rendues par le serveur, BAS-1bis a fait survivre le décor au clic.
 * Il restait le plus gros de ce qu'un visiteur regarde — les graphiques, les cartes, les listes —
 * et c'est le **navigateur** qui va le chercher. Ces routes *lisent déjà* le preview depuis
 * BAS-1 ; personne ne le leur donnait.
 *
 * ## Pourquoi un MODULE et pas un hook (D2)
 *
 * `usePreviewHref()` est la porte des navigations impératives, et elle suffit tant que les
 * appelants sont des composants React. Ici, **trois call-sites n'en sont pas** :
 * `src/lib/data/_fetchApi.ts`, `src/utils/orgName.ts` et `src/utils/mapCapture.ts` sont des
 * modules ordinaires (le quatrième, `geojsonLoader.ts`, est parti avec le chemin GeoJSON des
 * contours, story `backlog-contours-7-retrait`), appelés depuis des hooks, des
 * composants **et** des utilitaires d'export. Les convertir en hooks propagerait un hook
 * jusque dans `exportUtils.ts`.
 *
 * ⇒ La valeur, qui vient **toujours du header serveur** (jamais de `window.location`, jamais de
 * `useSearchParams()` — D1 de BAS-1bis, reprise mot pour mot), est **publiée** ici par
 * `PreviewProvider` pendant son rendu, et lue sans contexte React par tout le monde.
 *
 * ## ⛔ La source reste le HEADER SERVEUR (D1)
 *
 * Le réflexe contraire est encore plus fort pour un `fetch` que pour un lien : le paramètre est
 * dans `window.location.search`, une ligne suffit, et il n'y a même pas de provider à traverser.
 * Trois raisons indépendantes l'interdisent :
 *
 * 1. **Lire l'URL contournerait le gate.** `porterPreview` (`src/proxy.ts`) ne pose le
 *    header que si `isSandboxAdminEnabled()`. L'URL, elle, porte `?preview=` sur **toute**
 *    instance : c'est une chaîne que n'importe qui écrit. Un tenant payant verrait ses appels
 *    de données décorés, proprement, page après page.
 * 2. Le précédent argumenté contre `useSearchParams()` (`AnalyticsPageView.tsx` l.75-78).
 * 3. **Propre au `fetch`** : décorer une URL d'API fragmente le **cache navigateur** de ce
 *    visiteur. Sur un tenant sans le flag, ce serait une pénalité de performance pure, payée
 *    pour un paramètre que le serveur ignore. Le contrat de non-régression du lot (« sans
 *    preview, tout est byte-identique ») s'étend donc aux URL d'API.
 *
 * ## ⛔ MODULE PUR ET ISOMORPHE
 *
 * Ses seuls imports sont `previewLien.ts` (et transitivement `previewTransport.ts`, qui porte
 * **zéro import** par contrainte edge). Il est importé par du code client : y faire entrer quoi
 * que ce soit de `src/lib/admin*` ferait entrer `pool` dans le bundle navigateur.
 *
 * ⚠️ **Ce module est un `let` de portée module, et le dépôt a une garde qui surveille exactement
 * cette forme** — le rideau « caches module » de `previewCablage.test.ts` interdit qu'un porteur
 * de cache module-level **lise** la porte, le header ou `next/headers`. Celui-ci n'en lit aucun
 * (il **reçoit** la valeur), donc il passe, mais il passe de justesse : ⛔ ne pas y ajouter une
 * lecture « pour simplifier ».
 */
import { avecPreview } from '@/lib/previewLien'

/**
 * Le preview courant, publié par `PreviewProvider` **pendant son rendu** (jamais dans un
 * `useEffect` — cf. `publierPreviewCourant`).
 *
 * ⛔ **Portée module = portée ONGLET côté navigateur, portée PROCESS côté serveur — et c'est
 * pourquoi la publication est INERTE côté serveur** (voir `publierPreviewCourant`).
 */
let _previewCourant: string | null = null

/**
 * Publie le preview courant. Appelé par `PreviewProvider` **dans son corps de rendu** (D3).
 *
 * ⛔ **Jamais depuis un `useEffect`, et c'est le piège d'ordonnancement de la story.** React
 * exécute les effets **des enfants avant ceux du parent**. `PreviewProvider` est monté dans le
 * `RootLayout` : il est le parent de tout. Un `fetch` déclenché par le `useEffect` d'un hook de
 * données (`useFicheTaxonData`, `useCatalogueEspeces`, `useOrgName`…) partirait donc **avant**
 * la publication. Symptôme : la **première vague** de données ignore le preview, les re-fetch
 * suivants l'honorent — la page s'affiche, rien ne casse, et le prospect voit ses graphiques
 * changer de valeur une seconde après le reste. Devant un prospect, c'est pire qu'une panne
 * franche : cela ressemble à un produit instable plutôt qu'à un produit incomplet.
 *
 * L'assignation est un effet de bord pendant le rendu, ce que React décourage en général ; elle
 * est ici **idempotente** (même valeur à chaque rendu, y compris sous le double rendu de
 * StrictMode) et c'est la seule position qui précède tous les enfants.
 *
 * ⛔ **INERTE CÔTÉ SERVEUR, et ce n'est pas une optimisation : c'est la seule chose qui empêche
 * ce module de devenir une fuite entre visiteurs.** `PreviewProvider` est un Client Component,
 * mais son corps de rendu s'exécute **aussi au SSR** — et un `let` de portée module y a la
 * portée du **process Node**, partagé par toutes les requêtes concurrentes. Publier au SSR
 * ferait donc porter le preview d'un visiteur aux appels de données du visiteur suivant, sur
 * un chemin serveur, sans qu'aucune ligne de code n'ait l'air fautive.
 *
 * Le coût de cette inertie est **nul** : aucun appel de données du dépôt ne part du serveur
 * (`G1` : aucun fichier non-test de `src/app/**` n'importe `csvLoader.ts` ni `@/lib/data/*`),
 * une URL **absolue** (celle d'une branche serveur, s'il en revenait une) est refusée par principe, et les routes API lisent le preview par le **header**
 * (`getAdminConfigForRequest`, BAS-1), jamais par ce module.
 */
export function publierPreviewCourant(valeur: string | null): void {
  if (typeof window === 'undefined') return
  // ⚠️ **La chaîne VIDE est normalisée en `null`, et ce n'est pas de l'hygiène** (durcissement
  // de revue adverse, 2026-09-04). Deux prédicats cohabitent dans cette story et ils ne sont pas
  // le même : `avecPreview` décore sur la **truthiness** (une charge vide laisse l'URL nue),
  // tandis que le contournement des caches module teste `previewCourant() !== null`. Une valeur
  // `''` publiée donnerait donc le pire des deux mondes — tous les caches module contournés,
  // et pas une seule URL décorée —, silencieusement.
  //
  // Ce n'est pas atteignable aujourd'hui (`sanitizePreviewParam` rejette `length === 0`, donc le
  // middleware ne pose jamais un header vide), et c'est précisément pourquoi la normalisation est
  // faite ICI plutôt que dans les trois call-sites : elle coûte une ligne et rend la propriété
  // vraie par construction, quelle que soit la source future de la valeur.
  _previewCourant = valeur === '' ? null : valeur
}

/**
 * La valeur publiée, ou `null`. Sert au **contournement des caches module** (D7) : une réponse
 * prévisualisée n'a rien à faire dans un cache partagé, fût-il de portée onglet.
 */
export function previewCourant(): string | null {
  return _previewCourant
}

/**
 * Rend `url` porteuse du preview courant, ou `url` **inchangée** si rien n'a été publié.
 *
 * ⛔ **Délègue à `avecPreview`, aucune règle de refus n'est réécrite** (D8). Ses six refus valent
 * mot pour mot pour une URL d'API :
 *
 * | Refus | Ce qu'il protège côté `fetch` |
 * |---|---|
 * | `/admin*` et `/api/admin*` | aligné sur l'effacement inconditionnel du header (`proxy.ts`) : décorer serait visible et inerte, donc mensonger |
 * | doublon `preview` | le middleware refuse **en bloc** si `getAll().length !== 1` ⇒ un doublon ne donne pas « un preview bizarre », il donne **zéro preview** |
 * | schéma / protocole-relatif | une URL **absolue** (branche serveur d'un loader, gabarit des tuiles une fois préfixé de l'origine) ; le refus la laisse intacte |
 * | fragment pur, href vide | sans objet ici, et gratuits |
 */
export function avecPreviewFetch(url: string): string {
  return avecPreview(url, _previewCourant)
}
