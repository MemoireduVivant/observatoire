// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde anti-singleton territoire (Epic 15, story 15-10a — AC6).
 *
 * Aucun composant du câblage cross-filtering ne doit « réveiller » le singleton
 * territoire `useAppStore` ni importer une slice du store territoire : tout l'état
 * passe par le store FACTORY context-scoped (15-8). Garde grep-style sur les VRAIES
 * instructions `import … from …` (les mentions en commentaire restent autorisées).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'

const FILES = [
  '../FicheCrossFilterBinding.tsx',
  // prep-postepic16-8 — MOTEUR de câblage cross-filter unique : mêmes garanties Option C
  // (store fiche factory, JAMAIS useAppStore/setFilter) que les deux entrées qu'il factorise.
  '../FicheCrossFilterBindingBase.tsx',
  '../FicheFiltres.tsx',
  '../FicheEspeceExplorable.tsx',
  '../FicheEtatVide.tsx',
  '../TerritoireTypeahead.tsx',
  // 15-10b — réplication supra : mêmes garanties Option C (store factory, jamais singleton).
  '../FicheTaxonCrossFilterBinding.tsx',
  '../FicheTaxonSupraExplorable.tsx',
  '../FicheTropLargeNotice.tsx',
  // prep-postEpic15-2 — chrome cadres « Filtres »/« Statistiques » : miroir VISUEL de
  // FilterBar/StatsToggle reproduit par recopie, JAMAIS par import (couplage useAppStore).
  '../FicheShell.tsx',
  // prep-postEpic15-3 — chipset utilisateur : MIROIR de StatsToggle par recopie (lit le
  // ficheStore factory, JAMAIS useAppStore ni le composant StatsToggle territoire).
  '../FicheStatsToggle.tsx',
]

describe('cross-filtering 15-10a — garde anti-singleton', () => {
  it('aucun fichier livré n’importe useAppStore ni une slice du store territoire', () => {
    for (const rel of FILES) {
      const src = readFileSync(join(__dirname, rel), 'utf8')
      expect(src, `${rel} ne doit pas importer useAppStore`).not.toMatch(
        /from\s+['"][^'"]*useAppStore['"]/,
      )
      expect(src, `${rel} ne doit pas importer une slice du store territoire`).not.toMatch(
        /from\s+['"][^'"]*store\/slices/,
      )
    }
  })

  it('aucun fichier livré n’utilise setFilter (règle dure : applyFilterEvent uniquement)', () => {
    for (const rel of FILES) {
      const src = readFileSync(join(__dirname, rel), 'utf8')
      const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
      expect(codeOnly, `${rel} ne doit pas appeler setFilter`).not.toMatch(/\bsetFilter\b/)
    }
  })

  // prep-postEpic15-2 (AC3) — le chrome des cadres « Filtres »/« Statistiques » est un
  // MIROIR VISUEL : aucun import des composants territoire FilterBar/StatsToggle (couplés
  // useAppStore). On reproduit le langage Tailwind, jamais le code.
  // prep-postEpic15-5 (AC5) — idem pour SpeciesAutocomplete : le cadre du typeahead
  // territoire en recopie le langage visuel (panneau large), jamais le composant.
  it('aucun fichier livré n’importe FilterBar ni StatsToggle (parité par recopie, pas par import)', () => {
    for (const rel of FILES) {
      const src = readFileSync(join(__dirname, rel), 'utf8')
      expect(src, `${rel} ne doit pas importer FilterBar`).not.toMatch(
        /from\s+['"][^'"]*\/FilterBar['"]/,
      )
      expect(src, `${rel} ne doit pas importer StatsToggle`).not.toMatch(
        /from\s+['"][^'"]*\/StatsToggle['"]/,
      )
      expect(src, `${rel} ne doit pas importer SpeciesAutocomplete`).not.toMatch(
        /from\s+['"][^'"]*\/SpeciesAutocomplete['"]/,
      )
    }
  })
})
