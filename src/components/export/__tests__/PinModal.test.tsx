// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'

// react-focus-lock — passthrough en test (jsdom n'a pas de vrai gestionnaire focus)
vi.mock('react-focus-lock', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="focus-lock">{children}</div>,
}))

// Mock crypto.subtle — retourne un hash connu (32 bytes nuls → "0000...0000")
const ZERO_HASH = '0'.repeat(64)
const mockDigest = vi.fn().mockResolvedValue(new Uint8Array(32).fill(0).buffer)
Object.defineProperty(globalThis, 'crypto', {
  value: { subtle: { digest: mockDigest } },
  writable: true,
  configurable: true,
})

import PinModal from '../PinModal'

describe('PinModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockDigest.mockResolvedValue(new Uint8Array(32).fill(0).buffer)
  })

  it('rend les 4 champs PIN et la mention sécurité', () => {
    render(<PinModal pinHash={ZERO_HASH} onSuccess={vi.fn()} />)
    const inputs = screen.getAllByRole('textbox')
    // Peut avoir d'autres textboxes, vérifions les aria-label
    const pinInputs = [1, 2, 3, 4].map((n) => screen.getByLabelText(`Chiffre ${n} du PIN`))
    expect(pinInputs).toHaveLength(4)
    expect(screen.getByText(/non sécurisé contre un accès malveillant délibéré/i)).toBeDefined()
  })

  it('appelle onSuccess quand le PIN est correct', async () => {
    const onSuccess = vi.fn()
    render(<PinModal pinHash={ZERO_HASH} onSuccess={onSuccess} />)

    // Saisir 4 chiffres dans les champs
    for (let i = 1; i <= 4; i++) {
      const input = screen.getByLabelText(`Chiffre ${i} du PIN`)
      fireEvent.change(input, { target: { value: String(i) } })
    }

    const validateBtn = screen.getByRole('button', { name: /valider/i })
    await act(async () => { fireEvent.click(validateBtn) })

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledOnce()
    })
  })

  it('affiche un message d\'erreur quand le PIN est incorrect', async () => {
    // Mock retourne un hash différent du ZERO_HASH
    mockDigest.mockResolvedValue(new Uint8Array(32).fill(255).buffer)

    const onSuccess = vi.fn()
    render(<PinModal pinHash={ZERO_HASH} onSuccess={onSuccess} />)

    for (let i = 1; i <= 4; i++) {
      const input = screen.getByLabelText(`Chiffre ${i} du PIN`)
      fireEvent.change(input, { target: { value: '9' } })
    }

    const validateBtn = screen.getByRole('button', { name: /valider/i })
    await act(async () => { fireEvent.click(validateBtn) })

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeDefined()
      expect(screen.getByText(/PIN incorrect/i)).toBeDefined()
    })
    expect(onSuccess).not.toHaveBeenCalled()
  })

  it('le bouton Valider est désactivé si moins de 4 chiffres sont saisis', () => {
    render(<PinModal pinHash={ZERO_HASH} onSuccess={vi.fn()} />)
    const validateBtn = screen.getByRole('button', { name: /valider/i })
    expect((validateBtn as HTMLButtonElement).disabled).toBe(true)
  })

  it('R7 AC5 — wrappe le contenu dans FocusLock + role=dialog + aria-modal', () => {
    render(<PinModal pinHash={ZERO_HASH} onSuccess={vi.fn()} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-label')).toMatch(/protégé/i)
    expect(screen.getByTestId('focus-lock')).toBeTruthy()
  })

  it('R7 AC5 — gate "Lien invalide" wrappe aussi le contenu dans FocusLock', () => {
    const onSuccess = vi.fn()
    render(<PinModal pinHash="invalid" onSuccess={onSuccess} />)
    expect(screen.getByText(/Lien invalide/i)).toBeTruthy()
    expect(screen.getByTestId('focus-lock')).toBeTruthy()
    expect(screen.getByRole('dialog').getAttribute('aria-modal')).toBe('true')
  })
})
