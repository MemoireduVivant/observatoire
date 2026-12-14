// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perimetre-regnes-admin` — verrous du noyau PUR.
 */
import { describe, it, expect } from 'vitest'
import {
  PERIMETRE_REGNES_DEFAUT,
  resolvePerimetreRegnes,
  estPerimetreRestreint,
  estRegneInclus,
  sqlFiltreRegne,
  sqlPerimetreRegne,
} from '../perimetreRegnesCore'

const LIBRE = PERIMETRE_REGNES_DEFAUT
const FAUNE = { regnes: ['Animalia'] }

describe('resolvePerimetreRegnes — fail-open sur le STATU QUO', () => {
  it.each([
    ['absente', null],
    ['undefined', undefined],
    ['chaîne', 'Animalia'],
    ['tableau nu', ['Animalia']],
    ['objet sans regnes', { autre: 1 }],
    ['regnes non-tableau', { regnes: 'Animalia' }],
  ])('valeur %s ⇒ périmètre LIBRE (jamais un observatoire vide)', (_l, raw) => {
    expect(resolvePerimetreRegnes(raw)).toEqual({ regnes: [] })
  })

  it('trime, écarte les non-chaînes et les blancs, déduplique, garde l’ordre', () => {
    expect(resolvePerimetreRegnes({ regnes: [' Animalia ', 3, null, '', '  ', 'Fungi', 'Animalia'] }))
      .toEqual({ regnes: ['Animalia', 'Fungi'] })
  })

  it('la casse TaxRef est préservée telle quelle (aucune normalisation)', () => {
    expect(resolvePerimetreRegnes({ regnes: ['animalia'] })).toEqual({ regnes: ['animalia'] })
  })

  it('le défaut exporté est bien le périmètre libre', () => {
    expect(estPerimetreRestreint(PERIMETRE_REGNES_DEFAUT)).toBe(false)
  })
})

describe('estRegneInclus', () => {
  it('périmètre libre ⇒ tout passe, y compris null et chaîne vide', () => {
    expect(estRegneInclus('Plantae', LIBRE)).toBe(true)
    expect(estRegneInclus(null, LIBRE)).toBe(true)
    expect(estRegneInclus('', LIBRE)).toBe(true)
  })

  it('périmètre posé ⇒ seuls les règnes listés passent', () => {
    expect(estRegneInclus('Animalia', FAUNE)).toBe(true)
    expect(estRegneInclus('Plantae', FAUNE)).toBe(false)
    expect(estRegneInclus('Fungi', FAUNE)).toBe(false)
  })

  it('périmètre posé ⇒ un taxon SANS règne (Biota) est exclu', () => {
    expect(estRegneInclus(null, FAUNE)).toBe(false)
    expect(estRegneInclus('', FAUNE)).toBe(false)
  })
})

describe('sqlFiltreRegne / sqlPerimetreRegne', () => {
  it('périmètre libre ⇒ SQL byte-identique à avant la story (rien à ajouter)', () => {
    expect(sqlFiltreRegne('tref', 4, LIBRE)).toEqual({ clause: '', params: [] })
    expect(sqlPerimetreRegne(3, LIBRE)).toEqual({ joins: '', clause: '', params: [] })
  })

  it('périmètre posé ⇒ ANY($N::text[]) au numéro de paramètre demandé', () => {
    expect(sqlFiltreRegne('tref', 4, FAUNE)).toEqual({
      clause: ' AND tref.regne = ANY($4::text[])',
      params: [['Animalia']],
    })
  })

  it('la LISTE passe en paramètre positionnel, jamais concaténée', () => {
    const hostile = { regnes: ["Animalia", "x'); DROP TABLE web.observatoire_commune;--"] }
    const { clause, params } = sqlFiltreRegne('tref', 1, hostile)
    expect(clause).toBe(' AND tref.regne = ANY($1::text[])')
    expect(clause).not.toMatch(/DROP/)
    expect((params[0] as string[])[1]).toContain('DROP TABLE')
  })

  it('sqlPerimetreRegne pose une DOUBLE jointure et filtre le taxon de RÉFÉRENCE', () => {
    const { joins, clause } = sqlPerimetreRegne(3, FAUNE)
    expect(joins).toMatch(/JOIN taxonomie\.taxref pr_t ON pr_t\.cd_nom = s\.cd_nom/)
    expect(joins).toMatch(/JOIN taxonomie\.taxref pr_tref ON pr_tref\.cd_nom = pr_t\.cd_ref/)
    // Le filtre porte sur pr_tref (référence), JAMAIS sur pr_t (cd_nom saisi) :
    // un synonyme pur n'a pas ses colonnes taxonomiques renseignées.
    expect(clause).toBe(' AND pr_tref.regne = ANY($3::text[])')
  })

  it('les alias internes ne heurtent aucun alias de call-site existant', () => {
    const { joins } = sqlPerimetreRegne(1, FAUNE)
    for (const pris of [' t ', ' tref ', ' s ', ' m ', ' a ', ' cas ']) {
      expect(joins).not.toContain(`taxref${pris}`)
    }
  })

  it("l'alias de la table d'observations est paramétrable", () => {
    expect(sqlPerimetreRegne(1, FAUNE, 'syn').joins).toMatch(/pr_t\.cd_nom = syn\.cd_nom/)
  })
})
