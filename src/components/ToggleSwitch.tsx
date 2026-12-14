// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useId } from 'react'

interface ToggleSwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  /** Désactivé : ni le bouton ni le libellé ne basculent (story backlog-fonds-libres-10, AC6). */
  disabled?: boolean
  /** Explication sous le libellé, lue comme description de l'interrupteur. */
  aide?: string
}

/**
 * Interrupteur du panneau « Couches », côté visiteur : un vrai `<button type="button"
 * role="switch" aria-checked>` (patron d'`AdminToggle`). Espace et Entrée basculent (bouton natif),
 * cliquer le libellé bascule (`<label htmlFor>`). C'était un `<div onClick>`, ni atteignable au
 * clavier ni annoncé (différé de la revue navigateur de `backlog-couches-composition-admin`).
 * Aspect inchangé.
 */
export default function ToggleSwitch({ checked, onChange, label, disabled = false, aide }: ToggleSwitchProps) {
  const id = useId()
  const idAide = `${id}-aide`
  return (
    <div className={`flex items-center gap-3 group ${disabled ? 'opacity-50' : ''}`}>
      {/* Toggle switch moderne */}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={aide ? idAide : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-all duration-300 ease-in-out ${
          disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        } ${
          checked
            ? 'bg-gradient-primary shadow-lg'
            : `bg-gray-300/70 ${disabled ? '' : 'hover:bg-gray-400/70'}`
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-lg transition-all duration-300 ease-in-out ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />

        {/* Indicateur lumineux quand activé */}
        {checked && (
          <span aria-hidden="true" className="absolute inset-0 rounded-full bg-gradient-primary opacity-30 animate-pulse" />
        )}
      </button>

      <div>
        {/* Label moderne avec gradient */}
        <label
          htmlFor={id}
          className={`font-medium transition-colors duration-200 select-none data-label-unified text-base ${
            disabled ? 'cursor-not-allowed' : 'cursor-pointer'
          }`}
        >
          {label}
        </label>
        {aide && (
          <p id={idAide} className="text-xs opacity-80">
            {aide}
          </p>
        )}
      </div>
    </div>
  )
}
