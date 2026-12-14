// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-4-accordeon-sections` : le noyau pur de l'accordéon (AC1 à AC3).
 */
import { describe, expect, it } from 'vitest'
import { PRESENTATION_PAR_DEFAUT, reglagesSommaireLus, titresEffectifs, type BlocSection } from '@/lib/layoutMonde'
import type { EntreeSommaire } from '@/lib/charts/composerAffichage'
import { idDuFragment, regleAccordeon, sectionDeLaPremiereStat, sectionInitiale, voisines } from '@/lib/charts/accordeonSections'

const section = (id: string, titre: string): BlocSection => ({ type: 'section', id, titre, blocs: [] })
const entree = (id: string, titre: string, affichees: readonly string[] = []): EntreeSommaire => ({ section: section(id, titre), affichees, pilules: [] })

const A = entree('sec-aaaaaa', 'Espèces', ['GroupBubble'])
const B = entree('sec-bbbbbb', 'Saisons', [])
const C = entree('sec-cccccc', 'Carte', ['cartePointages'])
const ENTREES = [A, B, C]

describe('titresEffectifs (D4-1, AC1)', () => {
  it('lateral : toujours page, quel que soit titres', () => {
    expect(titresEffectifs({ disposition: 'lateral', titres: 'sommaire' })).toBe('page')
    expect(titresEffectifs({ disposition: 'lateral', titres: 'page' })).toBe('page')
  })
  it('classique : titres tel quel', () => {
    expect(titresEffectifs({ disposition: 'classique', titres: 'sommaire' })).toBe('sommaire')
    expect(titresEffectifs({ disposition: 'classique', titres: 'page' })).toBe('page')
  })
})

describe('reglagesSommaireLus (D4-9)', () => {
  const stocke = { description: true, pilules: false, position_bouton: 'droite' as const }
  it('classique : les réglages stockés, même référence', () => {
    expect(reglagesSommaireLus({ disposition: 'classique', sommaire: stocke })).toBe(stocke)
  })
  it('lateral : pilules toujours, description jamais, position gardée', () => {
    expect(reglagesSommaireLus({ disposition: 'lateral', sommaire: stocke })).toEqual({ description: false, pilules: true, position_bouton: 'droite' })
  })
  it('défauts gelés intacts', () => {
    reglagesSommaireLus({ ...PRESENTATION_PAR_DEFAUT.territoire, disposition: 'lateral' })
    expect(PRESENTATION_PAR_DEFAUT.territoire.sommaire.pilules).toBe(false)
  })
})

describe('regleAccordeon (D4-2, AC2)', () => {
  const base = { disposition: 'lateral' as const, sectionsOuvertes: 'visiteur' as const, nbEntrees: 3, donneesLimitees: false, presentation: false, uneALaFois: true }
  it('classique : jamais actif, jamais d’interrupteur', () => {
    expect(regleAccordeon({ ...base, disposition: 'classique' })).toEqual({ actif: false, interrupteur: false })
    expect(regleAccordeon({ ...base, disposition: 'classique', sectionsOuvertes: 'une' })).toEqual({ actif: false, interrupteur: false })
  })
  it('lateral + toutes : inactif, sans interrupteur', () => {
    expect(regleAccordeon({ ...base, sectionsOuvertes: 'toutes' })).toEqual({ actif: false, interrupteur: false })
  })
  it('lateral + une : actif, sans interrupteur, même si le visiteur avait choisi Toutes', () => {
    expect(regleAccordeon({ ...base, sectionsOuvertes: 'une', uneALaFois: false })).toEqual({ actif: true, interrupteur: false })
  })
  it('lateral + visiteur : l’interrupteur décide, et il est visible', () => {
    expect(regleAccordeon(base)).toEqual({ actif: true, interrupteur: true })
    expect(regleAccordeon({ ...base, uneALaFois: false })).toEqual({ actif: false, interrupteur: true })
  })
  it('une seule entrée, données limitées ou mode présentation : ni accordéon ni interrupteur', () => {
    expect(regleAccordeon({ ...base, nbEntrees: 1 })).toEqual({ actif: false, interrupteur: false })
    expect(regleAccordeon({ ...base, nbEntrees: 0 })).toEqual({ actif: false, interrupteur: false })
    expect(regleAccordeon({ ...base, donneesLimitees: true })).toEqual({ actif: false, interrupteur: false })
    expect(regleAccordeon({ ...base, presentation: true })).toEqual({ actif: false, interrupteur: false })
  })
})

describe('idDuFragment', () => {
  it('un id de section seulement', () => {
    expect(idDuFragment('#sec-aaaaaa')).toBe('sec-aaaaaa')
    expect(idDuFragment('sec-aaaaaa')).toBe('sec-aaaaaa')
    expect(idDuFragment('#Espèces')).toBeNull()
    expect(idDuFragment('')).toBeNull()
    expect(idDuFragment('#sec-AAAAAA')).toBeNull()
  })
})

