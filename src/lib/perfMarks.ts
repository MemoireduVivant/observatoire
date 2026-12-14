// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Marqueurs de performance APPLICATIFS — story `backlog-perf-harnais-visiteur` (B1).
 *
 * Trois des cinq métriques produit du cadrage §6 n'avaient **aucun capteur**, et la
 * quatrième était un proxy qui majore sans borne : `first_chart_ms` date le premier
 * `.modern-card svg`, alors que le titre du taxon et le bandeau de chiffres clés
 * s'affichent avant lui. Ce module pose les trois capteurs manquants, dans la page,
 * là où la vérité se trouve.
 *
 * ⛔ **CES MARQUES NE SORTENT JAMAIS DE LA PAGE** (décision D4), et deux raisons
 * suffisent chacune à elle seule.
 *   1. `track()` est gardé par INV-006 : son `target`/`meta` est un vocabulaire FERMÉ
 *      (clé de filtre, `cd_ref`, chemin normalisé, type de partage), et l'ancre-test
 *      `noPiiInTrackPayload.test.ts` exige un littéral ou un identifiant whitelisté.
 *      Un `meta: { ms: durée }` la ferait rougir.
 *   2. Sur le fond, une mesure de recette n'a rien à faire dans la table d'audience
 *      d'un tenant, qui n'a **aucune purge** et **aucune limite de débit**.
 * ⇒ Le harnais les LIT par `performance.getEntriesByName`, et personne d'autre.
 *
 * ⛔ **LES NOMS SONT UN CONTRAT À DEUX FOYERS** (décision D5) : ce module les pose,
 * `scripts/diag/fiche.mjs` déclare ceux qu'il attend. Sans garde, la panne est
 * parfaitement muette — un marqueur renommé ici fait lire `null` au harnais, la
 * cellule reste valide, la métrique disparaît du relevé, et rien ne rougit. La garde
 * est `src/lib/__tests__/perfMarksDeuxFoyers.test.ts`, et elle est STATIQUE : aucun
 * test de rendu ne peut voir un nom qui ne correspond plus.
 *
 * ⛔ **Module PUR : ni `pool`, ni import serveur, ni React.** Ses consommateurs sont
 * des Client Components. Même discipline que `betaFlags.ts` face à `betaFeatures.ts`,
 * ou `appModeCore.ts` face à `appMode.ts`.
 */

/**
 * L'instrumentation est-elle EMBARQUÉE dans ce build ?
 *
 * ⛔ **Sa raison d'être est de séparer DEUX `null` qui ne veulent pas dire la même
 * chose** — la faute exacte que `finish_source` existe pour empêcher côté harnais.
 * Un marqueur absent peut signifier « la page ne l'instrumente pas » (build antérieur
 * à B1, marqueur retiré) ou « il n'a jamais été atteint » (la carte n'est pas montée
 * parce que le viewport ne l'a pas amenée dans le champ : `MontageAuDefilement` la
 * monte sur `IntersectionObserver`, et le harnais ne défile pas). Les deux rendent
 * `null` ; le premier invalide la lecture, le second EST la lecture.
 *
 * Posé dès le montage de la racine de fiche, inconditionnellement.
 */
export const MARQUE_ARMES = 'obs:marqueurs-armes'

/**
 * **Métrique 2 — premier contenu lisible** (cible < 1,5 s, plancher 3 s).
 *
 * Posé au rendu du bandeau de chiffres clés, qui est le premier contenu de DONNÉES de
 * la fiche. ⚠️ Pas au premier rendu React : toute la fiche est rendue en
 * `dynamic({ ssr: false })`, le premier rendu est un squelette, puis un écran de
 * chargement bloquant — un marqueur posé là daterait le squelette.
 */
export const MARQUE_PREMIER_CONTENU = 'obs:premier-contenu'

/**
 * **Métrique 3 — première carte utilisable** (cible < 4 s, plancher 8 s).
 *
 * ⛔ **Ce n'est PAS l'événement `load` de MapLibre**, et la raison est mesurable :
 * `load` dit que le style est analysé et que les ressources du style sont chargées, il
 * ne dit RIEN de la couche de données. Sur cette fiche, entre `load` et la peinture des
 * points (ou des mailles depuis B10) il reste l'appel `/points` ou `/mailles`, son
 * décodage, `addSource`, `addLayer` et un cycle de rendu. Dater `load` mesurerait le
 * fond de carte et le publierait comme « la carte est utilisable ».
 * ⇒ Posé au premier `idle` POSTÉRIEUR à la pose d'une couche de données.
 */
export const MARQUE_CARTE_UTILISABLE = 'obs:carte-utilisable'

