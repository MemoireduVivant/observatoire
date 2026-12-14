// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useGabarit } from './useGabarit'

/**
 * Vrai sur le gabarit `petit` (< 640px) — **adaptateur** de `useGabarit` (story 28-1.4).
 *
 * Ce hook ne fait plus rien lui-même : il nomme, au point d'appel, la question que le
 * call-site se pose réellement (« l'écran est-il étroit ? »). Le seuil vit dans
 * `src/lib/responsive/breakpoints.ts`, avec l'autre.
 *
 * ⚠️ **Le tri-état ne remonte pas, et c'est délibéré** : `null === 'petit'` vaut `false`,
 * donc le contrat des appelants cosmétiques (`ZoneDashboards`, `StatsToggle`) est identique
 * à l'avant-28-1.4, sans une ligne de compatibilité. Ceux-là ne font que replier un panneau
 * au premier rendu ; leur exposer un `null` à traiter coûterait des branches pour un
 * bénéfice nul.
 *
 * ⚠️ **Ils étaient TROIS jusqu'à la story 28-3.3 : `FilterBar` n'en est plus.** Sous `petit`
 * et `moyen`, sa barre n'est plus une carte repliable mais un déclencheur vers un panneau
 * plein écran ; le repli initial n'a plus d'objet et le composant lit désormais `useGabarit()`
 * en prédicat POSITIF. Ne pas rétablir l'appel en croyant réparer un oubli.
 *
 * ⛔ **Mais c'est aussi pourquoi ce hook ne doit JAMAIS gouverner le montage d'un
 * composant coûteux** (carte MapLibre…) : un défaut `false` y produirait le double
 * montage que le tri-état de `useGabarit` existe pour éviter. Dans ce cas, appeler
 * `useGabarit()` directement et tester `=== 'large'` / `=== 'petit'`.
 */
export function useIsMobile(): boolean {
  return useGabarit() === 'petit'
}
