// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Gouttière de ligne du panneau « Couches » — story backlog-couches-panneau-cosmetique
 * (T3 / ADR-04).
 *
 * ⚠️ Constantes PARTAGÉES, et non un `pl-6` recopié de chaque côté : le titre « Filtres »
 * (`ChoroplethTaxoSearch`) doit s'aligner sur les libellés des analyses
 * (`ChoroplethControls`), qui vivent dans un autre fichier. Un padding codé en dur se
 * décollerait au premier changement de taille d'icône — et l'icône passera à 18 le jour
 * où la ligne compacte arrivera (story `backlog-choroplethe-analyses-generiques`).
 *
 * Deux constantes et non une, parce que ce sont deux dimensions indépendantes :
 *  - `CHOROPLETH_ROW_PADDING_CLASS` = retrait de la LIGNE par rapport au bord du panneau ;
 *  - `CHOROPLETH_ROW_GUTTER_CLASS`  = écart icône → libellé À L'INTÉRIEUR de la ligne.
 * Le bouton d'analyse porte le premier (son fond de survol doit couvrir le padding), son
 * contenu porte le second. Les fusionner obligerait le fond de survol à s'arrêter au texte.
 */

/** Taille (px) des icônes de ligne — une seule valeur pour les deux fichiers. */
export const CHOROPLETH_ROW_ICON_SIZE = 15

/** Retrait horizontal d'une ligne du panneau. */
export const CHOROPLETH_ROW_PADDING_CLASS = 'px-3'

/** Écart icône → libellé. Change ici ⇒ les analyses ET « Filtres » bougent ensemble. */
export const CHOROPLETH_ROW_GUTTER_CLASS = 'flex items-center gap-2'
