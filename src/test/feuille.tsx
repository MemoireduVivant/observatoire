// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Harnais de test : une FEUILLE PLEIN ÉCRAN minimale (story backlog-smartphone-5). Elle pose
 * `FeuilleEcranSuivant` autour de son contenu, comme `FilterSheet`, le tiroir du menu Espèce et le
 * menu Territoire : un sélecteur rendu dedans voit `useEcranSuivant()` non `null`, donc rend sa
 * ligne et son écran de choix. `compte` simule le pied de la feuille hôte (D6) : il publie le
 * libellé de son nombre, `null` pour un pied sans nombre, absent pour une feuille sans pied.
 */
import React from 'react'
import { FeuilleEcranSuivant, usePublierCompteFeuille } from '@/components/filters/FeuilleEcranSuivant'

function PiedQuiPublie({ compte }: { compte: string | null }) {
  usePublierCompteFeuille(compte)
  return null
}

export function DansUneFeuille({ children, compte }: { children: React.ReactNode; compte?: string | null }) {
  return (
    <div className="absolute inset-0 flex flex-col" data-testid="feuille">
      <FeuilleEcranSuivant>
        {children}
        {compte !== undefined && <PiedQuiPublie compte={compte} />}
      </FeuilleEcranSuivant>
    </div>
  )
}

/** Les nœuds `role="listbox"` rendus HORS de la feuille (une liste portalisée sur `body`). */
export function listesHorsFeuille(): Element[] {
  const feuille = document.querySelector('[data-testid="feuille"]')
  return [...document.querySelectorAll('[role="listbox"]')].filter((n) => !feuille?.contains(n))
}
