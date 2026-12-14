// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState } from 'react'
import { lireCompteAccueil, libelleRetourAvecCompte } from '@/lib/especes/compteRetourAccueil'

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC5) : le retour produit par `resolveBack`, avec
 * le compte d'espèces de l'accueil filtré qu'il restaure quand l'accueil l'a mémorisé pour cette
 * provenance exacte (« Retour aux 23 espèces »). Sinon le retour reçu, inchangé.
 *
 * ⚠️ La destination n'est JAMAIS touchée : seul le libellé gagne un nombre. `resolveBack` reste le
 * résolveur unique de la paire `href`/`label`.
 *
 * Lu une fois au montage : les fiches sont rendues côté client (`dynamic({ ssr: false })`), et le
 * compte ne change pas tant que la fiche est ouverte.
 */
export function useRetourAvecCompte<T extends { href: string; label: string }>(retour: T, fromHref: string | null | undefined): T {
  const [n] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null
    try {
      return lireCompteAccueil(window.sessionStorage, fromHref)
    } catch {
      return null
    }
  })
  return n === null ? retour : { ...retour, label: libelleRetourAvecCompte(retour.label, n) }
}
