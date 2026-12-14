// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useMemo } from 'react'
import { useAppStore } from '../store/useAppStore'
import { MAPTILER_CONFIG } from '../config/maptiler'
import { PREDEFINED_BASEMAPS, fondsDisponibles, fondsParDefaut } from '../lib/basemapConfig'

export interface AvailableBasemap {
  key: string
  name: string
}

/**
 * Liste des fonds de plan proposés au visiteur, dérivée de la config admin
 * (`adminBasemapsConfig`) : prédéfinis retenus par l'admin + fonds custom, les
 * libellés admin primant sur les noms d'usine. La liste et son ordre viennent de
 * `fondsDisponibles`, celle où `normaliserCleFond` prend le premier fond disponible : un fond
 * MapTiler sans clé n'y entre pas (backlog-fonds-libres-4, AC4).
 * Sans config admin : `fondsParDefaut`, le repli que partagent l'accueil et la carte
 * des observations (story backlog-fonds-libres-3).
 */
export function useAvailableBasemaps(): AvailableBasemap[] {
  const adminBasemapsConfig = useAppStore(s => s.adminBasemapsConfig)

  return useMemo(() => {
    if (!adminBasemapsConfig) {
      const cles = fondsParDefaut(MAPTILER_CONFIG.apiKey)
      return PREDEFINED_BASEMAPS.filter(b => cles.includes(b.key)).map(b => ({ key: b.key, name: b.name }))
    }
    const labels = adminBasemapsConfig.labels ?? {}
    const custom = adminBasemapsConfig.custom ?? []
    // backlog-carte-credits-1 (AC2) : même liste, même ordre que celle où `normaliserCleFond`
    // prend le « premier fond disponible ». Une clé retirée du catalogue n'y entre pas.
    const noms = new Map<string, string>([
      ...PREDEFINED_BASEMAPS.map(b => [b.key, b.name] as const),
      ...custom.map(c => [c.key, c.name] as const),
    ])
    return fondsDisponibles(adminBasemapsConfig, MAPTILER_CONFIG.apiKey).map(key => ({ key, name: labels[key] || noms.get(key) || key }))
  }, [adminBasemapsConfig])
}
