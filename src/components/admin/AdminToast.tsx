// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { CheckCircle, XCircle } from 'lucide-react'

interface AdminToastProps {
  message: string
  visible: boolean
  isError?: boolean
  /** La barre d'enregistrement est affichée : le toast monte au-dessus d'elle (story backlog-admin-10). */
  auDessusDeLaBarre?: boolean
}

export function AdminToast({ message, visible, isError = false, auDessusDeLaBarre = false }: AdminToastProps) {
  return (
    <div
      className={`fixed ${auDessusDeLaBarre ? 'bottom-24' : 'bottom-6'} right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-lg
                 bg-white shadow-lg text-sm font-medium transition-all duration-300
                 ${isError ? 'border border-red-200 text-red-800' : 'border border-green-200 text-green-800'}`}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(8px)',
        pointerEvents: 'none',
      }}
      aria-live="polite"
      aria-atomic="true"
    >
      {visible && (
        <>
          {isError
            ? <XCircle size={16} className="text-red-700 shrink-0" />
            : <CheckCircle size={16} className="text-green-700 shrink-0" />
          }
          <span>{message}</span>
        </>
      )}
    </div>
  )
}
