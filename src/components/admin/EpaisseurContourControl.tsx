// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useId } from 'react'
import { AlertTriangle } from 'lucide-react'
import { FACTEURS_CONTOUR, FACTEUR_CONTOUR_DEFAUT, type FacteurContour } from '@/lib/polygonOutline'

// Story backlog-admin-26 (AC8) : l'épaisseur des contours, UN réglage commun à toutes les analyses.
// Depuis backlog-admin-27, il vaut pour toutes les cartes (pages territoire, exports, fiches). Curseur natif à crans sur les index de `FACTEURS_CONTOUR` (patron du
// curseur à crans de la page « Cartes »). Contrôlé : le brouillon de l'écran détient la valeur.
//
// ⛔ Aucune case ni bouton « supprimer les contours » (décision 3) : 0 est le cran le plus bas du
// même contrôle, avec un avertissement non bloquant.

/** Le libellé de chaque cran, dans l'ordre de `FACTEURS_CONTOUR`. */
const LIBELLES: Readonly<Record<FacteurContour, string>> = {
  0: 'Trait invisible',
  0.5: 'Fin',
  1: 'Normal',
  1.5: 'Épais',
}

interface Props {
  value: FacteurContour
  onChange: (f: FacteurContour) => void
}

export default function EpaisseurContourControl({ value, onChange }: Props) {
  const idAide = useId()
  const trouve = FACTEURS_CONTOUR.indexOf(value)
  const index = trouve < 0 ? FACTEURS_CONTOUR.indexOf(FACTEUR_CONTOUR_DEFAUT) : trouve
  const libelle = LIBELLES[FACTEURS_CONTOUR[index]]

  return (
    <div className="space-y-1.5 rounded-xl bg-white/5 p-4 border border-white/10">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-(--admin-text)">Épaisseur des contours</span>
        <span className="text-xs text-(--admin-text)">{libelle}</span>
      </div>
      <input
        type="range"
        min={0}
        max={FACTEURS_CONTOUR.length - 1}
        step={1}
        value={index}
        onChange={(e) => onChange(FACTEURS_CONTOUR[parseInt(e.target.value, 10)] ?? FACTEURS_CONTOUR[index])}
        aria-label="Épaisseur des contours"
        aria-valuetext={libelle}
        aria-describedby={idAide}
        className="w-full cursor-pointer"
      />
      <p id={idAide} className="text-xs text-(--admin-text-muted)">
        Vaut pour toutes les cartes de l’observatoire, pages territoire, images exportées et fiches
        comprises. Sur la carte d’accueil, le trait s’affine quand on la regarde de loin et
        s’épaissit quand on s’approche. Sur un territoire avec beaucoup de communes, un trait fin
        laisse mieux voir les couleurs. Le contour du territoire choisi garde toujours son épaisseur.
      </p>
      {value === 0 && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-(--admin-warning) bg-(--admin-warning)/8 p-2 text-xs text-(--admin-warning)"
        >
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>Sans trait visible, deux zones voisines de même couleur se confondent.</span>
        </div>
      )}
    </div>
  )
}
