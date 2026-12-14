// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ModifiedAt } from './ModifiedAt'
import { AdminCardRepliable } from './AdminCardRepliable'
import { STYLE_ICONE, TEINTE_SECONDAIRE } from './teintes'

export { MARQUE_CARTE_MODIFIEE } from './AdminCardRepliable'

export interface AdminCardProps {
  titre: string
  icone: LucideIcon
  /** Date déjà formatée, ou `null` quand le réglage n'a jamais été enregistré. */
  modifieLe?: string | null
  /** Aide sous le titre, dans l'en-tête de la carte. */
  description?: ReactNode
  /**
   * Story backlog-admin-14b (AC14) : la carte se replie et se déplie par son titre. Réservé aux
   * pages les plus lourdes (Page Espèces, Boutons et filtres). Ouverte au départ, état non
   * persisté.
   */
  repliable?: boolean
  /**
   * La carte porte une modification non enregistrée : repliée, elle le dit dans son en-tête, pour
   * que le compte de la barre d'enregistrement reste lisible. Sans effet sur une carte dépliée.
   */
  modifiee?: boolean
  children: ReactNode
}

/**
 * Carte de l'admin : une carte par sujet, pleine largeur dans `AdminPage`.
 *
 * L'en-tête est toujours le même : icône et titre, puis « Modifié le » juste dessous, puis l'aide.
 * Classes reprises du patron majoritaire (`modern-card p-6 space-y-4`, 66 copies au 2026-10-02),
 * pour un rendu identique aux cartes écrites à la main.
 *
 * ⛔ Pas de `'use client'` ici : des pages serveur la rendent avec une icône-fonction. La variante
 * repliable (story backlog-admin-14b) délègue à `AdminCardRepliable`, avec l'icône déjà rendue.
 */
export function AdminCard({
  titre,
  icone: Icone,
  modifieLe = null,
  description,
  repliable = false,
  modifiee = false,
  children,
}: AdminCardProps) {
  const icone = <Icone size={22} className="shrink-0" style={STYLE_ICONE} />
  const entete = (
    <>
      <ModifiedAt valeur={modifieLe} />
      {description && <div className={`text-xs ${TEINTE_SECONDAIRE} mt-0.5`}>{description}</div>}
    </>
  )

  if (repliable) {
    return (
      <AdminCardRepliable titre={titre} icone={icone} entete={entete} modifiee={modifiee}>
        {children}
      </AdminCardRepliable>
    )
  }

  return (
    <div className="modern-card p-6 space-y-4">
      <div>
        <h2 className="text-base text-gradient flex items-center gap-1.5">
          {icone}
          {titre}
        </h2>
        {entete}
      </div>
      {children}
    </div>
  )
}
