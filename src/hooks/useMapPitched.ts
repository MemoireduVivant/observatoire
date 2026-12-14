// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useRef, useState } from 'react'
import type * as maplibregl from 'maplibre-gl'
import { estInclinee, prochainEtat } from '@/lib/carte/orientationCamera'

/**
 * La carte est-elle en **vue inclinée** ? — story `backlog-carte-terrain-3d`, garde-fou UX n°3.
 *
 * ⚠️ **Accroché au PITCH, jamais au toggle « Relief 3D »**, et c'est tout l'objet de ce hook.
 * Le biais que la mention en légende signale — *en perspective, une commune au premier plan
 * occupe trois fois plus de pixels qu'une commune identique au fond* — n'est pas produit par le
 * relief : il est produit par **l'inclinaison**. Or le visiteur peut incliner à la main (clic
 * droit, `Ctrl`+glisser) **sans avoir activé le relief**. Une mention accrochée au toggle
 * mentirait donc exactement dans le cas où personne ne l'a demandée, et se tairait dans l'autre.
 *
 * ⚠️ **Un booléen, jamais le pitch brut** — même discipline que `useChoroplethZoomMasked` : un
 * `setState(map.getPitch())` re-rendrait la légende à chaque frame d'une inclinaison continue,
 * pour une valeur qui ne change rien à ce qui est affiché. L'état ne bouge qu'à la bascule.
 *
 * ⚠️ **Le seuil et le rythme sont ceux du bouton « Remettre à plat »** (story
 * `backlog-carte-orientation-nord-inclinaison`, D7), lus dans `orientationCamera.ts` : inclinée
 * au-delà de 1°, la mention apparaît dès le franchissement, pendant le geste, et ne disparaît
 * qu'au relâchement (`moveend`). La version précédente disait `pitch > 0` « sans hystérésis »,
 * au motif que MapLibre ramène franchement à 0. C'est vrai pour le relief et pour le bouton,
 * faux pour un redressement à la main, qui laisse 0,3° : la mention restait affichée pour une
 * inclinaison invisible, et elle se serait affichée sans bouton pour la corriger. Le bouton et
 * la mention lisent la même règle : l'un n'est jamais là sans l'autre.
 *
 * @param mapRef ref MapLibre — `undefined` accepté : la légende est rendue sans props par
 *   `a11y-sweep.test.tsx`, et le hook doit alors être totalement inerte.
 * @param ready la carte est-elle chargée ? La ref est encore `null` au premier rendu, et une
 *   ref ne déclenche aucun re-render — sans ce drapeau, l'abonnement ne serait jamais posé.
 */
export function useMapPitched(
  mapRef: React.RefObject<maplibregl.Map | null> | undefined,
  ready: boolean,
): boolean {
  const [pitched, setPitched] = useState(false)
  const pitchedRef = useRef(false)

  useEffect(() => {
    const map = mapRef?.current
    if (!ready || !map) return

    const evaluer = (finDeGeste: boolean) => {
      const suivant = prochainEtat(pitchedRef.current, estInclinee(map.getPitch()), finDeGeste)
      if (suivant !== pitchedRef.current) {
        pitchedRef.current = suivant
        setPitched(suivant)
      }
    }
    const onPitch = () => evaluer(false)
    const onMoveEnd = () => evaluer(true)

    // ⚠️ Semé À L'ABONNEMENT, contrairement au bandeau de masquage par le zoom (qui, lui, est
    // la réponse à un GESTE et ne doit jamais accueillir le visiteur). Ici la situation est
    // inverse : un tenant peut ouvrir sa carte DÉJÀ inclinée (défaut `terrain3d` allumé), et
    // c'est précisément le cas où l'avertissement doit être là dès la première seconde —
    // le visiteur n'a rien fait, la déformation est pourtant à l'écran.
    evaluer(true)

    map.on('pitch', onPitch)
    map.on('moveend', onMoveEnd)
    return () => {
      map.off('pitch', onPitch)
      map.off('moveend', onMoveEnd)
      // On ne laisse pas un `true` mort derrière soi : plus aucun événement ne pourrait le
      // relever, l'abonnement étant parti.
      if (pitchedRef.current) {
        pitchedRef.current = false
        setPitched(false)
      }
    }
  }, [mapRef, ready])

  return pitched
}
