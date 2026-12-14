// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Ce que la page territoire dit de la diffusion de SA zone (stories `backlog-sensibilite-7` puis
 * `-11`) :
 *   - `mention` : la zone porte au moins une observation non précise, hors filtres (AC4). Décide la
 *     présence de l'encart, qui ne clignote donc jamais ;
 *   - `nbSignaleesHorsDiffusion` (option `compte`, vrai par défaut) : observations SIGNALÉES (l'unité
 *     de diffusion déborde de la zone) sous les filtres actifs, **« Afficher » excepté** (story 11,
 *     AC7 ; story `backlog-diffusion-etiquette-compte`, D9). C'est le chiffre du bouton « Toutes
 *     (N signalées plus large) » : exactement ce que « Observées ici seulement » retire, et, à
 *     `selectedEspece` nul, la somme des étiquettes de la liste (qui, elle, ignore `selectedEspece`).
 *     Il ne change donc pas quand on bascule sur « Observées ici seulement ». Une diluée contenue est
 *     faite ici : elle n'y entre pas. ≤ au total du bandeau sous « Toutes » (`sommeNbObs`).
 * Feed sans les champs (CSV, VM d'avant la couche) : 0 et `false`, l'écran d'avant la story 7.
 */
import { useMemo } from 'react'
import { useAppStore } from '@/store/useAppStore'
import { filterObservations } from '@/utils/filterUtils'
import { sommeDiluees, sommeSignalees } from '@/lib/sensibilite/dilution'
import { useDiffusionAffichage } from '@/contexts/DiffusionAffichageContext'
import { encartDiffusionVisible } from '@/lib/diffusionAffichageCore'

export function useDiffusionTerritoire(
  codeZone: string,
  { compte = true }: { compte?: boolean } = {},
): { mention: boolean; nbSignaleesHorsDiffusion: number } {
  const communeData = useAppStore((s) => s.communeData)
  const speciesData = useAppStore((s) => s.speciesData)
  const filters = useAppStore((s) => s.filters)
  const observations = communeData?.get(codeZone)?.observations

  const mention = useMemo(() => (observations ? sommeDiluees(observations) > 0 : false), [observations])
  const nbSignaleesHorsDiffusion = useMemo(() => {
    // `compte: false` : l'appelant ne lit que `mention`, il ne paie pas un filtrage du feed entier.
    if (!compte || !observations || !speciesData || !mention) return 0
    return sommeSignalees(filterObservations(observations, speciesData, { ...filters, selectedDiffusion: null }))
  }, [observations, speciesData, filters, mention, compte])

  return { mention, nbSignaleesHorsDiffusion }
}

/**
 * La mention que portent les exports (PNG, PDF) et l'intégration de la page territoire (story
 * `backlog-sensibilite-11`, D11-7, AC12) : la zone en a l'objet ET le signal `encart` est vrai.
 * L'image reproduit l'écran : encart coupé, pas de mention dans l'image.
 */
export function useMentionDiffusionExport(codeZone: string): boolean {
  const { mention } = useDiffusionTerritoire(codeZone, { compte: false })
  const encart = encartDiffusionVisible(useDiffusionAffichage())
  return mention && encart
}
