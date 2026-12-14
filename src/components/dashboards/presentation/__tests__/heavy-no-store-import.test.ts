// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-6 AC2/AC12 — vérification STRUCTURELLE « zéro import store » des 6 présentations
 * de charts LOURDS : aucune n'importe `useAppStore`/`useFicheStore`/`useFicheEspeceData`/
 * `useFicheTaxonData`/`applyFilterEvent`/`setFilter`/`filterObservations`/
 * `getTaxonomicDrillLevel`/`useChartInteractions`/`useMirrorHover`/`loadTerritoireCalendar`,
 * ni le type `FilterEvent`/`FilterState` territoire. Le couplage est de **câblage**
 * (conteneur), pas de **rendu**.
 *
 * Note : `CalendarObservationsPresentation` importe le type pur `CalendarDay` de `@/types`
 * (donnée partagée, PAS le `FilterEvent` territoire) — autorisé.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import url from 'url'
import { stripComments } from '@/test/stripComments'

const here = path.dirname(url.fileURLToPath(import.meta.url))
const presentationDir = path.join(here, '..')

const PRESENTATIONS = [
  'SankeyPresentation.tsx',
  'BumpStatutsLRPresentation.tsx',
  'HeatmapMoisGroupePresentation.tsx',
  'CalendarObservationsPresentation.tsx',
  'SunburstTaxonomiquePresentation.tsx',
  'TreemapTaxonomiquePresentation.tsx',
]

const FORBIDDEN =
  /useAppStore|useFicheStore|useFicheEspeceData|useFicheTaxonData|applyFilterEvent|setFilter\b|filterObservations|getTaxonomicDrillLevel|useChartInteractions|useMirrorHover|loadTerritoireCalendar/

describe('présentations lourdes — zéro import store (16-6 AC2/AC12)', () => {
  PRESENTATIONS.forEach((file) => {
    it(`${file} n'importe AUCUN store / dérivation couplée`, () => {
      const source = fs.readFileSync(path.join(presentationDir, file), 'utf8')
      const importLines = source.split('\n').filter((l) => /^import\b/.test(l)).join('\n')
      expect(importLines).not.toMatch(FORBIDDEN)
      // Type FilterEvent / FilterState territoire interdit dans une présentation partagée
      expect(importLines).not.toMatch(/\bFilter(Event|State)\b/)
      // 'use client' conservé (Nivo + hooks visuels)
      expect(stripComments(source).trimStart().startsWith("'use client'")).toBe(true)
    })
  })
})
