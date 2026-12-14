// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * La mention de la diffusion (story `backlog-sensibilite-7`, AC4) : « Certaines observations sont
 * diffusées à la commune, à la maille de 5 ou 10 km ou au département, selon les règles de leur
 * producteur. » Hors clé `diffusion_affichage` : toujours présente quand elle a un objet, jamais
 * sinon. Le texte vient de `textesDiffusion.ts`, identique au caractère près partout.
 *
 * Présentationnel : l'appelant décide si la fiche porte une observation non précise (territoire :
 * `Σ nb_obs_diluees > 0` hors filtres ; fiche espèce ou taxon : `meta.nb_non_ponctuelles > 0`).
 */
import { MENTION_DIFFUSION } from '@/lib/sensibilite/textesDiffusion'

export function MentionDiffusion({ visible, className = '' }: { visible: boolean; className?: string }) {
  if (!visible) return null
  return (
    <p className={`text-xs text-gray-600 ${className}`} data-testid="mention-diffusion">
      {MENTION_DIFFUSION}
    </p>
  )
}
