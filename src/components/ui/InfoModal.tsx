// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `InfoModal` — modale d'information GÉNÉRIQUE a11y (Epic 19, story 19-2, AC10-12).
 *
 * Réutilisable (pas couplée aux fiches) : elle ne fait qu'afficher un `title` + un corps
 * (`children`) dans une modale conforme. Patron a11y MIROIR de `WelcomePopup` /
 * `ChartFullscreenDialog` (docs/accessibility.md §Modales) :
 *   - `createPortal(document.body)` (échappe les `overflow`/`z-index` des conteneurs),
 *   - `<FocusLock returnFocus>` (Tab cyclique + focus rendu au déclencheur à la fermeture),
 *   - `role="dialog"` + `aria-modal="true"` + `aria-labelledby` (titre),
 *   - handler Escape + backdrop cliquable.
 *
 * Style `.modern-card` / glassmorphism (Tailwind only). Rendu sobre (la fiche espèce reste
 * sobre — seed « wahoo » ≠ chrome). Les animations CSS sont déjà couvertes par la règle
 * globale `prefers-reduced-motion` de `globals.css` (aucune animation JS ici).
 */

import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import FocusLock from 'react-focus-lock'
import { X } from 'lucide-react'

const INFO_MODAL_TITLE_ID = 'info-modal-title'

export interface InfoModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
}

export default function InfoModal({ open, onClose, title, children }: InfoModalProps) {
  // Escape ferme la modale (WCAG 2.1.2 — modale sortable au clavier).
  useEffect(() => {
    if (!open) return
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <FocusLock returnFocus>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={INFO_MODAL_TITLE_ID}
        className="fixed inset-0 z-9999 flex items-center justify-center p-4"
      >
        {/* Backdrop cliquable */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- fond de modale : au clavier, Échap (écouteur keydown ci-dessus) et le bouton « Fermer » ferment */}
        <div
          data-testid="info-modal-backdrop"
          className="absolute inset-0 bg-black/40 backdrop-blur-sm"
          onClick={onClose}
        />

        {/* Contenu — carte glassmorphism (largeur de lecture, pas plein écran) */}
        <div className="modern-card relative w-full max-w-lg p-6 space-y-4 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <h2 id={INFO_MODAL_TITLE_ID} className="text-lg font-bold text-gradient">
              {title}
            </h2>
            <button
              onClick={onClose}
              aria-label="Fermer"
              title="Fermer"
              className="p-1.5 rounded-full text-gray-500 hover:text-gray-900 hover:bg-black/5 transition-colors shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="text-sm leading-relaxed text-gray-700">{children}</div>
        </div>
      </div>
    </FocusLock>,
    document.body,
  )
}
