// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useId, type ReactNode } from 'react'
import {
  STYLE_INTERRUPTEUR_ACTIF,
  TEINTE_AIDE,
  TEINTE_INTERRUPTEUR_INACTIF,
  TEINTE_LIBELLE,
} from './teintes'

export interface AdminToggleProps {
  libelle: string
  aide?: ReactNode
  actif: boolean
  /** Reçoit la valeur SUIVANTE (`!actif`). */
  onChange: (suivant: boolean) => void
  disabled?: boolean
  /** `id` de l'élément que l'interrupteur déplie ou masque (`aria-controls`). */
  controle?: string
}

/**
 * Interrupteur de l'admin : un vrai `<button type="button" role="switch" aria-checked>`.
 *
 * Patron d'`AnalyticsPageClient` : plusieurs copies posaient le `onClick` sur un `<div>` nu,
 * inatteignable au clavier comme au lecteur d'écran. Ici, Espace et Entrée basculent (bouton
 * natif), cliquer le libellé bascule (`<label htmlFor>`), l'aide est lue comme description.
 * Dimensions et couleurs identiques aux copies d'avant le kit.
 */
export function AdminToggle({ libelle, aide, actif, onChange, disabled = false, controle }: AdminToggleProps) {
  const id = useId()
  const idAide = `${id}-aide`
  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={actif}
        aria-describedby={aide ? idAide : undefined}
        aria-controls={controle}
        disabled={disabled}
        onClick={() => onChange(!actif)}
        className="relative shrink-0 mt-0.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
      >
        <PisteInterrupteur actif={actif} />
      </button>
      <div>
        <label
          htmlFor={id}
          className={`block text-sm font-medium ${TEINTE_LIBELLE} ${disabled ? '' : 'cursor-pointer'}`}
        >
          {libelle}
        </label>
        {aide && (
          <p id={idAide} className={`text-xs ${TEINTE_AIDE} mt-0.5`}>
            {aide}
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * La piste et la pastille d'un interrupteur, sans bouton ni libellé (story backlog-admin-13c) : pour
 * un `role="switch"` nommé par `aria-label` hors d'`AdminToggle` (la carte d'une représentation du
 * composeur de l'arbre, dont le titre est déjà écrit à côté). Rendue directement dans le bouton,
 * qui doit être `relative` : la pastille s'y positionne. Décorative : `aria-hidden`.
 */
export function PisteInterrupteur({ actif }: { actif: boolean }) {
  return (
    <>
      <span
        aria-hidden="true"
        className={`block w-10 h-5 rounded-full transition-colors ${actif ? '' : TEINTE_INTERRUPTEUR_INACTIF}`}
        style={actif ? STYLE_INTERRUPTEUR_ACTIF : undefined}
      />
      <span
        aria-hidden="true"
        className={`absolute top-0.5 left-0 w-4 h-4 rounded-full bg-white shadow transition-transform ${
          actif ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </>
  )
}
