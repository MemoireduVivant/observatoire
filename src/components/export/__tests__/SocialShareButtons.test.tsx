// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import SocialShareButtons from '../SocialShareButtons'

describe('SocialShareButtons', () => {
  const url = 'https://observatoire.example/territoire/com/80021'
  const title = 'Amiens'

  let mockOpen: ReturnType<typeof vi.spyOn>
  const originalLocation = window.location

  beforeEach(() => {
    mockOpen = vi.spyOn(window, 'open').mockImplementation(() => null)
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, href: '' },
      writable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
      writable: true,
    })
  })

  it("compose l'URL Twitter avec encodeURIComponent(url) et encodeURIComponent(title)", () => {
    render(<SocialShareButtons url={url} title={title} />)
    const twitterBtn = screen.getByRole('button', { name: 'Partager sur Twitter/X' })
    fireEvent.click(twitterBtn)
    expect(mockOpen).toHaveBeenCalledOnce()
    const calledUrl = mockOpen.mock.calls[0][0] as string
    expect(calledUrl).toContain(encodeURIComponent(url))
    expect(calledUrl).toContain(encodeURIComponent(title))
    expect(calledUrl).toContain('twitter.com/intent/tweet')
    expect(mockOpen.mock.calls[0][1]).toBe('_blank')
    expect(mockOpen.mock.calls[0][2]).toBe('width=600,height=400,noopener,noreferrer')
  })

  it("compose l'URL LinkedIn avec encodeURIComponent(url)", () => {
    render(<SocialShareButtons url={url} title={title} />)
    const linkedinBtn = screen.getByRole('button', { name: 'Partager sur LinkedIn' })
    fireEvent.click(linkedinBtn)
    expect(mockOpen).toHaveBeenCalledOnce()
    const calledUrl = mockOpen.mock.calls[0][0] as string
    expect(calledUrl).toContain(encodeURIComponent(url))
    expect(calledUrl).toContain('linkedin.com/sharing/share-offsite')
  })

  it("compose l'URL Facebook avec encodeURIComponent(url)", () => {
    render(<SocialShareButtons url={url} title={title} />)
    const facebookBtn = screen.getByRole('button', { name: 'Partager sur Facebook' })
    fireEvent.click(facebookBtn)
    expect(mockOpen).toHaveBeenCalledOnce()
    const calledUrl = mockOpen.mock.calls[0][0] as string
    expect(calledUrl).toContain(encodeURIComponent(url))
    expect(calledUrl).toContain('facebook.com/sharer/sharer.php')
  })

  it("compose l'URL Email au format mailto: avec subject, body et url", () => {
    render(<SocialShareButtons url={url} title={title} />)
    const emailBtn = screen.getByRole('button', { name: 'Partager par email' })
    fireEvent.click(emailBtn)
    expect(mockOpen).not.toHaveBeenCalled()
    expect(window.location.href).toContain('mailto:')
    expect(window.location.href).toContain('subject=')
    expect(window.location.href).toContain('body=')
    expect(window.location.href).toContain(encodeURIComponent(url))
  })

  it("clic Twitter appelle window.open (pas window.location.href)", () => {
    render(<SocialShareButtons url={url} title={title} />)
    const twitterBtn = screen.getByRole('button', { name: 'Partager sur Twitter/X' })
    fireEvent.click(twitterBtn)
    expect(mockOpen).toHaveBeenCalledOnce()
    expect(window.location.href).toBe('')
  })

  it("clic Email assigne window.location.href (pas window.open)", () => {
    render(<SocialShareButtons url={url} title={title} />)
    const emailBtn = screen.getByRole('button', { name: 'Partager par email' })
    fireEvent.click(emailBtn)
    expect(mockOpen).not.toHaveBeenCalled()
    expect(window.location.href).toContain('mailto:')
  })

  it("boutons desactives et sans action si url est vide", () => {
    render(<SocialShareButtons url="" title={title} />)
    const buttons = screen.getAllByRole('button')
    for (const btn of buttons) {
      expect((btn as HTMLButtonElement).disabled).toBe(true)
      fireEvent.click(btn)
    }
    expect(mockOpen).not.toHaveBeenCalled()
    expect(window.location.href).toBe('')
  })
})
