// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useAppStore } from '@/store/useAppStore'
import { X, CheckCircle, AlertTriangle, AlertCircle, Info } from 'lucide-react'

const ICON_MAP = {
  success: CheckCircle,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
} as const

const COLOR_MAP = {
  success: 'border-green-500 bg-green-50 text-green-900',
  error: 'border-red-500 bg-red-50 text-red-900',
  warning: 'border-amber-500 bg-amber-50 text-amber-900',
  info: 'border-blue-500 bg-blue-50 text-blue-900',
} as const

const ICON_COLOR_MAP = {
  success: 'text-green-500',
  error: 'text-red-500',
  warning: 'text-amber-500',
  info: 'text-blue-500',
} as const

export default function Toaster() {
  const notifications = useAppStore((s) => s.notifications)
  const dismiss = useAppStore((s) => s.dismissNotification)

  if (notifications.length === 0) return null

  return (
    // Story backlog-smartphone-10 (AN3) : remonte de la hauteur du bandeau d'étiquette ouvert en bas
    // d'écran (`--bandeau-etiquette-bas`, publiée par `BandeauEtiquette`), jamais recouvert par lui.
    // Story backlog-sommaire-12 (AC10) : `data-toaster` est la prise de la règle de `globals.css` qui
    // remonte la pile au-dessus du bouton Sommaire tant qu'il est monté.
    <div data-toaster className="fixed bottom-[calc(1rem_+_env(safe-area-inset-bottom)_+_var(--bandeau-etiquette-bas,0px))] right-4 z-9999 flex flex-col gap-2 max-w-sm">
      {notifications.map((n) => {
        const Icon = ICON_MAP[n.type]
        return (
          <div
            key={n.id}
            className={`flex items-start gap-3 border-l-4 rounded-lg px-4 py-3 shadow-lg animate-slide-in-right ${COLOR_MAP[n.type]}`}
          >
            <Icon size={18} className={`mt-0.5 shrink-0 ${ICON_COLOR_MAP[n.type]}`} />
            <div className="flex-1">
              <p className="text-sm">{n.message}</p>
              {n.action && (
                <button
                  type="button"
                  onClick={() => {
                    n.action?.surClic()
                    dismiss(n.id)
                  }}
                  className="mt-1 min-h-11 text-sm font-semibold underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
                >
                  {n.action.libelle}
                </button>
              )}
            </div>
            <button
              onClick={() => dismiss(n.id)}
              className="shrink-0 opacity-60 hover:opacity-100 transition-opacity"
              aria-label="Fermer"
            >
              <X size={14} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
