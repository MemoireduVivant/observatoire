// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La vue sur laquelle s'ouvre toute carte, avant de se recadrer sur ses données. Story
 * `backlog-cartes-vue-initiale-neutre`.
 *
 * La France métropolitaine entière : la vue d'aucune instance en particulier. Une carte qui
 * s'ouvrait sur un territoire écrit en dur (la Picardie, Lille : reliques d'une instance)
 * montrait ce territoire à toutes les instances, et pour toujours quand ses données étaient vides.
 *
 * ⛔ Aucun centre de carte écrit en chiffres ailleurs dans `src/` (garde `vueInitialeCablage.test.ts`).
 */
export const VUE_INITIALE_NEUTRE: { readonly center: [number, number]; readonly zoom: number } = {
  center: [2.5, 46.8],
  zoom: 5,
}
