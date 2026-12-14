// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-5-contenant-bandeau` : le prédicat du bandeau latéral (AC4) et l'ouverture
 * de la section d'une ancre interne à l'arrivée (D5-12, AC13). Noyau pur.
 */
import { describe, expect, it } from 'vitest'
import { bandeauLateralActif, pilulesDansLaPage } from '@/lib/layoutMonde'
import type { BlocSection } from '@/lib/layoutMonde'
import type { EntreeSommaire } from '@/lib/charts/composerAffichage'
import { CLE_DE_L_ANCRE, sectionDeLAncre, sectionInitiale } from '@/lib/charts/accordeonSections'
import { ANCRE_ESPECES_DU_TAXON, ANCRE_STATUTS_ESPECE } from '@/lib/ficheRoutes'

const section = (id: string, titre: string): BlocSection => ({ type: 'section', id, titre, blocs: [] })
const entree = (id: string, titre: string, affichees: readonly string[] = []): EntreeSommaire => ({ section: section(id, titre), affichees, pilules: [] })

const A = entree('sec-aaaaaa', 'Espèces', ['fiche.kpi'])
const B = entree('sec-bbbbbb', 'Statuts', ['fiche.statutsDetail'])
const ENTREES = [A, B]
const SECTION_DE = new Map([
  ['fiche.kpi', 'sec-aaaaaa'],
  ['fiche.statutsDetail', 'sec-bbbbbb'],
])
const base = { entrees: ENTREES, fragment: '', statsUrl: null, sectionDe: SECTION_DE, reglee: undefined, precedente: null }

describe('bandeauLateralActif (D5-1, AC4)', () => {
  it('lateral hors mode présentation : vrai', () => {
    expect(bandeauLateralActif({ disposition: 'lateral' }, { presentationMode: false })).toBe(true)
  })
  it('lateral en mode présentation : faux', () => {
    expect(bandeauLateralActif({ disposition: 'lateral' }, { presentationMode: true })).toBe(false)
  })
  it('classique : toujours faux', () => {
    expect(bandeauLateralActif({ disposition: 'classique' }, { presentationMode: false })).toBe(false)
    expect(bandeauLateralActif({ disposition: 'classique' }, { presentationMode: true })).toBe(false)
  })
})

describe('pilulesDansLaPage (correctif D-S37, AC12 bis)', () => {
  it('lateral : la rangée de la page vit sous le seuil seulement (l’arbre du bandeau latéral porte les pilules)', () => {
    expect(pilulesDansLaPage({ disposition: 'lateral' })).toBe('sousLeSeuil')
  })
  it('classique : partout, comme aujourd’hui', () => {
    expect(pilulesDansLaPage({ disposition: 'classique' })).toBe('partout')
  })
})

describe('les ancres internes (D5-12, AC13)', () => {
  it('la table nomme l’ancre des statuts de la fiche, la même constante que la route', () => {
    expect(CLE_DE_L_ANCRE[ANCRE_STATUTS_ESPECE]).toBe('fiche.statutsDetail')
    expect(CLE_DE_L_ANCRE[ANCRE_ESPECES_DU_TAXON]).toBe('fiche.especes')
  })

  it('sectionDeLAncre : la section de la clé de l’ancre, avec ou sans dièse', () => {
    expect(sectionDeLAncre('#statuts-espece', SECTION_DE)).toBe('sec-bbbbbb')
    expect(sectionDeLAncre('statuts-espece', SECTION_DE)).toBe('sec-bbbbbb')
  })

  it('sectionDeLAncre : ancre inconnue, ou clé rangée à la racine : null', () => {
    expect(sectionDeLAncre('#ailleurs', SECTION_DE)).toBeNull()
    expect(sectionDeLAncre('#especes-du-taxon', SECTION_DE)).toBeNull()
    expect(sectionDeLAncre('', SECTION_DE)).toBeNull()
  })

  it('à l’arrivée, une ancre connue ouvre la section qui porte sa carte, au rang du fragment', () => {
    expect(sectionInitiale({ ...base, fragment: '#statuts-espece', reglee: 'sec-aaaaaa' }).ouverte).toBe('sec-bbbbbb')
    expect(sectionInitiale({ ...base, fragment: '#statuts-espece', statsUrl: 'fiche.kpi' }).ouverte).toBe('sec-bbbbbb')
  })

  it('un fragment de section passe avant une ancre (il n’en est jamais une)', () => {
    expect(sectionInitiale({ ...base, fragment: '#sec-aaaaaa' }).ouverte).toBe('sec-aaaaaa')
  })

  it('une ancre inconnue est ignorée comme aujourd’hui : on passe au rang suivant', () => {
    expect(sectionInitiale({ ...base, fragment: '#ailleurs', reglee: 'sec-bbbbbb' }).ouverte).toBe('sec-bbbbbb')
  })

  it('une ancre dont la section n’est pas une entrée est ignorée', () => {
    expect(sectionInitiale({ ...base, entrees: [A], fragment: '#statuts-espece' }).ouverte).toBe('sec-aaaaaa')
  })
})
