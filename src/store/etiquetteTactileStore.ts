// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ÉTIQUETTE TACTILE OUVERTE (story backlog-smartphone-10, D1, N-1).
 *
 * Au doigt, le premier toucher d'un graphique ouvre une étiquette (le bandeau fixé en bas
 * d'écran, `BandeauEtiquette`) au lieu de filtrer. **Une** étiquette à la fois pour toute la
 * page : la pilule Sommaire (montée hors de l'arbre des graphiques) et le bandeau (monté une fois
 * dans le layout) la lisent, d'où un store et pas un contexte de rendu.
 *
 * ⛔ **Ce store ne porte JAMAIS un filtre.** L'étiquette est un état d'interface ; le filtre reste
 * émis par le `onSelect` de la présentation, traduit par son conteneur comme au clic souris. Le
 * bouton de l'étiquette (`action.run`) rejoue ce geste, il ne l'imite pas.
 */
import { create } from 'zustand'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import type { ActionEtiquette } from '@/lib/responsive/etiquetteTactile'

/** Le bouton de l'étiquette : rejoue le `onSelect` du clic souris. Contrat : `etiquetteTactile.ts`. */
export type { ActionEtiquette }

export interface Etiquette {
  /** Identifie l'élément touché (instance du graphique + valeur) : re-toucher la même ferme (P3-2). */
  cle: string
  /** Instance du graphique qui l'a ouverte (halo, fermeture au démontage). */
  instance: string
  /** Valeur de l'élément touché (halo). */
  valeur: string | number
  /** Les props de l'infobulle, SANS `actions` : le bandeau porte le bouton à leur place. */
  contenu: Omit<ChartTooltipContentProps, 'actions'>
  /** `null` : valeur déjà filtrée (F4), aucun bouton qui bascule. */
  action: ActionEtiquette | null
  /** Valeur déjà filtrée : ouvre l'entonnoir de la stat. `null` : mention seule, jamais un bouton mort. */
  voirFiltres: (() => void) | null
  /** Étiquette d'information seule (story 11) : ni bouton, ni « Déjà filtré ». */
  lecture?: boolean
  /** Point du toucher (coordonnées d'écran), pour ne pas le recouvrir (P3-4c). */
  ancre: { x: number; y: number } | null
}

interface EtatEtiquetteTactile {
  ouverte: Etiquette | null
  /** Ouvre ; sur la même `cle`, ferme (P3-2) ; sur une autre, remplace (une étiquette à la fois). */
  ouvrir: (e: Etiquette) => void
  fermer: () => void
  /** Ferme seulement si l'étiquette ouverte appartient à `instance`. */
  fermerSi: (instance: string) => void
}

export const useEtiquetteTactileStore = create<EtatEtiquetteTactile>((set) => ({
  ouverte: null,
  ouvrir: (e) => set((s) => ({ ouverte: s.ouverte?.cle === e.cle ? null : e })),
  fermer: () => set((s) => (s.ouverte === null ? s : { ouverte: null })),
  fermerSi: (instance) => set((s) => (s.ouverte?.instance === instance ? { ouverte: null } : s)),
}))
