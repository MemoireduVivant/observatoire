// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook de lecture/dispatch des filtres de fiche (Epic 15, story 15-8).
 *
 * Façade fine au-dessus de `useFicheStore` (context-scoped) : expose l'état de filtre
 * et l'action publique `applyFilterEvent` (jamais `setFilter` — A.4 / docs/store-reference.md), plus
 * `reset` et le drapeau dérivé `isEmpty` (via le sélecteur PUR `isFicheFilterEmpty` de
 * 15-6). THROW hors `<FicheStoreProvider>` (hérité de `useFicheStore`, AC2).
 *
 * Sélecteurs atomiques (un `useFicheStore` par tranche) → re-render uniquement quand la
 * tranche lue change. Les actions Zustand sont stables (identité figée) — sûres en deps.
 */
import { isFicheFilterEmpty } from '@/lib/fiches/filterEngine'
import { useFicheStore } from '@/store/FicheStoreProvider'

export function useFicheFilters() {
  const filters = useFicheStore((s) => s.filters)
  const applyFilterEvent = useFicheStore((s) => s.applyFilterEvent)
  const reset = useFicheStore((s) => s.reset)
  const resetGeographic = useFicheStore((s) => s.resetGeographic)
  const clearSelectedAnnees = useFicheStore((s) => s.clearSelectedAnnees)

  return {
    filters,
    applyFilterEvent,
    /**
     * Pose la plage d'années (axe `annee`, prep-postEpic15-6). Façade fine sur
     * `applyFilterEvent` (cohérent avec mois/territoire — JAMAIS `setFilter`) : le
     * clamp `min ≤ max` et la normalisation `{ null, null } → null` vivent dans le
     * réducteur pur 15-6. Bornes ouvertes par `null`.
     */
    setAnnee: (min: number | null, max: number | null) =>
      applyFilterEvent({ axis: 'annee', value: { min, max }, source: 'fiche.filtres.annee' }),
    reset,
    /** Réinitialise le seul axe géographique (15-10a — « réinitialiser le lieu »). */
    resetGeographic,
    /** Vide le seul SET d'années cliqué (`selectedAnnees: []`, prep-postepic16-10) —
     * retrait du chip `anneeSelect`, sans toucher la borne `annee`. */
    clearSelectedAnnees,
    /** `true` si aucun axe n'est contraint (état non filtré). */
    isEmpty: isFicheFilterEmpty(filters),
  }
}
