// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Hauteur réservée de la carte d'occurrence — **source unique**, et volontairement
 * SANS MapLibre.
 *
 * ⚠️ **Pourquoi un module à part plutôt que la constante là où elle vivait**
 * (story 28-5.2). Elle était déclarée dans `EspeceMap.tsx`, qui importe `maplibre-gl`
 * dès son module load. Le placeholder de la sentinelle de montage paresseux en a besoin,
 * or l'importer depuis `EspeceMap` faisait charger `maplibre-gl` **en jsdom** dans tout
 * fichier de tests qui mocke `EspeceMapClientLoader` : mesuré le 2026-09-07, deux suites
 * tombaient d'un coup sur `window.URL.createObjectURL is not a function`. Recopier le
 * littéral à la place aurait fait diverger le placeholder de la carte au premier
 * changement de hauteur, **silencieusement** — c'est-à-dire ré-introduire le CLS que
 * cette constante existe pour tuer.
 *
 * `EspeceMap.tsx` la RÉ-EXPORTE : tous ses importeurs historiques sont inchangés.
 */

/** Hauteur partagée loader / placeholder / carte, pour éviter les CLS. */
export const ESPECE_MAP_HEIGHT_CLASSES = 'h-[480px] sm:h-[600px]'

/**
 * Attribut de DÉBORD de la boîte de la carte (story `backlog-smartphone-13`, D4). Sous 640 px,
 * dans une stat sans cadre (`[data-cadre-stat]`, story 12), la règle de `globals.css` qui porte
 * déjà le bord des zones qui défilent lui donne la même marge négative : la carte va jusqu'au bord
 * de l'écran. Au-delà de 640, ou hors d'une stat sans cadre, l'attribut est inerte.
 */
export const ATTR_BORD_ECRAN = 'data-bord-ecran'

/**
 * Coins de la carte et de ce qui la recouvre (D6) : droits sous 640, où elle touche les bords de
 * l'écran ; arrondis au-delà, comme avant.
 */
export const ESPECE_MAP_COINS_CLASSES = 'sm:rounded-xl'

/**
 * Les props de la BOÎTE de la carte : hauteur ET débord, d'un seul objet, pour ses trois sites
 * (racine d'`EspeceMap`, placeholder du chargeur, placeholder du montage paresseux). Une largeur
 * posée sur un seul des trois ferait sauter la page au montage, comme une hauteur recopiée
 * (garde `especeMapBoiteCablage.test.ts`).
 *
 * ⛔ Pas de `w-full` : une largeur fixée à 100 % ne s'étend pas sous une marge négative, la boîte
 * ne ferait que glisser à gauche (mesuré : bord droit resté à 16 px de l'écran). Une boîte en
 * bloc prend déjà toute la largeur de son parent, et s'élargit de la marge négative.
 */
export function propsBoiteCarte(classesEnPlus?: string) {
  return {
    className: `relative ${ESPECE_MAP_HEIGHT_CLASSES}${classesEnPlus ? ` ${classesEnPlus}` : ''}`,
    [ATTR_BORD_ECRAN]: '',
  } as const
}
