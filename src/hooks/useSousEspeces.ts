// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook — sous-espèces observées d'une espèce (lot comptage, D4). Patron de `useRepartition` :
 * `AbortController` au cleanup, aucune écriture de store, et la route dégrade en liste vide (VM
 * absente ou d'ancien schéma) ⇒ le bloc ne s'affiche pas.
 */
import { useEffect, useState } from 'react'
import { avecPreviewFetch } from '@/lib/previewFetch'
import type { SousEspecesPayload } from '@/types/fiche-espece'

const VIDE: SousEspecesPayload = { sous_especes: [], groupe: null }

export function useSousEspeces(cdRef: number | null): SousEspecesPayload {
  const [data, setData] = useState<SousEspecesPayload>(VIDE)
  useEffect(() => {
    if (cdRef === null || !Number.isFinite(cdRef)) {
      setData(VIDE)
      return
    }
    // Vider AVANT de charger : le cadre inline de `/especes` n'est pas remonté d'une card à l'autre,
    // et sans ce reset les sous-espèces et le total de la card précédente s'affichaient sous les KPI
    // de la suivante jusqu'à la réponse (revue adverse, 2026-09-29).
    setData(VIDE)
    const controller = new AbortController()
    fetch(avecPreviewFetch(`/api/especes/${cdRef}/sous-especes/`), { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`sous-especes HTTP ${res.status}`)
        return res.json() as Promise<SousEspecesPayload>
      })
      .then((payload) => {
        if (controller.signal.aborted) return
        setData(Array.isArray(payload?.sous_especes) ? payload : VIDE)
      })
      .catch((err) => {
        if (controller.signal.aborted || (err as { name?: string } | null)?.name === 'AbortError') return
        // Bloc facultatif : une erreur le masque, elle ne casse pas la fiche.
        console.error('Erreur chargement sous-espèces:', err)
        setData(VIDE)
      })
    return () => controller.abort()
  }, [cdRef])
  return data
}
