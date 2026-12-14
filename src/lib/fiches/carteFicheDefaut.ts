// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-mailles-defaut-fiche` (B10) — LE défaut de la carte de fiche.
 *
 * Module PUR, sans MapLibre ni `pool` : il est lu par un Client Component (`EspeceMap`) et
 * par une garde statique, et l'importer ne doit jamais tirer `maplibre-gl` en jsdom (même
 * discipline que `especeMapHeight.ts`, story 28-5.2).
 *
 * ─── Pourquoi `mailles`, et pourquoi UNE SEULE constante ────────────────────────────────
 *
 * 1. **Le chargement est paresseux par mode** (`enabled: mode === '…'` dans `EspeceMap`).
 *    Inverser le défaut ne déplace donc pas un coût : il **supprime un appel** —
 *    `/api/especes/{cd_ref}/points` n'est plus émise au premier affichage (AC05).
 *
 * 2. **À l'échelle d'ouverture, la vue « points » n'affiche aucun point** : la couche est
 *    agrégée en pastilles chiffrées posées sur des barycentres, et une pastille « 42 » ne
 *    désigne aucun lieu où quoi que ce soit a été observé. On ne troque pas de la précision
 *    contre de la vitesse : on remplace une représentation agrégée trompeuse par une
 *    représentation agrégée honnête, incidemment moins chère. Test de sincérité posé au
 *    cadrage et passé : on ferait ce changement même à coût égal.
 *
 * 3. ⛔ **UNE seule constante, pas deux** (D2). La proposition initiale en posait deux
 *    (première visite ⇒ `mailles` ; lien sans paramètre ⇒ `points`, « pour honorer les
 *    partages antérieurs »). Elle est RÉFUTÉE par le code : `serializeFicheShareState`
 *    (`ficheShareState.ts`) n'écrit **jamais** `map` — le bouton « Partager » produit donc
 *    toujours une URL dépourvue du paramètre. Une seconde constante s'appliquerait par
 *    conséquent à 100 % des liens de partage, passés ET futurs, et rouvrirait chacun d'eux
 *    sur la vue chère : elle annulerait la story sur son chemin de diffusion le plus
 *    fréquent. La distinction n'est de toute façon pas faisable — `urlMap` est résolu côté
 *    serveur (`parseUrlMap` sur les `searchParams`), où une URL sans paramètre est
 *    indiscernable d'une URL tapée à la main.
 *
 * ⚠️ **Conséquence assumée** : un lien partagé avant cette story, depuis une carte en mode
 * points, se rouvre en mailles. Acceptable parce que ce qu'il montrait était une pastille
 * agrégée (point 2), que le retour se fait en un clic, et qu'au 2026-09-15 l'observatoire
 * n'a aucun utilisateur. On paie la règle, pas le cas.
 *
 * ⚠️ **Ce module ne gouverne QUE la fiche**, et le territoire a désormais le SIEN :
 * [`@/lib/carteTerritoireDefaut`](../carteTerritoireDefaut.ts), livré par
 * `backlog-perf-carte-mailles-territoire` (B12b).
 *
 * ⛔ **La phrase qui vivait ici — « le monde territoire n'a ni bascule ni route mailles » — est
 * devenue FAUSSE le 2026-09-16**, et la laisser aurait été pire que de n'avoir rien écrit : le
 * prochain développeur y aurait lu une interdiction là où il n'y a plus qu'une histoire. Le territoire
 * a une bascule, une route (`/api/territoires/mailles`) et un défaut — **par type**, sur
 * `EPCI`/`PNR`/`RNN` seulement, parce que la grille M10 servirait un pictogramme à 98,5 % des
 * zones (mesuré par B13').
 *
 * ⚠️ **Ce qui n'a PAS changé** : son `'mailles'` reste AUSSI un TYPE DE TERRITOIRE, et les deux
 * sens cohabitent dans les mêmes fichiers. Fusionner les deux modules ne casserait aucun test et
 * changerait la carte de tous les territoires — c'est toujours le risque le plus discret du lot.
 * La garde `carteFicheDefautCablage.test.ts` (AC23/AC24) le tient, **contrat élargi à deux
 * mondes** : chaque monde déclare son défaut à un seul endroit, et aucun troisième n'en déclare.
 *
 * ⚠️ **Pas de clé `admin_config`**, refusée à 4 voix sur 4 au cadrage : elle rendrait
 * configurable le renoncement à l'accélération. Le besoin de démonstration (« mon prospect
 * veut voir ses points ») est couvert à coût nul par `?map=points`, lu et honoré dès
 * aujourd'hui. Item `deferred-work.md` : `backlog-representation-defaut-par-monde`.
 */

/** Les deux représentations de la carte de fiche. Source de `EspeceMapMode`. */
export type CarteFicheMode = 'points' | 'mailles'

/**
 * Le défaut de première visite, sur les DEUX surfaces de fiche (espèce et taxon supra).
 *
 * ⛔ Consommateur UNIQUE : `modeCarteFiche`, ci-dessous. Toute autre lecture est un second défaut.
 */
export const CARTE_FICHE_DEFAUT: CarteFicheMode = 'mailles'

/**
 * Le mode de la carte de fiche espèce, seul juge (story `backlog-carte-fiche-sans-grille-maille`,
 * D5 ; ferme l'item différé `B10-mailles-indisponibles`). Appelé par `EspeceMap` à l'état initial
 * et à la resynchronisation sur `?map=`.
 *
 * - Grille servie : la demande de l'URL, sinon `CARTE_FICHE_DEFAUT`, comme avant la story.
 * - Grille absente (`grilleMailleServiePresente()` lu par la page) : `'points'` quelle que soit la
 *   demande. La « Répartition » n'y dessinerait rien, et un `?map=mailles` y mènerait aussi.
 *
 * ⚠️ Ne gouverne pas la fiche taxon supra (`maillesOnly`) : son `'mailles'` est une interdiction
 * (9-7 AC8), et sans grille elle n'a rien à montrer du tout.
 */
export function modeCarteFiche(demande: CarteFicheMode | undefined, grilleServie: boolean): CarteFicheMode {
  if (!grilleServie) return 'points'
  return demande ?? CARTE_FICHE_DEFAUT
}

/** Libellés de la bascule (D7) — le MÉTIER, jamais la technique de dessin. */
export const CARTE_FICHE_LIBELLES: Record<CarteFicheMode, string> = {
  // « Points » nommait la technique de dessin, pas ce que le visiteur obtient.
  points: 'Observations détaillées',
  // Le mot du métier : les atlas naturalistes français publient en mailles depuis quarante
  // ans. ⛔ La TAILLE de la grille sort du bouton et entre dans la légende (AC11) — avec une
  // maille adaptative (B13) l'étiquette varierait d'une page à l'autre et le contrôle
  // lui-même paraîtrait instable.
  mailles: 'Répartition',
}
