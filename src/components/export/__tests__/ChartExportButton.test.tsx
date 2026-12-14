// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React, { createRef } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ChartExportButton from '../ChartExportButton'
import { ChartActionsHostProvider } from '@/lib/chart-actions/ChartActionsHostContext'
import type { ChartActionsHost, ChartExportCardMeta } from '@/lib/chart-actions/chartActionsHost'
import type { ChartCapability } from '@/lib/charts/ChartHost'
import { nomFichierPng } from '@/lib/chart-actions/nomFichierPng'

const mockCaptureWithCard = vi.fn().mockResolvedValue('data:image/png;base64,wrapped')

vi.mock('@/utils/exportCardCapture', () => ({
  captureChartWithExportCard: (...args: unknown[]) => mockCaptureWithCard(...args),
}))

// Story 19-10 (défork, ADR-19-11) — `ChartExportButton` est *world-agnostic* : il lit son host via
// `useChartActionsHost()` (Contexte), la visibilité passe par `host.isEnabled(cap)`, la capture vise
// le DOM LIVE via `captureChartWithExportCard(liveNode, host, chartKey)`. AUCUN `useAppStore`.

// Reçoit l'ancre cliquée : son `download` est le nom de fichier du PNG.
const mockAnchorClick = vi.fn(function (this: HTMLAnchorElement) {
  return this
})
const originalCreateElement = document.createElement.bind(document)

const DEFAULT_META: ChartExportCardMeta = {
  title: 'Observations annuelles',
  subjectLine: 'Commune : Amiens',
  subjectName: 'Amiens',
  periodSummary: '2010–2024',
  footerLabel: 'Mon Observatoire · Commune : Amiens',
}

/** Host mock conforme à `ChartActionsHost` (socle 19-9). `enabled` = capacités actives. */
function makeHost(enabled: ChartCapability[] = ['png'], over: Partial<ChartActionsHost> = {}): ChartActionsHost {
  return {
    world: 'territoire',
    isEnabled: vi.fn((cap: ChartCapability) => enabled.includes(cap)),
    getExportCardMeta: vi.fn(() => DEFAULT_META),
    setRenderMode: vi.fn(),
    ...over,
  }
}

function renderWithHost(ui: React.ReactElement, host: ChartActionsHost) {
  return render(<ChartActionsHostProvider value={host}>{ui}</ChartActionsHostProvider>)
}

beforeEach(() => {
  mockCaptureWithCard.mockClear()
  mockCaptureWithCard.mockResolvedValue('data:image/png;base64,wrapped')
  mockAnchorClick.mockClear()
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    if (tag === 'a') {
      const a = originalCreateElement('a')
      a.click = mockAnchorClick
      return a
    }
    return originalCreateElement(tag)
  })
})

