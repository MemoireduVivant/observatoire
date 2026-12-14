// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/lib/statsRegistry.ts (Story 3.0)
 *
 * Vérifie la structure et l'intégrité du STATS_REGISTRY :
 * - Tous les champs obligatoires sont présents
 * - Les valeurs enum sont valides
 * - Les clés Epic 3 sont présentes
 * - Unicité des clés
 */
import { describe, it, expect } from 'vitest'
import { STATS_REGISTRY } from '../statsRegistry'
import type { StatDefinition } from '../statsRegistry'

const VALID_WIDTHS: StatDefinition['width'][] = ['half', 'full']
const VALID_CATEGORIES: StatDefinition['category'][] = [
  'taxonomie', 'phenologie', 'conservation', 'temporel', 'cartographie', 'liste',
]

// Toutes les clés attendues (6 legacy + 13 Epic 3 + listePatrimoniale + listeEspeces + cartePointages)
const EXPECTED_KEYS = [
  // Legacy (Epic 1/2)
  'groupes', 'phenologie', 'listesRouges', 'statutsReglementaires',
  'evolutionGroupes', 'observationsAnnuelles',
  // Story 3.1
  'bumpFamilles', 'scatterRichesse', 'networkGalaxie',
  // Story 3.2
  'heatmapGroupe', 'sunburstTaxo', 'chordStatuts',
  // Story 3.3
  'parallelCoordFamilles', 'waffleStatuts',
  // Story 3.4
  'treemapTaxo', 'richesseAnnuelle', 'bumpStatutsLR',
  // Story 3.5
  'radarComparaison', 'swarmplotEspeces',
  // Spéciaux (pas de composant Nivo)
  'listePatrimoniale', 'listeEspeces', 'cartePointages',
]

describe('STATS_REGISTRY — structure', () => {
  it('chaque entrée possède les champs obligatoires', () => {
    for (const stat of STATS_REGISTRY) {
      expect(stat.key, `${stat.key} doit avoir key`).toBeTruthy()
      expect(stat.title, `${stat.key} doit avoir title`).toBeTruthy()
      expect(stat.icon, `${stat.key} doit avoir icon`).toBeTruthy()
      expect(stat.width, `${stat.key} doit avoir width`).toBeTruthy()
      expect(stat.description, `${stat.key} doit avoir description`).toBeTruthy()
      expect(stat.dataRequirements, `${stat.key} doit avoir dataRequirements`).toBeDefined()
    }
  })

  it('width est "half" ou "full" pour chaque entrée', () => {
    for (const stat of STATS_REGISTRY) {
      expect(VALID_WIDTHS).toContain(stat.width)
    }
  })

  it('category est une valeur enum valide pour chaque entrée', () => {
    for (const stat of STATS_REGISTRY) {
      expect(VALID_CATEGORIES).toContain(stat.category)
    }
  })

  it('defaultVisible est un booléen pour chaque entrée', () => {
    for (const stat of STATS_REGISTRY) {
      expect(typeof stat.defaultVisible).toBe('boolean')
    }
  })

  it('les clés sont uniques', () => {
    const keys = STATS_REGISTRY.map(s => s.key)
    const uniqueKeys = new Set(keys)
    expect(uniqueKeys.size).toBe(keys.length)
  })

  it('dataRequirements est un tableau de strings', () => {
    for (const stat of STATS_REGISTRY) {
      expect(Array.isArray(stat.dataRequirements)).toBe(true)
      for (const req of stat.dataRequirements) {
        expect(typeof req).toBe('string')
      }
    }
  })
})

