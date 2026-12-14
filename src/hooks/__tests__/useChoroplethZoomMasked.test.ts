// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `useChoroplethZoomMasked` (story `backlog-choropleth-g1-legende-dit-vrai`,
 * AC6 / AC6a / AC6b).
 *
 * ⚠️ Ce hook est la SEULE plomberie de la story : la décision, elle, est pure
 * (`nextZoomMasked`, testée exhaustivement dans `src/lib/__tests__/choroplethLegendState.test.ts`).
 * Ce qui se teste ici, c'est ce qu'une fonction pure ne peut pas porter :
 *  - que le bandeau **n'existe pas au premier rendu** (AC6a) même si la carte est déjà
 *    au-delà du seuil — c'est une garde d'AFFICHAGE, distincte de la garde de cadrage de `-f` ;
 *  - qu'on ne re-rend **que** sur bascule du booléen, pas à chaque frame de zoom ;
 *  - que l'abonnement est bien retiré (une carte démontée qui garde son listener rejoue un
 *    setState sur un composant mort).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type * as maplibregl from 'maplibre-gl'
import { renderHook, act } from '@testing-library/react'
import { useChoroplethZoomMasked } from '@/hooks/useChoroplethZoomMasked'
import { CHOROPLETH_MAX_ZOOM } from '@/lib/choroplethConstants'
import { CHOROPLETH_ZOOM_UNMASK } from '@/lib/choroplethLegendState'
import { useAppStore } from '@/store/useAppStore'

/** Carte factice : juste le contrat que le hook a le droit d'utiliser. */
function fakeMap(zoomInitial: number) {
  const listeners: Record<string, Array<() => void>> = {}
  let zoom = zoomInitial
  return {
    map: {
      getZoom: () => zoom,
      on: vi.fn((evt: string, cb: () => void) => {
        ;(listeners[evt] ??= []).push(cb)
      }),
      off: vi.fn((evt: string, cb: () => void) => {
        listeners[evt] = (listeners[evt] ?? []).filter((l) => l !== cb)
      }),
    },
    /** Simule un geste de zoom de l'utilisateur. */
    zoomTo(z: number) {
      zoom = z
      act(() => {
        for (const cb of listeners.zoom ?? []) cb()
      })
    },
    listenerCount: (evt: string) => (listeners[evt] ?? []).length,
  }
}

const renderAvecCarte = (zoomInitial: number, ready = true) => {
  const carte = fakeMap(zoomInitial)
  const ref = { current: carte.map as unknown as maplibregl.Map }
  const vue = renderHook(() => useChoroplethZoomMasked(ref, ready))
  return { carte, vue }
}

describe('useChoroplethZoomMasked', () => {
  it('⭐⭐ AC6a — jamais masqué au premier rendu, MÊME si la carte est déjà au-delà du seuil', () => {
    // Le bandeau est la réponse à un GESTE, jamais un message d'accueil. Lire
    // `map.getZoom()` à l'initialisation le ferait apparaître au chargement d'une carte
    // cadrée haut — précisément ce qu'AC6a interdit, et un test qui initialiserait
    // l'état depuis la carte serait vert sur cette faute.
    const { vue } = renderAvecCarte(CHOROPLETH_MAX_ZOOM + 3)
    expect(vue.result.current).toBe(false)
  })

  it('bascule à masqué quand le visiteur franchit le seuil', () => {
    const { carte, vue } = renderAvecCarte(8)
    carte.zoomTo(CHOROPLETH_MAX_ZOOM)
    expect(vue.result.current).toBe(true)
  })

  it('⭐ AC6b — le retour ne se fait qu’en redescendant sous le point de retour', () => {
    const { carte, vue } = renderAvecCarte(8)
    carte.zoomTo(CHOROPLETH_MAX_ZOOM + 1)
    expect(vue.result.current).toBe(true)

    carte.zoomTo(CHOROPLETH_MAX_ZOOM - 0.1) // dans la zone morte
    expect(vue.result.current).toBe(true)

    carte.zoomTo(CHOROPLETH_ZOOM_UNMASK)
    expect(vue.result.current).toBe(false)
  })

  it('⭐ ne re-rend PAS à chaque frame de zoom, seulement sur bascule', () => {
    // Un `setState(zoom)` brut re-rendrait la légende à chaque frame d'un zoom continu,
    // pour un booléen qui ne bouge pas.
    let rendus = 0
    const carte = fakeMap(8)
    const ref = { current: carte.map as unknown as maplibregl.Map }
    renderHook(() => {
      rendus += 1
      return useChoroplethZoomMasked(ref, true)
    })
    const apresMontage = rendus

    for (const z of [8.2, 8.4, 8.6, 9, 9.5, 10]) carte.zoomTo(z)
    expect(rendus).toBe(apresMontage)

    carte.zoomTo(CHOROPLETH_MAX_ZOOM + 0.5)
    expect(rendus).toBeGreaterThan(apresMontage)
  })

  it('retire son écoute au démontage', () => {
    const { carte, vue } = renderAvecCarte(8)
    expect(carte.listenerCount('zoom')).toBe(1)
    vue.unmount()
    expect(carte.listenerCount('zoom')).toBe(0)
  })

  it('ne s’abonne pas tant que la carte n’est pas prête', () => {
    const { carte, vue } = renderAvecCarte(8, false)
    expect(carte.listenerCount('zoom')).toBe(0)
    expect(vue.result.current).toBe(false)
  })

  it('sans carte du tout, ne masque jamais et ne jette pas', () => {
    // `a11y-sweep.test.tsx` rend la légende SANS props : le hook doit être inerte.
    const vue = renderHook(() => useChoroplethZoomMasked(undefined, true))
    expect(vue.result.current).toBe(false)
  })
})

