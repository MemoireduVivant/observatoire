// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import dynamic from 'next/dynamic'
import { FicheLoadingScreen } from '@/components/fiche-taxon/FicheLoadingScreen'
import { EpaisseurContoursProvider } from '@/contexts/EpaisseurContoursContext'
import { CouleursContourProvider } from '@/contexts/CouleursContourContext'
import { DiffusionAffichageProvider } from '@/contexts/DiffusionAffichageContext'
import { DEFAULT_DIFFUSION_AFFICHAGE, type DiffusionAffichage } from '@/lib/diffusionAffichageCore'
import { FACTEUR_CONTOUR_DEFAUT, couleursContourTheme, type CouleursContour, type FacteurContour } from '@/lib/polygonOutline'
import type TerritoireComparisonClient from './TerritoireComparisonClient'

const Client = dynamic(() => import('./TerritoireComparisonClient'), {
  ssr: false,
  // Story 28-1.6 (V4, D7) : ⛔ c'était `() => null`, LITTÉRALEMENT RIEN pendant le chargement
  // du chunk client (15,7 s de page blanche mesurées à froid). Trou n°2 de l'attente, celui
  // qu'aucun `loading.tsx` ne couvre. Story backlog-chargement-fiche-ecran-unique : on y peint
  // `FicheLoadingScreen`, pas un squelette (« suivi par l'écran bloquant, pas par le contenu »),
  // sans sous-titre ni wrapper pour que la carte ne bouge pas quand le client monte.
  loading: () => <FicheLoadingScreen />,
})

type Props = React.ComponentProps<typeof TerritoireComparisonClient> & {
  /**
   * Story `backlog-admin-27` : l'épaisseur des contours réglée par l'admin, **déjà résolue** par la
   * page (`resolveOutlineWidthFactor(adminConfig.choropleth_style)`). Posée en contexte ICI, à la
   * frontière client, pour `ObsMap` et l'export (`ShareExportModal`). Absente ⇒ 1, le statu quo.
   */
  facteurContour?: FacteurContour
  /**
   * Story `backlog-admin-28` : les couleurs des contours du thème, **déjà résolues** par la page
   * (`couleursContourTheme(adminConfig.theme)`), pour l'export (`ShareExportModal`). `ObsMap` lit,
   * lui, le thème du store : son fond change au clic. Absentes ⇒ les défauts du thème.
   */
  couleursContour?: CouleursContour
  /**
   * Story `backlog-sensibilite-11` (D11-13) : les signaux de la diffusion, **déjà résolus** par la
   * page (`resolveDiffusionAffichage(adminConfig.diffusion_affichage)`). Pas d'encart en
   * comparaison ; les hachures et le compteur de carte les suivent. Absents ⇒ les quatre signaux.
   */
  diffusionAffichage?: DiffusionAffichage
}

const COULEURS_PRODUIT = couleursContourTheme(null)

export default function TerritoireComparisonClientLoader({ facteurContour = FACTEUR_CONTOUR_DEFAUT, couleursContour = COULEURS_PRODUIT, diffusionAffichage = DEFAULT_DIFFUSION_AFFICHAGE, ...props }: Props) {
  return (
    <EpaisseurContoursProvider value={facteurContour}>
      <CouleursContourProvider value={couleursContour}>
        <DiffusionAffichageProvider value={diffusionAffichage}>
          <Client {...props} />
        </DiffusionAffichageProvider>
      </CouleursContourProvider>
    </EpaisseurContoursProvider>
  )
}
