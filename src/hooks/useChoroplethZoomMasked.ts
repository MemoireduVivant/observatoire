// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useRef, useState } from 'react'
import type * as maplibregl from 'maplibre-gl'
import { nextZoomMasked } from '@/lib/choroplethLegendState'
import { useAppStore } from '@/store/useAppStore'

/**
 * Le seul câblage impur de la story `backlog-choropleth-g1-legende-dit-vrai` : il transforme
 * un flux d'événements MapLibre en **un booléen stable**, que le réducteur pur consomme.
 *
 * ⚠️ **Un booléen, jamais le zoom brut.** Un `setState(map.getZoom())` re-rendrait la légende
 * à chaque frame d'un zoom continu — pour une valeur qui, dans 99 % des frames, ne change
 * rien à ce qui est affiché. Ici l'état ne bouge qu'aux deux bascules réelles.
 *
 * ⚠️ **L'état initial est `false`, et il n'est JAMAIS semé depuis `map.getZoom()`** (AC6a).
 * Le bandeau de masquage est la réponse à un **geste** — zoom manuel, sélection de zone — pas
 * un message d'accueil. Semer depuis la carte au montage le ferait apparaître au chargement
 * d'une instance cadrée haut, c'est-à-dire transformer la réparation de `-f` en nouveau
 * message d'accueil anxiogène.
 *
 * ⚠️ Le prédicat de bascule vit dans `nextZoomMasked` (module pur, hystérésis AC6b) : ne
 * jamais réécrire ici une comparaison de zoom à la main. La sémantique **exclusive** du
 * `maxzoom` MapLibre est exactement ce qu'on oublie en la recopiant (leçon D5 de `-f`).
 *
 * @param mapRef ref MapLibre — `undefined` accepté : la légende est rendue sans props par
 *   `a11y-sweep.test.tsx`, et le hook doit alors être totalement inerte.
 * @param ready la carte est-elle chargée ? La ref est encore `null` au premier rendu ;
 *   c'est ce drapeau (et non la ref, qui ne déclenche aucun re-render) qui fait
 *   ré-exécuter l'abonnement au bon moment.
 */
export function useChoroplethZoomMasked(
  mapRef: React.RefObject<maplibregl.Map | null> | undefined,
  ready: boolean,
): boolean {
  const [masked, setMasked] = useState(false)
  // L'état lu dans le listener doit être le COURANT, pas celui capturé par la closure de
  // l'effet : sans cette ref, l'hystérésis raisonnerait éternellement depuis `false` et le
  // bandeau se retirerait dès la première frame redescendue sous le seuil de sortie.
  //
  // ⚠️ **Elle n'est écrite QUE dans le listener, JAMAIS pendant le rendu** (correctif de
  // revue). Un `maskedRef.current = masked` en phase de rendu paraît anodin — c'est le
  // miroir habituel d'un state — mais ici la ref n'est pas un miroir : elle EST la mémoire
  // de l'hystérésis, et le listener l'écrit avant que React n'ait commité le state
  // correspondant. La légende s'abonne au store entier, donc n'importe quelle écriture du
  // store la re-rend : un rendu commité dans cette fenêtre remettait la ref à l'ancienne
  // valeur, et le tick de zoom suivant re-décidait depuis `false`. Dans la zone morte, ça
  // rend exactement le clignotement que l'hystérésis existe pour empêcher.
  const maskedRef = useRef(false)

  useEffect(() => {
    const map = mapRef?.current
    if (!ready || !map) return

    const onZoom = () => {
      const suivant = nextZoomMasked(maskedRef.current, map.getZoom())
      if (suivant !== maskedRef.current) {
        maskedRef.current = suivant
        setMasked(suivant)
        // ⚠️ Story backlog-choropleth-g2 (AC7) — publié au store pour la SIDEBAR, qui ne peut
        // pas le déduire : cet état vit ici, au-dessus de la carte, et porte une hystérésis à
        // mémoire. Sans ce canal, le curseur d'opacité resterait actif et sans effet visible
        // au-delà du seuil — un contrôle qui ment, ce que le lot entier existe pour supprimer.
        //
        // ⚠️ Écrit DANS la bascule, jamais à chaque tick : le garde `suivant !== …` ci-dessus
        // est ce qui empêche un `set` par frame de zoom. Zustand notifie tous ses abonnés à
        // chaque `set`, et la légende s'abonne au store entier — écrire à chaque tick la
        // re-rendrait à chaque frame, exactement ce que le booléen existe pour éviter.
        useAppStore.getState().setChoroplethZoomMasked(suivant)
      }
    }

    map.on('zoom', onZoom)
    return () => {
      map.off('zoom', onZoom)
      // ⚠️ La carte s'en va (démontage, changement de vue) : on ne laisse PAS un `true` mort
      // derrière soi. Il grisrait les contrôles de la sidebar pour toute la session, sans
      // qu'aucun geste de zoom ne puisse plus jamais le relever — l'abonnement est parti.
      //
      // ⚠️ **Les TROIS porteurs de l'état sont remis ensemble** (correctif de revue `-g2`) :
      // la ref (mémoire de l'hystérésis), le state React (ce que la légende rend) et le store
      // (ce que la sidebar grise). La première version oubliait `setMasked` : si l'effet se
      // re-souscrit SANS démontage (changement de `ready` ou d'identité de `mapRef`), la
      // légende continuait d'afficher « Choroplèthe masqué à ce niveau de zoom » — bouton de
      // retour compris — pendant que le store disait `false` et que le curseur d'opacité de la
      // sidebar redevenait actif : les deux organes que cette story vient de câbler ensemble
      // se contredisaient. Non atteignable aujourd'hui (`mapReady` est monotone), mais un
      // trou qu'aucun test de démontage ne peut voir.
      if (maskedRef.current) {
        maskedRef.current = false
        setMasked(false)
        useAppStore.getState().setChoroplethZoomMasked(false)
      }
    }
  }, [mapRef, ready])

  return masked
}
