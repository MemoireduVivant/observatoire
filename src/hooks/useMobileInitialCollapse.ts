// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useRef } from 'react'

/**
 * Hook — replie une fois automatiquement le panneau quand `isMobile` passe à
 * `true` après l'hydratation (cas FilterBar / StatsToggle qui démarrent ouverts
 * en SSR puis se replient sur mobile).
 *
 * Le repli ne se déclenche qu'une seule fois (`useRef` flag) — l'utilisateur
 * peut ensuite ouvrir/fermer librement sans être ré-écrasé.
 */
export function useMobileInitialCollapse(
  isMobile: boolean,
  setIsOpen: (open: boolean) => void,
): void {
  const collapsedOnceRef = useRef(false)
  useEffect(() => {
    if (isMobile && !collapsedOnceRef.current) {
      setIsOpen(false)
      collapsedOnceRef.current = true
    }
  }, [isMobile, setIsOpen])
}