describe('ChartExportButton (world-agnostic, story 19-10)', () => {
  it('rend le bouton PNG quand isEnabled(png)', () => {
    const ref = createRef<HTMLDivElement>()
    renderWithHost(<ChartExportButton chartRef={ref} chartKey="observationsAnnuelles" />, makeHost(['png']))
    expect(screen.getByText('PNG')).toBeDefined()
  })

  it('ne rend RIEN quand aucune capacité activée (png off, pas de callbacks)', () => {
    const ref = createRef<HTMLDivElement>()
    const { container } = renderWithHost(
      <ChartExportButton chartRef={ref} chartKey="x" />,
      makeHost([]),
    )
    expect(container.innerHTML).toBe('')
  })

  it('clic PNG → captureChartWithExportCard(liveNode, host, chartKey) avec le ref LIVE (pas un re-render)', async () => {
    const host = makeHost(['png'])
    const divEl = document.createElement('div')
    const ref = { current: divEl }
    renderWithHost(<ChartExportButton chartRef={ref} chartKey="observationsAnnuelles" />, host)

    fireEvent.click(screen.getByText('PNG'))

    await waitFor(() => {
      expect(mockCaptureWithCard).toHaveBeenCalledWith(divEl, host, 'observationsAnnuelles')
    })
    // host.getExportCardMeta consommé pour le nom de fichier (filename = title-subjectName).
    expect(host.getExportCardMeta).toHaveBeenCalledWith('observationsAnnuelles')
    expect(mockAnchorClick).toHaveBeenCalled()
    // Story `backlog-export-png-2` (D5) : le nom seul, jamais la ligne « Type : Nom ».
    expect(mockAnchorClick.mock.contexts[0].download).toBe('Observations-annuelles-Amiens.png')
  })

  it('le nom du PNG dit ses filtres : `a.download` vaut `nomFichierPng(meta)` (backlog-export-png-3, AC4)', async () => {
    const meta: ChartExportCardMeta = { ...DEFAULT_META, filenameTokens: ['Mammifères', 'LC', '2000-2020'] }
    const host = makeHost(['png'], { getExportCardMeta: vi.fn(() => meta) })
    renderWithHost(<ChartExportButton chartRef={{ current: document.createElement('div') }} chartKey="observationsAnnuelles" />, host)

    fireEvent.click(screen.getByText('PNG'))

    await waitFor(() => expect(mockAnchorClick).toHaveBeenCalled())
    expect(mockAnchorClick.mock.contexts[0].download).toBe(nomFichierPng(meta))
    expect(mockAnchorClick.mock.contexts[0].download).toBe('Observations-annuelles-Amiens-Mammiferes-LC-2000-2020.png')
  })

  it('chemin d\'erreur : capture rejette → onError(message) appelé (un seul canal)', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onError = vi.fn()
    mockCaptureWithCard.mockRejectedValueOnce(new Error('boom'))
    const divEl = document.createElement('div')
    const ref = { current: divEl }
    renderWithHost(
      <ChartExportButton chartRef={ref} chartKey="observationsAnnuelles" onError={onError} />,
      makeHost(['png']),
    )

    fireEvent.click(screen.getByText('PNG'))

    await waitFor(() => expect(onError).toHaveBeenCalledWith("Erreur lors de l'export du graphique"))
    consoleErrorSpy.mockRestore()
  })

  it('bouton principal Infos (ⓘ) quand isEnabled(info) + onShowInfo ; PNG dans le dropdown', () => {
    const ref = createRef<HTMLDivElement>()
    const onShowInfo = vi.fn()
    renderWithHost(
      <ChartExportButton chartRef={ref} chartKey="x" onShowInfo={onShowInfo} />,
      makeHost(['info', 'png']),
    )
    expect(screen.getByTitle('Informations sur ce graphique')).toBeDefined()
    fireEvent.click(screen.getByTitle('Informations sur ce graphique'))
    expect(onShowInfo).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTitle("Options d'export"))
    expect(screen.getByText('PNG')).toBeDefined()
  })

  it('option Info ABSENTE si isEnabled(info)=false (zéro option morte), même avec onShowInfo', () => {
    const ref = createRef<HTMLDivElement>()
    renderWithHost(
      <ChartExportButton chartRef={ref} chartKey="x" onShowInfo={vi.fn()} />,
      makeHost(['png']), // info NON activé
    )
    expect(screen.queryByTitle('Informations sur ce graphique')).toBeNull()
  })

  it('option Plein écran rendue ssi isEnabled(fullscreen) ET onFullscreen fourni', () => {
    const ref = createRef<HTMLDivElement>()
    const onFullscreen = vi.fn()
    renderWithHost(
      <ChartExportButton chartRef={ref} chartKey="x" onFullscreen={onFullscreen} />,
      makeHost(['fullscreen', 'png']),
    )
    fireEvent.click(screen.getByTitle("Options d'export"))
    fireEvent.click(screen.getByText('Plein écran'))
    expect(onFullscreen).toHaveBeenCalledTimes(1)
  })

  it('masque la capacité absente (fullscreen off) même si le callback est fourni', () => {
    const ref = createRef<HTMLDivElement>()
    renderWithHost(
      <ChartExportButton chartRef={ref} chartKey="x" onFullscreen={vi.fn()} />,
      makeHost(['png']),
    )
    fireEvent.click(screen.getByTitle("Options d'export"))
    expect(screen.queryByText('Plein écran')).toBeNull()
  })

  it('option Vue tableau rendue ssi isEnabled(table) ET onTable fourni', () => {
    const ref = createRef<HTMLDivElement>()
    renderWithHost(
      <ChartExportButton chartRef={ref} chartKey="x" onTable={vi.fn()} />,
      makeHost(['table', 'png']),
    )
    fireEvent.click(screen.getByTitle("Options d'export"))
    expect(screen.getByText('Vue tableau')).toBeDefined()
  })

  // ─── a11y ───
  it('expose aria-label + aria-expanded + aria-haspopup sur le déclencheur dropdown', () => {
    const ref = createRef<HTMLDivElement>()
    renderWithHost(
      <ChartExportButton chartRef={ref} chartKey="x" onFullscreen={vi.fn()} />,
      makeHost(['fullscreen', 'png']),
    )
    const dropdownBtn = screen.getByRole('button', { name: "Options d'export" })
    expect(dropdownBtn).toHaveAttribute('aria-label', "Options d'export")
    expect(dropdownBtn).toHaveAttribute('aria-expanded', 'false')
    expect(dropdownBtn).toHaveAttribute('aria-haspopup', 'true')
    fireEvent.click(dropdownBtn)
    expect(dropdownBtn).toHaveAttribute('aria-expanded', 'true')
  })

  // Story backlog-e2e-reprise-3-a11y-axe : `text-white/80` sur `var(--color-accent)` donnait 3,57:1
  // (#ede0d4 sur #a76528, 12 px), sous les 4,5:1 du WCAG AA. Le blanc plein donne 4,63:1. jsdom ne
  // calcule pas le contraste : ce test verrouille la classe, l'E2E axe mesure le rendu réel.
  it('aucun texte sur le fond accent n\'est atténué (`text-white/80`), menu ouvert compris', () => {
    const ref = createRef<HTMLDivElement>()
    const { container } = renderWithHost(
      <ChartExportButton
        chartRef={ref}
        chartKey="x"
        onShowInfo={vi.fn()}
        onFullscreen={vi.fn()}
        onTable={vi.fn()}
        onDataExport={vi.fn()}
        onEmbed={vi.fn()}
      />,
      makeHost(['info', 'fullscreen', 'table', 'png', 'embed']),
    )
    fireEvent.click(screen.getByRole('button', { name: "Options d'export" }))
    const boutons = Array.from(container.querySelectorAll('button'))
    expect(boutons.length).toBeGreaterThan(5)
    for (const b of boutons) expect(b.className).not.toMatch(/text-white\/(\d|\[)|(^|\s)opacity-(?!50\b)\d+/)
  })

  // NB : l'absence de `useAppStore` (garde #5) est vérifiée — COMMENTAIRES STRIPPÉS — par
  // `src/lib/charts/__tests__/epic19-guards.test.ts` (autorité du garde-fou anti-régression store).
})