describe('STATS_REGISTRY — contenu', () => {
  const registry = Object.fromEntries(STATS_REGISTRY.map(s => [s.key, s]))

  it('contient toutes les clés attendues (Epic 1→3)', () => {
    for (const key of EXPECTED_KEYS) {
      expect(registry[key], `Clé manquante : ${key}`).toBeDefined()
    }
  })

  it('listeEspeces, listePatrimoniale et cartePointages ont component = null (gestion spéciale)', () => {
    expect(registry['listeEspeces'].component).toBeNull()
    expect(registry['listePatrimoniale'].component).toBeNull()
    expect(registry['cartePointages'].component).toBeNull()
  })

  it('toutes les autres entrées ont un component non-null', () => {
    const withComponent = STATS_REGISTRY.filter(s => s.component !== null)
    const withoutComponent = STATS_REGISTRY.filter(s => s.component === null)
    expect(withoutComponent).toHaveLength(4)
    expect(withComponent.length).toBeGreaterThan(0)
  })

  it('les stats Epic 3 story 3.1 sont présentes et correctement configurées', () => {
    expect(registry['bumpFamilles'].width).toBe('full')
    expect(registry['bumpFamilles'].category).toBe('temporel')
    expect(registry['scatterRichesse'].width).toBe('full')
    expect(registry['scatterRichesse'].category).toBe('taxonomie')
    expect(registry['networkGalaxie'].category).toBe('taxonomie')
  })

  it('les stats Epic 3 story 3.2 sont présentes et correctement configurées', () => {
    expect(registry['heatmapGroupe'].category).toBe('phenologie')
    expect(registry['sunburstTaxo'].category).toBe('taxonomie')
    expect(registry['chordStatuts'].category).toBe('conservation')
  })

  it('les stats Epic 3 story 3.3 sont présentes et correctement configurées', () => {
    expect(registry['parallelCoordFamilles'].category).toBe('taxonomie')
    expect(registry['waffleStatuts'].category).toBe('conservation')
  })

  it('les stats Epic 3 story 3.4 sont présentes et correctement configurées', () => {
    expect(registry['treemapTaxo'].category).toBe('taxonomie')
    expect(registry['richesseAnnuelle'].width).toBe('full')
    expect(registry['richesseAnnuelle'].category).toBe('temporel')
    expect(registry['bumpStatutsLR'].width).toBe('full')
    expect(registry['bumpStatutsLR'].category).toBe('conservation')
    expect(registry['bumpStatutsLR'].dataRequirements).toContain('synthese')
    expect(registry['bumpStatutsLR'].dataRequirements).toContain('statuts')
  })

  it('les stats Epic 3 story 3.5 sont présentes et correctement configurées', () => {
    expect(registry['radarComparaison'].width).toBe('half')
    expect(registry['radarComparaison'].category).toBe('conservation')
    expect(registry['radarComparaison'].dataRequirements).toContain('synthese')
    expect(registry['radarComparaison'].dataRequirements).toContain('statuts')
    expect(registry['swarmplotEspeces'].width).toBe('full')
    expect(registry['swarmplotEspeces'].category).toBe('taxonomie')
  })

  it('les stats visibles par défaut incluent les 4 stats legacy', () => {
    const defaultVisible = STATS_REGISTRY.filter(s => s.defaultVisible).map(s => s.key)
    expect(defaultVisible).toContain('groupes')
    expect(defaultVisible).toContain('phenologie')
    expect(defaultVisible).toContain('listesRouges')
    expect(defaultVisible).toContain('statutsReglementaires')
    expect(defaultVisible).toContain('listeEspeces')
  })

  it('les valeurs defaultVisible des stats Epic 3 correspondent aux choix UX', () => {
    // defaultVisible=false : visualisations avancées / secondaires
    const expectedFalse = [
      'bumpFamilles', 'scatterRichesse', 'networkGalaxie',
      'chordStatuts', 'parallelCoordFamilles', 'treemapTaxo',
      'bumpStatutsLR', 'radarComparaison', 'swarmplotEspeces',
    ]
    for (const key of expectedFalse) {
      expect(registry[key].defaultVisible, `${key} devrait être masqué par défaut`).toBe(false)
    }

    // defaultVisible=true : visualisations jugées essentielles pour Epic 3
    const expectedTrue = ['heatmapGroupe', 'sunburstTaxo', 'waffleStatuts', 'richesseAnnuelle']
    for (const key of expectedTrue) {
      expect(registry[key].defaultVisible, `${key} devrait être visible par défaut`).toBe(true)
    }
  })
})
