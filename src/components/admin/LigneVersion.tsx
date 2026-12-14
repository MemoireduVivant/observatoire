// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useEffect, useRef, useState } from 'react'
// Type seul, effacé à la compilation : le menu ne résout rien, il affiche (AC6).
import type { VersionLogiciel } from '@/lib/buildInfoCore'

/** Durée de l'annonce « Copié » (D8). */
const DUREE_ANNONCE_MS = 2000

/**
 * Story backlog-admin-22 (D2, D8, AC9) : la version du logiciel en pied de menu, copiée en un clic
 * pour un signalement. Discrète, sans icône ; le SHA complet est en `title`.
 *
 * Copie refusée (permission, contexte non sécurisé sans `navigator.clipboard`) : la chaîne est
 * affichée et sélectionnée, l'admin la copie au clavier.
 */
export function LigneVersion({ version }: { version: VersionLogiciel }) {
  const [annonce, setAnnonce] = useState('')
  const [repli, setRepli] = useState(false)
  const texteRepli = useRef<HTMLSpanElement>(null)
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (minuteur.current) clearTimeout(minuteur.current) }, [])

  // Sélection APRÈS le rendu du texte de repli : il n'existe pas encore au moment du rejet.
  useEffect(() => {
    if (!repli || !texteRepli.current) return
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.selectAllChildren(texteRepli.current)
  }, [repli])

  const annoncer = (message: string) => {
    if (minuteur.current) clearTimeout(minuteur.current)
    setAnnonce(message)
    minuteur.current = setTimeout(() => setAnnonce(''), DUREE_ANNONCE_MS)
  }

  const copier = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('presse-papiers indisponible')
      await navigator.clipboard.writeText(version.aCopier)
      annoncer('Copié')
    } catch {
      setRepli(true)
      annoncer('Copie impossible : texte sélectionné')
    }
  }

  return (
    <div className="px-3 pt-2 pb-1">
      <button
        type="button"
        onClick={copier}
        aria-label={`Copier la version du logiciel (${version.libelle})`}
        title={version.titre ?? undefined}
        className="text-[11px] text-(--admin-text-muted) hover:underline focus-visible:underline text-left"
      >
        {version.libelle}
      </button>
      {repli && (
        <span ref={texteRepli} className="block mt-1 text-[11px] text-(--admin-text-muted) break-all select-all">
          {version.aCopier}
        </span>
      )}
      <span aria-live="polite" className="block text-[11px] text-(--admin-text-muted)">
        {annonce}
      </span>
    </div>
  )
}