/**
 * **Métrique 4 — page stable** (cible < 8 s, plancher 14 s).
 *
 * ⚠️ **Cette métrique n'existait pas : elle est CONSTRUITE, et sa définition est ici.**
 *
 * *Page stable* = l'écran de chargement bloquant est retiré **et** tout chargement
 * différé que la surface SAIT déclarer est retombé. Ce qu'elle recouvre : le fetch
 * principal de la fiche, et — côté taxon supra seulement — les cubes différés
 * (statuts, structure, journalier) pilotés par `cubeLoading`.
 *
 * ⛔ **Ce qu'elle IGNORE, et l'asymétrie est NOMMÉE plutôt que masquée** (AC13) : côté
 * ESPÈCE, le fetch différé du journalier (16-1 / 16-7) n'expose **aucun drapeau** —
 * `useFicheEspeceData` le range dans `state.journalier` sans jamais publier un
 * « en cours ». La stabilité espèce ne le couvre donc pas. ⛔ Ne PAS « harmoniser » en
 * fabriquant un faux drapeau côté espèce ni en composant un prédicat qui aurait l'air
 * symétrique : les deux surfaces ne mesurent pas la même chose, et une composition
 * symétrique le cacherait au lieu de le dire. C'est pourquoi chaque site déclare sa
 * COUVERTURE (`CouverturePageStable`), publiée à côté du chiffre.
 *
 * ⚠️ Elle ne prétend pas non plus à la stabilité VISUELLE (aucun décalage de mise en
 * page) : ce serait une autre mesure, avec un autre capteur.
 */
export const MARQUE_PAGE_STABLE = 'obs:page-stable'

/**
 * Ce que la stabilité couvre, sur la surface qui la déclare. Publié tel quel dans la
 * cellule de mesure — le harnais ne l'interprète pas, il le transcrit.
 */
export type CouverturePageStable =
  /** Taxon supra : fetch principal + cubes différés (statuts / structure / journalier). */
  | 'loading+cubeLoading'
  /** Espèce : fetch principal SEUL — le journalier différé n'a aucun drapeau (cf. ⛔ ci-dessus). */
  | 'loading'

/**
 * Les trois marqueurs de métrique, dans l'ordre du cadrage §6. ⛔ `MARQUE_ARMES` n'en
 * fait pas partie : il n'est pas une métrique, il est le témoin qui permet de LIRE
 * l'absence des trois autres.
 */
export const MARQUES_METRIQUES = [
  MARQUE_PREMIER_CONTENU,
  MARQUE_CARTE_UTILISABLE,
  MARQUE_PAGE_STABLE,
] as const

/** Tout ce que la page peut poser — c'est CE tableau que la garde à deux foyers compare. */
export const MARQUES_FICHE = [MARQUE_ARMES, ...MARQUES_METRIQUES] as const

export type MarqueFiche = (typeof MARQUES_FICHE)[number]

/**
 * Pose une marque, **au plus une fois par chargement de page**.
 *
 * ⛔ **Trois no-op, et chacun a coûté quelque chose ailleurs dans ce dépôt** (AC11) :
 *   1. `typeof window === 'undefined'` — les composants porteurs sont des Client
 *      Components, dont le corps s'exécute AUSSI au rendu serveur. Sans ce garde, un
 *      `performance` absent ferait échouer le rendu de la route entière.
 *   2. `typeof performance?.mark !== 'function'` — l'API User Timing n'est pas
 *      universelle (elle manque en jsdom sans polyfill, et sur de vieux moteurs).
 *   3. le `try/catch` — `performance.mark` REFUSE un nom qui collisionne avec un
 *      attribut de `PerformanceTiming` et jette un `SyntaxError`. Nos noms sont
 *      préfixés `obs:` et n'entrent pas dans ce cas, mais une mesure de recette n'a
 *      pas le droit de casser une page publique pour se poser.
 *
 * ⚠️ « Au plus une fois » se vérifie dans le TAMPON du navigateur, jamais dans une
 * variable de module : un `Set` de module survivrait à une navigation douce alors que
 * le tampon `performance`, lui, est remis à zéro à chaque document — et la métrique
 * doit dater le document courant, pas le premier de la session.
 */
export function marquerUneFois(nom: string, detail?: unknown): void {
  if (typeof window === 'undefined') return
  try {
    if (typeof performance?.mark !== 'function') return
    if (typeof performance.getEntriesByName === 'function' && performance.getEntriesByName(nom, 'mark').length > 0) return
    performance.mark(nom, detail === undefined ? undefined : { detail })
  } catch {
    /* Une mesure de recette ne casse jamais une page publique. */
  }
}
