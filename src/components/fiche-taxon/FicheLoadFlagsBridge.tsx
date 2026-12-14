// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Pont (« bridge ») de pilotage du fetch lazy des cubes par le `statsOrder` LIVE
 * (story 18-30, Fix B — Forme A). Rendu À L'INTÉRIEUR du `<FicheStoreProvider>` —
 * c'est le SEUL endroit d'où le `statsOrder` runtime (défaut admin ⊕ toggles chipset
 * ⊕ restauration URL `?stats=`) est lisible (`useFicheStore`). Le composant ne rend
 * RIEN (`null`) : il remonte les flags dérivés au parent via `onLiveFlags`.
 *
 * Pourquoi un composant et pas un hook dans le parent : `useFicheTaxonData` /
 * `useFicheEspeceData` sont appelés AU-DESSUS du provider (ils décident l'écran de
 * chargement / l'erreur), tandis que `statsOrder` vit DANS le store, en dessous. Ce
 * pont fait le lift d'état contrôlé : le parent garde un plancher de flags dérivé du
 * DÉFAUT admin (statuts/structure rendus par défaut, exclus du seed → sinon deadlock),
 * et FUSIONNE par OR monotone les flags LIVE remontés ici. Le OR monotone EST le latch
 * anti-waterfall (AC3) : un flag passé à `true` n'y revient jamais → le cube n'est
 * fetché qu'une fois par `(rang, cd_ref)`, même sur séquence chipset off→on→off→on.
 *
 * `onLiveFlags` DOIT être stable (le parent l'enrobe d'un `useCallback` + setState
 * fonctionnel monotone) — sinon boucle d'effet.
 */
import { useEffect, useMemo } from 'react'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { deriveFicheLoadFlags, type FicheLoadFlags } from '@/lib/fiches/ficheLoadFlags'
import type { FicheContext } from '@/lib/fiches/types'

interface Props {
  context: FicheContext
  onLiveFlags: (flags: FicheLoadFlags) => void
}

export default function FicheLoadFlagsBridge({ context, onLiveFlags }: Props) {
  const statsOrder = useFicheStore((s) => s.statsOrder)
  const live = useMemo(() => deriveFicheLoadFlags(context, statsOrder), [context, statsOrder])
  useEffect(() => {
    onLiveFlags(live)
  }, [live, onLiveFlags])
  return null
}
