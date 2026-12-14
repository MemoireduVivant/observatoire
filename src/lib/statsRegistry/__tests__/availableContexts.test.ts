// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { STATS_REGISTRY } from '..'

/**
 * Story 16-4 (AC1) — capability `availableContexts` honnête stat par stat.
 * Source = classification figée A.5 : 6 « pour tout » (`['espece','taxon']`),
 * 24 `['taxon']`, 5 écartées (`[]`). (story 18-47 : `groupes` []→['taxon'], 21→22 taxon, 8→7 écartées ;
 * story 18-52 : `chordStatuts` []→['taxon'], 22→23 taxon, 7→6 écartées ;
 * story 18-55 : `pieGroupes` []→['taxon'], 23→24 taxon, 6→5 écartées.)
 */
describe('STATS_REGISTRY.availableContexts (16-4, AC1)', () => {
  it('chaque entrée porte un availableContexts ⊆ {espece, taxon} (champ obligatoire, anti-oubli)', () => {
    for (const stat of STATS_REGISTRY) {
      expect(Array.isArray(stat.availableContexts), `${stat.key} sans availableContexts`).toBe(true)
      for (const c of stat.availableContexts) {
        expect(['espece', 'taxon']).toContain(c)
      }
      // jamais 'territoire' dans la capability fiche
      expect(stat.availableContexts).not.toContain('territoire' as never)
    }
  })

  it('décomptes A.5 : 6 « pour tout », 24 taxon, 5 écartées (total 35)', () => {
    const counts = { pourTout: 0, taxon: 0, ecartees: 0 }
    for (const stat of STATS_REGISTRY) {
      const ctx = [...stat.availableContexts].sort().join(',')
      if (ctx === 'espece,taxon') counts.pourTout++
      else if (ctx === 'taxon') counts.taxon++
      else if (ctx === '') counts.ecartees++
      else throw new Error(`${stat.key}: capability inattendue [${ctx}]`)
    }
    expect(counts).toEqual({ pourTout: 6, taxon: 24, ecartees: 5 })
    expect(STATS_REGISTRY.length).toBe(35)
  })

  it('listePatrimoniale = [] (devient un filtre en 16-11, A.13)', () => {
    const lp = STATS_REGISTRY.find((s) => s.key === 'listePatrimoniale')!
    expect(lp.availableContexts).toEqual([])
  })

  it('les 6 « pour tout » sont exactement les stats réutilisées en fiche (A.5)', () => {
    const pourTout = STATS_REGISTRY.filter(
      (s) => [...s.availableContexts].sort().join(',') === 'espece,taxon',
    ).map((s) => s.key).sort()
    expect(pourTout).toEqual(
      ['calendarObs', 'cartePointages', 'kpiCards', 'observationsAnnuelles', 'phenologie', 'radialBarPheno'].sort(),
    )
  })
})
