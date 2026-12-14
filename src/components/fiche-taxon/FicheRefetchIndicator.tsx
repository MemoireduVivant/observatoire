// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Indicateur SOBRE et BREF du re-fetch serveur opt-in (story opt-in #3, AC3).
 *
 * Le spike Phase 1 a mesuré le Chemin 2 (filtrage serveur agrégé) à 50–130 ms : pas d'UX de
 * patience anxiogène, juste un signal discret « la vue se met à jour ». Erreur/timeout sont gérés
 * EN AMONT par `useFicheStatsRefetch` (dégradé gracieux AC-7.9 : stats null → totaux de montage,
 * jamais d'écran rouge) — ce composant ne porte QUE l'état « en vol ».
 *
 * a11y : `role="status"` + `aria-live="polite"` (annonce sobre, ne vole pas le focus) ; le spinner
 * est `aria-hidden` (le SENS passe par le texte). Respecte `prefers-reduced-motion` via la classe
 * globale `@media (prefers-reduced-motion: reduce)` de `globals.css`. Pur prop-driven, Tailwind only.
 */

import React from 'react'
import { Loader2 } from 'lucide-react'

export interface FicheRefetchIndicatorProps {
  /** `true` ⇒ un re-fetch serveur opt-in est en vol → l'indicateur est rendu. */
  active: boolean
}

export default function FicheRefetchIndicator({ active }: FicheRefetchIndicatorProps) {
  if (!active) return null
  return (
    <div
      data-testid="fiche-refetch-indicator"
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 text-sm text-gray-600"
    >
      <Loader2 size={15} aria-hidden="true" className="shrink-0 animate-spin" style={{ color: 'var(--color-accent-ink-site)' }} />
      <span>Mise à jour des statistiques…</span>
    </div>
  )
}
