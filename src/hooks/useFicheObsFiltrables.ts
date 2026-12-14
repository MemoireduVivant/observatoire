// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook de chargement de la matière GRAIN-LIGNE de la fiche taxon supra (Epic 17,
 * story 17-5 — premier consommateur du contrat 17-2 `/observations-filtrables`).
 *
 * Pont entre la route `/api/taxons/[rang]/[cd_ref]/observations-filtrables` et le
 * store FACTORY (15-8, context-scoped) — miroir du pattern `useFicheDerivedData`
 * (liaison au store ICI, hors `useFicheTaxonData` qui reste store-agnostique).
 *
 * Discipline A6/A7 (isolation event-driven, AC-10/AC-11) :
 *   - **AbortController DÉDIÉ**, recréé par déclenchement — JAMAIS branché dans le
 *     `Promise.all` identité-bloquant de `useFicheTaxonData` (le grain-ligne est un
 *     flux secondaire : son absence/lenteur ne doit pas retarder l'identité ni les KPI).
 *   - **Dégrade AVANT fetch** (AC-11) : `donneesVolumineuses` (drapeau KPI 17-2) OU
 *     `enabled === false` ⇒ AUCUN fetch, matière vide → `availableAxes` retourne `[]`
 *     pour taxo/LR/réglementaire → contrôles absents (pas de gros dataset matérialisé).
 *   - Route absente (42P01 mdv) / `donneesPartielles` / JSON illisible ⇒ payload VIDE
 *     (`loadTaxonObservationsFiltrables` dégrade en `OBSERVATIONS_FILTRABLES_VIDE`).
 *
 * INTERDICTION DURE (AD1/CS4) : aucune écriture `useAppStore`/`setFilter` — uniquement
 * l'action additive `setObsFiltrables` du store fiche factory (n'altère pas Phase 1).
 *
 * La fiche ESPÈCE (mono-`cd_ref`) n'appelle PAS ce hook : ses axes grain-ligne sont
 * dégénérés (1 seule valeur) → masqués par `availableAxes` sur la matière Phase 1. Seul
 * le corps explorable TAXON SUPRA le monte.
 */
import { useEffect, useState } from 'react'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { loadTaxonObservationsFiltrables, loadTaxonObsDistinctes } from '@/utils/csvLoader'
import {
  OBSERVATIONS_FILTRABLES_VIDE,
  type ObservationFiltrableRow,
  type StatutEspece,
} from '@/lib/fiches/observationsFiltrablesQuery'
import type { TaxonRangSupra } from '@/lib/taxonRang'

export interface FicheObsFiltrablesData {
  rows: ObservationFiltrableRow[]
  statutsParEspece: Record<string, StatutEspece>
  /**
   * Matière DISTINCTE (story comptage 3, D3) — `null` ⇒ indisponible, repli sur les communes.
   * Chargée EN MÊME TEMPS que `rows` et posée au même instant (voir l'effet) : une matière de zone
   * arrivée seule peindrait d'abord le chiffre gonflé, puis le juste.
   */
  distinct: ObservationFiltrableRow[] | null
}

const DONNEES_VIDES: FicheObsFiltrablesData = { ...OBSERVATIONS_FILTRABLES_VIDE, distinct: null }

/**
 * @param rang   rang supra de la fiche (`null` ⇒ pas de fetch).
 * @param cdRef  cd_ref du taxon (`null` ⇒ pas de fetch).
 * @param enabled `false` ⇒ pas de fetch (dégradation `donneesVolumineuses`, AC-11).
 *               La matière est alors VIDE → axes grain-ligne masqués.
 */
export function useFicheObsFiltrables(
  rang: TaxonRangSupra | null,
  cdRef: number | null,
  enabled: boolean,
): FicheObsFiltrablesData {
  const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
  const [data, setData] = useState<FicheObsFiltrablesData>(DONNEES_VIDES)

  useEffect(() => {
    // Dégrade AVANT fetch (AC-11) : contexte absent OU volumineux ⇒ matière vide.
    if (rang === null || cdRef === null || !enabled) {
      setData(DONNEES_VIDES)
      setObsFiltrables([], {}, null)
      return
    }

    // AbortController DÉDIÉ (A7) — flux event-driven, jamais le `Promise.all` identité.
    const controller = new AbortController()
    const { signal } = controller

    // Story comptage 3 (D3) — les deux flux partent ENSEMBLE, sous le même `AbortController`, et
    // sont posés ENSEMBLE. Un échec du flux distinct ne fait pas échouer l'autre : il rend `null`
    // (repli sur les communes), jamais une matière vide.
    Promise.all([
      loadTaxonObservationsFiltrables(rang, cdRef, signal),
      loadTaxonObsDistinctes(rang, cdRef, signal).catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') throw err
        return null
      }),
    ])
      .then(([payload, distinct]) => {
        if (signal.aborted) return
        const next: FicheObsFiltrablesData = {
          rows: payload.rows,
          statutsParEspece: payload.statutsParEspece,
          // Matière de zone vide (dégradé `donneesPartielles`) ⇒ aucune re-dérivation client : le
          // flux distinct n'a alors rien à servir, on ne le garde pas.
          distinct: payload.rows.length > 0 ? distinct : null,
        }
        setData(next)
        setObsFiltrables(next.rows, next.statutsParEspece, next.distinct)
      })
      .catch((err: unknown) => {
        if (signal.aborted) return
        if ((err as { name?: string })?.name === 'AbortError') return
        // Dégradation gracieuse (le loader avale déjà 404/500/JSON ; filet de sécurité).
        console.error('[useFicheObsFiltrables] fetch error:', err)
        setData(DONNEES_VIDES)
        setObsFiltrables([], {}, null)
      })

    return () => controller.abort()
  }, [rang, cdRef, enabled, setObsFiltrables])

  return data
}
