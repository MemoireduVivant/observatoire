// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-cliquables-3` : la main sur les couches cliquables d'une carte, par un seul appel.
 *
 * Le canevas MapLibre échappe à toute règle CSS : son curseur se pose en JS, couche par couche.
 * Chaque carte recopiait deux lignes `mouseenter` / `mouseleave`, et la fiche espèce les avait
 * oubliées sur ses mailles. Toute couche passée à `map.on('click', couche, …)` passe aussi ici, au
 * même endroit (garde `__tests__/curseurCouchesCablage.test.ts`, valve `curseur-couche-exempt:`).
 *
 * ⚠️ **Un ensemble des couches survolées PAR CARTE**, pas un `''` à chaque sortie : quitter un
 * point isolé pour une grappe voisine émet l'entrée de la grappe AVANT la sortie du point, et la
 * sortie rendait la flèche alors que la main était due. La flèche ne revient qu'à ensemble vide
 * (`''` : la carte reprend son `grab`). L'ensemble rend aussi inoffensif un branchement répété
 * quand le style recrée les couches.
 */
import type { Map as CarteMapLibre } from 'maplibre-gl'
import { CURSOR_CLICKABLE } from '@/components/dashboards/representations/gestureAffordance'

const survolees = new WeakMap<CarteMapLibre, Set<string>>()

function ensembleDe(map: CarteMapLibre): Set<string> {
  let ensemble = survolees.get(map)
  if (!ensemble) {
    ensemble = new Set()
    survolees.set(map, ensemble)
  }
  return ensemble
}

/**
 * Branche le curseur « main » sur `couches`. Renvoie le détacheur : il retire ses écouteurs et ses
 * couches de l'ensemble, et rend la flèche si plus rien de cliquable n'est survolé.
 */
export function brancherCurseurCouches(map: CarteMapLibre, couches: readonly string[]): () => void {
  const ensemble = ensembleDe(map)
  const ecouteurs = couches.map((couche) => {
    const entrer = () => {
      ensemble.add(couche)
      map.getCanvas().style.cursor = CURSOR_CLICKABLE
    }
    const sortir = () => {
      ensemble.delete(couche)
      // Une couche retirée du style pendant le survol n'émet jamais son `mouseleave` : on l'oublie ici,
      // sinon la main resterait collée.
      for (const autre of ensemble) if (!map.getLayer(autre)) ensemble.delete(autre)
      if (ensemble.size === 0) map.getCanvas().style.cursor = ''
    }
    map.on('mouseenter', couche, entrer)
    map.on('mouseleave', couche, sortir)
    return { couche, entrer, sortir }
  })

  return () => {
    let retire = false
    for (const { couche, entrer, sortir } of ecouteurs) {
      map.off('mouseenter', couche, entrer)
      map.off('mouseleave', couche, sortir)
      retire = ensemble.delete(couche) || retire
    }
    if (retire && ensemble.size === 0) map.getCanvas().style.cursor = ''
  }
}
