// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Contexte React du `ChartActionsHost` (Epic 19, ADR-19-11). Transporte une INSTANCE déjà
 * construite par la surface (territoire ou fiche) — exactement comme un port : le Contexte ne
 * porte AUCUNE logique (AC5). La stabilité de l'instance est gérée par le call-site (19-10).
 *
 * `useChartActionsHost()` THROW hors Provider (faille mécanique explicite, parité du contrat
 * `useFicheStore` — pas de fallback silencieux). Garde-fou 19-9 : aucun composant ne consomme
 * encore ce hook (branchement = 19-10).
 *
 * @see ./chartActionsHost.ts · ADR-19-11
 */
import { createContext, useContext } from 'react'
import type { ChartActionsHost } from './chartActionsHost'

const ChartActionsHostContext = createContext<ChartActionsHost | null>(null)

/** Provider du host (ré-export du `.Provider`) — la surface y injecte son instance. */
export const ChartActionsHostProvider = ChartActionsHostContext.Provider

/**
 * Lit le `ChartActionsHost` courant. THROW hors Provider (message explicite) — un composant
 * partagé qui en a besoin DOIT être monté sous un `ChartActionsHostProvider`.
 */
export function useChartActionsHost(): ChartActionsHost {
  const host = useContext(ChartActionsHostContext)
  if (!host) {
    throw new Error('useChartActionsHost doit être utilisé sous un ChartActionsHostProvider')
  }
  return host
}
