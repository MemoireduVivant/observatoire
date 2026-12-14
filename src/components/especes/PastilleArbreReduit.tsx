// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'

/**
 * Story `backlog-filtres-especes-10` (AC3, amendé au gate visuel du 2026-10-02) — « Arbre réduit
 * aux 601 espèces retenues (sur 11 089) », posé sur l'arbre en mode retirer. Le libellé vient de
 * `libelleArbreReduit` ; `null` ⇒ rien.
 *
 * ⚠️ `role="status"` : le visiteur qui pose un filtre au clavier dans le panneau doit apprendre que
 * l'arbre a perdu des branches, sans aller le constater (les représentations visibles sont
 * `aria-hidden`, la table backbone est hors de sa vue).
 * ⚠️ `pointer-events-none` : la pastille est posée SUR le viewport pan/zoom ; elle ne doit voler ni
 * un clic de nœud ni le début d'un glisser.
 */
export default function PastilleArbreReduit({ libelle }: { libelle: string | null }) {
  if (!libelle) return null
  return (
    <div
      role="status"
      data-testid="arbre-reduit"
      className="pointer-events-none absolute left-3 bottom-3 z-10 rounded-full px-3 py-1 text-xs text-gray-700 modern-card modern-card-solid"
    >
      {libelle}
    </div>
  )
}
