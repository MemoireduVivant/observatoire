// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tags de cache `unstable_cache` partagés entre la route productrice et les
 * points d'invalidation (`revalidateTag`). Centralisés ici pour éviter les
 * littéraux dupliqués (route 10-5 ↔ route admin de purge).
 */

/** Cache serveur du catalogue d'espèces global (`/api/especes/catalogue`). */
export const CATALOGUE_CACHE_TAG = 'especes-catalogue'
