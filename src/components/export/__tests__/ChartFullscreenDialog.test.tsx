// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ChartFullscreenDialog from '../ChartFullscreenDialog'
import type { StatDefinition } from '@/lib/statsRegistry'

// lucide-react minimal mock
vi.mock('lucide-react', () => ({
  X: ({ size }: { size?: number }) => <span data-testid="x-icon" data-size={size} />,
}))

// react-focus-lock — passthrough en test (jsdom n'a pas de vrai gestionnaire focus)
vi.mock('react-focus-lock', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="focus-lock">{children}</div>,
}))

const stat: StatDefinition = {
  key: 'redListBar',
  category: 'conservation',
  title: 'Liste rouge',
  iconKey: 'redList',
  affectedByFilters: [],
  width: 'half',
  kind: 'chart',
  component: 'RedListBar',
} as unknown as StatDefinition

describe('ChartFullscreenDialog — R7 AC5 Escape + focus trap', () => {
  it('ne rend rien quand open=false', () => {
    const { container } = render(
      <ChartFullscreenDialog
        stat={stat}
        element={<div>chart-content</div>}
        nomZone="Amiens"
        open={false}
        onClose={vi.fn()}
      />
    )
    expect(container.querySelector('[role="dialog"]')).toBeNull()
  })

  it('rend role=dialog + aria-modal + FocusLock quand open=true', () => {
    render(
      <ChartFullscreenDialog
        stat={stat}
        element={<div>chart-content</div>}
        nomZone="Amiens"
        open={true}
        onClose={vi.fn()}
      />
    )
    const dialog = screen.getByRole('dialog')
    expect(dialog).toBeTruthy()
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(screen.getByTestId('focus-lock')).toBeTruthy()
  })

  it('appelle onClose quand on presse Escape', () => {
    const onClose = vi.fn()
    render(
      <ChartFullscreenDialog
        stat={stat}
        element={<div>chart-content</div>}
        nomZone="Amiens"
        open={true}
        onClose={onClose}
      />
    )

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('n\'appelle pas onClose pour d\'autres touches', () => {
    const onClose = vi.fn()
    render(
      <ChartFullscreenDialog
        stat={stat}
        element={<div>chart-content</div>}
        nomZone="Amiens"
        open={true}
        onClose={onClose}
      />
    )

    fireEvent.keyDown(document, { key: 'Enter' })
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(onClose).not.toHaveBeenCalled()
  })
})
