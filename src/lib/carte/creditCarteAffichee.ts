// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le crédit d'un export de carte, depuis l'état de la page territoire (story
 * `backlog-carte-credits-3`). Un seul endroit sait quel fond une capture a dessiné : la modale
 * d'export (PDF) et le PNG individuel de la carte l'appellent tous deux.
 *
 * Fonction PURE de l'état reçu : l'appelant lui passe `useAppStore.getState()` AU MOMENT de la
 * capture, jamais un état lu au montage (le fond peut changer entre l'ouverture et l'export).
 */
import { MAPTILER_CONFIG } from '@/config/maptiler'
import { fondDessine } from '@/lib/basemapConfig'
import { fondCaptureHorsEcran, formaterCreditExport } from './creditsCarte'

/** Quel fond une capture de carte a dessiné : celui de l'écran, ou celui de la capture hors écran. */
export type CibleCreditCarte = 'affiche' | 'horsEcran'

/** La part de l'état dont dépend le crédit : jamais le store entier. */
export interface EtatCreditCarte {
  mapStyle: string
  adminBasemapsConfig: { custom?: readonly { key: string }[] } | null
  adminAttributionGeo: string | null
}

/**
 * `cleMaptilerEnv` choisit le fond hors écran (`fondCaptureHorsEcran`, backlog-fonds-libres-7) : par
 * défaut celle que `captureMapImage` lit, pour que crédit et image ne divergent pas.
 */
export function creditCarteDepuisEtat(
  etat: EtatCreditCarte,
  cible: CibleCreditCarte,
  cleMaptilerEnv: string = MAPTILER_CONFIG.apiKey,
): string {
  const basemaps = etat.adminBasemapsConfig ?? {}
  const fond = cible === 'affiche' ? fondDessine(etat.mapStyle, basemaps.custom ?? []) : fondCaptureHorsEcran(cleMaptilerEnv)
  return formaterCreditExport(fond, basemaps, etat.adminAttributionGeo)
}
