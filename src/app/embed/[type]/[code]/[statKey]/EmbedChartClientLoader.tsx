// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import dynamic from 'next/dynamic'
import { DiffusionAffichageProvider } from '@/contexts/DiffusionAffichageContext'
import { DEFAULT_DIFFUSION_AFFICHAGE, type DiffusionAffichage } from '@/lib/diffusionAffichageCore'
import type EmbedChartClient from './EmbedChartClient'

const Client = dynamic(() => import('./EmbedChartClient'), {
  ssr: false,
  loading: () => null,
})

type Props = React.ComponentProps<typeof EmbedChartClient> & {
  /**
   * Story `backlog-sensibilite-11` (D11-7) : les signaux de la diffusion, **déjà résolus** par la
   * page (`resolveDiffusionAffichage(adminConfig.diffusion_affichage)`). L'intégration reproduit
   * l'écran : mention et hachures les suivent. Absents ⇒ les quatre signaux.
   */
  diffusionAffichage?: DiffusionAffichage
}

export default function EmbedChartClientLoader({ diffusionAffichage = DEFAULT_DIFFUSION_AFFICHAGE, ...props }: Props) {
  return (
    <DiffusionAffichageProvider value={diffusionAffichage}>
      <Client {...props} />
    </DiffusionAffichageProvider>
  )
}
