// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE LECTEUR DU GESTE (story backlog-smartphone-8, T1 ; partagé avec backlog-smartphone-10).
 *
 * R-1 (2026-10-07) : **ce qui dépend du survol se décide par le geste**, lu au
 * `pointerdown`, jamais par la largeur ni par l'appareil. Une tour à la souris dans une fenêtre
 * de 800 px garde son popover au survol ; un iPad en paysage (≥ 1024) touché du doigt reçoit le
 * calque. C'est l'exception datée à la doctrine « la largeur, jamais l'appareil » de
 * `touchTargets.ts` : elle ne vaut que pour CE qui dépend du survol, et le geste se lit au moment
 * du geste, jamais par une media query (`(pointer: coarse)` reste refusé).
 *
 * ⛔ Ne pas étendre l'usage à la mise en page (R-2) : la largeur décide de la mise en page.
 */
import { useCallback, useRef } from 'react'

export type Geste = 'doigt' | 'souris'

/** `touch` et `pen` sont un doigt (pas de survol utilisable) ; tout le reste est une souris. */
export function gesteDe(pointerType: string | null | undefined): Geste {
  return pointerType === 'touch' || pointerType === 'pen' ? 'doigt' : 'souris'
}

/**
 * Au-delà, un `pointerdown` mémorisé ne qualifie plus le clic qui suit. Un toucher se conclut
 * par son `click` en moins de 400 ms ; un appui long n'émet pas de `click` sur iOS. Sans cette
 * borne, un toucher annulé par un défilement (`pointercancel`, aucun `click`) qualifierait la
 * prochaine activation au CLAVIER, qui serait lue comme un doigt.
 */
export const DUREE_VALIDITE_GESTE_MS = 1500

/**
 * Mémorise le geste du dernier `pointerdown` d'un élément, pour le `click` qui le suit.
 *
 * `consommer()` rend `'doigt'`, `'souris'`, ou **`null` quand le clic n'a été précédé d'aucun
 * pointeur** : c'est une activation au clavier (Entrée, Espace), ou un `element.click()`.
 * Le geste est effacé à la lecture : un clic ne qualifie jamais le suivant.
 */
export function useDernierGeste(maintenant: () => number = Date.now) {
  const dernier = useRef<{ geste: Geste; t: number } | null>(null)

  const onPointerDown = useCallback(
    (e: { pointerType: string }) => {
      dernier.current = { geste: gesteDe(e.pointerType), t: maintenant() }
    },
    [maintenant],
  )

  const consommer = useCallback((): Geste | null => {
    const d = dernier.current
    dernier.current = null
    if (!d || maintenant() - d.t > DUREE_VALIDITE_GESTE_MS) return null
    return d.geste
  }, [maintenant])

  return { onPointerDown, consommer }
}
