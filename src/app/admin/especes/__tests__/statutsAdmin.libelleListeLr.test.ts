// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-30` (AC1) : le menu « Liste rouge privilégiée » nomme la région d'une Liste
 * rouge régionale, au lieu de son seul niveau (« Région », « Ancienne région »).
 *
 * ⛔ Le nom vient de la base (`getRegionsLrPresentes`), jamais d'une table `cd_sig → nom` (D4), et
 * le code `INSEER…` ne s'affiche jamais.
 */
import { describe, it, expect } from 'vitest'
import { libelleListeLr, libelleMembreListe } from '../statutsAdmin'
import type { RegionLrPresente } from '@/lib/regionRefInventaire'

const REGIONS: RegionLrPresente[] = [
  { cd_sig: 'INSEER32', nom: 'Hauts-de-France', niveau: 'Région', nbTaxons: 1966 },
  { cd_sig: 'INSEER31', nom: 'Nord-Pas-de-Calais', niveau: 'Ancienne région', nbTaxons: 812 },
  { cd_sig: 'INSEER22', nom: null, niveau: null, nbTaxons: 40 },
]

const lrr = (sig: string, niveauAdmin: string | null) => ({
  cle: `LRR|${sig}`,
  libelle: 'Liste rouge régionale',
  niveauAdmin,
})

describe('libelleListeLr (AC1)', () => {
  it('niveau « Région » : le nom de la région, sans niveau', () => {
    expect(libelleListeLr(lrr('INSEER32', 'Région'), REGIONS)).toBe('Liste rouge régionale · Hauts-de-France')
  })

  it('autre niveau : le nom, puis le niveau en minuscules entre parenthèses', () => {
    expect(libelleListeLr(lrr('INSEER31', 'Ancienne région'), REGIONS)).toBe(
      'Liste rouge régionale · Nord-Pas-de-Calais (ancienne région)'
    )
  })

  it('niveau absent : le nom seul', () => {
    const regions = [{ ...REGIONS[0], niveau: null }]
    expect(libelleListeLr(lrr('INSEER32', null), regions)).toBe('Liste rouge régionale · Hauts-de-France')
  })

  it('nom absent en base : « Région 32 », jamais le code', () => {
    expect(libelleListeLr(lrr('INSEER22', null), REGIONS)).toBe('Liste rouge régionale · Région 22')
  })

  it('comparaison normalisée du cd_sig (trim, majuscules)', () => {
    expect(libelleListeLr(lrr(' inseer32 ', 'Région'), REGIONS)).toBe('Liste rouge régionale · Hauts-de-France')
  })

  it('repli à l’octet : clé inconnue, inventaire null ou vide, liste non régionale', () => {
    const inconnue = lrr('INSEER99', 'Région')
    expect(libelleListeLr(inconnue, REGIONS)).toBe(libelleMembreListe(inconnue))
    expect(libelleListeLr(lrr('INSEER32', 'Région'), null)).toBe('Liste rouge régionale · Région')
    expect(libelleListeLr(lrr('INSEER32', 'Région'), [])).toBe('Liste rouge régionale · Région')
    const lrn = { cle: 'LRN|TERFXFR', libelle: 'Liste rouge nationale', niveauAdmin: 'Territoire' }
    expect(libelleListeLr(lrn, REGIONS)).toBe('Liste rouge nationale · Territoire')
  })

  it('aucune sortie ne contient le code INSEER', () => {
    const sorties = [
      libelleListeLr(lrr('INSEER32', 'Région'), REGIONS),
      libelleListeLr(lrr('INSEER31', 'Ancienne région'), REGIONS),
      libelleListeLr(lrr('INSEER32', null), [{ ...REGIONS[0], niveau: null }]),
      libelleListeLr(lrr('INSEER22', null), REGIONS),
      libelleListeLr(lrr('INSEER99', 'Région'), REGIONS),
      libelleListeLr(lrr('INSEER32', 'Région'), null),
    ]
    for (const s of sorties) expect(s).not.toMatch(/INSEE/i)
  })
})
