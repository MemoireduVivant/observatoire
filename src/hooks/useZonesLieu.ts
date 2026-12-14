// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story `backlog-filtres-especes-9` (AC3) : **l'annuaire des zones d'un type de lieu**, pour le
 * champ à suggestions et pour nommer les pilules.
 *
 * Source : `/api/territoires/stats?type=` (VM `territoire_stats_summary`, une ligne par zone,
 * en cache CDN), la liste que lit déjà la sidebar territoire. Aucune route neuve.
 *
 * Le panneau Filtres est monté deux fois (overlay large, tiroir étroit) et les pilules lisent les
 * mêmes noms : une requête PARTAGÉE par type, gardée pour la session, cloisonnée par preview
 * (D7 de BAS-2, même clé que la surcouche).
 */
import { useEffect, useState } from 'react'
import { loadTerritoireStats, type TerritoireStats } from '@/utils/csvLoader'
import { previewCourant } from '@/lib/previewFetch'

interface EtatInterne extends EtatZonesLieu {
  /** Type auquel appartiennent `zones` : évite de servir l'annuaire de l'ancien type le temps d'un rendu. */
  pour: string | null
}

export interface EtatZonesLieu {
  zones: readonly TerritoireStats[]
  loading: boolean
  erreur: boolean
}

const parCle = new Map<string, Promise<TerritoireStats[]>>()
const resolues = new Map<string, TerritoireStats[]>()

const cleDe = (type: string) => `${previewCourant() ?? ''}|${type}`

function charger(type: string): Promise<TerritoireStats[]> {
  const cle = cleDe(type)
  let p = parCle.get(cle)
  if (!p) {
    p = loadTerritoireStats(type).then(
      (zones) => {
        // Une réponse dégradée n'est pas gardée : le prochain montage réessaie.
        if (!Array.isArray(zones)) {
          parCle.delete(cle)
          throw new Error('annuaire de zones illisible')
        }
        resolues.set(cle, zones)
        return zones
      },
      (e) => {
        // Un échec n'est pas gardé : le prochain montage réessaie.
        parCle.delete(cle)
        throw e
      }
    )
    parCle.set(cle, p)
  }
  return p
}

/** Tests seulement : vide le cache du module. */
export function __viderZonesLieu(): void {
  parCle.clear()
  resolues.clear()
}

const AUCUNE: readonly TerritoireStats[] = Object.freeze([])

/** Les zones du type, ou rien tant que `type` est `null`. */
export function useZonesLieu(type: string | null): EtatZonesLieu {
  const [etat, setEtat] = useState<EtatInterne>(() => {
    const deja = type ? resolues.get(cleDe(type)) : undefined
    return { zones: deja ?? AUCUNE, loading: Boolean(type) && !deja, erreur: false, pour: type }
  })

  useEffect(() => {
    if (!type) {
      setEtat({ zones: AUCUNE, loading: false, erreur: false, pour: null })
      return
    }
    const deja = resolues.get(cleDe(type))
    if (deja) {
      setEtat({ zones: deja, loading: false, erreur: false, pour: type })
      return
    }
    let actif = true
    setEtat({ zones: AUCUNE, loading: true, erreur: false, pour: type })
    charger(type).then(
      (zones) => { if (actif) setEtat({ zones, loading: false, erreur: false, pour: type }) },
      () => { if (actif) setEtat({ zones: AUCUNE, loading: false, erreur: true, pour: type }) }
    )
    return () => { actif = false }
  }, [type])

  if (etat.pour !== type) {
    const deja = type ? resolues.get(cleDe(type)) : undefined
    return { zones: deja ?? AUCUNE, loading: Boolean(type) && !deja, erreur: false }
  }
  return { zones: etat.zones, loading: etat.loading, erreur: etat.erreur }
}
