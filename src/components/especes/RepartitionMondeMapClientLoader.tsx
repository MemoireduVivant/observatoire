// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Wrapper `dynamic({ ssr: false })` pour `<RepartitionMondeMap>` (story 13-4).
 *
 * MapLibre accède à `window`/DOM dès le module load → on isole l'import derrière
 * `next/dynamic` côté Client (cf. `docs/routing-fiches.md`, pattern `EspeceMapClientLoader`).
 * Bénéfice bundle (Dev Notes) : le module MapLibre + le GeoJSON ne sont chargés
 * que lorsque la carte rend réellement, jamais dans le bundle initial des autres
 * pages. Le skeleton **réserve la dimension cible** (AC3-bis) → zéro layout shift.
 */

import dynamic from 'next/dynamic'
import type RepartitionMondeMap from './RepartitionMondeMap'
import { REPARTITION_MAP_HEIGHT_CLASSES } from '@/lib/repartitionGeo'

const Map = dynamic(() => import('./RepartitionMondeMap'), {
  ssr: false,
  loading: () => (
    <div
      className={`relative w-full ${REPARTITION_MAP_HEIGHT_CLASSES}`}
      role="status"
      aria-busy="true"
      aria-label="Chargement de la carte de répartition"
    >
      <div className="w-full h-full rounded-xl bg-gray-100 animate-pulse" />
    </div>
  ),
})

type Props = React.ComponentProps<typeof RepartitionMondeMap>

export default function RepartitionMondeMapClientLoader(props: Props) {
  return <Map {...props} />
}
