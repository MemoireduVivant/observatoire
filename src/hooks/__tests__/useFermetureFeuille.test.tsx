// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React, { StrictMode, useState } from 'react'
import { act, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeWatcherDisponible, useFermetureFeuille } from '../useFermetureFeuille'
import { installerFauxCloseWatcher, type FauxCloseWatcher } from '@/test/fauxCloseWatcher'

let faux: FauxCloseWatcher | null = null
afterEach(() => {
  faux?.desinstaller()
  faux = null
})

describe('backlog-smartphone-15 · useFermetureFeuille', () => {
  it('API absente (jsdom, Safari) : closeWatcherDisponible() est faux et le crochet ne fait rien', () => {
    expect(closeWatcherDisponible()).toBe(false)
    const fermer = vi.fn()
    const { unmount } = renderHook(() => useFermetureFeuille(true, fermer))
    unmount()
    expect(fermer).not.toHaveBeenCalled()
  })

  it('API présente : un watcher tant que la feuille est ouverte, aucun quand elle est fermée', () => {
    faux = installerFauxCloseWatcher()
    expect(closeWatcherDisponible()).toBe(true)
    const { rerender } = renderHook(({ ouvert }) => useFermetureFeuille(ouvert, () => {}), {
      initialProps: { ouvert: false },
    })
    expect(faux.vivants).toHaveLength(0)
    rerender({ ouvert: true })
    expect(faux.vivants).toHaveLength(1)
    rerender({ ouvert: false })
    expect(faux.vivants).toHaveLength(0)
  })

  it('le démontage détruit le watcher (le X ferme la feuille sans requestClose, D4)', () => {
    faux = installerFauxCloseWatcher()
    const { unmount } = renderHook(() => useFermetureFeuille(true, () => {}))
    expect(faux.vivants).toHaveLength(1)
    unmount()
    expect(faux.vivants).toHaveLength(0)
  })

  it('onclose appelle la DERNIÈRE fermeture reçue, sans recréer le watcher', () => {
    faux = installerFauxCloseWatcher()
    const premiere = vi.fn()
    const derniere = vi.fn()
    const { rerender } = renderHook(({ fermer }) => useFermetureFeuille(true, fermer), {
      initialProps: { fermer: premiere },
    })
    const watcher = faux.vivants[0]
    rerender({ fermer: derniere })
    // ⚠️ Recréé, le watcher de la feuille passerait AU-DESSUS de celui de son écran de choix.
    expect(faux.vivants[0]).toBe(watcher)
    act(() => faux!.demanderFermeture())
    expect(premiere).not.toHaveBeenCalled()
    expect(derniere).toHaveBeenCalledTimes(1)
  })

  it('mode strict : le double effet ne laisse aucun watcher orphelin', () => {
    faux = installerFauxCloseWatcher()
    const { unmount } = renderHook(() => useFermetureFeuille(true, () => {}), { wrapper: StrictMode })
    expect(faux.vivants).toHaveLength(1)
    unmount()
    expect(faux.vivants).toHaveLength(0)
  })

  it('deux niveaux : une demande ferme celui du dessus, la suivante la feuille', () => {
    faux = installerFauxCloseWatcher()
    function Feuille() {
      const [feuille, setFeuille] = useState(true)
      const [ecran, setEcran] = useState(false)
      useFermetureFeuille(feuille, () => setFeuille(false))
      return (
        <>
          {feuille && <p>feuille</p>}
          {feuille && !ecran && <button onClick={() => setEcran(true)}>ouvrir</button>}
          {feuille && ecran && <Ecran fermer={() => setEcran(false)} />}
        </>
      )
    }
    function Ecran({ fermer }: { fermer: () => void }) {
      useFermetureFeuille(true, fermer)
      return <p>écran</p>
    }
    render(<Feuille />)
    act(() => screen.getByText('ouvrir').click())
    expect(faux.vivants).toHaveLength(2)

    act(() => faux!.demanderFermeture())
    expect(screen.queryByText('écran')).toBeNull()
    expect(screen.getByText('feuille')).toBeTruthy()

    act(() => faux!.demanderFermeture())
    expect(screen.queryByText('feuille')).toBeNull()
    expect(faux.vivants).toHaveLength(0)
  })
})
