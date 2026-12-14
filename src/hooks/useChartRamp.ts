// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState } from 'react'

/**
 * Rampe graphique par défaut — 7 tons NATURE vifs et étagés (story backlog-especes-repr-polish,
 * Commit 1). Remplace l'ancienne rampe « olive » désaturée (7 tons de terre tassés dans une bande
 * de luminance) qui rendait l'arbre du vivant `/especes` monochrome. Ordre :
 *   vert forêt (tronc, `ramp[0]`) · émeraude · bleu d'eau · bruyère · terracotta · ocre-ambre · vert feuille.
 *
 * ⚠️ **`ramp[0]` = ton de TRONC neutre** (nœuds au-dessus de la classe → `ramp[0]` dans
 * `colorForNode`) : garder un vert forêt profond en tête, pas un ton clair.
 * ⚠️ **Ordonnée en ARC DE TEINTE fluide, PAS en séquence catégorielle max-contraste** : la rampe est
 * échantillonnée en CONTINU (golden-ratio + interpolation, `generateCategoricalColors`) → des stops
 * adjacents proches gardent les mid-points interpolés saturés (un ordre max-contraste ré-injecterait
 * de la boue olive/brune aux positions intermédiaires). Garde-fous : `useChartRamp.test.ts`.
 * ⚠️ **Byte-identique à `DEFAULT_ADMIN_CONFIG.theme.chart_ramp`** (parité SSR↔admin). Reste
 * SOUVERAINEMENT overridable par `admin_config['theme.chart_ramp']` (un tenant ayant posé sa rampe
 * ne voit rien changer — pattern `default_world` : défaut soigné + clé admin souveraine).
 */
export const DEFAULT_RAMP = ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b']

/**
 * Lit la rampe de couleurs graphiques configurée par l'admin depuis les variables CSS
 * --color-chart-1 à --color-chart-7 injectées par le layout.
 * Retourne la rampe par défaut pendant le SSR, puis la vraie rampe après hydratation.
 */
export function useChartRamp(): string[] {
  const [ramp, setRamp] = useState<string[]>(DEFAULT_RAMP)

  useEffect(() => {
    const root = document.documentElement
    const colors = Array.from({ length: 7 }, (_, i) =>
      getComputedStyle(root).getPropertyValue(`--color-chart-${i + 1}`).trim()
    ).filter(Boolean)

    if (colors.length === 7) {
      setRamp(colors)
    } else if (colors.length > 0) {
      // Rampe incomplète (ex: variables CSS non chargées) — on garde DEFAULT_RAMP et on log
    }
    // Si 0 couleurs → CSS vars pas encore injectées (SSR), DEFAULT_RAMP est déjà en place
  }, [])

  return ramp
}
