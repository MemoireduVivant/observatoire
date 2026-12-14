// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 15-3 — `<FicheActionsBar>` (Epic 15, A.10 révisé 2026-06-09).
 *
 * Vérifie la règle dure « actions réelles uniquement » : 2 boutons (Partager +
 * Lien) CÂBLÉS, aucun bouton Télécharger / Comparer (sortis de l'epic →
 * backlog), aucun slot inerte/grisé (AC1/AC2). Câblage : Lien copie l'URL
 * canonique host-aware dans le presse-papier avec feedback discret ; Partager
 * passe par `navigator.share` (natif) avec repli copie presse-papier (AC3).
 * A11y : `aria-label` explicite par bouton + feedback annoncé (AC4).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { FicheActionsBar, generateFicheShareLink } from '../FicheActionsBar'

const CANONICAL_PATH = '/espece/60585'

function mockClipboard(writeText = vi.fn().mockResolvedValue(undefined)) {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    writable: true,
    configurable: true,
  })
  return writeText
}

function mockShare(share: ReturnType<typeof vi.fn> | undefined) {
  Object.defineProperty(navigator, 'share', {
    value: share,
    writable: true,
    configurable: true,
  })
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  mockShare(undefined)
})

describe('FicheActionsBar — actions réelles uniquement (AC1, AC2, T1/T2)', () => {
  it('rend exactement 2 boutons : Partager et Lien', () => {
    mockClipboard()
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(2)
    expect(screen.getByRole('button', { name: /partager/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /copier le lien/i })).toBeTruthy()
  })

  it('ne rend NI Télécharger NI Comparer (sortis de l’epic, pas de slot inerte)', () => {
    mockClipboard()
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} />)
    expect(screen.queryByText(/télécharger/i)).toBeNull()
    expect(screen.queryByText(/comparer/i)).toBeNull()
    // Pas de bouton désactivé/grisé « bientôt disponible »
    screen.getAllByRole('button').forEach((b) => {
      expect((b as HTMLButtonElement).disabled).toBe(false)
    })
  })

  it('est masquée à l’impression (data-print-hide, parité territoire)', () => {
    mockClipboard()
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} />)
    expect(screen.getByTestId('fiche-actions-bar').hasAttribute('data-print-hide')).toBe(true)
  })
})

// ── Story 14-6 / T1 — 3ᵉ bouton « Télécharger » GATÉ (anti-bouton-inerte AC1/AC3/AC4) ──
describe('FicheActionsBar — bouton Télécharger gated (14-6, AC1/AC3/AC4)', () => {
  it('AC4 : sans canDownload/onDownload → exactement 2 boutons (contrat d’origine préservé)', () => {
    mockClipboard()
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} onShare={vi.fn()} />)
    expect(screen.getAllByRole('button')).toHaveLength(2)
    expect(screen.queryByText(/télécharger/i)).toBeNull()
  })

  it('AC4 : canDownload sans onDownload → toujours 2 boutons (les deux sont requis)', () => {
    mockClipboard()
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} canDownload onShare={vi.fn()} />)
    expect(screen.getAllByRole('button')).toHaveLength(2)
    expect(screen.queryByText(/télécharger/i)).toBeNull()
  })

  it('AC1 : avec canDownload && onDownload → 3 boutons dans l’ordre Télécharger · Partager · Lien', () => {
    mockClipboard()
    render(
      <FicheActionsBar canonicalPath={CANONICAL_PATH} canDownload onDownload={vi.fn()} onShare={vi.fn()} />
    )
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(3)
    // L'ordre du DOM = l'ordre visuel (divide-x, first/last rounded).
    expect(buttons[0].getAttribute('aria-label')).toBe('Télécharger les données de cette fiche')
    expect(buttons[1].getAttribute('aria-label')).toBe('Partager cette fiche')
    expect(buttons[2].getAttribute('aria-label')).toBe('Copier le lien de la fiche')
  })

  it('AC1/AC5 : le bouton Télécharger porte aria-label + title explicites', () => {
    mockClipboard()
    render(
      <FicheActionsBar canonicalPath={CANONICAL_PATH} canDownload onDownload={vi.fn()} />
    )
    const btn = screen.getByRole('button', { name: 'Télécharger les données de cette fiche' })
    expect(btn.getAttribute('title')).toBe('Télécharger les données de cette fiche')
    // Icône décorative (le label porte la sémantique).
    expect(btn.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('AC2 : cliquer Télécharger appelle onDownload (jamais onShare)', () => {
    mockClipboard()
    const onDownload = vi.fn()
    const onShare = vi.fn()
    render(
      <FicheActionsBar canonicalPath={CANONICAL_PATH} canDownload onDownload={onDownload} onShare={onShare} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger les données de cette fiche' }))
    expect(onDownload).toHaveBeenCalledTimes(1)
    expect(onShare).not.toHaveBeenCalled()
  })
})

describe('generateFicheShareLink — URL canonique host-aware (AC3)', () => {
  it('préfixe le chemin canonique avec window.location.origin (pas de hardcode)', () => {
    expect(generateFicheShareLink(CANONICAL_PATH)).toBe(
      `${window.location.origin}${CANONICAL_PATH}`
    )
    expect(generateFicheShareLink('/taxon/famille/186141')).toBe(
      `${window.location.origin}/taxon/famille/186141`
    )
  })

  it('aucun domaine écrit en dur : l’hôte du lien est celui de la page', () => {
    expect(new URL(generateFicheShareLink(CANONICAL_PATH)).host).toBe(window.location.host)
  })
})

describe('FicheActionsBar — bouton Lien câblé (AC3, T3)', () => {
  it('copie l’URL canonique dans le presse-papier au clic', async () => {
    const writeText = mockClipboard()
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} />)
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${CANONICAL_PATH}`)
  })

  it('affiche un feedback discret « Copié ! » puis revient à « Lien » après 2 s', async () => {
    vi.useFakeTimers()
    mockClipboard()
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} />)
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))
    // Flush de la microtask clipboard (les fake timers n'affectent pas les promesses)
    await act(async () => {})
    expect(screen.getByText('Copié !')).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(screen.queryByText('Copié !')).toBeNull()
    expect(screen.getByText('Lien')).toBeTruthy()
  })

  it('repli window.prompt si l’écriture presse-papier échoue', async () => {
    mockClipboard(vi.fn().mockRejectedValue(new Error('denied')))
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null)
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} />)
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))
    await waitFor(() => expect(prompt).toHaveBeenCalledWith(
      'Copiez le lien :',
      `${window.location.origin}${CANONICAL_PATH}`
    ))
  })
})

describe('FicheActionsBar — bouton Partager câblé (AC3, T3)', () => {
  it('utilise navigator.share (natif) quand disponible, avec l’URL canonique', async () => {
    mockClipboard()
    const share = vi.fn().mockResolvedValue(undefined)
    mockShare(share)
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} titre="Mésange bleue" />)
    fireEvent.click(screen.getByRole('button', { name: /partager/i }))
    expect(share).toHaveBeenCalledWith({
      title: 'Mésange bleue',
      url: `${window.location.origin}${CANONICAL_PATH}`,
    })
  })

  it('repli copie presse-papier + feedback quand navigator.share est absent (desktop)', async () => {
    const writeText = mockClipboard()
    mockShare(undefined)
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} />)
    fireEvent.click(screen.getByRole('button', { name: /partager/i }))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${CANONICAL_PATH}`)
    await waitFor(() => expect(screen.getByText('Copié !')).toBeTruthy())
  })
})

