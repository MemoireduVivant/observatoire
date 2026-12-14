// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du helper PUR `deriveFicheLoadFlags` (story 18-30, AC6a).
 *
 * Cœur du fix : sur taxon, `calendarObs` rendu (toggle/URL) ⇒ `loadJournalier=true`
 * — alors qu'il est hors du défaut taxon (curation 18-3). Plus aucun « Aucune donnée
 * disponible » sur un taxon qui a des observations. Tests de non-régression : aucun
 * fetch fantôme à `statsOrder` vide ; mapping statuts/structure inchangé.
 */
import { describe, it, expect } from 'vitest'
import { deriveFicheLoadFlags } from '../ficheLoadFlags'

describe('deriveFicheLoadFlags — journalier (cœur du fix 18-30)', () => {
  it('taxon + calendarObs rendu ⇒ loadJournalier=true (ROUGE avant fix)', () => {
    expect(deriveFicheLoadFlags('taxon', ['calendarObs']).loadJournalier).toBe(true)
  })

  it('taxon + statsOrder vide ⇒ loadJournalier=false (pas de fetch fantôme)', () => {
    expect(deriveFicheLoadFlags('taxon', []).loadJournalier).toBe(false)
  })

  it('espece + statsOrder vide ⇒ loadJournalier=false', () => {
    expect(deriveFicheLoadFlags('espece', []).loadJournalier).toBe(false)
  })

  it('espece + calendarObs rendu ⇒ loadJournalier=true (parité)', () => {
    expect(deriveFicheLoadFlags('espece', ['calendarObs']).loadJournalier).toBe(true)
  })
})

describe('deriveFicheLoadFlags — cube statuts (16-2)', () => {
  it('waffleStatuts ⇒ loadStatuts=true', () => {
    expect(deriveFicheLoadFlags('taxon', ['waffleStatuts']).loadStatuts).toBe(true)
  })

  it.each(['listesRouges', 'statutsReglementaires', 'sankeyGroupesStatuts', 'bumpStatutsLR'])(
    '%s ⇒ loadStatuts=true',
    (key) => {
      expect(deriveFicheLoadFlags('taxon', [key]).loadStatuts).toBe(true)
    },
  )

  it('aucune stat statut ⇒ loadStatuts=false', () => {
    expect(deriveFicheLoadFlags('taxon', ['phenologie', 'calendarObs']).loadStatuts).toBe(false)
  })
})

describe('deriveFicheLoadFlags — cube structure (16-3)', () => {
  it('sunburstTaxo ⇒ loadStructure=true', () => {
    expect(deriveFicheLoadFlags('taxon', ['sunburstTaxo']).loadStructure).toBe(true)
  })

  it.each(['heatmapGroupe', 'treemapTaxo', 'bumpFamilles', 'areaBumpFamilles', 'groupes', 'swarmplotEspeces'])('%s ⇒ loadStructure=true', (key) => {
    expect(deriveFicheLoadFlags('taxon', [key]).loadStructure).toBe(true)
  })

  it('aucune stat structure ⇒ loadStructure=false', () => {
    expect(deriveFicheLoadFlags('taxon', ['phenologie']).loadStructure).toBe(false)
  })
})

describe('deriveFicheLoadFlags — indépendance des trois flags', () => {
  it('un statsOrder mixte lève seulement les flags concernés', () => {
    const flags = deriveFicheLoadFlags('taxon', ['phenologie', 'waffleStatuts', 'calendarObs'])
    expect(flags).toEqual({ loadStatuts: true, loadStructure: false, loadJournalier: true })
  })

  it('le défaut taxon complet (sans calendarObs) lève statuts+structure mais PAS journalier', () => {
    const defautTaxon = [
      'fiche.kpi',
      'phenologie',
      'listesRouges',
      'waffleStatuts',
      'sunburstTaxo',
      'heatmapGroupe',
    ]
    expect(deriveFicheLoadFlags('taxon', defautTaxon)).toEqual({
      loadStatuts: true,
      loadStructure: true,
      loadJournalier: false,
    })
  })
})
