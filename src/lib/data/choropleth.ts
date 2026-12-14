// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { fetchApi } from './_fetchApi'
import type { ChoroplethDim, ChoroplethFiltre } from '@/lib/choroplethTaxo'
import type { ChoroplethDefaultResolved } from '@/lib/choroplethDefault'
import type { ResolvedLayersConfig } from '@/lib/layersConfig'
import type { ChoroplethStyleResolu } from '@/lib/choroplethStyle'

export type ChoroplethDatum = {
  code: string
  nb_obs: number
  nb_esp: number
}

// ─── Suggestions taxonomiques unifiées (story backlog-choropleth-a) ───────────

/** Dimension d'un item/catégorie de suggestion (miroir de `ChoroplethDim` serveur). */
export type ChoroplethSuggestionRang =
  | 'groupe'
  | 'regne'
  | 'phylum'
  | 'classe'
  | 'ordre'
  | 'famille'
  | 'espece'

export type ChoroplethSuggestionItem = {
  /** `cd_ref_sp` (number) pour une espèce ; `lb_nom`/`group2_inpn` (string) pour un supra/groupe. */
  id: number | string
  label: string
  vern?: string | null
  parent?: string | null
}

export type ChoroplethSuggestionCategory = {
  rang: ChoroplethSuggestionRang
  label: string
  items: ChoroplethSuggestionItem[]
}

export type ChoroplethSuggestions = {
  categories: ChoroplethSuggestionCategory[]
}

/**
 * Policy + défaut tenant du choroplèthe + composition du panneau « Couches », lus via
 * l'endpoint public (sans auth). La route `/api/choropleth-ui` renvoie QUATRE valeurs
 * RÉSOLUES serveur (jamais les formats bruts) :
 *  - `allowed_ranks` : policy de filtre (story backlog-choropleth-b) ;
 *  - `choropleth_default` : quelle analyse la carte d'accueil ouvre par défaut (story -d).
 *    `null` = aucun défaut configuré (vierge) ⇒ le bootstrap accueil ne fait rien (AC7).
 *    ⚠️ Déjà GATÉ serveur par la composition (ADR-04) : un tenant qui a retiré le bloc
 *    `choropleth` reçoit `null` ici, même si sa ligne `choropleth_default` existe en base ;
 *  - `ramps_allowed` : rampes proposées au visiteur (story backlog-rampes-…-selecteur).
 *    ⚠️ `null`/absent = aucune curation ⇒ sélection par défaut ; `[]` = aucun sélecteur.
 *    Le type l'exprime (`string[] | null`) — ne JAMAIS le normaliser en `[]` à la lecture.
 *  - `layers` : composition du panneau (story backlog-couches-composition-admin). ABSENTE de
 *    la réponse (serveur d'une version antérieure, ou fetch en échec) ⇒ le consommateur
 *    applique le statu quo via `resolveLayersConfig(undefined)`, jamais un panneau vide.
 *  - `choropleth_style` : le style de chaque analyse, RÉSOLU (story backlog-admin-05). Seule
 *    porte par laquelle le visiteur anonyme le reçoit. ABSENT (serveur d'une version
 *    antérieure) ⇒ la carte garde les rampes par défaut, comme avant la story.
 *  - `outline_width_factor` : l'épaisseur des contours de la carte (story backlog-admin-26),
 *    un cran. ABSENT (serveur antérieur) ⇒ `resolveOutlineWidthFactor` rend 1, le statu quo.
 */
export type ChoroplethUiConfig = {
  allowed_ranks?: ChoroplethDim[]
  choropleth_default?: ChoroplethDefaultResolved | null
  ramps_allowed?: string[] | null
  layers?: ResolvedLayersConfig
  choropleth_style?: ChoroplethStyleResolu
  outline_width_factor?: number
}

export async function loadChoroplethUiConfig(
  signal?: AbortSignal,
): Promise<ChoroplethUiConfig> {
  return fetchApi<ChoroplethUiConfig>('/api/choropleth-ui/', signal)
}

/**
 * Suggestions taxonomiques unifiées du choroplèthe (story backlog-choropleth-a).
 * Un seul appel, trois modes côté serveur :
 *  - `q` absent / < 2 car ⇒ mode découverte (`group2_inpn` du territoire) ;
 *  - `q` ≥ 2 car ⇒ recherche (espèces + supra catégorisés) ;
 *  - `parent=<rang>:<valeur>` ⇒ descente (enfants directs), prioritaire sur `q`.
 * `type` est requis (scope du mode découverte). `AbortController` supporté.
 */
export async function loadChoroplethSuggestions(
  params: { type: string; q?: string; parent?: string },
  signal?: AbortSignal,
): Promise<ChoroplethSuggestions> {
  const sp = new URLSearchParams({ type: params.type })
  if (params.q) sp.set('q', params.q)
  if (params.parent) sp.set('parent', params.parent)
  return fetchApi<ChoroplethSuggestions>(`/api/choropleth/suggestions/?${sp.toString()}`, signal)
}

export async function loadChoroplethStats(
  type: string,
  signal?: AbortSignal,
): Promise<ChoroplethDatum[]> {
  return fetchApi<ChoroplethDatum[]>(
    `/api/territoires/stats/?type=${encodeURIComponent(type)}`,
    signal,
  )
}

/**
 * Choroplèthe FILTRÉ — modèle 1D (story backlog-choropleth-b). Émet `?rang=&valeur=`
 * (contrat 1D story A), plus le quadruplet legacy défunt. La VALEUR (`filtre.id`) reste
 * un paramètre HTTP, résolue serveur via `resolveChoroplethFilter` (whitelist + 400).
 */
export async function loadChoroplethFiltered(
  params: { type: string; filtre: ChoroplethFiltre },
  signal?: AbortSignal,
): Promise<ChoroplethDatum[]> {
  const sp = new URLSearchParams({
    type: params.type,
    rang: params.filtre.rang,
    valeur: String(params.filtre.id),
  })
  return fetchApi<ChoroplethDatum[]>(`/api/territoires/choropleth/?${sp.toString()}`, signal)
}
