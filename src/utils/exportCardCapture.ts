// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import type { ChartActionsHost } from '@/lib/chart-actions/chartActionsHost'
import { exportCaptureFilter } from './exportCaptureFilter'

/**
 * CHEMIN UNIQUE de capture PNG d'une carte graphique (Epic 19, story 19-10, ADR-19-11). Partagé par
 * les DEUX mondes (territoire menu/batch + fiche) — « improve-once-benefit-both ». Capture TOUJOURS
 * le **DOM LIVE déjà peint** (`toPng(liveChartNode)`), jamais un arbre Nivo re-monté off-screen :
 * c'est la suppression du re-render fiche off-screen (ex-util de capture fiche dédié) qui ferme le bug #3
 * (graphe vide).
 *
 * ⚠️ **Contrepartie du live** : le conteneur du chart héberge aussi l'infobulle Nivo, qu'un survol
 * laisse ouverte pendant l'export. La capture doit donc TOUJOURS passer `filter: exportCaptureFilter`
 * (`exportCaptureFilter.ts`, prédicat partagé avec le chemin PDF d'`exportUtils`) — sans lui,
 * l'infobulle du dernier point survolé se retrouve peinte dans le PNG.
 *
 * ⚠️ ZÉRO `useAppStore` (AC12) : le basculement de mode passe par `host.setRenderMode` (Contexte de
 * rendu, ADR-19-02). Territoire = setter store derrière le host (pont `ChartRenderStoreBridge`) ;
 * fiche = setter de Provider éphémère `export-capture` ; batch territoire = no-op (le lot pilote le
 * mode globalement, hors de cet util).
 */

export interface CaptureChartOptions {
  /** Largeur de la carte d'export (px) — défaut 1200 (× pixelRatio = largeur PNG). */
  width?: number
  pixelRatio?: number
}

const DEFAULT_WIDTH = 1200
const DEFAULT_PIXEL_RATIO = 2

async function waitTwoFrames(): Promise<void> {
  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
}

async function waitForImage(img: HTMLImageElement): Promise<void> {
  if (img.complete && img.naturalWidth > 0) return
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('chart image load failed'))
  })
}

export interface OffscreenRenderOptions {
  /** Largeur du conteneur off-screen (px). */
  width: number
  pixelRatio?: number
  backgroundColor?: string
}

/**
 * Primitive STORE-AGNOSTIQUE de capture (story 19-4, AC10) : monte un arbre React off-screen
 * (`position:absolute; left:-99999px`), attend deux frames (+ chargement d'une `<img>` interne
 * éventuelle), capture le 1ᵉʳ nœud en PNG via `html-to-image`, puis nettoie (`finally`). Aucune
 * lecture de store, aucun mode global — le mode de rendu appartient à l'ARBRE passé. Réutilisée par
 * `captureChartWithExportCard` (qui y enveloppe le `<ChartExportCard>` méta-driven autour de l'`<img>`
 * du DOM live).
 */
export async function renderTreeOffscreenToPng(
  tree: React.ReactElement,
  opts: OffscreenRenderOptions,
): Promise<string> {
  const { toPng } = await import('html-to-image')
  const { createRoot } = await import('react-dom/client')
  const { flushSync } = await import('react-dom')

  const pixelRatio = opts.pixelRatio ?? DEFAULT_PIXEL_RATIO
  const backgroundColor = opts.backgroundColor ?? '#ffffff'

  const staging = document.createElement('div')
  staging.setAttribute('data-export-staging', '')
  staging.style.cssText = `position: absolute; left: -99999px; top: 0; width: ${opts.width}px;`
  document.body.appendChild(staging)

  let root: ReturnType<typeof createRoot> | null = null

  try {
    root = createRoot(staging)
    // `flushSync` : commit SYNCHRONE de l'arbre. Un `root.render` nu passe par la file du scheduler
    // React, que `setRenderMode('export-capture')` vient de remplir (re-rendu de tous les graphiques
    // de la page) : la carte n'était parfois pas commitée au bout des deux frames, d'où l'erreur
    // intermittente « offscreen tree did not render » (biodiv-pne, 2026-10-14).
    const mountedRoot = root
    flushSync(() => mountedRoot.render(tree))

    await waitTwoFrames()

    const cardNode = staging.firstElementChild as HTMLElement | null
    if (!cardNode) {
      throw new Error('offscreen tree did not render')
    }
    const img = cardNode.querySelector('img')
    if (img) await waitForImage(img)
    await waitTwoFrames()

    return await toPng(cardNode, { pixelRatio, backgroundColor })
  } finally {
    if (root) root.unmount()
    if (staging.parentNode) {
      staging.parentNode.removeChild(staging)
    }
  }
}

/**
 * Capture un graphique LIVE en PNG via le wrapping `ChartExportCard` méta-driven (Epic 19, 19-10).
 *
 * Pipeline :
 *   1. `host.setRenderMode('export-capture')` (Contexte, ADR-19-02) + attente 2 frames → le graphe
 *      on-page se re-peint en mode capture (marges export). PAS de re-mount off-screen (bug #3).
 *   2. `toPng(liveChartNode)` du DOM live déjà peint → dataURL du chart brut.
 *   3. `<ChartExportCard meta={host.getExportCardMeta(chartId)}><img/></ChartExportCard>` off-screen → PNG final.
 *   4. `finally` : `host.setRenderMode('dashboard')`.
 */
export async function captureChartWithExportCard(
  liveChartNode: HTMLElement,
  host: ChartActionsHost,
  chartId: string,
  options?: CaptureChartOptions,
): Promise<string> {
  const { toPng } = await import('html-to-image')
  const { default: ChartExportCard } = await import('@/components/export/ChartExportCard')

  const width = options?.width ?? DEFAULT_WIDTH
  const pixelRatio = options?.pixelRatio ?? DEFAULT_PIXEL_RATIO

  // Bascule de mode via le Contexte (host) — JAMAIS le store directement (AC12). No-op côté batch
  // territoire (le lot pilote le mode) et inoffensif là où le Contexte n'existe pas (tables sans Nivo).
  host.setRenderMode('export-capture')
  await waitTwoFrames()

  try {
    // 1. Capture le graphique brut (DOM LIVE déjà peint) en dataURL — chemin unique des deux mondes.
    // `filter` : capturer du live implique de capturer ce que le survol y a laissé — l'infobulle
    // Nivo est rendue DANS le conteneur du chart. Prédicat PARTAGÉ avec le chemin PDF
    // (`exportUtils`), jamais ré-inliné ici (cf. en-tête de `exportCaptureFilter`).
    const chartDataUrl = await toPng(liveChartNode, { pixelRatio, filter: exportCaptureFilter })

    // 2. Re-wrap off-screen `<ChartExportCard meta><img/></ChartExportCard>` → PNG final.
    const tree = React.createElement(
      ChartExportCard,
      { meta: host.getExportCardMeta(chartId), width },
      React.createElement('img', {
        src: chartDataUrl,
        alt: '',
        style: { display: 'block', width: '100%', height: 'auto' },
      }),
    )

    return await renderTreeOffscreenToPng(tree, { width, pixelRatio, backgroundColor: '#ffffff' })
  } finally {
    host.setRenderMode('dashboard')
  }
}
