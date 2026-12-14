// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StateCreator } from 'zustand'
import type { AppState, ActiveNode } from './types'

/**
 * Story prep-postepic10-9 — slice « nœud actif » de la home espèce `/especes`.
 *
 * SOURCE DE VÉRITÉ UNIQUE de l'identité du taxon regardé (`{ rang, cdRef, nom }` + le
 * payload de rendu de la card), alimentée indifféremment par l'arbre (zone 4, clic
 * nœud → rang supra) OU la liste (zone 5, clic CardEspece → rang `'espece'`).
 *
 * Remplace les deux mémoires divergentes d'avant (`selected` espèce locale zone 5 ↔
 * `promotedTaxon` arbre dans `EspecesPageClient`) reliées par le canal lossy
 * `selectedFamille` (qui ne savait coder qu'une famille → l'identité espèce était
 * perdue, d'où le bug « clic espèce → info famille »). Un seul écrivain logique
 * (`setActiveNode`) ⇒ plus de primauté `promotedTaxon > selected` à arbitrer.
 *
 * Volontairement HORS de `FilterState` : c'est une IDENTITÉ (ce qu'on regarde), pas
 * un filtre (ce qui restreint la liste / illumine l'arbre). Le slice est minimal —
 * il ne pilote ni l'illumination ni le faceting (décision D3=B : ceux-ci restent sur
 * le canal filtres existant, écrit en parallèle par les call-sites).
 */
export type ActiveNodeSlice = Pick<AppState, 'activeNode' | 'setActiveNode'>

export const createActiveNodeSlice: StateCreator<AppState, [], [], ActiveNodeSlice> = (set) => ({
  activeNode: null,
  setActiveNode: (node) => set({ activeNode: node }),
})

export type { ActiveNode }
