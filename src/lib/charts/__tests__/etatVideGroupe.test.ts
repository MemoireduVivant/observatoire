// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les trois cas vides d'un groupe en mode « titres dans la page » (story
 * `backlog-sommaire-13b-titres-dans-la-page-cas-limites`, AC2 à AC6, AC8).
 *
 * La fonction pure décide ce que JS sait : section absente (cas 1), tout éteint (cas 3), masquable si
 * rien ne rend (éligibilité du cas 2). Le masquage réel du cas 2 est une règle CSS (`:has()`), que
 * jsdom n'applique pas : il se prouve au navigateur (`e2e/preview/`).
 */
import { describe, it, expect } from 'vitest'
import { etatVideDuGroupe, type EntreeEtatVide } from '../etatVideGroupe'

const SECTION = { titre: 'Flore' }

function entree(partiel: Partial<EntreeEtatVide>): EntreeEtatVide {
  return {
    section: SECTION,
    membres: ['a', 'b'],
    cles: ['a', 'b'],
    catalogue: new Set(['a', 'b']),
    pilotables: new Set(['a', 'b']),
    allumees: new Set(['a', 'b']),
    editoriaux: new Set(),
    verrou: false,
    ...partiel,
  }
}

describe('AC2, cas 1 : aucune stat au catalogue', () => {
  it('une section dont aucun membre n’est au catalogue est absente : ni titre, ni pilules', () => {
    expect(etatVideDuGroupe(entree({ catalogue: new Set(['z']), pilotables: new Set(), allumees: new Set() }))).toBe('absent')
  })

  it('une section vide (aucun membre) est absente', () => {
    expect(etatVideDuGroupe(entree({ membres: [], cles: [], allumees: new Set() }))).toBe('absent')
  })

  it('un groupe de racine dont aucun membre n’est au catalogue est absent (il ne rendrait rien)', () => {
    expect(etatVideDuGroupe(entree({ section: null, catalogue: new Set(), pilotables: new Set(), allumees: new Set() }))).toBe('absent')
  })
})

describe('AC3, cas 2 : éligible au masquage seulement si aucun membre pilotable n’est éteint', () => {
  it('tout allumé : masquable (la règle CSS cache la section si rien ne rend)', () => {
    expect(etatVideDuGroupe(entree({}))).toBe('masquable')
  })

  it('A allumée sans données, B éteinte : gardée, sinon B ne serait plus jamais rallumable', () => {
    // A est écartée par ses données (`cles` vide), B est éteinte : la section garde son en-tête.
    expect(etatVideDuGroupe(entree({ cles: [], allumees: new Set(['a']) }))).toBe('garde')
  })

  it('MUTATION : une section n’est jamais masquable avec un membre pilotable éteint', () => {
    for (const allumees of [new Set(['a']), new Set(['b'])]) {
      expect(etatVideDuGroupe(entree({ allumees }))).not.toBe('masquable')
    }
  })

  it('une section d’éditoriaux seuls, sans pilule : masquable (cachée seulement si aucun éditorial ne rend)', () => {
    expect(
      etatVideDuGroupe(entree({ membres: ['ed'], cles: ['ed'], catalogue: new Set(['ed']), pilotables: new Set(), allumees: new Set(), editoriaux: new Set(['ed']) })),
    ).toBe('masquable')
  })
})

describe('AC4, cas 3 : tout éteint, lu sur les membres allumés, jamais sur `cles`', () => {
  it('aucun membre pilotable allumé : la section reste, avec sa ligne', () => {
    expect(etatVideDuGroupe(entree({ cles: [], allumees: new Set() }))).toBe('toutEteint')
  })

  it('MUTATION `cles.length === 0` : un graphique allumé mais écarté par ses données n’est pas le cas 3', () => {
    // `cles: []` comme au cas 3, mais `a` et `b` sont allumées : rien n'est éteint.
    expect(etatVideDuGroupe(entree({ cles: [] }))).toBe('masquable')
  })

  it('un éditorial rendu écarte la ligne du cas 3 (AC8)', () => {
    const etat = etatVideDuGroupe(
      entree({ membres: ['a', 'ed'], cles: ['ed'], catalogue: new Set(['a', 'ed']), pilotables: new Set(['a']), allumees: new Set(), editoriaux: new Set(['ed']) }),
    )
    expect(etat).toBe('garde')
  })

  it('une section sans aucune pilule n’est jamais le cas 3 (rien à rallumer, la ligne mentirait)', () => {
    expect(etatVideDuGroupe(entree({ pilotables: new Set(), allumees: new Set(), cles: [] }))).not.toBe('toutEteint')
  })
})

describe('AC5 : groupe de racine', () => {
  it('tout éteint : gardé avec ses pilules, sans la ligne du cas 3 (il n’a ni titre ni description)', () => {
    expect(etatVideDuGroupe(entree({ section: null, cles: [], allumees: new Set() }))).toBe('garde')
  })
})

describe('AC6, `?lock=1` : rien à piloter', () => {
  it('une section sans membre allumé n’est pas rendue (cas 3 invisible)', () => {
    expect(etatVideDuGroupe(entree({ verrou: true, pilotables: new Set(), allumees: new Set(), cles: [] }))).toBe('absent')
  })

  it('un groupe de racine sans membre allumé n’est pas rendu non plus', () => {
    expect(etatVideDuGroupe(entree({ section: null, verrou: true, pilotables: new Set(), allumees: new Set(), cles: [] }))).toBe('absent')
  })

  it('une section avec un membre allumé est masquable (aucune pilule, donc aucune impasse)', () => {
    expect(etatVideDuGroupe(entree({ verrou: true, pilotables: new Set(), allumees: new Set(['a']), cles: [] }))).toBe('masquable')
  })

  it('un membre allumé hors catalogue ne compte pas', () => {
    expect(etatVideDuGroupe(entree({ verrou: true, catalogue: new Set(['a']), pilotables: new Set(), allumees: new Set(['b']), cles: [] }))).toBe('absent')
  })
})
