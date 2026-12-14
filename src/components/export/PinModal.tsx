// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useRef, useState } from 'react'
import FocusLock from 'react-focus-lock'
import { Lock } from 'lucide-react'

interface PinModalProps {
  pinHash: string
  onSuccess: () => void
}

async function computeHash(input: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(input)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

const VALID_HASH_RE = /^[0-9a-f]{64}$/i

export default function PinModal({ pinHash, onSuccess }: PinModalProps) {
  const [digits, setDigits] = useState(['', '', '', ''])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const inputs = useRef<Array<HTMLInputElement | null>>([null, null, null, null])

  if (!VALID_HASH_RE.test(pinHash)) {
    return (
      <FocusLock>
      <div role="dialog" aria-modal="true" aria-label="Lien invalide" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-white/20 backdrop-blur-md">
        <div className="sidebar-overlay-solid rounded-2xl p-8 max-w-sm w-full shadow-2xl flex flex-col items-center gap-6">
          <Lock className="w-6 h-6 text-red-600" aria-hidden="true" />
          <p className="text-red-600 text-sm text-center">Lien invalide — la protection PIN est corrompue.</p>
          <button
            onClick={onSuccess}
            className="w-full px-4 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 transition-colors text-gray-700 text-sm font-medium"
          >
            Accéder quand même
          </button>
        </div>
      </div>
      </FocusLock>
    )
  }

  const handleDigitChange = (i: number, val: string) => {
    if (!/^\d?$/.test(val)) return
    const next = [...digits]
    next[i] = val
    setDigits(next)
    setError(null)
    if (val && i < 3) {
      inputs.current[i + 1]?.focus()
    }
  }

  const handleKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      inputs.current[i - 1]?.focus()
    }
  }

  const handleValidate = async () => {
    const pin = digits.join('')
    if (pin.length < 4) {
      setError('Veuillez saisir les 4 chiffres du PIN.')
      return
    }
    setLoading(true)
    try {
      const hash = await computeHash(pin)
      if (hash === pinHash) {
        onSuccess()
      } else {
        setError('PIN incorrect. Veuillez réessayer.')
        setDigits(['', '', '', ''])
        inputs.current[0]?.focus()
      }
    } catch {
      setError('Erreur lors de la vérification. Veuillez réessayer.')
    } finally {
      setLoading(false)
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && digits.join('').length === 4) {
      handleValidate()
    }
  }

  // R7 AC5 : FocusLock pour piéger Tab cyclique dans le gate PIN. Pas de
  // returnFocus / pas de handler Escape : la modale n'a pas d'option de
  // fermeture (sinon on contournerait la protection PIN). onSuccess est la
  // seule sortie possible — focus repart naturellement vers le contenu débloqué.
  return (
    <FocusLock>
    <div role="dialog" aria-modal="true" aria-label="Accès protégé" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-white/20 backdrop-blur-md">
      <div className="sidebar-overlay-solid rounded-2xl p-8 max-w-sm w-full shadow-2xl flex flex-col items-center gap-6">
        <div className="flex items-center gap-3">
          <Lock className="w-6 h-6 text-amber-600" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-gray-800">Accès protégé</h2>
        </div>

        <p className="text-gray-600 text-sm text-center">
          Ce lien est protégé par un code PIN à 4 chiffres.
        </p>

        {/* Champs PIN */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- délégation : les frappes remontent des quatre champs PIN, seuls focalisables */}
        <div className="flex gap-3" onKeyDown={handleKeyPress}>
          {digits.map((digit, i) => (
            <input
              key={i}
              ref={(el) => { inputs.current[i] = el }}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={digit}
              onChange={(e) => handleDigitChange(i, e.target.value)}
              onKeyDown={(e) => handleKeyDown(i, e)}
              aria-label={`Chiffre ${i + 1} du PIN`}
              className="w-12 h-14 text-center text-2xl font-bold bg-white/60 border border-gray-300 rounded-lg text-gray-800 focus:outline-hidden focus:border-amber-500 caret-transparent"
            />
          ))}
        </div>

        {error && (
          <p role="alert" className="text-red-600 text-sm text-center">
            {error}
          </p>
        )}

        <button
          onClick={handleValidate}
          disabled={loading || digits.join('').length < 4}
          className="w-full px-4 py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-opacity text-(--color-on-accent) text-sm font-medium"
          style={{ background: 'var(--color-accent)' }}
        >
          {loading ? 'Vérification…' : 'Valider'}
        </button>

        <p className="text-gray-400 text-xs text-center leading-relaxed">
          Protection contre l&apos;accès accidentel — non sécurisé contre un accès malveillant délibéré.
        </p>
      </div>
    </div>
    </FocusLock>
  )
}
