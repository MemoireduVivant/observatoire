// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook — photos d'illustration d'un taxon (story 13-5, carrousel du bloc « En
 * quelques mots »). Fetch la route de serving 13-3
 * (`/api/especes/[cd_ref]/media` pour une espèce, `/api/taxons/[rang]/[cd_ref]/media`
 * — espèce représentative AUTO — pour un taxon supra) et expose les photos déjà
 * filtrées par le flag tenant `photos_nc_allowed` (la route filtre, l'UI affiche).
 *
 * Miroir strict de `useRepartition` (story 13-4) : `AbortController` au cleanup,
 * refetch piloté par la seule identité de la cible (`key`), **AUCUNE** écriture du
 * store Zustand (contexte lecture isolé, cohérent fiches Epic 9). La route 13-3
 * dégrade en `{ photos: [] }` (fallback 42P01/42703, instance non seedée) → ici
 * `photos = []`, le bloc 13-5 masque le carrousel (état sans-photo digne, D5).
 *
 * Initialisation eager (`loading: true` dès qu'une cible est fournie) : évite le
 * flash `[] → carrousel` ; le bloc réserve la hauteur d'une photo tant que `loading`
 * (anti-reflow D7), distinct de l'état vide définitif.
 */

import { useEffect, useState } from 'react'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { MediaPhoto, MediaPayload } from '@/lib/taxonMedia'
import { avecPreviewFetch } from '@/lib/previewFetch'

/** Cible média — espèce (cd_ref) ou taxon supra (rang + cd_ref). Structurellement
 *  identique à `RepartitionTarget` (13-4) : une même cible alimente les deux hooks. */
export type MediaTarget =
  | { kind: 'espece'; cdRef: number }
  | { kind: 'taxon'; rang: TaxonRangSupra; cdRef: number }

export interface UseTaxonMediaState {
  /** Photos exposées, triées `rang ASC` (default_photo en tête) par le SQL 13-3. */
  photos: MediaPhoto[]
  loading: boolean
  error: string | null
}

const INITIAL_STATE: UseTaxonMediaState = {
  photos: [],
  loading: false,
  error: null,
}

/**
 * Construit l'URL de la route 13-3 pour une cible. Pure (testable). Espèce et
 * taxon supra ont des routes distinctes (cf. story 13-3).
 */
export function mediaUrl(target: MediaTarget): string {
  return target.kind === 'espece'
    ? `/api/especes/${target.cdRef}/media/`
    : `/api/taxons/${target.rang}/${target.cdRef}/media/`
}

/** Clé d'identité de la cible — refetch uniquement quand elle change. */
function targetKey(target: MediaTarget | null): string | null {
  if (!target) return null
  return target.kind === 'espece'
    ? `espece:${target.cdRef}`
    : `taxon:${target.rang}:${target.cdRef}`
}

/**
 * Résout les photos d'une cible. `null` ⇒ aucun fetch (état repos). Initialisation
 * eager : `loading: true` quand `target` est fourni dès le premier rendu — évite le
 * flash et permet au bloc 13-5 de réserver la hauteur photo tant que `loading` (D7).
 */
export function useTaxonMedia(target: MediaTarget | null): UseTaxonMediaState {
  const [state, setState] = useState<UseTaxonMediaState>(() => ({
    photos: [],
    loading: target !== null,
    error: null,
  }))
  const key = targetKey(target)

  // ⚠️ **Reset SYNCHRONE au changement de cible** (patron React « ajuster l'état pendant le
  // rendu », identique à `useTaxonPanelData`/`useEspecePanelData` — correctif de code-review
  // `backlog-cadre-2`). L'initialiseur eager ci-dessus ne joue qu'au MONTAGE : sans ce reset,
  // le rendu qui suit un changement de cible garde `photos` de la cible PRÉCÉDENTE avec
  // `loading:false`, donc le carrousel montre l'ancienne photo sous le nouveau nom — et son
  // `alt`/`aria-label`, déjà mis à jour, MENT sur l'image. Invisible sur une fiche routée
  // (l'identité n'y bouge pas sans remontage), permanent dans le cadre 2 où chaque clic
  // d'espèce change la cible.
  const [stateKey, setStateKey] = useState<string | null>(key)
  if (stateKey !== key) {
    setStateKey(key)
    setState({ ...INITIAL_STATE, loading: key !== null })
  }

  useEffect(() => {
    if (!target || key === null) {
      setState(INITIAL_STATE)
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    setState({ ...INITIAL_STATE, loading: true })

    fetch(avecPreviewFetch(mediaUrl(target)), { signal })
      .then((res) => {
        if (!res.ok) throw new Error(`media HTTP ${res.status}`)
        return res.json() as Promise<MediaPayload>
      })
      .then((payload) => {
        if (signal.aborted) return
        const photos = Array.isArray(payload?.photos) ? payload.photos : []
        setState({ photos, loading: false, error: null })
      })
      .catch((err) => {
        if (signal.aborted) return
        const name = (err as { name?: string } | null)?.name
        if (name === 'AbortError') return
        console.error('Erreur chargement photos taxon:', err)
        setState({ photos: [], loading: false, error: 'Erreur chargement des photos' })
      })

    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return state
}
