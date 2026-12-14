// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La seule création d'une carte MapLibre de `src/`. Rend la carte, ou `null` si le constructeur
 * lève, quelle que soit l'erreur (navigateur sans WebGL2, dessin coupé) : la carte affichée montre
 * alors `CarteIndisponible` à sa place, l'export part sans image. Piège : une carte créée ailleurs
 * fait tomber toute sa page dans un tel navigateur ; la garde creerCarte.garde.test.ts l'arrête.
 */
import * as maplibregl from 'maplibre-gl'
import '@/lib/carte/workerMaplibre'

export function creerCarte(options: maplibregl.MapOptions): maplibregl.Map | null {
  try {
    return new maplibregl.Map(options)
  } catch (erreur) {
    console.error('Carte non créée : le navigateur ne peut pas la dessiner.', erreur)
    return null
  }
}
