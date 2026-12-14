// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook — résout la description textuelle à afficher dans le panneau Description de
 * l'arbre `/especes` (story prep-postepic10-12), avec **dégradation générative**
 * (décision V3 / D1=A, 2026-06-07).
 *
 * Principe : on ne dit JAMAIS « pas de description ». Le panneau reçoit une lignée
 * de candidats ordonnés du plus spécifique (le nœud regardé) au plus général
 * (règne), dérivée côté client de `taxonPathFromActiveNode` (10-10) — aucun code
 * serveur neuf (D1=A). Le hook interroge la route 10-11
 * (`/api/taxons/[rang]/[cd_ref]/description`) sur le nœud, puis remonte la lignée
 * jusqu'au **premier ancêtre porteur d'un texte** (early-exit : le cas courant —
 * un supra décrit — résout en 1 fetch). Si aucun ancêtre n'est décrit jusqu'au
 * règne, `resolved = null` → l'UI rend un état vide assumé (« Pas encore de
 * description… ») — jamais de duplication des KPI (décision du 2026-06-08).
 *
 * Pattern réseau repris de `useFicheTaxonData` : `AbortController` au cleanup,
 * refetch piloté uniquement par les deps de l'effet (`key` + signature de lignée),
 * AUCUNE écriture du store Zustand (contexte lecture isolé). Le fetch séquentiel
 * s'interrompt au premier succès — les routes sont cachées (`CACHE_AGGREGATES`),
 * donc un survol répété ne recharge pas.
 */

import { useEffect, useState } from 'react'
import type { TaxonRangDescriptible } from '@/lib/taxonRang'
import type { TaxonPathRang, TaxonPathSegment } from '@/lib/taxonPath'
import type { TaxonDescriptionPayload } from '@/lib/taxonDescriptions'
import { avecPreviewFetch } from '@/lib/previewFetch'

/** Un nœud fetchable de la lignée (rang descriptible + cd_ref entier + nom). */
export interface DescriptionCandidate {
  rang: TaxonRangDescriptible
  cdRef: number
  nom: string
}

/** Origine résolue d'une description (le nœud regardé OU un ancêtre). */
export interface ResolvedDescription {
  payload: TaxonDescriptionPayload
  /** Le candidat porteur du texte trouvé. */
  origin: DescriptionCandidate
  /** `true` si l'origine est un ANCÊTRE (≠ nœud regardé) → décrochage UI « Sa famille… ». */
  isAncestor: boolean
}

export interface UseTaxonDescriptionState {
  loading: boolean
  error: string | null
  /** `null` = aucun ancêtre décrit jusqu'au règne (l'UI rend l'état vide assumé). */
  resolved: ResolvedDescription | null
}

const INITIAL_STATE: UseTaxonDescriptionState = {
  loading: false,
  error: null,
  resolved: null,
}

/**
 * Construit la liste ordonnée de candidats (plus spécifique → règne) à partir des
 * segments du fil d'Ariane (`taxonPathFromActiveNode`). Pure (testable) :
 *   - exclut la racine « Vivant » (rang `'racine'`, non descriptible) ;
 *   - exclut les segments sans `cdRef` (non fetchables — la route exige un entier) ;
 *   - inverse l'ordre racine→spécifique en spécifique→racine (sens de la cascade).
 *
 * Les rangs restants (`TaxonRangSupra | 'espece'`) sont exactement
 * `TaxonRangDescriptible` (la racine étant le seul rang non descriptible).
 */
export function descriptionCandidatesFromSegments(
  segments: readonly TaxonPathSegment[]
): DescriptionCandidate[] {
  const out: DescriptionCandidate[] = []
  for (const seg of segments) {
    if (seg.rang === 'racine') continue
    if (seg.cdRef == null) continue
    out.push({ rang: seg.rang as Exclude<TaxonPathRang, 'racine'>, cdRef: seg.cdRef, nom: seg.nom })
  }
  // segments = racine→spécifique ; la cascade va du plus spécifique au règne.
  return out.reverse()
}

/** Clé d'identité de la cible — refetch uniquement quand le nœud regardé change. */
function candidatesKey(candidates: readonly DescriptionCandidate[]): string | null {
  if (candidates.length === 0) return null
  const target = candidates[0]
  return `${target.rang}:${target.cdRef}`
}

/**
 * Résout la description du premier candidat porteur d'un texte (cascade).
 *
 * @param candidates lignée ordonnée (cible en tête), p.ex. issue de
 *   `descriptionCandidatesFromSegments`. `null`/`[]` ⇒ aucun fetch (état repos).
 */
export function useTaxonDescription(
  candidates: readonly DescriptionCandidate[] | null
): UseTaxonDescriptionState {
  const [state, setState] = useState<UseTaxonDescriptionState>(INITIAL_STATE)

  // Clé stable de la cible (et sérialisation de la lignée pour les deps).
  const key = candidates ? candidatesKey(candidates) : null
  const lineageSig = candidates
    ? candidates.map((c) => `${c.rang}:${c.cdRef}`).join('>')
    : ''

  useEffect(() => {
    if (!candidates || candidates.length === 0 || key === null) {
      setState(INITIAL_STATE)
      return
    }

    const controller = new AbortController()
    const { signal } = controller

    setState({ loading: true, error: null, resolved: null })

    const run = async () => {
      try {
        // Fallback date géo (story prep-postepic10-16, D3) : le premier candidat porteur
        // d'une date géo (univers supra) — utilisé SI aucune description n'est trouvée dans
        // la lignée, pour que l'UI affiche quand même la profondeur temporelle (fiche
        // TaxonAPropos = candidat unique ; panneau = nœud le plus spécifique daté). N'altère
        // PAS le cas nominal : une description trouvée gagne toujours (early-exit conservé).
        let geoFallback: { payload: TaxonDescriptionPayload; origin: DescriptionCandidate; index: number } | null = null
        for (let i = 0; i < candidates.length; i++) {
          const c = candidates[i]
          const res = await fetch(avecPreviewFetch(`/api/taxons/${c.rang}/${c.cdRef}/description/`), {
            signal,
          })
          if (signal.aborted) return
          if (!res.ok) continue // route en erreur sur ce nœud → on remonte (dégradation)
          const payload = (await res.json()) as TaxonDescriptionPayload
          if (signal.aborted) return
          if (payload.description != null && payload.description.trim() !== '') {
            setState({
              loading: false,
              error: null,
              resolved: { payload, origin: c, isAncestor: i > 0 },
            })
            return
          }
          if (
            !geoFallback &&
            (payload.date_geo_label != null || payload.date_geo_ma != null)
          ) {
            geoFallback = { payload, origin: c, index: i }
          }
        }
        // Aucune description dans la lignée : si une date géo existe, on l'expose (D3) ;
        // sinon état vide assumé (l'UI ne duplique pas les KPI).
        if (geoFallback) {
          setState({
            loading: false,
            error: null,
            resolved: { payload: geoFallback.payload, origin: geoFallback.origin, isAncestor: geoFallback.index > 0 },
          })
          return
        }
        setState({ loading: false, error: null, resolved: null })
      } catch (err) {
        if (signal.aborted) return
        const name = (err as { name?: string } | null)?.name
        if (name === 'AbortError') return
        console.error('Erreur résolution description taxon:', err)
        setState({ loading: false, error: 'Erreur chargement de la description', resolved: null })
      }
    }

    run()
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, lineageSig])

  return state
}