describe('ChartExportButton — chevron d\'ordinateur touché du doigt (backlog-smartphone-8, R-1)', () => {
  it('iPad en paysage : le mouseenter synthétisé par le toucher ne rebascule pas la liste fermée', () => {
    const ref = createRef<HTMLDivElement>()
    renderWithHost(
      <ChartExportButton chartRef={ref} chartKey="x" onFullscreen={vi.fn()} />,
      makeHost(['png', 'fullscreen']),
    )
    const chevron = screen.getByRole('button', { name: "Options d'export" })
    // Séquence d'un toucher : pointerdown (touch), mouseenter synthétisé, click.
    fireEvent.pointerDown(chevron, { pointerType: 'touch' })
    fireEvent.mouseEnter(chevron.parentElement!)
    fireEvent.click(chevron)
    expect(screen.getByRole('button', { name: 'Plein écran' })).toBeDefined()
    expect(chevron.getAttribute('aria-expanded')).toBe('true')
  })

  it('à la souris, le survol ouvre toujours la liste (ordinateur inchangé)', () => {
    const ref = createRef<HTMLDivElement>()
    renderWithHost(
      <ChartExportButton chartRef={ref} chartKey="x" onFullscreen={vi.fn()} />,
      makeHost(['png', 'fullscreen']),
    )
    const chevron = screen.getByRole('button', { name: "Options d'export" })
    fireEvent.pointerDown(chevron, { pointerType: 'mouse' })
    fireEvent.mouseEnter(chevron.parentElement!)
    expect(screen.getByRole('button', { name: 'Plein écran' })).toBeDefined()
  })
})
