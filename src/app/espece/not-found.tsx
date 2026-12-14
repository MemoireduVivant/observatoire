// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-e2e-reprise-4-faux-404` : frontière 404 du segment parent.
 *
 * Le layout `[cd_ref]/layout.tsx` lève `notFound()` sur un identifiant mal formé, AVANT le
 * streaming de `loading.tsx`. Next ne rattrape pas un `notFound()` de layout avec le
 * `not-found.tsx` du même segment, mais avec celui du parent : celui-ci. Il rend la même page
 * brandée « Espèce introuvable » que la page elle-même (cd_ref bien formé mais inconnu).
 */
export { default } from './[cd_ref]/not-found'
