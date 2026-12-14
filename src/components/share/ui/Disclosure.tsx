// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'

/**
 * Tiroir replié — la brique qui porte tout l'agencement §4ter (« montre ce qu'on lit, cache ce
 * qu'on colle »). Réutilisée par les 3 étages, par « Plus d'options » et par « Voir le code ».
 *
 * ⚠️ Le contenu est DÉMONTÉ quand le tiroir est fermé (pas seulement masqué en CSS). C'est ce qui
 * rend l'AC2/AC10 vérifiables : « absent du DOM » plutôt que « invisible ». Un `hidden` laisserait
 * les 25 contrôles dans l'arbre — donc dans le parcours du lecteur d'écran, et dans le poids
 * perçu de la modale.
 *
 * a11y (docs/accessibility.md) : `aria-expanded` + `aria-controls` sur le déclencheur, région
 * révélée identifiée. Le chevron est décoratif (`aria-hidden`) — l'état est porté par
 * `aria-expanded`.
 */

export interface DisclosureProps {
  /** Libellé du déclencheur. */
  label: string
  /** Sous-titre optionnel — la « phrase-pont » du §4ter (à qui s'adresse ce tiroir). */
  hint?: string
  children: React.ReactNode
  /** Ouvert au premier rendu (défaut : replié — c'est le point de toute la story). */
  defaultOpen?: boolean
  /** Icône décorative devant le libellé. */
  icon?: React.ReactNode
}

export default function Disclosure({ label, hint, children, defaultOpen = false, icon }: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen)
  const regionId = useId()

  return (
    <div className="rounded-xl border border-green-900/10 bg-white/40 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={regionId}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/50 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--color-primary-light) focus-visible:ring-inset"
      >
        <span className="flex flex-col gap-0.5 min-w-0">
          <span className="flex items-center gap-2 text-sm font-medium text-(--color-primary-800)">
            {icon}
            {label}
          </span>
          {hint && <span className="text-xs text-gray-400 font-normal">{hint}</span>}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div id={regionId} className="px-4 pb-4 pt-1 flex flex-col gap-3 border-t border-green-900/5">
          {children}
        </div>
      )}
    </div>
  )
}
