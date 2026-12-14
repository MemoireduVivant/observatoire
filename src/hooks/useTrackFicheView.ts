// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Émission de `fiche_view` (story analytics-2, AC2) — **hook partagé, 2 call-sites**.
 *
 * Appelé au niveau racine de `useFicheEspeceData` (rang `'espece'`) et de
 * `useFicheTaxonData` (rang supra). C'est le sens du découpage du backlog : « 2 call-sites,
 * pas 9 500 » — toute fiche, espèce ou taxon, passe par l'un des deux hooks orchestrateurs.
 *
 * ⚠️ **Unicité par identité.** Une fiche re-rend en permanence (cross-filtering, effets
 * lazy des cubes et du journalier, re-fetch filtré 17-7) et `StrictMode` double les effets
 * en dev. La garde est un `useRef` sur `rang:cd_ref` — pas un effet à deps vides, qui ne
 * survivrait pas au remontage StrictMode. Une nouvelle émission n'a lieu QUE si l'identité
 * change (navigation fiche → fiche, qui ne démonte pas toujours le hook).
 *
 * ⚠️ **Payload minimal, jamais nominatif** : `target` = le `cd_ref`, `meta` = `{ rang }`.
 * Pas de nom de taxon (dérivable du cd_ref côté rollup), pas de territoire d'origine, pas
 * de `?from=`.
 *
 * `track()` ne lève jamais et no-ope hors navigateur : aucun `try/catch` ici, et les tests
 * existants des deux hooks passent inchangés (en jsdom, `sendBeacon` est absent).
 */

import { useEffect, useRef } from 'react'
import { track } from '@/lib/analytics/track'
import type { TaxonRangSupra } from '@/lib/taxonRang'

/** Les deux mondes de fiche : l'espèce et les 5 rangs supra routables. */
export type FicheViewRang = 'espece' | TaxonRangSupra

export function useTrackFicheView(rang: FicheViewRang | null, cdRef: number | null): void {
  const lastSent = useRef<string | null>(null)

  useEffect(() => {
    if (rang === null || cdRef === null) return
    const identity = `${rang}:${cdRef}`
    if (lastSent.current === identity) return
    lastSent.current = identity
    track('fiche_view', { target: String(cdRef), meta: { rang } })
  }, [rang, cdRef])
}
