// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * **Un lien interne de l'admin, gardé** (story backlog-admin-10, AC7).
 *
 * Même rendu que `next/link`, plus la garde de sortie d'`AdminDraftProvider` : quitter une page
 * qui porte des modifications non enregistrées demande confirmation. Un lien qui reste sur la page
 * (onglet `?monde=`) ne demande rien. Hors provider, c'est un `next/link` nu.
 *
 * À utiliser pour tout lien d'une page de l'admin vers une autre page de l'admin.
 */
import type { ComponentProps } from 'react'
// preview-lien-exempt: liens de NAVIGATION ADMIN, l'écran admin lit la configuration RÉELLE,
// jamais un preview (BAS-0, décision 5 ; `avecPreview` refuse d'ailleurs `/admin*`).
import Link from 'next/link'
import { useContexteBrouillon } from '@/components/admin/AdminDraftProvider'

export type LienAdminProps = Omit<ComponentProps<typeof Link>, 'href'> & { href: string }

export function LienAdmin({ href, onClick, ...rest }: LienAdminProps) {
  const contexte = useContexteBrouillon()
  return (
    <Link
      href={href}
      onClick={(e) => {
        onClick?.(e)
        contexte?.surClicLien(e, href)
      }}
      {...rest}
    />
  )
}
