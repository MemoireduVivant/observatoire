// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LES DEUX MOTIFS DU CLIQUET D'UNITÉ DE HAUTEUR — story 28-1.5, partagés depuis 28-3.5.
 *
 * ⛔ **Ils vivent ici parce que DEUX cliquets les emploient désormais**, et qu'une copie de
 * motif est la façon la plus discrète de perdre une garde : la première version, plus faible,
 * resterait verte pendant que la seconde mord — ou l'inverse, et personne ne saurait laquelle
 * fait foi. Même raison que le module `stripComments` de ce dossier, dont l'inlining avait rendu
 * six gardiens aveugles (INV-003).
 *
 * ⚠️ **Ne pas les affaiblir.** Chaque caractère y répond à une régression mesurée :
 *
 * `MOTIF_VH_NU` — `/(?<![dsl])vh\b/`, PAS `/\[\d+vh\]/`. Deux exigences opposées se rencontrent
 * ici, et la première version n'en tenait qu'une :
 *   - il ne doit PAS mordre sur `dvh]`/`svh]`/`lvh]`, sinon le test échoue sur le correctif
 *     lui-même — le piège que `/vh\]/` (le motif de `Sidebar.test.tsx`) déclenche ;
 *   - il doit mordre sur TOUTE réintroduction. Or `/\[\d+vh\]/` exige un chiffre collé au
 *     crochet ouvrant : mesuré, il laisse passer `max-h-[90.5vh]`, `h-[calc(100vh-4rem)]`,
 *     `h-[min(90vh,600px)]`, `h-[clamp(300px,90vh,800px)]` et `[height:90vh]`, c'est-à-dire les
 *     formes par lesquelles la régression reviendrait réellement.
 * Le lookbehind `(?<![dsl])` sépare les deux : il exclut les unités dynamiques par leur PRÉFIXE,
 * pas par la forme de ce qui précède. `max-w-[90vw]` reste hors d'atteinte (`vw`).
 *
 * `MOTIF_H_SCREEN` — `h-screen` compile en `height: 100vh` : même bug, invisible à tout motif
 * `vh` littéral.
 */

/** Toute unité de viewport HISTORIQUE (`vh` nu), à l'exclusion de `dvh` / `svh` / `lvh`. */
export const MOTIF_VH_NU = /(?<![dsl])vh\b/

/** `h-screen` / `min-h-screen` / `max-h-screen` — `100vh` déguisé en utilitaire. */
export const MOTIF_H_SCREEN = /(^|[^a-z-])(min-|max-)?h-screen\b/ // viewport-exempt: ce littéral EST le motif d'une garde, pas une hauteur rendue

/**
 * Classes ET styles inline d'un élément et de TOUTE sa descendance.
 *
 * ⚠️ Lire la seule `className` de la racine ne verrait ni un `vh` réintroduit plus bas dans
 * l'arbre (c'est précisément là que 14-9 avait dû poser un `min-h-0`), ni un style inline —
 * idiome déjà pratiqué dans le dépôt (`global-error.tsx:36`, `embed/layout.tsx:14` portent
 * `minHeight: '100vh'`).
 */
export function classesEtStyles(racine: Element): string {
  return [racine, ...Array.from(racine.querySelectorAll('*'))]
    .map((el) => `${el.getAttribute('class') ?? ''} ${el.getAttribute('style') ?? ''}`)
    .join(' ')
}
