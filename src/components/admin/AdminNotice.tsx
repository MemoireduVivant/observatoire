// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { ReactNode } from 'react'
import { CircleCheck, CircleX, Info, TriangleAlert, type LucideIcon } from 'lucide-react'

export type TonNotice = 'info' | 'avertissement' | 'erreur' | 'succes'

interface DefinitionTon {
  /** Jeton produit de `globals.css` (story backlog-admin-11), jamais une couleur du tenant. */
  jeton: string
  /** Opacité du fond teinté, composé sur la card. La garde `AdminNotice.test.tsx` la lit. */
  opaciteFond: number
  /** Lu par les lecteurs d'écran avant le message : le ton ne passe pas par la couleur seule. */
  libelle: string
  Icone: LucideIcon
  /** Classes littérales complètes : Tailwind ne génère jamais une classe construite. */
  classes: string
}

/**
 * Les quatre tons. Une information (la note la plus courante de l'admin) est en ardoise foncée,
 * sur un fond presque neutre ; l'ambre est réservé aux vrais avertissements.
 */
export const TONS_NOTICE: Record<TonNotice, DefinitionTon> = {
  info: {
    jeton: '--admin-note',
    opaciteFond: 0.08,
    libelle: 'Information :',
    Icone: Info,
    classes: 'text-(--admin-note) bg-(--admin-note)/8 border-(--admin-note)',
  },
  avertissement: {
    jeton: '--admin-warning',
    opaciteFond: 0.08,
    libelle: 'Avertissement :',
    Icone: TriangleAlert,
    classes: 'text-(--admin-warning) bg-(--admin-warning)/8 border-(--admin-warning)',
  },
  erreur: {
    jeton: '--admin-danger',
    opaciteFond: 0.08,
    libelle: 'Erreur :',
    Icone: CircleX,
    classes: 'text-(--admin-danger) bg-(--admin-danger)/8 border-(--admin-danger)',
  },
  succes: {
    jeton: '--admin-success',
    opaciteFond: 0.08,
    libelle: 'Succès :',
    Icone: CircleCheck,
    classes: 'text-(--admin-success) bg-(--admin-success)/8 border-(--admin-success)',
  },
}

export interface AdminNoticeProps {
  ton: TonNotice
  children: ReactNode
  /**
   * Annoncer le message à son apparition (`role="status"`, `aria-live="polite"`). Jamais par
   * défaut : une note posée au chargement de la page n'a pas à interrompre la lecture.
   */
  annonce?: boolean
  /** `span` dans un contenu de phrase (un `<button>` n'accepte pas de `<div>`). */
  element?: 'div' | 'span'
  className?: string
  'data-testid'?: string
}

/**
 * Note, avertissement, erreur ou succès de l'admin : icône propre au ton, libellé de ton pour
 * les lecteurs d'écran, texte foncé ≥ 4,5:1 sur un fond légèrement teinté, liseré à gauche.
 * Mode d'emploi : docs/admin/kit-ui.md.
 */
export function AdminNotice({
  ton,
  children,
  annonce = false,
  element = 'div',
  className = '',
  'data-testid': testId,
}: AdminNoticeProps) {
  const { libelle, Icone, classes } = TONS_NOTICE[ton]
  const Racine = element
  const Texte = element === 'div' ? 'div' : 'span'
  return (
    <Racine
      className={`flex items-start gap-2 rounded-r-md border-l-4 px-3 py-2 text-xs ${classes} ${className}`.trim()}
      role={annonce ? 'status' : 'note'}
      aria-live={annonce ? 'polite' : undefined}
      data-testid={testId}
    >
      <Icone size={14} className="shrink-0 mt-px" aria-hidden="true" />
      <Texte>
        <span className="sr-only">{libelle} </span>
        {children}
      </Texte>
    </Racine>
  )
}
