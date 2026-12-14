// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecteur du geste (story backlog-smartphone-8, T1, R-1).
 */
import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { gesteDe, useDernierGeste, DUREE_VALIDITE_GESTE_MS } from '../geste'

describe('gesteDe', () => {
  it('touch et pen sont un doigt', () => {
    expect(gesteDe('touch')).toBe('doigt')
    expect(gesteDe('pen')).toBe('doigt')
  })
  it('mouse, chaîne vide et absence sont une souris', () => {
    expect(gesteDe('mouse')).toBe('souris')
    expect(gesteDe('')).toBe('souris')
    expect(gesteDe(undefined)).toBe('souris')
  })
})

describe('useDernierGeste', () => {
  it('un clic sans pointerdown préalable est une activation clavier (null)', () => {
    const { result } = renderHook(() => useDernierGeste())
    expect(result.current.consommer()).toBeNull()
  })

  it('rend le geste du dernier pointerdown, une seule fois', () => {
    const { result } = renderHook(() => useDernierGeste())
    result.current.onPointerDown({ pointerType: 'touch' })
    expect(result.current.consommer()).toBe('doigt')
    // Le suivant (Entrée au clavier) n'hérite pas du doigt.
    expect(result.current.consommer()).toBeNull()
    result.current.onPointerDown({ pointerType: 'mouse' })
    expect(result.current.consommer()).toBe('souris')
  })

  it('un pointerdown périmé (toucher annulé par un défilement) ne qualifie pas le clic suivant', () => {
    let t = 1000
    const { result } = renderHook(() => useDernierGeste(() => t))
    result.current.onPointerDown({ pointerType: 'touch' })
    t += DUREE_VALIDITE_GESTE_MS + 1
    expect(result.current.consommer()).toBeNull()
  })
})
