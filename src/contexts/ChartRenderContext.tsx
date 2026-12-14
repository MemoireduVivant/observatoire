// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext } from 'react'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'

export type { ChartRenderMode, NivoMargin }

export type ChartRenderContextValue = {
  mode: ChartRenderMode
}

const ChartRenderContext = createContext<ChartRenderContextValue>({ mode: 'dashboard' })
export const ChartRenderProvider = ChartRenderContext.Provider

/**
 * Canal de contexte PUR du mode de rendu (story 19-6, AC12 — clôture du couplage fantôme
 * `ChartRenderContext → useAppStore`). `useChartRenderMode()` ne lit QUE le contexte : défaut
 * `{ mode: 'dashboard' }` hors Provider. Les deux mondes alimentent désormais le mode par un
 * PROVIDER (ADR-19-02, « le mode appartient à l'arbre ») :
 *  - territoire : `<ChartRenderStoreBridge>` (territoire-land, lit `useAppStore.chartRenderMode`)
 *    enveloppe `ZoneDashboards` ⇒ la capture live bascule en `export-capture` via ce pont ;
 *  - fiche : Provider de mode local `export-capture` enveloppant la grille (story 19-10) ;
 *  - plein écran : `<ChartRenderProvider mode="export-fullscreen">` local de `ChartFullscreenDialog`.
 *
 * Le repli hybride `?? { mode: storeMode }` (et son import `useAppStore`) a été RETIRÉ ici : ce
 * module transverse reste pur (aucune dépendance store/serveur). Voir story 19-6 § A.
 */
export function useChartRenderMode(): ChartRenderContextValue {
  return useContext(ChartRenderContext)
}
