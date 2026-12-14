// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook léger — charge les sous-taxa enfants directs (rang R+1) d'un taxon supra
 * pour le bloc de navigation DESCENDANTE « Sous-groupes de ce(tte) {rang} »
 * (Story prep-postepic17-8, AC-8.9).
 *
 * Fetch **mount-once identité-level** : dépend de `(rang, cdRef)`, PAS des
 * filtres (lieu/mois/année). C'est de la navigation, pas de l'affinage — la liste
 * des enfants ne change jamais quand on filtre l'affichage courant. Découplé du
 * `Promise.all` identité de `useFicheTaxonData` (comme `useFicheMaillesData` est
 * découplé) : ne bloque pas le rendu de la fiche.
 *
 * Isolation stricte (AD1/CS4) : AUCUN `useAppStore` / `setFilter` / émission de
 * filtre. Dégradation gracieuse : réseau KO, 4xx/5xx ou payload invalide →
 * `enfants: []` (le composant rend alors `null`, bloc simplement absent — jamais
 * d'erreur UI). `AbortController` au unmount / changement de taxon.
 */
import { useEffect, useState } from 'react'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { TaxonEnfant } from '@/app/api/taxons/[rang]/[cd_ref]/enfants/route'
import { avecPreviewFetch } from '@/lib/previewFetch'

export type { TaxonEnfant }

export interface UseFicheTaxonEnfantsResult {
  enfants: TaxonEnfant[]
  loading: boolean
}

export function useFicheTaxonEnfants(
  rang: TaxonRangSupra | null,
  cdRef: number | null
): UseFicheTaxonEnfantsResult {
  const [enfants, setEnfants] = useState<TaxonEnfant[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (rang === null || cdRef === null || !Number.isFinite(cdRef)) {
      setEnfants([])
      setLoading(false)
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    setEnfants([])

    const run = async () => {
      try {
        // Slash final → anti-308 (trailingSlash, parité useFicheTaxonData).
        const res = await fetch(avecPreviewFetch(`/api/taxons/${rang}/${cdRef}/enfants/`), { signal })
        if (!res.ok) throw new Error(`enfants HTTP ${res.status}`)
        const body = (await res.json()) as { enfants?: TaxonEnfant[] }
        if (signal.aborted) return
        setEnfants(Array.isArray(body?.enfants) ? body.enfants : [])
        setLoading(false)
      } catch (err) {
        if (signal.aborted) return
        if ((err as { name?: string } | null)?.name === 'AbortError') return
        // Dégradé gracieux : bloc absent, pas de crash (AC-8.8).
        console.error('[useFicheTaxonEnfants] fetch error:', err)
        setEnfants([])
        setLoading(false)
      }
    }

    run()
    return () => { controller.abort() }
  }, [rang, cdRef])

  return { enfants, loading }
}
