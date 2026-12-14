// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { Wrench } from 'lucide-react'

/**
 * Bannière persistante affichée en haut des pages /admin/* lorsque la session
 * porte `isOperator: true`. Garde-fou volontairement non-dismissible — voir
 * AC3.3 de backlog-operator-reset-password.md : pas de localStorage, pas de
 * bouton de fermeture.
 */
export function OperatorBanner() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-500 text-white text-center text-xs font-semibold py-1.5 px-4 shrink-0 flex items-center justify-center gap-2"
    >
      <Wrench size={14} className="shrink-0" aria-hidden="true" />
      <span>Mode opérateur Mémoire du Vivant actif : vos actions sont auditées</span>
    </div>
  )
}
