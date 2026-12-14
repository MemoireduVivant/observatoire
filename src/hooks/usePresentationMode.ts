// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAppStore } from '@/store/useAppStore'

export function usePresentationMode() {
  const [isPresenting, setIsPresenting] = useState(false)
  const [currentIndex, setCurrentIndex] = useState(0)
  const statsOrder = useAppStore(s => s.statsOrder)
  const totalCharts = statsOrder.length

  // Story 7-23 AC3 — garde contre la race entre requestFullscreen et exitFullscreen.
  // Le state UI (isPresenting, classe CSS) est mis à jour immédiatement, mais l'appel
  // à l'API Fullscreen est skip si une transition précédente n'est pas encore résolue.
  const transitioningRef = useRef(false)

  const enterPresentation = useCallback(() => {
    if (totalCharts === 0) return
    document.body.classList.add('presentation-mode')
    setIsPresenting(true)
    setCurrentIndex(0)
    if (transitioningRef.current) return
    transitioningRef.current = true
    document.documentElement.requestFullscreen()
      .catch(() => {/* fullscreen refusé — présentation sans fullscreen */})
      .finally(() => { transitioningRef.current = false })
  }, [totalCharts])

  const exitPresentation = useCallback(() => {
    document.body.classList.remove('presentation-mode')
    setIsPresenting(false)
    setCurrentIndex(0)
    if (transitioningRef.current) return
    if (document.fullscreenElement) {
      transitioningRef.current = true
      document.exitFullscreen()
        .catch(() => { /* fullscreen API best-effort — state UI reset dans tous les cas */ })
        .finally(() => { transitioningRef.current = false })
    }
  }, [])

  const goNext = useCallback(() => {
    if (totalCharts === 0) return
    setCurrentIndex(prev => Math.min(prev + 1, totalCharts - 1))
  }, [totalCharts])

  const goPrev = useCallback(() => {
    setCurrentIndex(prev => Math.max(prev - 1, 0))
  }, [])

  // Scroll vers le graphique courant après chaque changement d'index (P1 fix : side effect hors updater)
  useEffect(() => {
    if (!isPresenting) return
    const elements = document.querySelectorAll('[data-chart-key]')
    const el = elements[currentIndex]
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [currentIndex, isPresenting])

  useEffect(() => {
    if (!isPresenting) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goNext()
      else if (e.key === 'ArrowLeft') goPrev()
      else if (e.key === 'Escape') exitPresentation()
    }

    let touchStartX = 0
    const handleTouchStart = (e: TouchEvent) => { touchStartX = e.touches[0].clientX }
    const handleTouchEnd = (e: TouchEvent) => {
      const deltaX = e.changedTouches[0].clientX - touchStartX
      if (deltaX < -50) goNext()
      else if (deltaX > 50) goPrev()
    }

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        document.body.classList.remove('presentation-mode')
        setIsPresenting(false)
        setCurrentIndex(0)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('touchstart', handleTouchStart, { passive: true })
    document.addEventListener('touchend', handleTouchEnd, { passive: true })
    document.addEventListener('fullscreenchange', handleFullscreenChange)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('touchstart', handleTouchStart)
      document.removeEventListener('touchend', handleTouchEnd)
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }
  }, [isPresenting, goNext, goPrev, exitPresentation])

  // Cleanup si le composant est démonté en mode présentation (P2 fix : exitFullscreen inclus)
  useEffect(() => {
    return () => {
      document.body.classList.remove('presentation-mode')
      if (document.fullscreenElement && !transitioningRef.current) {
        transitioningRef.current = true
        document.exitFullscreen()
          .catch(() => { /* fullscreen API best-effort — unmount continue sans bloquer */ })
          .finally(() => { transitioningRef.current = false })
      }
    }
  }, [])

  return { isPresenting, currentIndex, totalCharts, enterPresentation, exitPresentation, goNext, goPrev }
}
