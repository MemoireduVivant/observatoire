// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le contrat pur de l'écran de choix (backlog-smartphone-4, D1, D4, D10 ; AC1).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { avecRecherche, filtrerListeFermee, resumeLigne, SEUIL_LISTE_COURTE, sourceListeFermee, videDepuisNom } from '../ecranDeChoix'
import { SEUIL_SUGGESTIONS_REGL } from '@/lib/especes/filtresStatutsAccueil'

const LIBELLES: Record<string, string> = { Canidae: 'Canidés', Felidae: 'Félidés', Mustelidae: 'Mustélidés', Ursidae: 'Ursidés', Viverridae: 'Viverridés' }
const libelleDe = (v: string) => LIBELLES[v] ?? `${v} (repli)`

describe('videDepuisNom : le premier mot du nom actuel du champ (D10)', () => {
  it('féminin : « Toutes les familles » ⇒ « Toutes »', () => {
    expect(videDepuisNom('Toutes les familles')).toBe('Toutes')
  })
  it('masculin : « Tous les règnes » ⇒ « Tous »', () => {
    expect(videDepuisNom('Tous les règnes')).toBe('Tous')
  })
})

describe('resumeLigne (D10)', () => {
  it('0 valeur, féminin : « Famille : Toutes »', () => {
    expect(resumeLigne('Famille', [], libelleDe, videDepuisNom('Toutes les familles'))).toEqual({
      valeur: 'Toutes',
      texte: 'Famille : Toutes',
    })
  })

  it('0 valeur, masculin : « Règne : Tous »', () => {
    expect(resumeLigne('Règne', [], libelleDe, videDepuisNom('Tous les règnes')).texte).toBe('Règne : Tous')
  })

  it('1 valeur : son libellé français', () => {
    expect(resumeLigne('Famille', ['Canidae'], libelleDe, 'Toutes').texte).toBe('Famille : Canidés')
  })

  it('2 valeurs : « {premier libellé} + 1 »', () => {
    expect(resumeLigne('Famille', ['Canidae', 'Felidae'], libelleDe, 'Toutes').texte).toBe('Famille : Canidés + 1')
  })

  it('5 valeurs : « {premier libellé} + 4 »', () => {
    expect(resumeLigne('Famille', Object.keys(LIBELLES), libelleDe, 'Toutes').texte).toBe('Famille : Canidés + 4')
  })

  it('une valeur posée absente des options prend le libellé de repli', () => {
    expect(resumeLigne('Famille', ['Hominidae'], libelleDe, 'Toutes').texte).toBe('Famille : Hominidae (repli)')
  })
})

describe('avecRecherche : recherche ou coches (D4)', () => {
  it('un domaine ouvert a toujours une recherche', () => {
    expect(avecRecherche({ ouvert: true })).toBe(true)
  })
  it('une liste fermée de 12 valeurs : des coches', () => {
    expect(avecRecherche({ taille: 12 })).toBe(false)
  })
  it('une liste fermée de 13 valeurs : une recherche', () => {
    expect(avecRecherche({ taille: 13 })).toBe(true)
  })
  it('le seuil est celui du réglementaire, pas un second chiffre', () => {
    expect(SEUIL_LISTE_COURTE).toBe(SEUIL_SUGGESTIONS_REGL)
  })
})

describe('le module est pur', () => {
  it('aucun import de React ni du store', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/filters/ecranDeChoix.ts'), 'utf8')
    expect(src).not.toMatch(/from\s+['"]react['"]/)
    expect(src).not.toMatch(/@\/store\/|useAppStore/)
  })
})

describe('sourceListeFermee', () => {
  it('une liste fermée : requête vide, rien en chargement, options et écriture passées telles quelles', () => {
    const onChoisir = () => {}
    const options = [{ value: '1', label: 'Janvier' }]
    const s = sourceListeFermee({ options, valeurs: ['1'], onChoisir, multiple: true })
    expect(s).toMatchObject({ requete: '', chargement: false, options, valeurs: ['1'], onChoisir, multiple: true })
    expect(s.reste).toBeUndefined()
    expect(() => s.setRequete('x')).not.toThrow()
  })
})

describe('filtrerListeFermee : les alias du fichier des noms (revue backlog-noms-fr, 2026-10-22)', () => {
  const options = [
    { value: 'Paridae', label: 'Mésanges', alias: ['Paridés'] },
    { value: 'Turdidae', label: 'Turdidés' },
  ]
  it('l’ancien nom savant, devenu alias, trouve encore la valeur dans l’écran de choix', () => {
    expect(filtrerListeFermee(options, 'parides').options.map((o) => o.value)).toEqual(['Paridae'])
  })
  it('une option sans alias se cherche comme avant, par libellé et par valeur', () => {
    expect(filtrerListeFermee(options, 'turd').options.map((o) => o.value)).toEqual(['Turdidae'])
  })
})
