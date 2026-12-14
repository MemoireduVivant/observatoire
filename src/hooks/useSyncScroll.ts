// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useRef, useEffect } from 'react'

// Registre global des groupes de synchronisation
const syncGroups = new Map<string, Set<HTMLDivElement>>()
// Groupes actuellement en cours de synchronisation (anti-boucle partagé)
const syncingGroups = new Set<string>()

/**
 * Hook de synchronisation du scroll horizontal entre containers du même groupe.
 * Propage le scrollLeft en pourcentage pour gérer les containers de largeurs différentes.
 * Throttle via requestAnimationFrame + flag anti-boucle.
 */
export function useSyncScroll(syncGroup?: string) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!syncGroup || !ref.current) return

    const el = ref.current

    // Enregistrer dans le groupe
    if (!syncGroups.has(syncGroup)) {
      syncGroups.set(syncGroup, new Set())
    }
    const group = syncGroups.get(syncGroup)!
    group.add(el)

    let rafId: number | null = null

    const handleScroll = () => {
      if (syncingGroups.has(syncGroup)) return

      if (rafId !== null) cancelAnimationFrame(rafId)

      rafId = requestAnimationFrame(() => {
        const maxScroll = el.scrollWidth - el.clientWidth
        if (maxScroll <= 0) return

        const ratio = el.scrollLeft / maxScroll

        syncingGroups.add(syncGroup)
        group.forEach((sibling) => {
          if (sibling === el) return
          const siblingMax = sibling.scrollWidth - sibling.clientWidth
          if (siblingMax <= 0) return
          sibling.scrollLeft = ratio * siblingMax
        })
        requestAnimationFrame(() => {
          syncingGroups.delete(syncGroup)
        })

        rafId = null
      })
    }

    el.addEventListener('scroll', handleScroll, { passive: true })

    return () => {
      el.removeEventListener('scroll', handleScroll)
      if (rafId !== null) cancelAnimationFrame(rafId)
      group.delete(el)
      if (group.size === 0) {
        syncGroups.delete(syncGroup)
      }
    }
  }, [syncGroup])

  return ref
}
