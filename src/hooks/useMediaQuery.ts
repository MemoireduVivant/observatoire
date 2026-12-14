// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useEffect } from 'react'

/**
 * Hook `matchMedia` **tri-état**, SSR-safe.
 *
 * Retourne :
 *   - `null`  → indéterminé (SSR + premier rendu client, avant que l'effet ne lise
 *               `matchMedia`). L'appelant NE DOIT PAS trancher tant que la valeur est
 *               `null` — c'est ce qui évite un montage prématuré du mauvais côté.
 *   - `true`  → le média correspond
 *   - `false` → le média ne correspond pas
 *
 * ⚠️ Pourquoi tri-état plutôt qu'un simple `boolean` défaut `false` (cf. `useIsMobile`) :
 * quand la valeur pilote le **montage conditionnel d'un composant lourd** (ex. la carte
 * MapLibre de l'accueil, story backlog-perf-accueil-payload F5), un défaut `false` ferait
 * monter la variante « étroite » au premier rendu puis **remonter** vers la variante
 * « large » après hydratation sur desktop — soit deux montages successifs, exactement la
 * régression que F5 corrige. En restant `null` jusqu'à l'effet, on ne monte la carte
 * qu'une seule fois, du bon côté. Pour un usage purement cosmétique (pas de remount
 * coûteux), `useIsMobile` (défaut `false`) reste suffisant.
 */
export function useMediaQuery(query: string): boolean | null {
  const [matches, setMatches] = useState<boolean | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return

    const mql = window.matchMedia(query)
    setMatches(mql.matches)

    const handler = (e: MediaQueryListEvent) => {
      setMatches(e.matches)
    }

    mql.addEventListener('change', handler)
    return () => mql.removeEventListener('change', handler)
  }, [query])

  return matches
}
