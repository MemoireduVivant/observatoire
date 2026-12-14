// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les valeurs du réglage de chargement (story `backlog-chargement-orbes`, D1 et D3), déclarées UNE
 * fois : le schéma d'écriture (`themeSchema`), le résolveur (`resolveTheme`) et l'écran admin les
 * lisent ici.
 *
 * Module pur, sans import de `thinking-orbs` (garde `couleursThemeCablage.test.ts` : la librairie ne
 * s'importe que sous `src/components/ui/`). La parité avec les états publiés par la librairie est
 * vérifiée par `chargement.test.ts`, et par le typage de `OrbeChargement.tsx`.
 */

/** La forme des chargements : la roue d'avant la story (défaut), ou l'orbe en points. */
export const STYLES_CHARGEMENT = ['roue', 'orbe'] as const
export type StyleChargement = (typeof STYLES_CHARGEMENT)[number]

/**
 * La couleur des chargements : `unie`, la couleur de chargement partout (défaut) ; `rampe`, une
 * couleur fixe des graphiques par surface (table `TEINTE_PAR_SURFACE`, D5).
 */
export const TEINTES_CHARGEMENT = ['unie', 'rampe'] as const
export type TeinteChargement = (typeof TEINTES_CHARGEMENT)[number]

/**
 * Les animations de l'orbe, dans l'ordre de l'écran admin ; la première est le défaut. Verdict T0 :
 * les neuf états de la librairie, « variété avant tout ».
 *
 * ⛔ Le nom anglais d'un état n'est jamais affiché : le libellé décrit le mouvement, jamais une
 * machine qui « pense » (D3).
 */
export const ETATS_ORBE = [
  { id: 'breathing', libelle: 'Respiration' },
  { id: 'connecting', libelle: 'Maillage' },
  { id: 'weaving', libelle: 'Tressage' },
  { id: 'searching', libelle: 'Recherche' },
  { id: 'working', libelle: 'Orbites' },
  { id: 'listening', libelle: 'Ondulation' },
  { id: 'composing', libelle: 'Ruban' },
  { id: 'solving', libelle: 'Quarts de tour' },
  { id: 'shaping', libelle: 'Formes' },
] as const

export type EtatOrbe = (typeof ETATS_ORBE)[number]['id']

export const ETAT_ORBE_DEFAUT: EtatOrbe = ETATS_ORBE[0].id

export const IDS_ETATS_ORBE = ETATS_ORBE.map((e) => e.id) as [EtatOrbe, ...EtatOrbe[]]

/**
 * Taille de l'orbe sur l'écran d'attente des fiches, en pixels CSS, réglée par l'admin.
 * Hors bornes : refusé à l'écriture, servi comme le défaut à la lecture (une
 * valeur écrite en SQL), jamais ramené dans les bornes. Au-delà de 64, le dessin 64 est agrandi.
 */
export const TAILLE_ORBE_FICHE = { min: 64, max: 240, defaut: 160 } as const
