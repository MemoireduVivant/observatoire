// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useEffect, useState } from 'react'

// --- Mocks ---

let mockDecodeMetaFn = vi.fn((_p: string) => null as object | null)
vi.mock('@/utils/urlUtils', () => ({
  decodeMetaFromBase64url: (p: string) => mockDecodeMetaFn(p),
  generateTerritoireShareLink: vi.fn(() => 'https://observatoire.example/territoire/com/80021'),
  applyFiltersFromURL: vi.fn(),
  encodeMetaToBase64url: vi.fn(() => 'encoded'),
}))

import { decodeMetaFromBase64url } from '@/utils/urlUtils'

const validTiptapDoc = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bienvenue !' }] }],
}

/**
 * Hook extrait de la logique useEffect de TerritoirePageClient
 * (logique sessionStorage popup — src/app/territoire/[type]/[code]/TerritoirePageClient.tsx)
 */
function useShareWelcomePopupLogic(search: string, href: string) {
  const [popupMeta, setPopupMeta] = useState<object | null>(null)

  useEffect(() => {
    const urlParams = new URLSearchParams(search)
    const metaParam = urlParams.get('meta')
    if (metaParam) {
      const decoded = decodeMetaFromBase64url(metaParam)
      const isTiptapDoc = decoded !== null && typeof decoded === 'object' && !Array.isArray(decoded)
        && 'type' in decoded && (decoded as Record<string, unknown>).type === 'doc'
      if (isTiptapDoc) {
        try {
          const urlForHash = new URL(href)
          urlForHash.searchParams.delete('meta')
          const hash = btoa(urlForHash.toString()).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)
          if (!sessionStorage.getItem(`sharePopupSeen_${hash}`)) {
            sessionStorage.setItem(`sharePopupSeen_${hash}`, '1')
            setPopupMeta(decoded)
          }
        } catch {
          setPopupMeta(decoded)
        }
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return popupMeta
}

describe('Logique sessionStorage popup (TerritoirePageClient)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    mockDecodeMetaFn = vi.fn((_p: string) => null)
  })

  it("n'écrit pas dans sessionStorage quand ?meta= est absent", () => {
    renderHook(() => useShareWelcomePopupLogic('', 'http://localhost/territoire/com/80021'))
    expect(Object.keys(sessionStorage)).toHaveLength(0)
  })

  it("n'écrit pas dans sessionStorage quand decodeMetaFromBase64url retourne null", () => {
    mockDecodeMetaFn = vi.fn((_p: string) => null)
    renderHook(() => useShareWelcomePopupLogic('?meta=invalid', 'http://localhost/territoire/com/80021?meta=invalid'))
    expect(Object.keys(sessionStorage)).toHaveLength(0)
  })

  it("écrit une clé sharePopupSeen_* dans sessionStorage et affiche le popup quand le payload est un doc Tiptap valide", () => {
    mockDecodeMetaFn = vi.fn((_p: string) => validTiptapDoc)
    const { result } = renderHook(() => useShareWelcomePopupLogic('?meta=valid', 'http://localhost/territoire/com/80021?meta=valid'))
    expect(Object.keys(sessionStorage).some(k => k.startsWith('sharePopupSeen_'))).toBe(true)
    expect(result.current).not.toBeNull()
  })

  it("ne réaffiche pas le popup quand la clé sessionStorage existe déjà (bloque l'affichage)", () => {
    mockDecodeMetaFn = vi.fn((_p: string) => validTiptapDoc)
    const href = 'http://localhost/territoire/com/80021?meta=valid'
    // Premier passage : la clé est créée, le popup s'affiche.
    const { result: first } = renderHook(() => useShareWelcomePopupLogic('?meta=valid', href))
    expect(first.current).not.toBeNull()
    // Deuxième passage (clé déjà présente) : le popup ne s'affiche pas.
    const { result: second } = renderHook(() => useShareWelcomePopupLogic('?meta=valid', href))
    expect(second.current).toBeNull()
  })

  it("n'écrit pas dans sessionStorage si le payload n'est pas un doc Tiptap (type !== 'doc')", () => {
    mockDecodeMetaFn = vi.fn((_p: string) => ({ type: 'paragraph', content: [] }))
    renderHook(() => useShareWelcomePopupLogic('?meta=notadoc', 'http://localhost/territoire/com/80021?meta=notadoc'))
    expect(Object.keys(sessionStorage)).toHaveLength(0)
  })

  it("n'écrit pas dans sessionStorage si le payload est un tableau JSON (pas un objet doc)", () => {
    mockDecodeMetaFn = vi.fn((_p: string) => [1, 2, 3] as unknown as object)
    renderHook(() => useShareWelcomePopupLogic('?meta=array', 'http://localhost/territoire/com/80021?meta=array'))
    expect(Object.keys(sessionStorage)).toHaveLength(0)
  })

  it("le hash est calculé depuis l'URL sans ?meta= (clé stable malgré le paramètre)", () => {
    mockDecodeMetaFn = vi.fn((_p: string) => validTiptapDoc)
    const base = 'http://localhost/territoire/com/80021'

    // Deux URLs différentes par le ?meta= seulement → même clé sharePopupSeen_*.
    renderHook(() => useShareWelcomePopupLogic('?meta=abc', `${base}?meta=abc`))
    const firstKey = Object.keys(sessionStorage)[0]

    sessionStorage.clear()
    renderHook(() => useShareWelcomePopupLogic('?meta=xyz', `${base}?meta=xyz`))
    const secondKey = Object.keys(sessionStorage)[0]

    expect(firstKey).toBe(secondKey)
  })
})
