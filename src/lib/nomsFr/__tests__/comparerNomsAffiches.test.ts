// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Série `backlog-noms-fr`, story 4, suite « tris » : l'ordre alphabétique d'une liste de taxons suit
 * le nom AFFICHÉ, surcharge éditoriale comprise, le latin départageant deux noms identiques.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/nomsFr/nomsFr.genere', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/nomsFr/nomsFr.genere')>()
  return { ...reel, SURCHARGES_ESPECES_FR: { 10502: 'Lucane cerf-volant' } }
})

import { comparerNomsAffiches, nomAffichableTaxon } from '../nomAffichableTaxon'

const espece = (latin: string, nomVern: string | null, cdRef: number | null = null) =>
  nomAffichableTaxon({ rang: 'espece', latin, nomVern, cdRef })

const ordre = (noms: ReturnType<typeof espece>[]) => [...noms].sort(comparerNomsAffiches).map((n) => n.principal)

describe('comparerNomsAffiches', () => {
  it('trie sur le nom affiché, pas sur le latin', () => {
    // Latin : Pica < Turdus ; affiché : Merle < Pie.
    expect(ordre([espece('Pica pica', 'Pie bavarde'), espece('Turdus merula', 'Merle noir')])).toEqual(['Merle noir', 'Pie bavarde'])
  })

  it('la surcharge éditoriale compte : elle est le nom affiché', () => {
    // Brut : « Abeille… » < « Bourdon » ; affiché : « Bourdon » < « Lucane cerf-volant ».
    expect(ordre([espece('Lucanus cervus', 'Abeille factice', 10502), espece('Bombus terrestris', 'Bourdon terrestre')])).toEqual([
      'Bourdon terrestre',
      'Lucane cerf-volant',
    ])
  })

  it('collation française : les accents ne rejettent pas un nom en fin de liste', () => {
    expect(ordre([espece('Zus', 'Faucon'), espece('Sciurus vulgaris', 'Écureuil roux'), espece('Aus', 'Bruant')])).toEqual([
      'Bruant',
      'Écureuil roux',
      'Faucon',
    ])
  })

  it('un nom sans traduction se range par son latin, parmi les noms français', () => {
    expect(ordre([espece('Turdus merula', 'Merle noir'), espece('Abax ater', null), espece('Pica pica', 'Pie bavarde')])).toEqual([
      'Abax ater',
      'Merle noir',
      'Pie bavarde',
    ])
  })

  it('deux noms affichés identiques : le latin départage', () => {
    const a = espece('Zus zus', 'Pie, Agasse')
    const b = espece('Aus aus', 'Pie')
    expect([a, b].sort(comparerNomsAffiches).map((n) => n.secondaire)).toEqual(['Aus aus', 'Zus zus'])
    expect([b, a].sort(comparerNomsAffiches).map((n) => n.secondaire)).toEqual(['Aus aus', 'Zus zus'])
  })

  it('rang supra : trie sur le nom français du fichier', () => {
    const noms = [nomAffichableTaxon({ rang: 'classe', latin: 'Aves' }), nomAffichableTaxon({ rang: 'classe', latin: 'Mammalia' })]
    expect(ordre(noms)).toEqual(['Mammifères', 'Oiseaux'])
  })
})