// ─── Story backlog-choropleth-g2 (AC7) — publication au store pour la sidebar ───

describe('useChoroplethZoomMasked — canal store (AC7)', () => {
  beforeEach(() => {
    useAppStore.setState({ choroplethZoomMasked: false })
  })

  it('⭐ publie la bascule au store — c’est ce qui permet de griser les contrôles', () => {
    // Sans ce canal, la sidebar (qui ne voit ni la carte ni ce hook) laisserait le curseur
    // d'opacité actif et sans effet visible au-delà du seuil.
    const { carte } = renderAvecCarte(8)
    expect(useAppStore.getState().choroplethZoomMasked).toBe(false)

    carte.zoomTo(CHOROPLETH_MAX_ZOOM + 1)
    expect(useAppStore.getState().choroplethZoomMasked).toBe(true)

    carte.zoomTo(CHOROPLETH_ZOOM_UNMASK - 0.5)
    expect(useAppStore.getState().choroplethZoomMasked).toBe(false)
  })

  it('⭐⭐ le démontage NETTOIE le drapeau — pas de contrôles grisés à vie', () => {
    // La carte part avec son abonnement : plus aucun geste de zoom ne pourrait relever le
    // drapeau. Le laisser à `true` griserait le curseur pour toute la session.
    const { carte, vue } = renderAvecCarte(8)
    carte.zoomTo(CHOROPLETH_MAX_ZOOM + 1)
    expect(useAppStore.getState().choroplethZoomMasked).toBe(true)

    vue.unmount()
    expect(useAppStore.getState().choroplethZoomMasked).toBe(false)
  })

  it('n’écrit rien au store tant qu’aucune bascule n’a lieu', () => {
    // Un `set` par frame de zoom re-rendrait tous les abonnés du store (dont la légende) —
    // exactement ce que le booléen à mémoire existe pour éviter.
    // ⚠️ L'espion est INJECTÉ DANS LE STORE, jamais posé sur `getState()` (correctif de revue
    // `-g2`) : Zustand construit un NOUVEL objet d'état à chaque `set`, donc un
    // `vi.spyOn(getState(), …)` observe un instantané que la première écriture remplace — et
    // il est de surcroît aveugle à tout ce qui a été écrit avant sa pose. Injecté, il survit
    // aux `set` et compte depuis le montage.
    const reel = useAppStore.getState().setChoroplethZoomMasked
    const spy = vi.fn(reel)
    useAppStore.setState({ setChoroplethZoomMasked: spy })

    const { carte } = renderAvecCarte(8)
    carte.zoomTo(8.2)
    carte.zoomTo(8.4)
    carte.zoomTo(9)
    expect(spy).not.toHaveBeenCalled()

    useAppStore.setState({ setChoroplethZoomMasked: reel })
  })
})
