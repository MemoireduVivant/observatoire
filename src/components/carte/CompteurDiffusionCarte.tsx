// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Compteur de carte (story `backlog-sensibilite-7`, AC6) : « N observations diffusées à une échelle
 * plus large ne sont pas dessinées » (points) ou « … ne sont pas représentées à cette échelle »
 * (mailles, D-R15b). Présent même à 0 dès que la route a servi le chiffre ; jamais un 0 inventé
 * quand elle ne l'a pas servi (`n` absent ⇒ rien). Sur la carte du territoire, `ObsMap` ne le monte
 * que si le signal `compteursCarte` de `diffusion_affichage` est vrai (story `backlog-sensibilite-11`,
 * AC11) ; sur la fiche espèce, hors clé (D11-14).
 * Annoncé par `aria-live="polite"` quand les filtres le font changer. Lien « pourquoi ? » vers la
 * section fixe des mentions légales. Partagé par la carte du territoire et celle des fiches.
 */
import LienInterne from '@/components/LienInterne'
import {
  HREF_EXPLICATION_DIFFUSION,
  LIBELLE_POURQUOI,
  texteCompteurMailles,
  texteCompteurPoints,
} from '@/lib/sensibilite/textesDiffusion'

export function CompteurDiffusionCarte({
  n,
  vue,
  className = '',
}: {
  n: number | undefined
  vue: 'points' | 'mailles'
  className?: string
}) {
  // La région `aria-live` reste montée pendant un rechargement (`n` absent) : un conteneur démonté
  // puis remonté avec son texte n'est pas annoncé. Seul son contenu apparaît et disparaît.
  return (
    <div aria-live="polite" aria-atomic="true">
      {n !== undefined && (
        <div
          className={`rounded-lg bg-white/90 px-2 py-1 text-xs text-gray-700 shadow ${className}`}
          data-testid="compteur-diffusion-carte"
        >
          <span>{vue === 'points' ? texteCompteurPoints(n) : texteCompteurMailles(n)}</span>{' '}
          <LienInterne href={HREF_EXPLICATION_DIFFUSION} className="underline">
            {LIBELLE_POURQUOI}
          </LienInterne>
        </div>
      )}
    </div>
  )
}