describe('FicheActionsBar — a11y (AC4, T4)', () => {
  it('porte des aria-label explicites sur chaque bouton', () => {
    mockClipboard()
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} />)
    expect(
      screen.getByRole('button', { name: 'Partager cette fiche' })
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Copier le lien de la fiche' })
    ).toBeTruthy()
  })

  it('annonce le feedback de copie via une zone aria-live polite', async () => {
    mockClipboard()
    const { container } = render(<FicheActionsBar canonicalPath={CANONICAL_PATH} />)
    const live = container.querySelector('[aria-live="polite"]')
    expect(live).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))
    await waitFor(() => expect(live?.textContent).toContain('copié'))
  })

  it('les icônes sont décoratives (aria-hidden) — le label porte la sémantique', () => {
    mockClipboard()
    const { container } = render(<FicheActionsBar canonicalPath={CANONICAL_PATH} />)
    container.querySelectorAll('svg').forEach((svg) => {
      expect(svg.getAttribute('aria-hidden')).toBe('true')
    })
  })
})

describe('FicheActionsBar — boutons réglables (backlog-fiche-actions-tete-reglables, AC7)', () => {
  const aria = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))

  it('showPartager seul ⇒ seul « Partager » est rendu', () => {
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} showLien={false} />)
    expect(aria()).toEqual(['Partager cette fiche'])
    // Pas de zone aria-live de copie sans bouton « Lien ».
    expect(document.querySelector('[aria-live="polite"]')).toBeNull()
  })

  it('Télécharger + Lien, Partager masqué ⇒ deux boutons, dans cet ordre', () => {
    render(
      <FicheActionsBar canonicalPath={CANONICAL_PATH} canDownload onDownload={vi.fn()} showPartager={false} />
    )
    expect(aria()).toEqual(['Télécharger les données de cette fiche', 'Copier le lien de la fiche'])
    expect(document.querySelector('[data-tour="fiche.lien"]')).not.toBeNull()
  })

  it('Lien masqué ⇒ l’ancre de visite fiche.lien est absente (étape introuvable, gérée par le moteur)', () => {
    render(<FicheActionsBar canonicalPath={CANONICAL_PATH} showLien={false} />)
    expect(document.querySelector('[data-tour="fiche.lien"]')).toBeNull()
  })
})
