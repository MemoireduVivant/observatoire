// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `spec-export-png-sans-infobulle` — garde du chemin de capture PRINCIPAL.
 *
 * ⚠️ Pourquoi ce fichier existe : `exportChartsAsPNG.test.ts` **mocke entièrement**
 * `exportCardCapture`, si bien qu'aucun test ne prouvait que `captureChartWithExportCard` passe le
 * filtre. Or c'est LE chemin du PNG par carte (menu) et du ZIP wrappé — celui du bug d'origine.
 * Retirer `filter:` de sa ligne laissait toute la suite verte et ramenait l'infobulle dans le PNG :
 * exactement la régression silencieuse que le module prétend empêcher.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('html-to-image', () => ({
  toPng: vi.fn(async () => 'data:image/png;base64,mocked'),
}))

vi.mock('@/components/export/ChartExportCard', () => ({
  default: ({ children }: { children?: unknown }) => children ?? null,
}))

import { toPng } from 'html-to-image'
import { captureChartWithExportCard } from '../exportCardCapture'
import { EXPORT_EXCLUDE_ATTR, exportCaptureFilter } from '../exportCaptureFilter'
import type { ChartActionsHost } from '@/lib/chart-actions/chartActionsHost'

function fakeHost(): ChartActionsHost {
  return {
    setRenderMode: vi.fn(),
    getExportCardMeta: vi.fn(() => ({ title: 'Phénologie' })),
  } as unknown as ChartActionsHost
}

describe('captureChartWithExportCard — filtrage des infobulles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it("passe le filtre d'exclusion à la capture du DOM LIVE", async () => {
    const node = document.createElement('div')
    document.body.appendChild(node)

    await captureChartWithExportCard(node, fakeHost(), 'phenologie')

    // 1ᵉʳ appel = capture du chart live. (Le 2ᵉ, off-screen, est hors périmètre : arbre monté à
    // neuf, aucune infobulle possible — cf. `Never` de la spec.)
    const [target, options] = vi.mocked(toPng).mock.calls[0]
    expect(target).toBe(node)
    expect(options?.filter).toBe(exportCaptureFilter)
  })

  it("le filtre transmis écarte réellement l'infobulle et conserve le graphique", async () => {
    // Assertion COMPORTEMENTALE : elle survit à un renommage du prédicat, et tombe si un jour on
    // rebranche un `filter` inerte (`() => true`) au lieu du prédicat partagé.
    const node = document.createElement('div')
    document.body.appendChild(node)

    await captureChartWithExportCard(node, fakeHost(), 'phenologie')
    const filter = vi.mocked(toPng).mock.calls[0][1]?.filter
    expect(filter).toBeTypeOf('function')

    const tooltip = document.createElement('div')
    tooltip.setAttribute(EXPORT_EXCLUDE_ATTR, '')
    expect(filter!(tooltip)).toBe(false)

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as unknown as HTMLElement
    expect(filter!(svg)).toBe(true)
  })

  it("ne filtre PAS la capture off-screen de la carte d'export (arbre monté à neuf)", async () => {
    const node = document.createElement('div')
    document.body.appendChild(node)

    await captureChartWithExportCard(node, fakeHost(), 'phenologie')

    // Verrou du `Never` de la spec : y ajouter un filtre serait du bruit, et surtout le signe
    // qu'on a confondu les deux étapes du pipeline.
    // ⚠️ On exige d'ABORD que le 2ᵉ appel existe : sans cette ligne, un pipeline réduit à une seule
    // capture rendrait `calls[1]` undefined et l'assertion `not.toHaveProperty` passerait à vide.
    expect(vi.mocked(toPng).mock.calls).toHaveLength(2)
    const offscreenCall = vi.mocked(toPng).mock.calls[1]
    expect(offscreenCall[1]).not.toHaveProperty('filter')
  })
})

describe('captureChartWithExportCard — rendu off-screen sous charge', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it("monte la carte d'export même quand React n'a pas rendu avant les deux frames", async () => {
    // Erreur intermittente reproduite en production (biodiv-pne, 2026-10-14) : « offscreen tree
    // did not render ». `setRenderMode('export-capture')` re-rend tous les graphiques de la page ;
    // la file du scheduler React est pleine et le `root.render` de la carte d'export n'est pas
    // commité au bout des deux `requestAnimationFrame`. Des frames immédiates simulent ce retard.
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0)
      return 0
    })
    try {
      const node = document.createElement('div')
      document.body.appendChild(node)

      await expect(captureChartWithExportCard(node, fakeHost(), 'phenologie')).resolves.toBe(
        'data:image/png;base64,mocked',
      )
      expect(vi.mocked(toPng).mock.calls).toHaveLength(2)
    } finally {
      raf.mockRestore()
    }
  })
})
