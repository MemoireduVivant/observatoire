// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { avecPreviewFetch } from '@/lib/previewFetch'

/**
 * Helper interne factorisant fetch + status check + JSON parse.
 * Préfixe `_` = privé à src/lib/data/.
 *
 * Exception transitoire R5 Option B : importé par src/utils/csvLoader.ts
 * pour la durée de la migration (csvLoader.ts deviendra src/lib/data/territoires.ts
 * post-v0.1.0, cf. backlog-r5-extraction-couche-donnees.md AC8).
 *
 * ⚠️ **Point de passage n°1 du preview côté données** (story BAS-2, AC4) : ces deux fonctions
 * couvrent à elles seules ~27 URL (`csvLoader.ts` 16 loaders, `data/share.ts` 6,
 * `data/choropleth.ts` 4, `data/home.ts` 1). C'est le meilleur rapport du lot, et c'est aussi
 * pourquoi une régression ici serait large : sans preview publié, `avecPreviewFetch` rend
 * l'URL **byte-identique** (AC10, prouvé par `fetchApi.preview.test.ts`).
 */
export async function fetchApi<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(avecPreviewFetch(path), signal ? { signal } : undefined)
  if (!response.ok) {
    let body = ''
    try { body = await response.text() } catch (_) {}
    throw new Error(`Erreur API ${path}: ${response.status} — ${body}`)
  }
  return response.json()
}

/**
 * Helper — `fetch(url, { signal })` minimal qui retourne la `Response` brute.
 * Utilisé par les loaders qui doivent pass-through le payload (binaire GPKG)
 * ou implémenter leur propre stratégie silent-null sur `!ok` (cf. share.ts).
 */
export function fetchSilent(url: string, signal?: AbortSignal): Promise<Response> {
  return fetch(avecPreviewFetch(url), signal ? { signal } : undefined)
}
