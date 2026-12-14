// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook — répartition mondiale d'un taxon (story 13-4, le héros). Fetch la route de
 * serving 13-2 (`/api/especes/[cd_ref]/repartition` pour une espèce,
 * `/api/taxons/[rang]/[cd_ref]/repartition` agrégée pour un taxon supra) et dérive
 * `nbPays` pour le wording « observée dans N pays » (AC2/AC4).
 *
 * Pattern réseau repris de `useTaxonDescription`/`useFicheTaxonData` :
 * `AbortController` au cleanup, refetch piloté par les seules deps de l'effet,
 * **AUCUNE** écriture du store Zustand (contexte lecture isolé, cohérent fiches
 * Epic 9). La route 13-2 dégrade en `{ pays: [], nb_pays: 0 }` (fallback 42P01,
 * instance non seedée) → ici `pays = []`, l'UI masque/dégrade gracieusement (AC3).
 */

import { useEffect, useState } from 'react'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { RepartitionPays, RepartitionPayload } from '@/lib/taxonRepartition'
import { avecPreviewFetch } from '@/lib/previewFetch'

/** Cible de répartition — espèce (cd_ref) ou taxon supra (rang + cd_ref). */
export type RepartitionTarget =
  | { kind: 'espece'; cdRef: number }
  | { kind: 'taxon'; rang: TaxonRangSupra; cdRef: number }

export interface UseRepartitionState {
  /** Pays observés (ISO-2 + nb_occ), triés `nb_occ DESC` (porté par le SQL 13-2). */
  pays: RepartitionPays[]
  /** Nombre de pays = `pays.length` (wording « observée dans N pays »). */
  nbPays: number
  loading: boolean
  error: string | null
}

const INITIAL_STATE: UseRepartitionState = {
  pays: [],
  nbPays: 0,
  loading: false,
  error: null,
}

/**
 * Construit l'URL de la route 13-2 pour une cible. Pure (testable). Espèce et
 * taxon supra ont des routes distinctes (cf. story 13-2).
 */
export function repartitionUrl(target: RepartitionTarget): string {
  return target.kind === 'espece'
    ? `/api/especes/${target.cdRef}/repartition/`
    : `/api/taxons/${target.rang}/${target.cdRef}/repartition/`
}

/** Clé d'identité de la cible — refetch uniquement quand elle change. */
function targetKey(target: RepartitionTarget | null): string | null {
  if (!target) return null
  return target.kind === 'espece'
    ? `espece:${target.cdRef}`
    : `taxon:${target.rang}:${target.cdRef}`
}

/**
 * Résout la répartition mondiale d'une cible. `null` ⇒ aucun fetch (état repos).
 * `nbPays` dérivé de la longueur (le payload porte aussi `nb_pays`, on s'aligne
 * sur la liste effectivement reçue par robustesse).
 *
 * Initialisation eager : `loading: true` quand target est fourni dès le premier
 * rendu — évite le flash `null → skeleton → carte` (violation AC3-bis) car la
 * section masque sa ligne tant que `!loading && nbPays === 0`.
 */
export function useRepartition(target: RepartitionTarget | null): UseRepartitionState {
  const [state, setState] = useState<UseRepartitionState>(() => ({
    pays: [],
    nbPays: 0,
    loading: target !== null,
    error: null,
  }))
  const key = targetKey(target)

  useEffect(() => {
    if (!target || key === null) {
      setState(INITIAL_STATE)
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    setState({ ...INITIAL_STATE, loading: true })

    fetch(avecPreviewFetch(repartitionUrl(target)), { signal })
      .then((res) => {
        if (!res.ok) throw new Error(`repartition HTTP ${res.status}`)
        return res.json() as Promise<RepartitionPayload>
      })
      .then((payload) => {
        if (signal.aborted) return
        const pays = Array.isArray(payload?.pays) ? payload.pays : []
        setState({ pays, nbPays: pays.length, loading: false, error: null })
      })
      .catch((err) => {
        if (signal.aborted) return
        const name = (err as { name?: string } | null)?.name
        if (name === 'AbortError') return
        console.error('Erreur chargement répartition mondiale:', err)
        setState({ pays: [], nbPays: 0, loading: false, error: 'Erreur chargement de la répartition' })
      })

    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return state
}
