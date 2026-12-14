// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import dynamic from 'next/dynamic'
import { FicheLoadingScreen } from '@/components/fiche-taxon/FicheLoadingScreen'
import type EspecesPageClient from './EspecesPageClient'

// Wrapper Client minimal (Story 10-3, AC3) : Next 15 interdit `ssr:false` dans
// un Server Component. Ce wrapper `'use client'` héberge le `dynamic({ ssr:false })`
// et forward les props. Miroir exact de `TerritoirePageClientLoader`.
const Client = dynamic(() => import('./EspecesPageClient'), {
  ssr: false,
  // Story 28-1.6 (V4, D7) : ⛔ c'était `() => null`, LITTÉRALEMENT RIEN pendant le chargement
  // du chunk client (15,7 s de page blanche mesurées à froid). Trou n°2 de l'attente, celui
  // qu'aucun `loading.tsx` ne couvre. Story backlog-chargement-fiche-ecran-unique : on y peint
  // `FicheLoadingScreen`, pas un squelette (« suivi par l'écran bloquant, pas par le contenu »),
  // sans sous-titre ni wrapper pour que la carte ne bouge pas quand le client monte.
  loading: () => <FicheLoadingScreen />,
})

type Props = React.ComponentProps<typeof EspecesPageClient>

export default function EspecesPageClientLoader(props: Props) {
  return <Client {...props} />
}
