// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState } from 'react'
import { resetAdminConfig } from '@/lib/data/admin'

/**
 * « Zone dangereuse » — réinitialisation de toute la configuration admin (story 12-6).
 *
 * Déplacée depuis `/admin/editorial` vers `/admin/securite` (sa place logique). La
 * quarantaine visuelle est NON négociable et reprise telle quelle (INV-D, zéro
 * changement de comportement) : bas de page, bordure rouge, confirmation en deux
 * temps par boutons (panneau rouge → « Confirmer la réinitialisation »). Le mot de
 * passe admin est préservé par le writer (`resetAdminConfig`), comportement inchangé.
 */
export function DangerZone() {
  const [showResetConfirm, setShowResetConfirm] = useState(false)
  const [isResetting, setIsResetting] = useState(false)
  const [resetError, setResetError] = useState(false)

  const handleReset = async () => {
    setIsResetting(true)
    setResetError(false)
    try {
      await resetAdminConfig()
      window.location.reload()
    } catch {
      setResetError(true)
      setIsResetting(false)
    }
  }

  return (
    // admin-ui-exempt: QUARANTAINE VISUELLE voulue (story 12-6, INV-D) : bordure et titre rouges,
    // jamais une carte de réglage ordinaire ; `AdminCard` effacerait précisément cette différence.
    <section className="modern-card p-6 space-y-4 border border-red-100">
      <div>
        <h2 className="text-lg font-semibold text-red-700">Zone dangereuse</h2>
        <p className="text-xs text-gray-500 mt-0.5">
          La réinitialisation remet toute la configuration aux valeurs par défaut (mot de passe admin préservé).
        </p>
      </div>

      {showResetConfirm ? (
        <div className="p-4 border border-red-200 bg-red-50 rounded-lg">
          <p className="text-sm text-red-700 mb-3">
            Toute la configuration sera réinitialisée aux valeurs par défaut. Cette action est irréversible.
          </p>
          <div className="flex gap-2">
            <button
              onClick={handleReset}
              disabled={isResetting}
              className="px-4 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
            >
              {isResetting ? 'Réinitialisation...' : 'Confirmer la réinitialisation'}
            </button>
            <button
              onClick={() => setShowResetConfirm(false)}
              className="px-4 py-2 bg-gray-200 text-gray-700 text-sm rounded-lg hover:bg-gray-300 transition-colors"
            >
              Annuler
            </button>
          </div>
          {resetError && (
            <p className="text-sm text-red-700 mt-2">Erreur lors de la réinitialisation. Veuillez réessayer.</p>
          )}
        </div>
      ) : (
        <button
          onClick={() => setShowResetConfirm(true)}
          className="px-4 py-2 bg-red-100 text-red-700 text-sm rounded-lg border border-red-200 hover:bg-red-200 transition-colors"
        >
          Réinitialiser la configuration
        </button>
      )}
    </section>
  )
}
