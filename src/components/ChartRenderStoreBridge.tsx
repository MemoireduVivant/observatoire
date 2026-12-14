// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useMemo, type ReactNode } from 'react'
import { useAppStore } from '@/store/useAppStore'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

/**
 * Pont store→mode TERRITOIRE-LAND (story 19-6, AC13 / ADR-19-02). Lit `chartRenderMode` du
 * singleton territoire `useAppStore` et l'expose par CONTEXTE aux graphiques `dashboards/*`
 * capturables LIVE (montés sous `ZoneDashboards`). Remplace le repli hybride retiré de
 * `ChartRenderContext` (qui doit rester PUR, AC12) sans régresser la capture PNG/PDF territoire :
 * quand `exportUtils`/`exportCardCapture` flippent `setChartRenderMode('export-capture')` sur le
 * store, ce pont re-rend et propage le mode aux graphiques on-page (marges `export-capture`).
 *
 * ⚠️ Ne fait que LIRE le mode — JAMAIS `setChartRenderMode`/`toPng`/capture (garde #4 anti-fork
 * préservée, AC21). C'est un composant territoire-land (il PEUT importer `useAppStore`), placé en
 * `src/components/` — JAMAIS dans `ChartRenderContext.tsx` ni un module `src/lib/charts/` transverse.
 */
export default function ChartRenderStoreBridge({ children }: { children: ReactNode }) {
  const mode = useAppStore((s) => s.chartRenderMode)
  const value = useMemo(() => ({ mode }), [mode])
  return <ChartRenderProvider value={value}>{children}</ChartRenderProvider>
}
