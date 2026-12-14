// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story prep-postepic16-4 AC1 — garde-fou STRUCTURELLE « tooltip standard, jamais de
 * fork » : les 5 présentations partagées territoire⇄fiche qui rendaient encore un
 * tooltip fait-main (`<div className="bg-white/...">` + `tooltipPalette` inline)
 * délèguent désormais au composant standard `ui/ChartTooltipContent`. Empêche la
 * réintroduction silencieuse d'un tooltip dupliqué (incohérence visuelle P2/P5).
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import url from 'url'

const here = path.dirname(url.fileURLToPath(import.meta.url))
const presentationDir = path.join(here, '..')

const MIGRATED = [
  'PhenoLinePresentation.tsx',
  'ObservationsAnnuellesBarPresentation.tsx',
  'RichesseAnnuelleBarPresentation.tsx',
  'RedListBarPresentation.tsx',
  'StatusTreemapPresentation.tsx',
  // prep-postepic16-9 : présentation extraite du chart territoire avec tooltip standard d'emblée.
  'AccumulationCurvePresentation.tsx',
]

describe('tooltips standardisés vers ChartTooltipContent (16-4 AC1)', () => {
  MIGRATED.forEach((file) => {
    const source = fs.readFileSync(path.join(presentationDir, file), 'utf8')

    it(`${file} importe ChartTooltipContent`, () => {
      expect(source).toMatch(
        /import\s+ChartTooltipContent\s+from\s+['"]@\/components\/ui\/ChartTooltipContent['"]/,
      )
    })

    it(`${file} ne contient plus de tooltip fait-main (bg-white/… inline)`, () => {
      expect(source).not.toMatch(/className="bg-white\//)
    })

    it(`${file} n'appelle plus tooltipPalette (palette inline supprimée)`, () => {
      expect(source).not.toMatch(/tooltipPalette/)
    })
  })
})
