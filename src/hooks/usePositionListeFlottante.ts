// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  calculerPositionListe,
  memePosition,
  positionInitiale,
  type OptionsPosition,
  type PositionListe,
  type VueVisible,
} from '@/lib/responsive/positionListeFlottante'

/**
 * La partie visible de l'écran (story backlog-smartphone-6, D1) : le viewport VISUEL, que le
 * clavier virtuel réduit et décale, exprimé dans les coordonnées du viewport de mise en page.
 * Repli sur la fenêtre entière quand l'API manque (jsdom, navigateurs anciens).
 */
export function lireVueVisible(): VueVisible {
  const vv = window.visualViewport
  if (vv && [vv.offsetTop, vv.height, vv.offsetLeft, vv.width].every(Number.isFinite)) {
    return { haut: vv.offsetTop, bas: vv.offsetTop + vv.height, gauche: vv.offsetLeft, droite: vv.offsetLeft + vv.width }
  }
  return { haut: 0, bas: window.innerHeight, gauche: 0, droite: window.innerWidth }
}

/**
 * La position d'une liste portalisée en `position: fixed`, recalculée tant qu'elle est ouverte.
 *
 * Écoute, liste ouverte seulement : `visualViewport` `resize` et `scroll` (le clavier virtuel iOS
 * ne déclenche NI `resize` sur `window`, NI de défilement : il ne modifie que `visualViewport`),
 * `window` `resize`, et `scroll` en CAPTURE (un `scroll` ne bouillonne pas : sans la capture, la
 * liste resterait figée pendant que le champ glisse dans une zone qui défile).
 *
 * ⚠️ Ne réécrit l'état QUE si la position a changé : branché sur `scroll` en capture, le calcul
 * reçoit le défilement de tout élément de la page, y compris celui de la liste elle-même ; sans
 * cette garde, chaque image de défilement re-rendait toute la liste d'options. La comparaison se
 * fait sur une ref AVANT `setState`, pas dans un updater : un updater qui rend l'état inchangé
 * coûte quand même un rendu du composant (le bail-out de React vient après).
 *
 * ⛔ Ce que le hook ne fait pas (D4) : il ne ferme rien, ne gère ni le clic extérieur, ni le
 * clavier, ni la fermeture quand le champ sort de sa zone qui défile. Il rend une position.
 *
 * `recalculer` est stable : l'appelant le rappelle quand la mise en page DU COMPOSANT bouge sans
 * qu'aucun événement ne parte (pastille de filtre qui apparaît au-dessus du champ, résultats qui
 * arrivent). Le calcul à l'ouverture est fait ici, avant la peinture (`useLayoutEffect`).
 */
export function usePositionListeFlottante(
  ancreRef: RefObject<HTMLElement | null>,
  ouvert: boolean,
  { hauteurMax, largeurMin }: OptionsPosition,
): { position: PositionListe; recalculer: () => void } {
  const [position, setPosition] = useState(() => positionInitiale(hauteurMax))
  const derniere = useRef(position)

  const recalculer = useCallback(() => {
    const ancre = ancreRef.current
    if (!ancre) return
    const suivante = calculerPositionListe(ancre.getBoundingClientRect(), lireVueVisible(), { hauteurMax, largeurMin })
    if (memePosition(derniere.current, suivante)) return
    derniere.current = suivante
    setPosition(suivante)
  }, [ancreRef, hauteurMax, largeurMin])

  useLayoutEffect(() => {
    if (ouvert) recalculer()
  }, [ouvert, recalculer])

  useEffect(() => {
    if (!ouvert) return
    const vv = window.visualViewport
    window.addEventListener('scroll', recalculer, true)
    window.addEventListener('resize', recalculer)
    vv?.addEventListener('resize', recalculer)
    vv?.addEventListener('scroll', recalculer)
    // Un `resize` du viewport visuel parti entre le calcul à l'ouverture (avant peinture) et la pose
    // des écouteurs (après) serait perdu : sur iOS le clavier s'ouvre au tap qui ouvre la liste.
    recalculer()
    return () => {
      window.removeEventListener('scroll', recalculer, true)
      window.removeEventListener('resize', recalculer)
      vv?.removeEventListener('resize', recalculer)
      vv?.removeEventListener('scroll', recalculer)
    }
  }, [ouvert, recalculer])

  return { position, recalculer }
}
