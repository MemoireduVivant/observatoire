// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { ChevronDown } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { libelleType, typesTerritoireStatuQuo } from '../lib/typesTerritoire'

interface Props {
  isOpen: boolean
  onToggle: () => void
  canSelect: boolean
  /** Id du listbox overlay côté Sidebar — pose la relation `aria-controls` pour
   *  compléter le pattern combobox WAI-ARIA (R7 review patch). */
  listboxId?: string
}

export default function TerritoireSelector({ isOpen, onToggle, canSelect, listboxId }: Props) {
  const { activeTerritoireType, typesTerritoire } = useAppStore()
  // Story backlog-territoires-5 (D5-8) : le libellé de la liste résolue, jamais l'identifiant brut.
  const libelle = libelleType(activeTerritoireType, typesTerritoire ?? typesTerritoireStatuQuo(), 'pluriel')

  if (!canSelect) {
    return (
      <span className="text-lg font-bold text-gradient">
        {libelle}
      </span>
    )
  }

  return (
    <button
      onClick={onToggle}
      className="flex items-center gap-2 text-lg font-bold focus:outline-hidden"
      /* liste-flottante-exempt: déclencheur de la liste EN PLACE des types de territoire de
         `Sidebar.tsx` (ni portail, ni position calculée) ; backlog-smartphone-5, registre D8. */
      aria-haspopup="listbox"
      aria-expanded={isOpen}
      aria-controls={listboxId}
    >
      <span className="text-gradient">{libelle}</span>
      <span className="shrink-0 self-center flex items-center justify-center w-6 h-6 rounded-md border border-field-border/50 input-search-bg">
        <ChevronDown
          size={14}
          color="var(--color-accent-ink-site)"
          strokeWidth={2.5}
          className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
        />
      </span>
    </button>
  )
}
