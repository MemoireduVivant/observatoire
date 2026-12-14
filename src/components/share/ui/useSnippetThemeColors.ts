// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useEffect } from 'react'

/**
 * Couleurs de thème lues sur `:root` pour le snippet de badge AUTO-CONTENU (story 14-3).
 *
 * Foyer unique : ce bloc était recopié VERBATIM dans `PartageRapideTab.tsx:86-94` et
 * `LienTab.tsx:162-175`, fallbacks compris. Deux copies d'une même lecture de thème = deux
 * occasions de diverger sur les couleurs d'un badge que des tiers hébergent.
 *
 * Pourquoi lire le CSS plutôt que d'importer les tokens : le snippet est destiné à un site
 * EXTERNE, qui n'a ni nos variables CSS ni notre Tailwind. Les couleurs doivent y être écrites en
 * dur — donc résolues au moment de générer le code.
 *
 * Les fallbacks sont ceux d'origine (thème par défaut) : `getComputedStyle` peut renvoyer '' au
 * premier rendu ou hors navigateur.
 */

export interface SnippetThemeColors {
  bgStart: string
  bgEnd: string
  accent: string
  icon: string
}

const FALLBACK: SnippetThemeColors = {
  bgStart: '#a76528',
  bgEnd: '#4a7c59',
  accent: '#a76528',
  icon: '#a76528',
}

export function useSnippetThemeColors(): SnippetThemeColors {
  const [colors, setColors] = useState<SnippetThemeColors>(FALLBACK)
  useEffect(() => {
    const root = getComputedStyle(document.documentElement)
    const s = root.getPropertyValue('--color-bg-gradient-start').trim()
    const e = root.getPropertyValue('--color-bg-gradient-end').trim()
    const a = root.getPropertyValue('--color-accent').trim()
    const ic = root.getPropertyValue('--color-icon').trim()
    setColors({
      bgStart: s || FALLBACK.bgStart,
      bgEnd: e || FALLBACK.bgEnd,
      accent: a || FALLBACK.accent,
      icon: ic || FALLBACK.icon,
    })
  }, [])
  return colors
}
