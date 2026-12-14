// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useMediaQuery } from './useMediaQuery'
import { MOBILE_QUERY, WIDE_LAYOUT_QUERY } from '@/lib/responsive/breakpoints'

/** Les trois — et seulement trois — gabarits du produit (Epic 28, R1). */
export type Gabarit = 'petit' | 'moyen' | 'large'

/**
 * Le gabarit courant, **tri-état**.
 *
 * Rend `null` tant qu'un des deux médias est indéterminé (SSR + premier rendu client,
 * avant que l'effet de `useMediaQuery` n'ait lu `matchMedia`).
 *
 * ⚠️ **Le `null` n'est pas une commodité, c'est ce qui empêche un double montage de la
 * carte MapLibre.** Un défaut tranché (`'moyen'`, `'petit'`…) monterait la variante
 * étroite au premier rendu puis **remonterait** la variante large après hydratation sur
 * desktop : deux montages au lieu d'un, la régression corrigée par
 * `backlog-perf-accueil-payload` (F5). Tout appelant qui MONTE quelque chose de coûteux
 * doit donc tester `=== 'large'` / `=== 'petit'`, jamais une valeur par défaut.
 * Explication longue dans la docstring de `useMediaQuery`.
 *
 * ⛔ **Ne pas réimplémenter `matchMedia` ici.** Deux appels à `useMediaQuery` suffisent :
 * ils héritent du nettoyage d'écouteurs déjà testé, et les deux médias ne peuvent jamais
 * être vrais ensemble (639 < 1024).
 */
export function useGabarit(): Gabarit | null {
  const petit = useMediaQuery(MOBILE_QUERY)
  const large = useMediaQuery(WIDE_LAYOUT_QUERY)

  if (petit === null || large === null) return null
  return petit ? 'petit' : large ? 'large' : 'moyen'
}
