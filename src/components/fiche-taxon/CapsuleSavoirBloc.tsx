// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Fetcher connecté du bloc permanent « Le saviez-vous » (accordéon). Socle : story
 * backlog-capsule-savoir-mvp, T6. Évolution **v2** (story backlog-capsule-savoir-v2) :
 * la route `/fait` renvoie désormais une **liste** `{ faits }` (≤ 5) — ce wrapper mince
 * l'interroge et alimente `<CapsuleSavoir>` (unit-testé). Il sépare l'I/O du rendu pur.
 *
 * Dégradation gracieuse : tant que le fetch n'a pas résolu — ou s'il échoue / la route
 * renvoie `{ faits: [] }` (aucun ancêtre porteur, table absente sur une instance mdv non
 * seedée) — `<CapsuleSavoir>` rend `null` (AUCUNE coquille vide). L'absence de capsule ne
 * casse jamais le rendu de la fiche.
 */

import { useEffect, useState } from 'react'
import { CapsuleSavoir } from './CapsuleSavoir'
import type { FaitServi, FaitsPayload } from '@/lib/taxonFacts'
import { avecPreviewFetch } from '@/lib/previewFetch'

export interface CapsuleSavoirBlocProps {
  /** Route `/fait` à interroger (`/api/especes/{cd}/fait` ∨ `/api/taxons/{rang}/{cd}/fait`). */
  endpoint: string
}

export function CapsuleSavoirBloc({ endpoint }: CapsuleSavoirBlocProps) {
  const [faits, setFaits] = useState<FaitServi[] | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setFaits(null)
    fetch(avecPreviewFetch(endpoint), { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: FaitsPayload | null) => {
        if (!controller.signal.aborted) setFaits(data?.faits ?? null)
      })
      .catch(() => {
        // Réseau/abort/JSON KO → pas de capsule, jamais de crash (fiche intacte).
      })
    return () => controller.abort()
  }, [endpoint])

  return <CapsuleSavoir mode="bloc" faits={faits} />
}

export default CapsuleSavoirBloc
