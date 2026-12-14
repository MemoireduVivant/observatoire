// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { etapeSelonGabarit, estEtroit } from '../gabarit'
import type { EtapeBulle, EtapeCarte } from '../types'

const bulle: EtapeBulle = {
  id: 'filtres',
  forme: 'bulle',
  ancre: 'especes.filtres',
  question: 'Quelles espèces sont menacées ?',
  action: 'Ouvrez les filtres.',
  attente: { type: 'attribut', ancre: 'especes.filtres', attribut: 'aria-expanded', valeur: 'true' },
  ancrePetit: { ancre: 'especes.tiroir', action: 'Ouvrez la liste et les filtres.' },
}

describe('backlog-visites-3-ancres · D3-3 · l’étape selon le gabarit', () => {
  it('au large, l’étape est rendue telle quelle (même objet)', () => {
    expect(etapeSelonGabarit(bulle, false)).toBe(bulle)
  })

  it('en étroit, l’ancre, la clé et la consigne viennent de `ancrePetit`', () => {
    const e = etapeSelonGabarit(bulle, true)
    expect(e).toMatchObject({ ancre: 'especes.tiroir', action: 'Ouvrez la liste et les filtres.' })
    expect(e.forme === 'bulle' && e.cle).toBeUndefined()
    // La voix du personnage ne dépend pas du gabarit.
    expect(e.forme === 'bulle' && e.question).toBe(bulle.question)
  })

  it('en étroit, une attente qui visait l’ancre du bureau suit l’ancre étroite', () => {
    const e = etapeSelonGabarit(bulle, true)
    expect(e.forme === 'bulle' && e.attente).toEqual({
      type: 'attribut',
      ancre: 'especes.tiroir',
      attribut: 'aria-expanded',
      valeur: 'true',
    })
  })

  it('une attente sur un AUTRE élément, le store ou une route ne change pas', () => {
    const autre: EtapeBulle = {
      ...bulle,
      attente: { type: 'clic', ancre: 'accueil.type-option', cle: 'pnr' },
    }
    expect(etapeSelonGabarit(autre, true).forme === 'bulle' && etapeSelonGabarit(autre, true)).toMatchObject({
      attente: { type: 'clic', ancre: 'accueil.type-option', cle: 'pnr' },
    })
    const store: EtapeBulle = { ...bulle, attente: { type: 'store', id: 'mois-mai-pose' } }
    expect(etapeSelonGabarit(store, true)).toMatchObject({ attente: { type: 'store', id: 'mois-mai-pose' } })
  })

  it('une clé de l’ancre du bureau ne fuit pas sur l’ancre étroite', () => {
    const avecCle: EtapeBulle = {
      id: 'x',
      forme: 'bulle',
      ancre: 'accueil.zone-fiche',
      cle: '63',
      action: 'Ouvrez la page du parc.',
      attente: { type: 'clic', ancre: 'accueil.zone-fiche', cle: '63' },
      ancrePetit: { ancre: 'accueil.tiroir' },
    }
    const e = etapeSelonGabarit(avecCle, true)
    expect(e).toMatchObject({ ancre: 'accueil.tiroir', action: 'Ouvrez la page du parc.' })
    expect(e.forme === 'bulle' && e.cle).toBeUndefined()
    expect(e.forme === 'bulle' && e.attente).toEqual({ type: 'clic', ancre: 'accueil.tiroir' })
  })

  it('sans `ancrePetit`, rien ne change en étroit', () => {
    const { ancrePetit: _, ...sans } = bulle
    void _
    expect(etapeSelonGabarit(sans, true)).toBe(sans)
  })

  it('une carte n’a pas d’ancre', () => {
    const carte: EtapeCarte = { id: 'c', forme: 'carte', variante: 'chapitre', titre: 't', corps: 'c', boutons: [] }
    expect(etapeSelonGabarit(carte, true)).toBe(carte)
  })

  // Relevé du 2026-10-17 : sous 1024 px (petit ET moyen), la barre latérale, la barre de filtres
  // et la liste de `/especes` vivent dans un tiroir ou une feuille.
  it.each([
    ['petit', true],
    ['moyen', true],
    ['large', false],
    [null, false],
  ] as const)('le gabarit %s est étroit : %s', (g, attendu) => {
    expect(estEtroit(g)).toBe(attendu)
  })
})
