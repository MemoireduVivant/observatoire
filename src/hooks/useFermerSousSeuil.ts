// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, type MutableRefObject } from 'react'

/**
 * Referme, du plus haut au plus bas, les écrans suivants du bandeau latéral quand la fenêtre passe
 * sous 1024 px (story `backlog-bandeau-5`). Sous le seuil l'emplacement de l'écran est masqué mais
 * l'écran reste monté et le premier niveau reste `inert` : la tête, devenue un cadre de `<main>`,
 * serait inerte sans issue (Escape n'est écouté que sur la colonne, alors en `display: contents`).
 */
export function useFermerSousSeuil(actif: boolean, retours: MutableRefObject<Array<() => void>>): void {
  useEffect(() => {
    if (!actif || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(max-width: 1023.98px)')
    const surChangement = (e: MediaQueryListEvent) => {
      if (!e.matches) return
      for (const retour of [...retours.current].reverse()) retour()
    }
    mq.addEventListener('change', surChangement)
    return () => mq.removeEventListener('change', surChangement)
  }, [actif, retours])
}