describe('sectionDeLaPremiereStat', () => {
  const sectionDe = new Map([['GroupBubble', 'sec-aaaaaa'], ['PhenoLine', 'sec-bbbbbb']])
  it('passe les clés de racine, rend la première qui a une section', () => {
    expect(sectionDeLaPremiereStat('kpiCards,PhenoLine,GroupBubble', sectionDe)).toBe('sec-bbbbbb')
  })
  it('vide ou sans section : null', () => {
    expect(sectionDeLaPremiereStat(null, sectionDe)).toBeNull()
    expect(sectionDeLaPremiereStat('', sectionDe)).toBeNull()
    expect(sectionDeLaPremiereStat('kpiCards', sectionDe)).toBeNull()
  })
})

describe('sectionInitiale (D4-4, AC3)', () => {
  const sectionDe = new Map([['GroupBubble', 'sec-aaaaaa'], ['PhenoLine', 'sec-bbbbbb'], ['horsSommaire', 'sec-zzzzzz']])
  const vide = { entrees: ENTREES, fragment: '', statsUrl: null, sectionDe, reglee: undefined, precedente: null }

  it('1. le fragment s’il désigne une entrée', () => {
    expect(sectionInitiale({ ...vide, fragment: '#sec-cccccc', statsUrl: 'PhenoLine', reglee: 'sec-aaaaaa' })).toEqual({ ouverte: 'sec-cccccc', remplacee: null })
  })
  it('1 bis. un fragment inconnu est ignoré', () => {
    expect(sectionInitiale({ ...vide, fragment: '#sec-zzzzzz', statsUrl: 'PhenoLine' })).toEqual({ ouverte: 'sec-bbbbbb', remplacee: null })
  })
  it('2. la section de la première stat de ?stats= qui en a une', () => {
    expect(sectionInitiale({ ...vide, statsUrl: 'kpiCards,PhenoLine', reglee: 'sec-aaaaaa' })).toEqual({ ouverte: 'sec-bbbbbb', remplacee: null })
  })
  it('2 bis. une stat dont la section n’est pas une entrée ne compte pas', () => {
    expect(sectionInitiale({ ...vide, statsUrl: 'horsSommaire', reglee: 'sec-cccccc' })).toEqual({ ouverte: 'sec-cccccc', remplacee: null })
  })
  it('3. le réglage de l’admin, s’il est une entrée', () => {
    expect(sectionInitiale({ ...vide, reglee: 'sec-cccccc' })).toEqual({ ouverte: 'sec-cccccc', remplacee: null })
  })
  it('3 bis. un réglage indisponible ici (pas une entrée) passe au suivant', () => {
    expect(sectionInitiale({ ...vide, reglee: 'sec-zzzzzz' })).toEqual({ ouverte: 'sec-aaaaaa', remplacee: null })
  })
  it('4. la section déjà ouverte avant la navigation, si elle affiche quelque chose', () => {
    expect(sectionInitiale({ ...vide, precedente: 'sec-cccccc', reglee: 'sec-aaaaaa' })).toEqual({ ouverte: 'sec-cccccc', remplacee: null })
  })
  it('4 bis. déjà ouverte mais vide ici : la première qui affiche (pas le réglage), et on le dit', () => {
    expect(sectionInitiale({ ...vide, precedente: 'sec-bbbbbb', reglee: 'sec-cccccc' })).toEqual({ ouverte: 'sec-aaaaaa', remplacee: 'sec-bbbbbb' })
  })
  it('4 quater. déjà ouverte, vide, et aucune entrée n’affiche rien : elle reste, sans ligne', () => {
    expect(sectionInitiale({ ...vide, entrees: [B], precedente: 'sec-bbbbbb' })).toEqual({ ouverte: 'sec-bbbbbb', remplacee: null })
  })
  it('4 ter. précédente absente de cette page : ignorée, sans ligne', () => {
    expect(sectionInitiale({ ...vide, precedente: 'sec-zzzzzz' })).toEqual({ ouverte: 'sec-aaaaaa', remplacee: null })
  })
  it('5. la première entrée qui affiche quelque chose', () => {
    expect(sectionInitiale({ ...vide, entrees: [B, C, A] })).toEqual({ ouverte: 'sec-cccccc', remplacee: null })
  })
  it('6. sinon la première entrée', () => {
    expect(sectionInitiale({ ...vide, entrees: [B] })).toEqual({ ouverte: 'sec-bbbbbb', remplacee: null })
  })
  it('aucune entrée : null', () => {
    expect(sectionInitiale({ ...vide, entrees: [] })).toEqual({ ouverte: null, remplacee: null })
  })
})

describe('voisines (AC9)', () => {
  it('première, milieu, dernière', () => {
    expect(voisines(ENTREES, 'sec-aaaaaa')).toEqual({ precedente: null, suivante: B })
    expect(voisines(ENTREES, 'sec-bbbbbb')).toEqual({ precedente: A, suivante: C })
    expect(voisines(ENTREES, 'sec-cccccc')).toEqual({ precedente: B, suivante: null })
  })
  it('id inconnu : aucune voisine', () => {
    expect(voisines(ENTREES, 'sec-zzzzzz')).toEqual({ precedente: null, suivante: null })
  })
})
