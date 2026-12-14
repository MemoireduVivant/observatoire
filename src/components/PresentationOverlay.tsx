// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { X, ChevronLeft, ChevronRight } from 'lucide-react'

interface PresentationOverlayProps {
  currentIndex: number
  totalCharts: number
  onNext: () => void
  onPrev: () => void
  onExit: () => void
}

export default function PresentationOverlay({ currentIndex, totalCharts, onNext, onPrev, onExit }: PresentationOverlayProps) {
  if (totalCharts === 0) return null

  return (
    <>
      {/* Bouton quitter */}
      <button
        onClick={onExit}
        className="fixed top-[calc(1rem_+_env(safe-area-inset-top))] right-4 z-50 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
        aria-label="Quitter le mode présentation"
      >
        <X className="w-5 h-5" />
      </button>

      {/* Bouton prev */}
      <button
        onClick={onPrev}
        disabled={currentIndex === 0}
        className="fixed left-4 top-1/2 -translate-y-1/2 z-50 p-3 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
        aria-label="Graphique précédent"
      >
        <ChevronLeft className="w-6 h-6" />
      </button>

      {/* Bouton next */}
      <button
        onClick={onNext}
        disabled={currentIndex === totalCharts - 1}
        className="fixed right-4 top-1/2 -translate-y-1/2 z-50 p-3 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
        aria-label="Graphique suivant"
      >
        <ChevronRight className="w-6 h-6" />
      </button>

      {/* Indicateur progression */}
      <div
        aria-live="polite"
        className="fixed bottom-[calc(1rem_+_env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 bg-black/50 text-white text-sm rounded-full"
      >
        graphique {currentIndex + 1} / {totalCharts}
      </div>
    </>
  )
}
