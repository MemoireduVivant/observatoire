// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les URL de la **ronde 1** d'une fiche — source UNIQUE, partagée par l'émetteur
 * (les deux hooks, côté navigateur) et par l'annonceur (les deux Server Components).
 * Story `backlog-perf-depart-anticipe-ronde-1` (B7), décision D7.
 *
 * La « ronde 1 » est l'ensemble **fermé et inconditionnel** de requêtes de données
 * qu'une fiche émet au montage, avant tout geste du visiteur. Trois par surface :
 *
 * | Surface | Routes | Émetteur |
 * |---|---|---|
 * | espèce | `identite/` · `stats/` · `territoires/` | `useFicheEspeceData` |
 * | taxon supra | `stats/` · `especes/` · `territoires/` | `useFicheTaxonData` |
 *
 * ⛔ **Aucune de ces neuf routes ne lit un paramètre de requête au chargement initial**
 * (mesuré au pré-vol de B7) : les 11 axes de filtre n'existent que pour le re-fetch
 * filtré, en veille au montage (`useFicheStatsRefetch`). C'est ce qui rend les URL
 * **entièrement déterminées par `(rang, cdRef)`**, donc connues du serveur, donc
 * annonçables — et c'est la condition qui rend ce module possible.
 *
 * ⛔ **Module PUR : aucun `pool`, aucun import serveur, aucune lecture d'environnement.**
 * Il est consommé par deux Client Components ET par deux Server Components. Même
 * partition que `betaFlags.ts` face à `betaFeatures.ts`, `appModeCore.ts` face à
 * `appMode.ts`, `perimetreRegnesCore.ts` face à `perimetreRegnes.ts`.
 *
 * ⛔ **POURQUOI UNE SOURCE UNIQUE, et ce que coûterait la recopie.** Ces six chemins
 * étaient des littéraux dans deux hooks. Les recopier dans l'annonceur créerait **deux
 * vérités** : le jour où un chemin change d'un côté, l'annonce vise une URL morte, le
 * navigateur télécharge **deux fois** (l'annonce ignorée, puis le `fetch` réel), le
 * remède devient un surcoût net de 544 Ko sur `territoires/` — et **rien ne rougit**.
 * Ni le compilateur (deux chaînes littérales valides), ni un test de route (elles
 * mockent `pool.query`), ni un E2E (le serveur Playwright tourne sans base).
 *
 * ⛔ **Les URL sont NUES : ni `?preview=`, ni aucun autre paramètre.** La décoration du
 * preview reste la responsabilité d'`avecPreviewFetch` au point d'émission, côté client
 * seulement ; l'annonceur, lui, **s'abstient** sous preview (D5 de B7 — une réponse
 * `no-store` n'est pas réutilisable, donc annoncer y produirait deux téléchargements au
 * lieu d'un). Poser le paramètre ici mettrait la décision dans le mauvais module.
 *
 * ⚠️ **Le slash final est un CONTRAT, pas un style** (`trailingSlash: true`,
 * `next.config.js`) : sans lui, chaque appel se paie un **308** — et, du point de vue de
 * l'annonce, une URL qui diffère d'un seul caractère de celle que le hook demandera est
 * exactement le double téléchargement que ce module existe pour rendre impossible.
 */

import type { TaxonRangSupra } from '@/lib/taxonRang'

/** Les trois URL de la ronde 1 d'une **fiche espèce**, dans l'ordre d'émission du hook. */
export function ronde1UrlsEspece(cdRef: number): {
  readonly identite: string
  readonly stats: string
  readonly territoires: string
} {
  const base = `/api/especes/${cdRef}`
  return {
    identite: `${base}/identite/`,
    stats: `${base}/stats/`,
    territoires: `${base}/territoires/`,
  }
}

/** Les trois URL de la ronde 1 d'une **fiche taxon supra**, dans l'ordre d'émission du hook. */
export function ronde1UrlsTaxon(
  rang: TaxonRangSupra | string,
  cdRef: number,
): {
  readonly stats: string
  readonly especes: string
  readonly territoires: string
} {
  // ⚠️ `encodeURIComponent` est l'IDENTITÉ sur les cinq rangs whitelistés
  // (`TAXON_RANGS_SUPRA`) : il ne change donc aucune URL émise aujourd'hui, et il évite
  // qu'un appelant non typé (un test, un futur rang) ne produise un chemin malformé.
  const base = `/api/taxons/${encodeURIComponent(rang)}/${cdRef}`
  return {
    stats: `${base}/stats/`,
    especes: `${base}/especes/`,
    territoires: `${base}/territoires/`,
  }
}

/**
 * Les URL de la ronde 1 d'une surface, **à plat**, pour l'annonceur.
 *
 * ⚠️ L'ordre est celui de l'émission par le hook. Il n'a aucun effet fonctionnel — le
 * navigateur ordonnance les téléchargements lui-même —, il rend seulement le HAR
 * lisible à côté de celui d'avant remède.
 */
export function ronde1Urls(
  surface: 'espece',
  rang: null,
  cdRef: number,
): readonly string[]
export function ronde1Urls(
  surface: 'taxon',
  rang: TaxonRangSupra | string,
  cdRef: number,
): readonly string[]
export function ronde1Urls(
  surface: 'espece' | 'taxon',
  rang: TaxonRangSupra | string | null,
  cdRef: number,
): readonly string[] {
  if (surface === 'espece') {
    const u = ronde1UrlsEspece(cdRef)
    return [u.identite, u.stats, u.territoires]
  }
  const u = ronde1UrlsTaxon(rang ?? '', cdRef)
  return [u.stats, u.especes, u.territoires]
}
