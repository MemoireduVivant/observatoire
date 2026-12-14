// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Bouton SOBRE d'opt-in conscient à l'interactivité en mode dégradé volume (story opt-in #3, AC2).
 *
 * Le spike Phase 1 a tranché : le filtrage serveur (Chemin 2) est quasi-instantané → pas
 * d'avertissement dramatique ni de skeleton long. Un simple « Activer les filtres sur ce taxon ».
 * La porte de sortie « descendez d'un cran » (sous-groupes / fil d'Ariane) vit ailleurs dans la
 * fiche (`FicheSousGroupesDescente`, NON gaté par le volume) — ce bouton ne la duplique pas.
 *
 * Pur prop-driven (la bascule de l'état runtime vit dans le store, câblée par le parent). Tailwind
 * only, `'use client'`. Focus-visible respecté (anneau accent). Le `<button>` porte un libellé
 * textuel explicite (l'icône est `aria-hidden`).
 */

import React from 'react'
import { SlidersHorizontal } from 'lucide-react'

export interface FicheOptInBoutonProps {
  /** Arme l'opt-in (bascule l'état runtime du store à `true`). */
  onActivate: () => void
}

export default function FicheOptInBouton({ onActivate }: FicheOptInBoutonProps) {
  return (
    <button
      type="button"
      onClick={onActivate}
      data-testid="fiche-optin-bouton"
      data-tour="fiche.optin"
      className="mt-3 inline-flex items-center gap-2 rounded-lg border border-[color-mix(in_srgb,var(--color-accent)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-accent)_8%,transparent)] px-3 py-1.5 text-sm font-medium text-[var(--color-primary-ink-site)] transition-colors hover:bg-[color-mix(in_srgb,var(--color-accent)_16%,transparent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-1"
    >
      <SlidersHorizontal size={16} aria-hidden="true" className="shrink-0" />
      <span>Activer les filtres sur ce taxon</span>
    </button>
  )
}
