// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useEffect } from 'react'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/**
 * Hook R7 AC6 — détecte si l'utilisateur a activé le réglage OS « Réduire les
 * animations » (macOS Réglages > Accessibilité > Affichage, Windows
 * Paramètres > Accessibilité > Effets visuels, Linux gsettings, etc.).
 *
 * Renvoie `false` par défaut (SSR-safe + 1ʳᵉ frame avant `useEffect`). Choix
 * intentionnel du faux négatif : 1 frame avec animations actives plutôt que
 * désactiver pour des utilisateurs qui ne l'ont pas demandé.
 *
 * Usage typique :
 * ```ts
 * const prefersReducedMotion = usePrefersReducedMotion()
 * <Animation boucle={!prefersReducedMotion} lectureAuto={!prefersReducedMotion} ... />
 * ```
 */
export function usePrefersReducedMotion(): boolean {
  const [prefers, setPrefers] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return

    const mql = window.matchMedia(REDUCED_MOTION_QUERY)
    setPrefers(mql.matches)

    const handler = (e: MediaQueryListEvent) => {
      setPrefers(e.matches)
    }

    mql.addEventListener('change', handler)
    return () => mql.removeEventListener('change', handler)
  }, [])

  return prefers
}
