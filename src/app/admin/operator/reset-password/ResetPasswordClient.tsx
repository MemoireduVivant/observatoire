// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useTransition } from 'react'
import { AlertTriangle, Copy, Check, KeyRound, X } from 'lucide-react'
import { generateTempPassword } from './actions'

export function ResetPasswordClient() {
  const [tempPassword, setTempPassword] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [pending, startTransition] = useTransition()

  function handleGenerate() {
    setError(null)
    setCopied(false)
    startTransition(async () => {
      const result = await generateTempPassword()
      if (!result.success) {
        setError(result.error)
        return
      }
      setTempPassword(result.tempPassword)
    })
  }

  async function handleCopy() {
    if (!tempPassword) return
    try {
      await navigator.clipboard.writeText(tempPassword)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Copie impossible, sélectionnez puis copiez manuellement.')
    }
  }

  function handleClose() {
    setTempPassword(null)
    setCopied(false)
    setError(null)
  }

  return (
    // admin-ui-exempt: écran opérateur de réinitialisation, hors des pages de réglages (exclu de
    // la migration au kit par la story backlog-admin-13c, comme la connexion).
    <div className="modern-card p-6 max-w-2xl">
      <div className="flex items-center gap-3 mb-4">
        <KeyRound size={24} style={{ color: 'var(--color-accent-ink)' }} className="shrink-0" />
        <h1 className="text-xl text-gradient">Reset mot de passe admin client</h1>
      </div>

      <div className="text-sm text-gray-700 space-y-3 mb-6">
        <p>
          Cet outil génère un mot de passe admin temporaire à transmettre au client
          ayant perdu son accès. Le client sera forcé de définir son propre mot de
          passe à la prochaine connexion.
        </p>
        {/* theme-color-exempt: encadré d'avertissement, palette produit */}
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-amber-900">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Cette action est tracée dans l&apos;audit log.</p>
            <p>
              L&apos;ancien mot de passe admin sera invalidé immédiatement. Transmettez le
              mdp temporaire au client par un canal sécurisé (mail, téléphone, Signal).
            </p>
          </div>
        </div>
      </div>

      {tempPassword === null && (
        <button
          type="button"
          onClick={handleGenerate}
          disabled={pending}
          className="px-4 py-2 rounded-lg text-(--color-on-accent) text-sm font-medium transition-shadow enabled:hover:shadow-md disabled:opacity-50"
          style={{ background: 'var(--color-accent)' }}
        >
          {pending ? 'Génération…' : 'Générer un nouveau mot de passe admin'}
        </button>
      )}

      {error && (
        <p className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {tempPassword && (
        <div className="mt-4 space-y-4">
          <div className="bg-white border-2 border-amber-300 rounded-lg p-4">
            <div className="flex items-center gap-2 text-amber-700 text-xs font-semibold uppercase tracking-wide mb-2">
              <AlertTriangle size={14} className="shrink-0" />
              Mot de passe temporaire généré
            </div>
            <div className="flex items-center gap-3">
              <code
                aria-label="Mot de passe temporaire"
                className="flex-1 font-mono text-lg bg-gray-100 px-3 py-2 rounded select-all break-all"
              >
                {tempPassword}
              </code>
              <button
                type="button"
                onClick={handleCopy}
                className="shrink-0 px-3 py-2 rounded-lg border border-gray-300 hover:bg-gray-50 text-sm flex items-center gap-1.5"
                aria-label="Copier le mot de passe"
              >
                {copied ? <Check size={16} className="text-green-700" /> : <Copy size={16} />}
                {copied ? 'Copié' : 'Copier'}
              </button>
            </div>
            <p className="text-xs text-gray-500 mt-3">
              Transmettez-le au client par un canal sécurisé. Il ne sera plus affiché
              après fermeture. Pour ré-afficher un mdp temporaire, il faudra en
              générer un nouveau (ce qui invalidera celui-ci).
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-300 hover:bg-gray-50 flex items-center gap-1.5"
          >
            <X size={16} />
            J&apos;ai sauvegardé, fermer
          </button>
        </div>
      )}
    </div>
  )
}
