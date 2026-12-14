// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LES PIÈCES DU RÉSUMÉ DES FILTRES DANS LE MENU DE LA PAGE (story backlog-bandeau-3, AC10, AC11) :
 * le titre et son compte, « Modifier les filtres », le Retour de l'écran « Filtres ». Communes à la
 * barre du territoire (`FilterBar`), à celle des fiches (`FicheFiltres`) et au menu de l'accueil
 * Espèces (`ResumeFiltresEspeces`, story backlog-bandeau-7), qui y rendent chacun leur corps de
 * feuille, et leurs pastilles là où le résumé en porte, jamais une copie.
 *
 * Couche `src/components/filters/` : présentationnelle, ZÉRO import de store (`storeAgnostic.test.ts`).
 */

import React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEcranSuivant } from './FeuilleEcranSuivant'
import { annonceFiltresActifs } from './FilterSheetTrigger'
import type { AncreVisite } from '@/lib/visites/types'

/** Ce que la barre publie pour le menu de la page (story backlog-bandeau-3). */
export interface EtatFiltresActifs {
  nb: number
  effacable: boolean
}

/**
 * Le pied de l'écran « Filtres » du menu : un second Retour, qui dit le nombre du pied du menu
 * (backlog-smartphone-5, D6 : le même nombre, lu au même endroit). Patron d'`EcranDeChoix`.
 */
export function PiedRetourFiltres({ onRetour }: { onRetour: () => void }) {
  const compte = useEcranSuivant()?.compte ?? null
  return (
    <button
      type="button"
      onClick={onRetour}
      className="flex min-h-11 w-full items-center justify-center gap-1 rounded-full border border-black/10 survol-voile px-5 text-sm font-medium text-(--color-accent-ink-site) transition-colors focus-visible:outline-2 focus-visible:outline-offset-1"
    >
      <ChevronLeft size={18} strokeWidth={2.5} aria-hidden="true" />
      {compte ? `Retour · ${compte}` : 'Retour'}
    </button>
  )
}

/**
 * Le bouton « Modifier les filtres » du résumé, commun au territoire, aux fiches et à l'accueil
 * Espèces (story backlog-bandeau-7). `dataTour` : l'ancre de visite qui y mène (`especes.tiroir-filtres`).
 * `nb` : le nombre de filtres actifs, en badge `aria-hidden` et dans le nom accessible, pour le
 * résumé d'une seule ligne de l'accueil Espèces (D7-7) ; absent, rien ne change.
 */
export function BoutonModifierFiltres({ onClick, dataTour, nb }: { onClick: () => void; dataTour?: AncreVisite; nb?: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-tour={dataTour}
      data-testid="menu-filtres-modifier"
      aria-label={nb !== undefined && nb > 0 ? `Modifier les filtres, ${annonceFiltresActifs(nb)}` : undefined}
      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-field-border/50 input-search-bg survol-voile transition-colors px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-1"
    >
      <span className="flex items-center gap-2">
        <span className="text-gradient">Modifier les filtres</span>
        {nb !== undefined && nb > 0 && (
          <span
            aria-hidden="true"
            className="h-5 min-w-[20px] rounded-full bg-(--color-accent) px-1.5 text-center text-xs font-bold leading-5 text-(--color-on-accent)"
          >
            {nb}
          </span>
        )}
      </span>
      <ChevronRight size={18} strokeWidth={2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
    </button>
  )
}

/** Le titre du résumé des filtres dans le menu : « Filtres » et son compte. */
export function TitreResumeFiltres({ id, titre, nb }: { id: string; titre: string; nb: number }) {
  return (
    <h3 id={id} className="flex items-center gap-2 text-base font-bold">
      <span className="text-gradient">{titre}</span>
      {nb > 0 && (
        <span
          aria-hidden="true"
          className="h-5 min-w-[20px] rounded-full bg-(--color-accent) px-1.5 text-center text-xs font-bold leading-5 text-(--color-on-accent)"
        >
          {nb}
        </span>
      )}
    </h3>
  )
}
