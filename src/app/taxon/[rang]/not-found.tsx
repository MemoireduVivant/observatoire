// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-e2e-reprise-4-faux-404` : frontière 404 du segment parent.
 *
 * Le layout `[id]/layout.tsx` lève `notFound()` sur un rang hors whitelist ou un `cd_ref` mal
 * formé, AVANT le streaming de `loading.tsx`. Next rattrape un `notFound()` de layout avec le
 * `not-found.tsx` du parent : celui-ci, qui rend la même page brandée « Taxon introuvable ».
 */
export { default } from './[id]/not-found'
