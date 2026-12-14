// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le brouillon de relecture (story `backlog-noms-fr-1`, T5) : partie pure du script
 * `scripts/noms-fr/brouillon.ts`. Il propose, il n'écrit jamais un nom à la place du relecteur.
 */
import { describe, it, expect } from 'vitest'
import { construireRelecture, versCsv, COLONNES_RELECTURE, type ValeurSupra } from '../../../../scripts/noms-fr/brouillon'

const NOMS = { regne: {}, phylum: {}, classe: { Aves: 'Oiseaux' }, ordre: {}, famille: { Anatidae: 'Anatidés' } }
const v = (rang: ValeurSupra['rang'], lbNom: string, nbObs: number, cdRef: number | null, brouillon: string | null): ValeurSupra =>
  ({ rang, lbNom, nbObs, cdRef, nomVernTaxref: brouillon })

describe('construireRelecture', () => {
  const lignes = construireRelecture(
    [
      v('famille', 'Podicipedidae', 900, 186000, 'Grèbes'),
      v('ordre', 'Chelonii', 40, 186266, 'Tortues'),
      v('classe', 'Aves', 100000, 185961, 'Oiseaux'),
      v('famille', 'Anatidae', 5000, 186001, 'Canards, Oies, Cygnes'),
      v('famille', 'Xidae', 3, null, null),
    ],
    [
      { cdRef: 10502, lbNom: 'Lucanus cervus', nomVern: 'Cerf-volant (mâle), Biche (femelle), Lucane', nbObs: 50 },
      { cdRef: 1, lbNom: 'Vulpes vulpes', nomVern: 'Renard roux', nbObs: 800 },
    ],
    NOMS,
  )

  it('les valeurs manquantes d’abord, par rang puis observations, nom français laissé vide', () => {
    const manquants = lignes.filter((l) => l.statut === 'manquant')
    expect(manquants.map((l) => l.lb_nom)).toEqual(['Chelonii', 'Podicipedidae', 'Xidae'])
    expect(manquants[0]).toMatchObject({ cd_ref: '186266', nom_fr: '', source: '', brouillon_taxref: 'Tortues' })
  })

  it('un cd_ref introuvable reste vide et le dit', () => {
    expect(lignes.find((l) => l.lb_nom === 'Xidae')).toMatchObject({ cd_ref: '', note: expect.stringMatching(/introuvable/) })
  })

  it('les espèces à parenthèse sont à relire, avec leur titre actuel ; un nom unique sans parenthèse ne l’est pas', () => {
    const especes = lignes.filter((l) => l.statut === 'espece')
    expect(especes.map((l) => l.lb_nom)).toEqual(['Lucanus cervus'])
    expect(especes[0].note).toBe('titre actuel : Cerf-volant (mâle) ; aussi : Biche (femelle), Lucane')
  })

  it('les entrées existantes viennent en dernier, nom actuel prérempli (Q-N1)', () => {
    const existants = lignes.filter((l) => l.statut === 'existant')
    expect(existants.map((l) => [l.lb_nom, l.nom_fr])).toEqual([['Aves', 'Oiseaux'], ['Anatidae', 'Anatidés']])
    expect(lignes[lignes.length - 1].statut).toBe('existant')
  })
})

describe('versCsv', () => {
  it('BOM, séparateur « ; », en-tête dans l’ordre, champs à virgule ou point-virgule protégés', () => {
    const csv = versCsv(construireRelecture([v('famille', 'Threskiornithidae', 9, 2, 'Ibis; Spatules "x"')], [], NOMS))
    expect(csv.startsWith('﻿' + COLONNES_RELECTURE.join(';'))).toBe(true)
    expect(csv).toContain('"Ibis; Spatules ""x"""')
  })
})
