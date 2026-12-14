// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les DEUX seuils du produit, et rien d'autre (story 28-1.4, règle R1 de l'Epic 28).
 *
 * Le produit n'a que **trois gabarits** : `petit` (≤ 639), `moyen` (640-1023) et
 * `large` (≥ 1024). Ils naissent de deux seuils, déclarés ici **une seule fois**.
 *
 * ⚠️ Ces deux nombres sont les défauts Tailwind `sm` et `lg`, et ils ne sont déclarés
 * NULLE PART ailleurs : `src/styles/globals.css` n'a aucun `--breakpoint-*` dans son
 * `@theme`, donc `sm:` et `lg:` y valent 640 et 1024 par défaut de framework. Poser un
 * `--breakpoint-*` dans le CSS créerait une seconde vérité qui divergerait en silence de
 * ce fichier — c'est ce que le 5ᵉ rideau de `gabaritsCablage.test.ts` interdit.
 *
 * ⛔ **Ne pas ajouter de valeur pour le gabarit moyen.** Il n'a pas de seuil à lui : il
 * EST l'intervalle entre les deux autres. Un `MOYEN_MIN = 640` inviterait le prochain à
 * écrire une media query dessus, c'est-à-dire à fabriquer le quatrième gabarit que R1
 * refuse. Ce qui semble manquer au gabarit moyen se règle par la MESURE
 * (`MobileScrollContainer`), jamais par un seuil de plus.
 */

/** Dernier pixel du gabarit `petit`. Égal au défaut Tailwind `sm` moins un. */
export const PETIT_MAX = 639

/** Premier pixel du gabarit `large`. Égal au défaut Tailwind `lg`. */
export const LARGE_MIN = 1024

/** Média du gabarit `petit` — le seul que `useIsMobile` interroge. */
export const MOBILE_QUERY = `(max-width: ${PETIT_MAX}px)`

/** Média du gabarit `large` — celui qui gouverne le layout des deux accueils. */
export const WIDE_LAYOUT_QUERY = `(min-width: ${LARGE_MIN}px)`
