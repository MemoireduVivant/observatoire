// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-10 (AC8). « Prévisualiser » : le lien est fabriqué par la porte
 * `useAdminConfig`, sur l'accumulateur lu À L'INSTANT, juste après la capture.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { useAdminConfig } from '../useAdminConfig'
import { SandboxChargeProvider } from '@/components/admin/SandboxChargeProvider'
import { SANDBOX_LECTURE_SEULE } from '@/lib/sandboxAdmin'
import { parsePreviewParam } from '@/lib/parsePreviewParam'

const reponse = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
})

beforeEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('backlog-admin-10 / AC8 : ouvrirPreview', () => {
  it('ouvre le lien qui porte le lot capturé DANS LA MÊME continuation', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    const ouvrir = vi.spyOn(window, 'open').mockReturnValue(null)
    const { result } = renderHook(() => useAdminConfig(), { wrapper: SandboxChargeProvider })

    let ouvert = false
    await act(async () => {
      // ⚠️ Aucun rendu entre la capture et la fabrication du lien : l'état React `entrees` serait
      // encore vide ici, seul le miroir synchrone voit le lot.
      await result.current.saveMany([{ key: 'theme', data: { accent_color: '#c0392b' } }])
      ouvert = await result.current.ouvrirPreview()
    })

    expect(ouvert).toBe(true)
    expect(ouvrir).toHaveBeenCalledTimes(1)
    const [url, cible, options] = ouvrir.mock.calls[0]
    expect(cible).toBe('_blank')
    expect(options).toBe('noopener')
    const preview = new URL(String(url)).searchParams.get('preview')
    expect(parsePreviewParam(preview)?.theme?.accent_color).toBe('#c0392b')
  })

  it('n’ouvre rien quand l’accumulateur est vide', async () => {
    const ouvrir = vi.spyOn(window, 'open').mockReturnValue(null)
    const { result } = renderHook(() => useAdminConfig(), { wrapper: SandboxChargeProvider })
    let ouvert = true
    await act(async () => {
      ouvert = await result.current.ouvrirPreview()
    })
    expect(ouvert).toBe(false)
    expect(ouvrir).not.toHaveBeenCalled()
  })

  it('story backlog-sommaire-15 (AC10) : vers un onglet déjà ouvert, la page du monde porte le lot capturé', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    const ouvrir = vi.spyOn(window, 'open').mockReturnValue(null)
    const onglet = { location: { href: 'about:blank' } } as unknown as Window
    const { result } = renderHook(() => useAdminConfig(), { wrapper: SandboxChargeProvider })

    let porte = false
    await act(async () => {
      await result.current.saveMany([{ key: 'theme', data: { accent_color: '#c0392b' } }])
      porte = await result.current.ouvrirPreview({ chemin: '/territoire/com/80021', onglet })
    })

    expect(porte).toBe(true)
    // L'onglet a été ouvert au clic par l'écran : la porte n'en ouvre pas un second.
    expect(ouvrir).not.toHaveBeenCalled()
    const url = new URL(onglet.location.href)
    expect(url.origin).toBe(window.location.origin)
    expect(url.pathname).toBe('/territoire/com/80021')
    expect(parsePreviewParam(url.searchParams.get('preview'))?.theme?.accent_color).toBe('#c0392b')
  })

  it('story backlog-sommaire-15 (AC11) : accumulateur vide, l’onglet reçoit la page nue', async () => {
    const onglet = { location: { href: 'about:blank' } } as unknown as Window
    const { result } = renderHook(() => useAdminConfig())
    let porte = true
    await act(async () => {
      porte = await result.current.ouvrirPreview({ chemin: '/especes', onglet })
    })
    expect(porte).toBe(false)
    expect(onglet.location.href).toBe(`${window.location.origin}/especes`)
  })

  it('hors provider (instance normale) : inerte', async () => {
    const ouvrir = vi.spyOn(window, 'open').mockReturnValue(null)
    const { result } = renderHook(() => useAdminConfig())
    let ouvert = true
    await act(async () => {
      ouvert = await result.current.ouvrirPreview()
    })
    expect(ouvert).toBe(false)
    expect(ouvrir).not.toHaveBeenCalled()
  })
})
